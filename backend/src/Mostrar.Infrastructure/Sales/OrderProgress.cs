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
/// The one place an order follows its job cards, challans, installation and money (spec §6, tasks 2.4, 5.1 and F.46):
/// Confirmed → In production → Ready → Dispatched → Installed → Closed, several steps at once when needed, and back.
/// Call it after changing a job card, installation or invoice of the order, or resuming it, and before saving: it reads the
/// tracked rows, so changes not yet saved count. Hold the customer's <see cref="MoneyLock"/>, or two saves miss each other.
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
        var from = order.Status;

        // Tracking queries: rows already loaded and changed in this request come back with their new values, a removed one too.
        var jobs = (await db.JobCards.Where(j => j.SalesOrderId == orderId).ToListAsync(cancellationToken).ConfigureAwait(false))
            .Where(j => db.Entry(j).State != EntityState.Deleted).ToList();
        if (jobs.Count > 0)
        {
            order.FollowJobs(jobs.Any(j => j.Status != JobCardStatus.Open), jobs.All(j => j.Status is JobCardStatus.Packed or JobCardStatus.Done));
        }

        if (Follows.Contains(order.Status))
        {
            await FollowDeliveryAsync(db, order, jobs, cancellationToken).ConfigureAwait(false);
        }

        if (order.Status != from)
        {
            var names = await StatusNames.OfAsync(db, StatusRecord.SalesOrder, cancellationToken).ConfigureAwait(false);
            var reason = order.Status == SalesOrderStatus.Closed ? "fully invoiced and paid"
                : from == SalesOrderStatus.Closed ? "no longer fully invoiced and paid"
                : order.Status == SalesOrderStatus.Ready ? "all job cards packed"
                : why;
            activity.Add(SalesOrder.RecordKey, orderId, ActivityKind.StatusChange, $"{names[from.ToString()]} → {names[order.Status.ToString()]} ({reason})");
        }
    }

    private static async Task FollowDeliveryAsync(AppDbContext db, SalesOrder order, List<JobCard> jobs, CancellationToken cancellationToken)
    {
        var orderId = order.Id;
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
        order.FollowDelivery(allDispatched, installed, settled);
    }
}

/// <summary>What a customer still owes on an order, whichever screen the money came in by.</summary>
internal static class OrderMoney
{
    /// <summary>
    /// Money that came in for the order: its own receipts, and other receipts set against its invoices ("Receive payment" on the
    /// invoice, "Use credit" of money paid earlier). A credit note is not money received (task F.46).
    /// </summary>
    public static async Task<decimal> ReceivedAsync(AppDbContext db, long orderId, CancellationToken cancellationToken)
    {
        var own = await db.Receipts.Where(r => r.SalesOrderId == orderId && r.Status == ReceiptStatus.Received)
            .SumAsync(r => (decimal?)r.Amount, cancellationToken).ConfigureAwait(false) ?? 0m;
        var elsewhere = await db.InvoicePayments
            .Where(p => p.ReceiptId != null && LiveInvoices(db, orderId).Any(i => i.Id == p.InvoiceId) && !db.Receipts.Any(r => r.Id == p.ReceiptId && r.SalesOrderId == orderId))
            .SumAsync(p => (decimal?)p.Amount, cancellationToken).ConfigureAwait(false) ?? 0m;
        return own + elsewhere;
    }

    /// <summary>The order total less the money received, credit notes, and their credit used on its invoices. Never below zero.</summary>
    public static async Task<decimal> LeftToReceiveAsync(AppDbContext db, SalesOrder order, CancellationToken cancellationToken)
    {
        var received = await ReceivedAsync(db, order.Id, cancellationToken).ConfigureAwait(false);
        var invoices = LiveInvoices(db, order.Id);
        var credited = await invoices.SumAsync(i => (decimal?)i.Credited, cancellationToken).ConfigureAwait(false) ?? 0m;
        var creditUsed = await db.InvoicePayments.Where(p => p.ReceiptId == null && invoices.Any(i => i.Id == p.InvoiceId))
            .SumAsync(p => (decimal?)p.Amount, cancellationToken).ConfigureAwait(false) ?? 0m;
        return Math.Max(order.GrandTotal - received - credited - creditUsed, 0m);
    }

    private static IQueryable<Invoice> LiveInvoices(AppDbContext db, long orderId) =>
        db.Invoices.Where(i => i.SalesOrderId == orderId && i.Status != InvoiceStatus.Draft && i.Status != InvoiceStatus.Cancelled);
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
