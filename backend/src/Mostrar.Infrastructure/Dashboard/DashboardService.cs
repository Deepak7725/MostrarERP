using Microsoft.EntityFrameworkCore;
using Mostrar.Application;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Authorization;
using Mostrar.Application.Crm;
using Mostrar.Application.Dashboard;
using Mostrar.Application.Inventory;
using Mostrar.Application.Paging;
using Mostrar.Application.Production;
using Mostrar.Application.Purchase;
using Mostrar.Application.Sales;
using Mostrar.Domain.Common;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Purchase;
using Mostrar.Domain.Sales;
using Mostrar.Domain.Workflow;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Sales;

namespace Mostrar.Infrastructure.Dashboard;

/// <summary>
/// The dashboard (task 4.4, spec §11). Where a list already has the rule (outstanding, payables, late and due orders, open leads,
/// low stock, the production board, follow-ups) the number comes from that list's own service, so the two always agree; the
/// rest uses the list's scope and filter in one small query each.
/// </summary>
internal sealed class DashboardService(
    AppDbContext db,
    ICurrentPermissions permissions,
    IClock clock,
    ILeadService leads,
    ISalesOrderService orders,
    IJobCardService jobCards,
    IOutstandingService outstanding,
    IPayablesService payables,
    IMaterialService materials) : IDashboardService
{
    private static readonly PageRequest JustCount = new() { Page = 1, PageSize = 1 };

    private static readonly QuotationStatus[] InPlay = [QuotationStatus.Draft, QuotationStatus.PendingApproval, QuotationStatus.Sent, QuotationStatus.Approved];

    private static readonly SalesOrderStatus[] Going =
        [SalesOrderStatus.Confirmed, SalesOrderStatus.InProduction, SalesOrderStatus.Ready, SalesOrderStatus.Dispatched, SalesOrderStatus.Installed, SalesOrderStatus.OnHold];

    private static readonly InvoiceStatus[] Raised = [InvoiceStatus.Raised, InvoiceStatus.PartPaid, InvoiceStatus.Paid];

    public async Task<DashboardDto> GetAsync(CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var today = IndiaTime.DateOf(clock.UtcNow);
        var monthStart = new DateOnly(today.Year, today.Month, 1);
        bool Sees(string screen) => me.Can(screen, PermissionActions.View);

        // One at a time: the services share this request's DbContext.
        return new DashboardDto(
            today,
            Sees(Permissions.FollowUps) ? await FollowUpsAsync(today, cancellationToken).ConfigureAwait(false) : null,
            Sees(Permissions.Leads) ? await LeadsAsync(me, monthStart, cancellationToken).ConfigureAwait(false) : null,
            Sees(Permissions.Quotations) ? await QuotesAsync(me, cancellationToken).ConfigureAwait(false) : null,
            Sees(Permissions.Orders) ? await OrdersAsync(me, Sees(Permissions.Invoices), cancellationToken).ConfigureAwait(false) : null,
            Sees(Permissions.ProductionBoard) ? await ProductionAsync(cancellationToken).ConfigureAwait(false) : null,
            Sees(Permissions.Invoices) ? await SalesAsync(me, monthStart, cancellationToken).ConfigureAwait(false) : null,
            Sees(Permissions.Outstanding) ? await OutstandingAsync(me, today, cancellationToken).ConfigureAwait(false) : null,
            Sees(Permissions.Receipts)
                ? await db.Receipts.AsNoTracking().WithinScope(me, Permissions.Receipts)
                    .Where(r => r.Status == ReceiptStatus.Received && r.RefundedOn == null && r.ReceiptDate >= monthStart && r.ReceiptDate <= today)
                    .SumAsync(r => r.Amount, cancellationToken).ConfigureAwait(false)
                : null,
            Sees(Permissions.Payables) ? await PayablesAsync(me, today, cancellationToken).ConfigureAwait(false) : null,
            Sees(Permissions.Expenses)
                ? await db.Expenses.AsNoTracking().WithinScope(me, Permissions.Expenses)
                    .Where(e => e.ExpenseDate >= monthStart && e.ExpenseDate <= today)
                    .SumAsync(e => e.Amount, cancellationToken).ConfigureAwait(false)
                : null,
            Sees(Permissions.Materials)
                ? (await materials.ListAsync(JustCount, new MaterialListFilter(null, LowStock: true, ShowInactive: false), cancellationToken).ConfigureAwait(false)).Total
                : null);
    }

    private async Task<DashboardFollowUpsDto> FollowUpsAsync(DateOnly today, CancellationToken cancellationToken)
    {
        var due = await leads.FollowUpsAsync(null, cancellationToken).ConfigureAwait(false);
        return new DashboardFollowUpsDto(due.Items.Count(i => i.NextFollowUpDate == today), due.Items.Count(i => i.NextFollowUpDate < today));
    }

    private async Task<DashboardLeadsDto> LeadsAsync(EffectivePermissions me, DateOnly monthStart, CancellationToken cancellationToken)
    {
        var open = await leads.ListAsync(JustCount, new LeadListFilter(LeadListFilters.Open, null, null), cancellationToken).ConfigureAwait(false);
        // The month starts at midnight IST.
        var fromUtc = DateTime.SpecifyKind(monthStart.ToDateTime(TimeOnly.MinValue) - IndiaTime.Offset, DateTimeKind.Utc);
        var bySource = await (
                from l in db.Leads.AsNoTracking().WithinScope(me, Permissions.Leads)
                where l.CreatedAtUtc >= fromUtc
                group l by l.SourceId into g
                select new { SourceId = g.Key, Count = g.Count() })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var ids = bySource.Select(s => s.SourceId).ToList();
        var names = await db.MasterItems.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(m => ids.Contains(m.Id))
            .ToDictionaryAsync(m => m.Id, m => m.Name, cancellationToken).ConfigureAwait(false);
        var slices = bySource.Select(s => new DashboardSliceDto(s.SourceId.ToString(System.Globalization.CultureInfo.InvariantCulture), names.GetValueOrDefault(s.SourceId, "—"), s.Count, 0m))
            .OrderByDescending(s => s.Count).ThenBy(s => s.Name, StringComparer.OrdinalIgnoreCase).ToList();
        return new DashboardLeadsDto(open.Total, slices.Sum(s => s.Count), slices);
    }

    private async Task<DashboardQuotesDto> QuotesAsync(EffectivePermissions me, CancellationToken cancellationToken)
    {
        var rows = await db.Quotations.AsNoTracking().WithinScope(me, Permissions.Quotations).Where(q => InPlay.Contains(q.Status))
            .GroupBy(q => q.Status).Select(g => new { Status = g.Key, Count = g.Count(), Value = g.Sum(q => q.GrandTotal) })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var names = await StatusNamesAsync(StatusRecord.Quotation, cancellationToken).ConfigureAwait(false);
        var pipeline = InPlay.Select(s => rows.FirstOrDefault(r => r.Status == s) is { } r
            ? new DashboardSliceDto(s.ToString(), names[s.ToString()], r.Count, r.Value)
            : new DashboardSliceDto(s.ToString(), names[s.ToString()], 0, 0m)).ToList();
        return new DashboardQuotesDto(pipeline.Single(p => p.Key == nameof(QuotationStatus.PendingApproval)).Count, pipeline);
    }

    private async Task<DashboardOrdersDto> OrdersAsync(EffectivePermissions me, bool seesInvoices, CancellationToken cancellationToken)
    {
        var late = await orders.ListAsync(JustCount, new SalesOrderListFilter(SalesOrderListFilters.All, null, null, SalesOrderListFilters.Late), cancellationToken).ConfigureAwait(false);
        var week = await orders.ListAsync(JustCount, new SalesOrderListFilter(SalesOrderListFilters.All, null, null, SalesOrderListFilters.Week), cancellationToken).ConfigureAwait(false);
        var scoped = db.SalesOrders.AsNoTracking().WithinScope(me, Permissions.Orders);
        var counts = await scoped.Where(o => Going.Contains(o.Status)).GroupBy(o => o.Status).Select(g => new { Status = g.Key, Count = g.Count() })
            .ToDictionaryAsync(g => g.Status, g => g.Count, cancellationToken).ConfigureAwait(false);
        var names = await StatusNamesAsync(StatusRecord.SalesOrder, cancellationToken).ConfigureAwait(false);
        var byStatus = Going.Select(s => new DashboardSliceDto(s.ToString(), names[s.ToString()], counts.GetValueOrDefault(s), 0m)).ToList();

        int? notInvoiced = null;
        if (seesInvoices)
        {
            // Same rule as "Make invoice": a line still has quantity not on a raised invoice.
            var lines = await (
                    from l in db.SalesOrderLines.AsNoTracking()
                    join o in scoped on l.SalesOrderId equals o.Id
                    where o.Status == SalesOrderStatus.Ready || o.Status == SalesOrderStatus.Dispatched || o.Status == SalesOrderStatus.Installed
                    select new { l.Id, l.SalesOrderId, l.Quantity })
                .ToListAsync(cancellationToken).ConfigureAwait(false);
            var billed = await InvoiceBalances.BilledAsync(db, [.. lines.Select(l => l.Id)], null, cancellationToken).ConfigureAwait(false);
            notInvoiced = lines.Where(l => l.Quantity > billed.GetValueOrDefault(l.Id)).Select(l => l.SalesOrderId).Distinct().Count();
        }

        return new DashboardOrdersDto(counts.GetValueOrDefault(SalesOrderStatus.InProduction), late.Total, week.Total, byStatus, notInvoiced);
    }

    private async Task<DashboardProductionDto> ProductionAsync(CancellationToken cancellationToken)
    {
        var board = await jobCards.BoardAsync(cancellationToken).ConfigureAwait(false);
        var columns = board.Columns.Select(c => new DashboardSliceDto(c.Key, c.Name, board.Cards.Count(j => j.Column == c.Key), 0m)).ToList();
        return new DashboardProductionDto(board.Cards.Count, board.Cards.Count(j => j.Late), columns);
    }

    private async Task<DashboardSalesDto> SalesAsync(EffectivePermissions me, DateOnly monthStart, CancellationToken cancellationToken)
    {
        var from = monthStart.AddMonths(1 - DashboardRules.ChartMonths);
        var rows = await db.Invoices.AsNoTracking().WithinScope(me, Permissions.Invoices)
            .Where(i => Raised.Contains(i.Status) && i.InvoiceDate >= from)
            .Select(i => new { Date = i.InvoiceDate, i.Taxable })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        // Credit notes take sales back in the month they are issued (live walk-through, 1 Dec 2026); same scope as invoices.
        var credits = await db.CreditNotes.AsNoTracking().WithinScope(me, Permissions.Invoices)
            .Where(c => c.Status == CreditNoteStatus.Issued && c.NoteDate >= from)
            .Select(c => new { Date = c.NoteDate, Taxable = -c.Taxable })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        rows.AddRange(credits);
        var byMonth = Enumerable.Range(0, DashboardRules.ChartMonths).Select(n => from.AddMonths(n))
            .Select(m => new SalesMonthDto(m, rows.Where(r => r.Date.Year == m.Year && r.Date.Month == m.Month).Sum(r => r.Taxable)))
            .ToList();
        return new DashboardSalesDto(byMonth[^1].Value, byMonth[^2].Value, byMonth);
    }

    private async Task<DashboardOutstandingDto> OutstandingAsync(EffectivePermissions me, DateOnly today, CancellationToken cancellationToken)
    {
        var totals = (await outstanding.ListAsync(JustCount, new OutstandingFilter(null, false), cancellationToken).ConfigureAwait(false)).Totals;
        // Open invoices as on Outstanding (raised, balance above 0) whose due date has passed.
        var overdue = await db.Invoices.AsNoTracking().WithinScope(me, Permissions.Outstanding)
            .CountAsync(i => Raised.Contains(i.Status) && i.GrandTotal - i.AdvanceAdjusted - i.AmountPaid - i.Credited > 0 && i.DueDate < today, cancellationToken)
            .ConfigureAwait(false);
        return new DashboardOutstandingDto(totals.Total, totals.Total - totals.NotDue, overdue);
    }

    private async Task<DashboardPayablesDto> PayablesAsync(EffectivePermissions me, DateOnly today, CancellationToken cancellationToken)
    {
        var totals = (await payables.ListAsync(JustCount, new PayablesFilter(false), cancellationToken).ConfigureAwait(false)).Totals;
        var end = today.AddDays(6);
        // Open bills as on Payables (open or part paid, balance above 0) due today to 6 days ahead.
        var week = await db.SupplierBills.AsNoTracking().WithinScope(me, Permissions.Payables)
            .Where(b => (b.Status == SupplierBillStatus.Open || b.Status == SupplierBillStatus.PartPaid) && b.GrandTotal - b.AmountPaid > 0
                && b.DueDate >= today && b.DueDate <= end)
            .Select(b => b.GrandTotal - b.AmountPaid)
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        return new DashboardPayablesDto(totals.Total, totals.Total - totals.NotDue, week.Sum(), week.Count);
    }

    /// <summary>Status key → the name shown (Settings → Workflow renames; blank = standard name).</summary>
    private async Task<Dictionary<string, string>> StatusNamesAsync(StatusRecord record, CancellationToken cancellationToken)
    {
        var labels = await db.StatusLabels.AsNoTracking().Where(l => l.Record == record)
            .ToDictionaryAsync(l => l.StatusKey, l => l.DisplayName, cancellationToken).ConfigureAwait(false);
        return Statuses.Of(record).ToDictionary(s => s.Key, s => labels.GetValueOrDefault(s.Key, s.DefaultName));
    }
}
