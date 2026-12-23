using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Records;
using Mostrar.Domain.Dispatch;
using Mostrar.Domain.Production;
using Mostrar.Domain.Records;
using Mostrar.Domain.Sales;
using Mostrar.Domain.Workflow;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Infrastructure.Sales;

/// <summary>
/// Lets an order follow its challans, installation and money (spec §6, task 5.1): Ready → Dispatched → Installed → Closed and
/// back from Closed. Call it after changing a job card, installation or invoice of the order and before saving: it reads the
/// tracked rows, so changes not yet saved count.
/// </summary>
internal static class OrderProgress
{
    private static readonly SalesOrderStatus[] Follows =
        [SalesOrderStatus.Ready, SalesOrderStatus.Dispatched, SalesOrderStatus.Installed, SalesOrderStatus.Closed];

    public static async Task FollowAsync(AppDbContext db, IActivityRecorder activity, IEnumerable<long> orderIds, string why, CancellationToken cancellationToken)
    {
        foreach (var orderId in orderIds.Distinct())
        {
            await FollowAsync(db, activity, orderId, why, cancellationToken).ConfigureAwait(false);
        }
    }

    public static async Task FollowAsync(AppDbContext db, IActivityRecorder activity, long orderId, string why, CancellationToken cancellationToken)
    {
        var order = await db.SalesOrders.FirstAsync(o => o.Id == orderId, cancellationToken).ConfigureAwait(false);
        if (!Follows.Contains(order.Status))
        {
            return;
        }

        // Tracking queries: rows already loaded and changed in this request come back with their new values.
        var jobs = await db.JobCards.Where(j => j.SalesOrderId == orderId).ToListAsync(cancellationToken).ConfigureAwait(false);
        var installations = await db.Installations.Where(i => i.SalesOrderId == orderId).ToListAsync(cancellationToken).ConfigureAwait(false);
        var invoices = (await db.Invoices.Where(i => i.SalesOrderId == orderId).ToListAsync(cancellationToken).ConfigureAwait(false)).Where(i => i.IsLive).ToList();
        var liveIds = invoices.Select(i => i.Id).ToList();
        var billed = await db.InvoiceLines.AsNoTracking().Where(l => liveIds.Contains(l.InvoiceId)).GroupBy(l => l.SalesOrderLineId)
            .Select(g => new { g.Key, Quantity = g.Sum(l => l.Quantity) }).ToDictionaryAsync(g => g.Key, g => g.Quantity, cancellationToken).ConfigureAwait(false);
        var lines = await db.SalesOrderLines.AsNoTracking().Where(l => l.SalesOrderId == orderId).Select(l => new { l.Id, l.Quantity })
            .ToListAsync(cancellationToken).ConfigureAwait(false);

        var allDispatched = jobs.Count > 0 && jobs.All(j => j.Status == JobCardStatus.Done);
        var installed = installations.Any(i => i.Status == InstallationStatus.Done);
        var settled = invoices.Count > 0 && invoices.All(i => i.Status == InvoiceStatus.Paid) && lines.All(l => billed.GetValueOrDefault(l.Id) >= l.Quantity);
        var from = order.Status;
        if (order.FollowDelivery(allDispatched, installed, settled))
        {
            var names = await StatusNames.OfAsync(db, StatusRecord.SalesOrder, cancellationToken).ConfigureAwait(false);
            var reason = order.Status == SalesOrderStatus.Closed ? "fully invoiced and paid"
                : from == SalesOrderStatus.Closed ? "no longer fully invoiced and paid"
                : why;
            activity.Add(SalesOrder.RecordKey, orderId, ActivityKind.StatusChange, $"{names[from.ToString()]} → {names[order.Status.ToString()]} ({reason})");
        }
    }
}

/// <summary>What a customer still owes on an order, whichever screen the money came in by.</summary>
internal static class OrderMoney
{
    /// <summary>
    /// The order total less its own receipts, payments and credit set against its invoices from elsewhere ("Receive payment"
    /// on the invoice, "Use credit"), and credit notes. Never below zero.
    /// </summary>
    public static async Task<decimal> LeftToReceiveAsync(AppDbContext db, SalesOrder order, CancellationToken cancellationToken)
    {
        var own = await db.Receipts.Where(r => r.SalesOrderId == order.Id && r.Status == ReceiptStatus.Received)
            .SumAsync(r => (decimal?)r.Amount, cancellationToken).ConfigureAwait(false) ?? 0m;
        var invoices = db.Invoices.Where(i => i.SalesOrderId == order.Id && i.Status != InvoiceStatus.Draft && i.Status != InvoiceStatus.Cancelled);
        var credited = await invoices.SumAsync(i => (decimal?)i.Credited, cancellationToken).ConfigureAwait(false) ?? 0m;
        var elsewhere = await db.InvoicePayments
            .Where(p => invoices.Any(i => i.Id == p.InvoiceId) && !db.Receipts.Any(r => r.Id == p.ReceiptId && r.SalesOrderId == order.Id))
            .SumAsync(p => (decimal?)p.Amount, cancellationToken).ConfigureAwait(false) ?? 0m;
        return Math.Max(order.GrandTotal - own - credited - elsewhere, 0m);
    }
}

/// <summary>Status key → the name shown (Settings → Workflow renames; no row = the standard name).</summary>
internal static class StatusNames
{
    public static async Task<Dictionary<string, string>> OfAsync(AppDbContext db, StatusRecord record, CancellationToken cancellationToken)
    {
        var labels = await db.StatusLabels.AsNoTracking().Where(l => l.Record == record)
            .ToDictionaryAsync(l => l.StatusKey, l => l.DisplayName, cancellationToken).ConfigureAwait(false);
        return Statuses.Of(record).ToDictionary(s => s.Key, s => labels.GetValueOrDefault(s.Key, s.DefaultName));
    }
}
