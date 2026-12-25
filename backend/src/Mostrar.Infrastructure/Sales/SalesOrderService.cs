using System.Globalization;
using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Authorization;
using Mostrar.Application.Crm;
using Mostrar.Application.Errors;
using Mostrar.Application.Exporting;
using Mostrar.Application.Numbering;
using Mostrar.Application.Paging;
using Mostrar.Application.Records;
using Mostrar.Application.Sales;
using Mostrar.Application.Search;
using Mostrar.Domain.Common;
using Mostrar.Domain.Crm;
using Mostrar.Domain.Dispatch;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Masters;
using Mostrar.Domain.Numbering;
using Mostrar.Domain.Production;
using Mostrar.Domain.Records;
using Mostrar.Domain.Sales;
using Mostrar.Domain.Tax;
using Mostrar.Domain.Workflow;
using Mostrar.Infrastructure.Identity;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;

namespace Mostrar.Infrastructure.Sales;

/// <summary>
/// Sales orders (task 2.2, spec §6). Rules decided 28 Nov 2026: see <see cref="SalesOrder"/>. An order is made from an
/// quotation in one transaction (number, copied lines, quotation → Converted; since task G.3 also its sent and approved steps).
/// </summary>
internal sealed partial class SalesOrderService(
    AppDbContext db,
    QuotationService quotations,
    ICurrentPermissions permissions,
    INumberingService numbering,
    IActivityRecorder activity,
    IClock clock,
    ITextSearch search,
    IExcelExporter exporter) : ISalesOrderService
{
    private static readonly Dictionary<string, Expression<Func<SalesOrder, object?>>> Sortable = new(StringComparer.OrdinalIgnoreCase)
    {
        ["number"] = o => o.Id, // numbers are given in order; text would sort "SO/0010" before "SO/9"
        ["orderDate"] = o => o.OrderDate,
        ["promisedDate"] = o => o.PromisedDate,
        ["grandTotal"] = o => o.GrandTotal,
        ["status"] = o => o.Status,
    };

    private const string DefaultSort = "-number";

    /// <summary>The order's next steps and the right each one needs (same keys as the front end's orderActions.ts, task G.1).</summary>
    private static readonly Dictionary<string, (string Screen, PermissionActions Action)> Steps = new(StringComparer.Ordinal)
    {
        ["resume"] = (Permissions.Orders, PermissionActions.Edit),
        ["receive"] = (Permissions.Receipts, PermissionActions.Create),
        ["jobCard"] = (Permissions.JobCards, PermissionActions.Create),
        ["job"] = (Permissions.ProductionBoard, PermissionActions.Edit),
        ["challan"] = (Permissions.Dispatch, PermissionActions.Create),
        ["openChallan"] = (Permissions.Dispatch, PermissionActions.Edit),
        ["invoice"] = (Permissions.Invoices, PermissionActions.Create),
        ["planVisit"] = (Permissions.Dispatch, PermissionActions.Create),
        ["openVisit"] = (Permissions.Dispatch, PermissionActions.Edit),
        ["refund"] = (Permissions.Receipts, PermissionActions.Create),
    };

    private sealed record Row(
        long Id, string Number, DateOnly OrderDate, DateOnly PromisedDate, string CustomerName, string? AssignedTo, string QuotationNumber,
        decimal GrandTotal, decimal AdvanceRequired, SalesOrderStatus Status)
    {
        public SalesOrderListItemDto ToDto(DateOnly today) => new(Id, Number, OrderDate, PromisedDate, CustomerName, AssignedTo, QuotationNumber,
            GrandTotal, AdvanceRequired, IsLate(Status, PromisedDate, today), Status.ToString());
    }

    public async Task<PagedResult<SalesOrderListItemDto>> ListAsync(PageRequest request, SalesOrderListFilter filter, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var today = Today();
        var page = await (await RowsAsync(me, request, filter, cancellationToken).ConfigureAwait(false)).ToPagedResultAsync(request, cancellationToken).ConfigureAwait(false);
        return new PagedResult<SalesOrderListItemDto>([.. page.Items.Select(r => r.ToDto(today))], page.Total, page.Page, page.PageSize);
    }

    public async Task<ExportFile> ExportAsync(PageRequest request, SalesOrderListFilter filter, string? columns, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var names = await StatusNamesAsync(cancellationToken).ConfigureAwait(false);
        var picked = ExportRules.Pick(SalesOrderExport.Columns(key => names.GetValueOrDefault(key, key)), columns);
        var today = Today();
        var rows = await (await RowsAsync(me, request, filter, cancellationToken).ConfigureAwait(false)).ToExportRowsAsync(cancellationToken).ConfigureAwait(false);
        return exporter.Build("Orders", picked, [.. rows.Select(r => r.ToDto(today))]);
    }

    public async Task<(int Count, decimal Due)> WaitingAdvanceAsync(CancellationToken cancellationToken)
    {
        var due = await AdvanceDueAsync(await permissions.GetAsync(cancellationToken).ConfigureAwait(false), cancellationToken).ConfigureAwait(false);
        return (due.Count, due.Values.Sum());
    }

    /// <summary>Confirmed orders still waiting for (part of) their advance, by the rule that stops production (JobCardService), with what is still due.</summary>
    private async Task<Dictionary<long, decimal>> AdvanceDueAsync(EffectivePermissions me, CancellationToken cancellationToken)
    {
        var confirmed = Visible(me).AsNoTracking().Where(o => o.Status == SalesOrderStatus.Confirmed && o.AdvanceRequired > 0m);
        var required = await confirmed.Select(o => new { o.Id, o.AdvanceRequired }).ToListAsync(cancellationToken).ConfigureAwait(false);
        var received = await OrderMoney.ReceivedAsync(db, confirmed.Select(o => o.Id), cancellationToken).ConfigureAwait(false);
        return required.Select(o => (o.Id, Due: o.AdvanceRequired - received.GetValueOrDefault(o.Id))).Where(o => o.Due > 0m).ToDictionary(o => o.Id, o => o.Due);
    }

    /// <summary>In production with part of it sent, and not all of that billed.</summary>
    private async Task<List<long>> PartSentToBillAsync(EffectivePermissions me, CancellationToken cancellationToken)
    {
        var partSent = Visible(me).Where(o => o.Status == SalesOrderStatus.InProduction
            && db.JobCards.Any(j => j.SalesOrderId == o.Id && j.Status == JobCardStatus.Done)).Select(o => o.Id);
        var lines = (await OrderGoods.SentAsync(db, partSent, cancellationToken).ConfigureAwait(false)).Where(l => !l.IsCharge).ToList();
        var billed = await InvoiceBalances.BilledAsync(db, [.. lines.Select(l => l.LineId)], null, cancellationToken).ConfigureAwait(false);
        return [.. lines.Where(l => (l.Sent ?? l.Ordered) > billed.GetValueOrDefault(l.LineId)).Select(l => l.OrderId).Distinct()];
    }

    private async Task<IQueryable<Row>> RowsAsync(EffectivePermissions me, PageRequest request, SalesOrderListFilter filter, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        ArgumentNullException.ThrowIfNull(filter);
        var query = Visible(me).AsNoTracking();
        var customers = db.Customers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        var quotations = db.Quotations.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);

        var billed = InvoiceBalances.Rows(db);
        if (string.Equals(filter.Status, SalesOrderListFilters.ToBill, StringComparison.OrdinalIgnoreCase))
        {
            // Same rule as "Make invoice" (InvoiceBalances.BilledAsync): a line still has quantity not on a raised invoice.
            var partSent = await PartSentToBillAsync(me, cancellationToken).ConfigureAwait(false);
            query = query.Where(o => partSent.Contains(o.Id) || (o.Status == SalesOrderStatus.Ready || o.Status == SalesOrderStatus.Dispatched || o.Status == SalesOrderStatus.Installed)
                && db.SalesOrderLines.Any(l => l.SalesOrderId == o.Id && l.Quantity > (billed.Where(b => b.OrderLineId == l.Id).Sum(b => (decimal?)b.Quantity) ?? 0m)));
        }
        else if (string.Equals(filter.Status, SalesOrderListFilters.WaitingAdvance, StringComparison.OrdinalIgnoreCase))
        {
            var waiting = (await AdvanceDueAsync(me, cancellationToken).ConfigureAwait(false)).Keys.ToList();
            query = query.Where(o => waiting.Contains(o.Id));
        }
        else if (!string.IsNullOrWhiteSpace(filter.Status) && !string.Equals(filter.Status, SalesOrderListFilters.All, StringComparison.OrdinalIgnoreCase))
        {
            var wanted = Enum.TryParse<SalesOrderStatus>(filter.Status, ignoreCase: true, out var s) && Enum.IsDefined(s)
                ? s
                : throw new InputValidationException("status", "Choose a status.");
            query = query.Where(o => o.Status == wanted);
        }

        if (filter.AssignedToId is { } assignedToId)
        {
            query = query.Where(o => o.AssignedToId == assignedToId);
        }

        if (filter.CustomerId is { } customerId)
        {
            query = query.Where(o => o.CustomerId == customerId);
        }

        var today = Today();
        if (string.Equals(filter.Due, SalesOrderListFilters.Late, StringComparison.OrdinalIgnoreCase))
        {
            query = query.Where(o => o.PromisedDate < today && NotFinished.Contains(o.Status));
        }
        else if (string.Equals(filter.Due, SalesOrderListFilters.Week, StringComparison.OrdinalIgnoreCase))
        {
            var end = today.AddDays(6);
            query = query.Where(o => o.PromisedDate >= today && o.PromisedDate <= end && NotFinished.Contains(o.Status));
        }
        else if (!string.IsNullOrWhiteSpace(filter.Due))
        {
            throw new InputValidationException("due", "Choose week or late.");
        }

        query = search.Apply(query, request.Search, o => o.Number,
                o => customers.Where(c => c.Id == o.CustomerId).Select(c => c.BusinessName).FirstOrDefault(),
                o => quotations.Where(q => q.Id == o.QuotationId).Select(q => q.Number).FirstOrDefault())
            .ApplySort(request.Sort, Sortable, DefaultSort);

        var users = db.Users.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        return query.Select(o => new Row(
            o.Id,
            o.Number,
            o.OrderDate,
            o.PromisedDate,
            customers.Where(c => c.Id == o.CustomerId).Select(c => c.BusinessName).FirstOrDefault() ?? string.Empty,
            users.Where(u => u.Id == o.AssignedToId).Select(u => u.FullName).FirstOrDefault(),
            quotations.Where(q => q.Id == o.QuotationId).Select(q => q.Number).FirstOrDefault() ?? string.Empty,
            o.GrandTotal,
            o.AdvanceRequired,
            o.Status));
    }

    /// <summary>Statuses where the goods are still to go out (a promised date in the past counts as late).</summary>
    private static readonly SalesOrderStatus[] NotFinished =
        [SalesOrderStatus.Confirmed, SalesOrderStatus.InProduction, SalesOrderStatus.Ready, SalesOrderStatus.OnHold];

    private static bool IsLate(SalesOrderStatus status, DateOnly promised, DateOnly today) => promised < today && NotFinished.Contains(status);

    public async Task<SalesOrderOptionsDto> OptionsAsync(CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var people = CanAssign(me)
            ? await db.Users.AsNoTracking()
                .Where(u => u.CompanyId == db.CurrentCompanyId && !u.IsSuperAdmin && u.IsActive)
                .OrderBy(u => u.FullName)
                .Select(u => new OptionDto(u.Id, u.FullName))
                .ToListAsync(cancellationToken).ConfigureAwait(false)
            : [];
        var names = await StatusNamesAsync(cancellationToken).ConfigureAwait(false);
        var statuses = Enum.GetValues<SalesOrderStatus>()
            .Select(s => new StatusOptionDto(s.ToString(), names.GetValueOrDefault(s.ToString(), s.ToString()), s is not (SalesOrderStatus.Closed or SalesOrderStatus.Cancelled), false))
            .ToList();
        return new SalesOrderOptionsDto(people, statuses, CanAssign(me), await StepDoers.NamesAsync(db, me, Steps, cancellationToken).ConfigureAwait(false));
    }

    public async Task<SalesOrderDto> GetAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var order = await Visible(me).AsNoTracking().SingleOrDefaultAsync(o => o.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That order was not found.");
        return await ToDtoAsync(me, order, cancellationToken).ConfigureAwait(false);
    }

    public async Task<SalesOrderDto> ConvertAsync(long quotationId, ConvertToOrderRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        // The quotation is read after the lock: of two people at once, the second finds the first one's order (task G.3).
        await using var tx = await MoneyLock.BeginAsync(db, db.Quotations.Where(q => q.Id == quotationId)
            .Select(q => q.CustomerId ?? db.Leads.Where(l => l.Id == q.LeadId).Select(l => l.CustomerId).FirstOrDefault() ?? 0L), cancellationToken).ConfigureAwait(false);
        var quotation = await db.Quotations.WithinScope(me, Permissions.Quotations).SingleOrDefaultAsync(q => q.Id == quotationId, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That quotation was not found.");
        if (quotation.Status == QuotationStatus.Converted)
        {
            var made = await db.SalesOrders.Where(o => o.QuotationId == quotationId && o.Status != SalesOrderStatus.Cancelled).Select(o => (long?)o.Id)
                .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
                ?? throw new BusinessRuleException("The order made from this quotation was cancelled. Use Revise to make a new version.");
            return await GetAsync(made, cancellationToken).ConfigureAwait(false);
        }

        Concurrency.Expect(db, quotation, request.Version);
        var customerId = quotation.CustomerId
            ?? await db.Leads.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).Where(l => l.Id == quotation.LeadId).Select(l => l.CustomerId).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
            ?? throw new BusinessRuleException("Turn the lead into a customer first, then convert its quotation to an order.");
        if (quotation.Status != QuotationStatus.Approved)
        {
            await quotations.CustomerSaidYesAsync(me, quotation, cancellationToken).ConfigureAwait(false);
        }

        var advancePercent = await db.WorkflowSettings.AsNoTracking().Select(w => (decimal?)w.AdvancePercent).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false) ?? 0m;
        var lines = await db.QuotationLines.AsNoTracking().Where(l => l.QuotationId == quotation.Id).OrderBy(l => l.SortOrder).ToListAsync(cancellationToken).ConfigureAwait(false);
        var free = lines.Where(l => !l.IsCharge && l.Rate == 0m).Select(l => l.Description).Distinct().ToList();
        if (free.Count > 0 && !request.GiveFree)
        {
            throw new InputValidationException("giveFree", $"No price on: {string.Join(", ", free)}. Tick Give these free, or add the price to the quotation first.");
        }

        var names = await StatusNamesAsync(cancellationToken).ConfigureAwait(false);
        var quotationNames = await QuotationStatusNamesAsync(cancellationToken).ConfigureAwait(false);
        var order = DomainRules.Apply(() => new SalesOrder(quotation, customerId, Today(), request.PromisedDate, request.InstallationRequired, request.Notes, advancePercent));

        db.SalesOrders.Add(order);
        order.SetNumber(await numbering.NextAsync(DocumentType.SalesOrder, quotation.BranchId, cancellationToken).ConfigureAwait(false));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        db.SalesOrderLines.AddRange(lines.Select(l => new SalesOrderLine(order.Id, l)));
        var from = quotation.Status;
        DomainRules.Apply(quotation.MarkConverted);
        activity.Add(Quotation.RecordKey, quotation.Id, ActivityKind.StatusChange, $"{quotationNames[from.ToString()]} → {quotationNames[quotation.Status.ToString()]} (order {order.Number} made)");
        activity.Add(SalesOrder.RecordKey, order.Id, ActivityKind.Note, $"Made from quotation {quotation.Number} v{quotation.VersionNumber}. Status: {names[order.Status.ToString()]}.");
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);

        return await GetAsync(order.Id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<SalesOrderDto> UpdateAsync(long id, SaveSalesOrderRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        // The tick decides which status is the order's last one, so it takes turns with payments, dispatch and installations (task G.1).
        await using var tx = await MoneyLock.BeginAsync(db, db.SalesOrders.Where(o => o.Id == id).Select(o => o.CustomerId), cancellationToken).ConfigureAwait(false);
        var order = await FindAsync(me, id, request.Version, cancellationToken).ConfigureAwait(false);
        var assignedToId = CanAssign(me) ? request.AssignedToId ?? order.AssignedToId!.Value : order.AssignedToId!.Value;
        if (assignedToId != order.AssignedToId)
        {
            await PartyChecks.CheckPersonAsync(db, assignedToId, null, cancellationToken).ConfigureAwait(false);
        }

        if (order.InstallationRequired && !request.InstallationRequired
            && await db.Installations.AnyAsync(i => i.SalesOrderId == id, cancellationToken).ConfigureAwait(false))
        {
            throw new BusinessRuleException("This order already has an installation, so Installation required stays ticked. If it is only planned and not needed, delete it first.");
        }

        DomainRules.Apply(() => order.Update(request.PromisedDate, request.InstallationRequired, assignedToId, request.Notes));
        await OrderProgress.FollowAsync(db, activity, id, request.InstallationRequired ? "installation required" : "no installation", cancellationToken).ConfigureAwait(false);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public Task<SalesOrderDto> HoldAsync(long id, SalesOrderActionRequest request, CancellationToken cancellationToken) =>
        ChangeAloneAsync(id, request, o => o.Hold(), cancellationToken);

    public Task<SalesOrderDto> ResumeAsync(long id, SalesOrderActionRequest request, CancellationToken cancellationToken) =>
        ChangeAloneAsync(id, request, o => o.Resume(), cancellationToken);

    /// <summary>One save at a time for the customer, so a job card that moves or goes at the same moment is not missed (task F.46).</summary>
    private async Task<SalesOrderDto> ChangeAloneAsync(long id, SalesOrderActionRequest request, Action<SalesOrder> step, CancellationToken cancellationToken)
    {
        await using var tx = await MoneyLock.BeginAsync(db, db.SalesOrders.Where(o => o.Id == id).Select(o => o.CustomerId), cancellationToken).ConfigureAwait(false);
        var changed = await ChangeAsync(id, request, step, null, cancellationToken).ConfigureAwait(false);
        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        return changed;
    }

    public async Task<SalesOrderDto> CancelAsync(long id, SalesOrderActionRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var reason = string.IsNullOrWhiteSpace(request.Reason)
            ? throw new InputValidationException("reason", "Say why the order is cancelled.")
            : request.Reason.Trim();

        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        await using var tx = await MoneyLock.BeginAsync(db, db.SalesOrders.Where(o => o.Id == id).Select(o => o.CustomerId), cancellationToken).ConfigureAwait(false);
        var found = await FindAsync(me, id, request.Version, cancellationToken).ConfigureAwait(false);
        if (!found.IsOpen && found.CanCancel && !me.IsFullAccess)
        {
            throw new ForbiddenException("Only the Owner can cancel an order once production has started.");
        }

        // Also while the order is In production: part of its goods may be out (task F.47).
        var sent = await db.DeliveryChallans.Where(c => c.SalesOrderId == id && c.Status != ChallanStatus.Ready).Select(c => c.Number)
            .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        if (sent is not null)
        {
            throw new BusinessRuleException($"Goods of this order were already dispatched (challan {sent}), so it cannot be cancelled. If the customer drops the rest, the Owner can close it with what was sent.");
        }

        if (await db.Invoices.AnyAsync(i => i.SalesOrderId == id && (i.Status == InvoiceStatus.Raised || i.Status == InvoiceStatus.PartPaid || i.Status == InvoiceStatus.Paid), cancellationToken).ConfigureAwait(false))
        {
            throw new BusinessRuleException("This order has raised invoices. Cancel them first.");
        }

        // Task 2.1: money received on the order must be settled as a refund or as customer credit (a note until Billing).
        var receipts = await db.Receipts.Where(r => r.SalesOrderId == id && r.Status == ReceiptStatus.Received).ToListAsync(cancellationToken).ConfigureAwait(false);
        var detail = reason;

        // Money of a receipt that is customer credit in part already is all customer credit now: "to be refunded" is for whole receipts only.
        var spare = receipts.Where(r => r.Released > 0m).ToList();
        foreach (var receipt in spare.Where(r => r.Released < r.Amount))
        {
            var rest = receipt.Amount - receipt.Released;
            DomainRules.Apply(() => receipt.Release(rest));
            detail += $"; ₹{CustomerCredit.Money(rest)} of receipt {receipt.Number} is customer credit";
        }

        receipts = [.. receipts.Except(spare)];
        if (receipts.Count > 0)
        {
            var total = receipts.Sum(r => r.Amount);
            var outcome = Enum.TryParse<ReceiptOutcome>(request.ReceiptsOutcome, ignoreCase: true, out var o) && Enum.IsDefined(o)
                ? o
                : throw new InputValidationException("receiptsOutcome", $"Choose what happens to the ₹{total.ToString("N2", CultureInfo.InvariantCulture)} received: refund or customer credit.");
            foreach (var receipt in receipts)
            {
                receipt.SetOrderCancelled(outcome);
            }

            detail += $"; ₹{total.ToString("N2", CultureInfo.InvariantCulture)} received: {(outcome == ReceiptOutcome.Refund ? "to be refunded" : "kept as customer credit")}";
        }

        // Task H.3: credit set on the order goes back to the customer; no invoice holds any of it (checked above).
        var credit = await OrderCredits.GiveBackAsync(db, id, null, ownReceiptsToo: false, cancellationToken).ConfigureAwait(false);
        if (credit > 0)
        {
            detail += $"; ₹{CustomerCredit.Money(credit)} of customer credit is free again";
        }

        var cancelled = await ChangeAsync(id, request, order => order.Cancel(reason), detail, cancellationToken).ConfigureAwait(false);
        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        return cancelled;
    }

    /// <summary>The one place a status changes here: applies the domain step and adds the Activity line ("Confirmed → On hold").</summary>
    private async Task<SalesOrderDto> ChangeAsync(long id, SalesOrderActionRequest request, Action<SalesOrder> step, string? detail, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var order = await FindAsync(me, id, request.Version, cancellationToken).ConfigureAwait(false);
        var names = await StatusNamesAsync(cancellationToken).ConfigureAwait(false);
        var from = order.Status;
        DomainRules.Apply(() => step(order));
        activity.Add(SalesOrder.RecordKey, order.Id, ActivityKind.StatusChange,
            $"{names[from.ToString()]} → {names[order.Status.ToString()]}" + (detail is null ? string.Empty : $" ({detail})"));
        await OrderProgress.FollowAsync(db, activity, order.Id, "order resumed", cancellationToken).ConfigureAwait(false); // its jobs may have changed while on hold
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    private async Task<SalesOrder> FindAsync(EffectivePermissions me, long id, int? version, CancellationToken cancellationToken)
    {
        var order = await Visible(me).SingleOrDefaultAsync(o => o.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That order was not found.");
        Concurrency.Expect(db, order, version);
        return order;
    }

    private IQueryable<SalesOrder> Visible(EffectivePermissions me) => db.SalesOrders.WithinScope(me, Permissions.Orders);

    private static bool CanAssign(EffectivePermissions me) => me.ScopeFor(Permissions.Orders) != DataScope.Own;

    private DateOnly Today() => IndiaTime.DateOf(clock.UtcNow);

    private async Task<Dictionary<string, string>> StatusNamesAsync(CancellationToken cancellationToken) =>
        await StatusNamesAsync(StatusRecord.SalesOrder, cancellationToken).ConfigureAwait(false);

    private async Task<Dictionary<string, string>> QuotationStatusNamesAsync(CancellationToken cancellationToken) =>
        await StatusNamesAsync(StatusRecord.Quotation, cancellationToken).ConfigureAwait(false);

    /// <summary>Status key → the name shown (Settings → Workflow renames; blank = standard name).</summary>
    private async Task<Dictionary<string, string>> StatusNamesAsync(StatusRecord record, CancellationToken cancellationToken)
    {
        var labels = await db.StatusLabels.AsNoTracking().Where(l => l.Record == record)
            .ToDictionaryAsync(l => l.StatusKey, l => l.DisplayName, cancellationToken).ConfigureAwait(false);
        return Statuses.Of(record).ToDictionary(s => s.Key, s => labels.GetValueOrDefault(s.Key, s.DefaultName));
    }

    private async Task<SalesOrderDto> ToDtoAsync(EffectivePermissions me, SalesOrder o, CancellationToken cancellationToken)
    {
        var stored = await db.SalesOrderLines.AsNoTracking().Where(l => l.SalesOrderId == o.Id).OrderBy(l => l.SortOrder)
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var variantIds = stored.Select(l => l.ProductVariantId).OfType<long>().Distinct().ToList();
        var variants = await (
                from v in db.ProductVariants.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking()
                join p in db.Products.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking() on v.ProductId equals p.Id
                where variantIds.Contains(v.Id)
                select new { v.Id, p.Code, v.Label, v.LengthMm, v.WidthMm, v.HeightMm })
            .ToDictionaryAsync(v => v.Id, cancellationToken).ConfigureAwait(false);
        var itemIds = stored.SelectMany(l => new[] { l.FinishId, l.ColourId, l.UnitId }).OfType<long>().Distinct().ToList();
        var items = await db.MasterItems.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(m => itemIds.Contains(m.Id))
            .ToDictionaryAsync(m => m.Id, m => m.Name, cancellationToken).ConfigureAwait(false);
        string? Item(long? id) => id is { } k ? items.GetValueOrDefault(k) : null;

        var lines = stored.Select(l =>
        {
            var v = l.ProductVariantId is { } id ? variants.GetValueOrDefault(id) : null;
            var gst = l.Cgst + l.Sgst + l.Igst;
            return new SalesOrderLineDto(l.Id, l.IsCharge, v?.Code, v?.Label, l.Description, Item(l.FinishId), Item(l.ColourId), Item(l.UnitId), l.HsnCode,
                l.Quantity, l.Rate, l.DiscountPercent, l.GstPercent, l.Taxable, gst, l.Taxable + gst, v?.LengthMm ?? l.LengthMm, v?.WidthMm ?? l.WidthMm, v?.HeightMm ?? l.HeightMm);
        }).ToList();

        var c = await db.Customers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(x => x.Id == o.CustomerId)
            .Select(x => new
            {
                x.Code,
                x.BusinessName,
                x.Gstin,
                Contact = db.CustomerContacts.Where(k => k.CustomerId == x.Id).OrderByDescending(k => k.IsPrimary).ThenBy(k => k.Id)
                    .Select(k => new { k.Name, k.Mobile }).FirstOrDefault(),
            })
            .FirstAsync(cancellationToken).ConfigureAwait(false);
        var showroom = o.ShowroomId is { } showroomId
            ? await db.CustomerShowrooms.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(s => s.Id == showroomId)
                .Select(s => s.Name).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
            : null;
        var quotation = await db.Quotations.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(q => q.Id == o.QuotationId)
            .Select(q => new { q.Number, q.VersionNumber, q.ShopDesignId }).FirstAsync(cancellationToken).ConfigureAwait(false);
        // On an order handed over, the accepted quotation and an older revision of its design stay the old salesperson's (task J.2).
        var openDesigns = db.ShopDesigns.WithinScope(me, Permissions.SiteDesigns).Select(d => d.Id);
        var shopDesign = await db.ShopDesigns.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(d => d.Id == quotation.ShopDesignId)
            .Select(d => new SalesOrderShopDesignDto(d.Id, d.Number, d.Revision, openDesigns.Contains(d.Id))).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        var design = await db.QuotationDesigns.AsNoTracking()
            .Where(d => d.QuotationNumber == quotation.Number && d.Status == DesignStatus.Approved)
            .Select(d => new SalesOrderDesignDto(d.Revision, d.ApprovedOn, d.ApprovedBy)).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        var people = await db.Users.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking()
            .Where(u => u.Id == o.AssignedToId || u.Id == o.CreatedById)
            .ToDictionaryAsync(u => u.Id, u => u.FullName, cancellationToken).ConfigureAwait(false);

        var canAct = me.Can(Permissions.Orders, PermissionActions.Edit);
        var progress = await ProgressAsync(o, stored, cancellationToken).ConfigureAwait(false);
        var leftToReceive = await OrderMoney.LeftToReceiveAsync(db, o, cancellationToken).ConfigureAwait(false);
        var credits = await OrderCredits.ListAsync(db, o.Id, cancellationToken).ConfigureAwait(false);
        var seesMoney = me.Can(Permissions.Receipts, PermissionActions.View);
        var available = seesMoney ? await CustomerCredit.TotalAsync(db, o.CustomerId, cancellationToken).ConfigureAwait(false) : 0m;
        var jobIds = await db.JobCards.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(j => j.SalesOrderId == o.Id)
            .Select(j => j.Id).ToListAsync(cancellationToken).ConfigureAwait(false);
        var materialCost = (await Inventory.StockCost.PerMaterialAsync(db, jobIds, cancellationToken).ConfigureAwait(false)).Values
            .Sum(m => Inventory.StockCost.Money(m.Quantity, m.Cost));
        return new SalesOrderDto(
            o.Id,
            o.Number,
            o.OrderDate,
            o.PromisedDate,
            IsLate(o.Status, o.PromisedDate, Today()),
            o.InstallationRequired,
            o.CustomerId,
            c.BusinessName,
            c.Code,
            c.Contact?.Name,
            c.Contact?.Mobile,
            c.Gstin,
            o.ShowroomId,
            showroom,
            o.QuotationId,
            quotation.Number,
            quotation.VersionNumber,
            o.PlaceOfSupply,
            o.SellerStateCode,
            o.AssignedToId!.Value,
            people.GetValueOrDefault(o.AssignedToId!.Value),
            o.Notes,
            o.Status.ToString(),
            o.CancelReason,
            [.. lines.Where(l => !l.IsCharge)],
            [.. lines.Where(l => l.IsCharge)],
            new SalesOrderTotalsDto(o.PlaceOfSupply != o.SellerStateCode, o.Gross, o.Discount, o.Taxable, o.Cgst, o.Sgst, o.Igst, o.RoundOff, o.GrandTotal,
                AmountInWords.Rupees(o.GrandTotal)),
            o.AdvanceRequired,
            await OrderMoney.ReceivedAsync(db, o.Id, cancellationToken).ConfigureAwait(false),
            design,
            o.CreatedAtUtc,
            o.CreatedById is { } by ? people.GetValueOrDefault(by) : null,
            canAct && o.CanEdit,
            canAct && o.Status is SalesOrderStatus.Confirmed or SalesOrderStatus.InProduction or SalesOrderStatus.Ready,
            canAct && o.Status == SalesOrderStatus.OnHold,
            canAct && (o.IsOpen || (me.IsFullAccess && o.CanCancel)),
            o.Version,
            materialCost,
            CanInvoice: me.Can(Permissions.Invoices, PermissionActions.Create) && o.Status is not (SalesOrderStatus.Cancelled or SalesOrderStatus.OnHold)
                && progress.LeftToBill,
            LeftToReceive: leftToReceive,
            // The receipts CancelAsync settles: whole ones, not those that became customer credit.
            OwnReceived: await db.Receipts.Where(r => r.SalesOrderId == o.Id && r.Status == ReceiptStatus.Received && r.Released == 0m)
                .SumAsync(r => (decimal?)r.Amount, cancellationToken).ConfigureAwait(false) ?? 0m,
            ShopDesign: shopDesign,
            CanOpenQuotation: me.Can(Permissions.Quotations, PermissionActions.View)
                && await db.Quotations.WithinScope(me, Permissions.Quotations).AnyAsync(q => q.Id == o.QuotationId, cancellationToken).ConfigureAwait(false),
            CanEditAll: canAct && o.IsOpen,
            Progress: progress,
            Credits: seesMoney ? [.. credits.Select(c => new SalesOrderCreditDto(c.ReceiptId is null ? "CreditNote" : "Receipt", c.ReceiptId ?? c.CreditNoteId!.Value,
                c.Number, c.Date, c.Amount, c.Amount - c.Unused))] : [],
            CreditAvailable: available,
            CanUseCredit: CanTakeMoney(o) && available > 0 && leftToReceive > 0 && me.Can(Permissions.Receipts, PermissionActions.Create),
            CanTakeOffCredit: credits.Any(c => c.Unused > 0) && me.Can(Permissions.Receipts, PermissionActions.Create),
            CanCloseShort: canAct && me.IsFullAccess && o.CanCloseShort && await PartSentAsync(o, stored, cancellationToken).ConfigureAwait(false),
            ShortCloseReason: o.ShortCloseReason);
    }

    private async Task<SalesOrderProgressDto> ProgressAsync(SalesOrder o, List<SalesOrderLine> lines, CancellationToken cancellationToken)
    {
        var jobs = await db.JobCards.AsNoTracking().Where(j => j.SalesOrderId == o.Id && j.Status != JobCardStatus.Cancelled).Select(j => new { j.Id, j.Status }).ToListAsync(cancellationToken).ConfigureAwait(false);
        var left = jobs.Where(j => j.Status is not (JobCardStatus.Packed or JobCardStatus.Done)).ToList();
        var challanId = await db.DeliveryChallans.Where(c => c.SalesOrderId == o.Id && c.Status == ChallanStatus.Ready).OrderBy(c => c.Id)
            .Select(c => (long?)c.Id).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        var visit = await db.Installations.AsNoTracking().Where(i => i.SalesOrderId == o.Id).Select(i => new { i.Id, i.Status })
            .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        var refundDue = o.Status != SalesOrderStatus.Cancelled ? 0m : await db.Receipts
            .Where(r => r.SalesOrderId == o.Id && r.Status == ReceiptStatus.Received && r.OrderCancelOutcome == ReceiptOutcome.Refund && r.RefundedOn == null)
            .SumAsync(r => r.Amount, cancellationToken).ConfigureAwait(false);
        return new SalesOrderProgressDto(jobs.Count, left.Count, left.Count == 1 ? left[0].Id : null, challanId, visit?.Id, visit?.Status == InstallationStatus.Done,
            await InvoiceBalances.LeftToBillAsync(db, lines, cancellationToken).ConfigureAwait(false), refundDue);
    }
}

/// <summary>Orders have Attachments and an Activity timeline (task 1.1 page kit).</summary>
internal sealed class SalesOrderRecordType(AppDbContext db, ICurrentPermissions permissions) : IRecordType
{
    public string Key => SalesOrder.RecordKey;

    public string ScreenKey => Permissions.Orders;

    public async Task<bool> IsVisibleAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        return await db.SalesOrders.WithinScope(me, Permissions.Orders).AnyAsync(o => o.Id == id, cancellationToken).ConfigureAwait(false);
    }
}

/// <summary>Top-bar search: orders by number, customer name or quotation number (only those the person may see).</summary>
internal sealed class SalesOrderSearchProvider(AppDbContext db, ICurrentPermissions permissions, ITextSearch search) : IGlobalSearchProvider
{
    public string Group => "Orders";

    public int Order => 45;

    public async Task<IReadOnlyList<SearchHitDto>> SearchAsync(string term, int take, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        if (!me.Can(Permissions.Orders, PermissionActions.View))
        {
            return [];
        }

        var customers = db.Customers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        var query = db.SalesOrders.AsNoTracking().WithinScope(me, Permissions.Orders);
        query = search.Apply(query, term, o => o.Number, o => customers.Where(c => c.Id == o.CustomerId).Select(c => c.BusinessName).FirstOrDefault());
        var rows = await query.OrderByDescending(o => o.Id).Take(take)
            .Select(o => new { o.Id, o.Number, Name = customers.Where(c => c.Id == o.CustomerId).Select(c => c.BusinessName).FirstOrDefault() })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        return [.. rows.Select(r => new SearchHitDto(r.Name ?? r.Number, r.Number, $"/orders/{r.Id}"))];
    }
}
