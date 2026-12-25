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
            .Where(j => db.Entry(j).State != EntityState.Deleted && j.Status != JobCardStatus.Cancelled).ToList(); // dropped goods (task H.3) hold nothing up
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
        // Goods credited to be billed again are not billed (task H.4); the note's own status may not be saved yet, its lines are.
        var freeing = (await db.CreditNotes.Where(n => n.BillAgain && liveIds.Contains(n.InvoiceId)).ToListAsync(cancellationToken).ConfigureAwait(false))
            .Where(n => n.Status == CreditNoteStatus.Issued).Select(n => n.Id).ToList();
        var freed = await (
                from c in db.CreditNoteLines.AsNoTracking()
                join l in db.InvoiceLines.AsNoTracking() on c.InvoiceLineId equals l.Id
                where freeing.Contains(c.CreditNoteId)
                group c.Quantity by l.SalesOrderLineId into g
                select new { g.Key, Quantity = g.Sum() })
            .ToDictionaryAsync(g => g.Key, g => g.Quantity, cancellationToken).ConfigureAwait(false);
        var lines = await db.SalesOrderLines.Where(l => l.SalesOrderId == orderId).ToListAsync(cancellationToken).ConfigureAwait(false);

        var allDispatched = jobs.Count > 0 && jobs.All(j => j.Status == JobCardStatus.Done);
        var installed = installations.Any(i => i.Status == InstallationStatus.Done);
        var settled = invoices.Count > 0 && invoices.All(i => i.Status == InvoiceStatus.Paid) && lines.All(l => billed.GetValueOrDefault(l.Id) - freed.GetValueOrDefault(l.Id) >= l.Quantity);
        order.FollowDelivery(allDispatched, installed, settled);
    }
}

/// <summary>What a customer still owes on an order, whichever screen the money came in by.</summary>
internal static class OrderMoney
{
    /// <summary>
    /// Money that came in for the order: its own receipts, and other receipts set against its invoices ("Receive payment" on the
    /// invoice, "Use credit" of money paid earlier), and customer credit set on the order as its advance (task H.3). A credit note is
    /// not money received (task F.46), so credit made by a credit note of this same order does not count again; from another order it does.
    /// </summary>
    public static async Task<decimal> ReceivedAsync(AppDbContext db, long orderId, CancellationToken cancellationToken)
    {
        var received = await ReceivedAsync(db, db.SalesOrders.Where(o => o.Id == orderId).Select(o => o.Id), cancellationToken).ConfigureAwait(false);
        return received.GetValueOrDefault(orderId);
    }

    /// <summary>The same for many orders at once, by order id; an order without money is not in it.</summary>
    public static async Task<Dictionary<long, decimal>> ReceivedAsync(AppDbContext db, IQueryable<long> orderIds, CancellationToken cancellationToken)
    {
        var own = await db.Receipts.Where(r => r.Status == ReceiptStatus.Received && r.SalesOrderId != null && orderIds.Contains(r.SalesOrderId.Value))
            .GroupBy(r => r.SalesOrderId!.Value).Select(g => new { OrderId = g.Key, Amount = g.Sum(r => r.Amount - r.Released) }).ToListAsync(cancellationToken).ConfigureAwait(false);
        var credit = await CreditOn(db, orderIds, ownNotes: false).GroupBy(c => c.SalesOrderId).Select(g => new { OrderId = g.Key, Amount = g.Sum(c => c.Amount) })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var elsewhere = await (
                from p in db.InvoicePayments
                join i in db.Invoices on p.InvoiceId equals i.Id
                where p.ReceiptId != null && i.Status != InvoiceStatus.Draft && i.Status != InvoiceStatus.Cancelled && orderIds.Contains(i.SalesOrderId)
                group p.Amount by i.SalesOrderId into g
                select new { OrderId = g.Key, Amount = g.Sum() })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        return own.Concat(credit).Concat(elsewhere).GroupBy(x => x.OrderId).ToDictionary(g => g.Key, g => g.Sum(x => x.Amount));
    }

    /// <summary>Customer credit set on the orders; <paramref name="ownNotes"/>: only that made by a credit note on an invoice of the same order, or only the rest.</summary>
    private static IQueryable<OrderCredit> CreditOn(AppDbContext db, IQueryable<long> orderIds, bool ownNotes) =>
        db.OrderCredits.AsNoTracking().Where(c => orderIds.Contains(c.SalesOrderId)
            && ownNotes == db.CreditNotes.Any(n => n.Id == c.CreditNoteId && db.Invoices.Any(i => i.Id == n.InvoiceId && i.SalesOrderId == c.SalesOrderId)));

    /// <summary>Rupees credited to be billed again (task H.4), by order: the customer owes them once more on the new invoice.</summary>
    public static async Task<Dictionary<long, decimal>> ToBillAgainAsync(AppDbContext db, IQueryable<long> orderIds, CancellationToken cancellationToken) =>
        await (
                from n in db.CreditNotes
                join i in db.Invoices on n.InvoiceId equals i.Id
                where n.BillAgain && n.Status == CreditNoteStatus.Issued && orderIds.Contains(i.SalesOrderId)
                group n.GrandTotal by i.SalesOrderId into g
                select new { g.Key, Amount = g.Sum() })
            .ToDictionaryAsync(g => g.Key, g => g.Amount, cancellationToken).ConfigureAwait(false);

    /// <summary>
    /// The order total less the money received, credit notes, and their credit used on the order or its invoices, plus what was credited
    /// to be billed again. Never below zero.
    /// </summary>
    public static async Task<decimal> LeftToReceiveAsync(AppDbContext db, SalesOrder order, CancellationToken cancellationToken) =>
        Math.Max(await BalanceAsync(db, order, cancellationToken).ConfigureAwait(false), 0m);

    /// <summary>The same, but below zero when more came in than the order needs: after it was closed with what was sent (task H.3).</summary>
    public static async Task<decimal> BalanceAsync(AppDbContext db, SalesOrder order, CancellationToken cancellationToken)
    {
        var ids = db.SalesOrders.Where(o => o.Id == order.Id).Select(o => o.Id);
        var again = (await ToBillAgainAsync(db, ids, cancellationToken).ConfigureAwait(false)).GetValueOrDefault(order.Id);
        var ownCredit = await CreditOn(db, ids, ownNotes: true).SumAsync(c => (decimal?)c.Amount, cancellationToken).ConfigureAwait(false) ?? 0m;
        var received = await ReceivedAsync(db, order.Id, cancellationToken).ConfigureAwait(false);
        var invoices = LiveInvoices(db, order.Id);
        var credited = await invoices.SumAsync(i => (decimal?)i.Credited, cancellationToken).ConfigureAwait(false) ?? 0m;
        var creditUsed = await db.InvoicePayments.Where(p => p.ReceiptId == null && invoices.Any(i => i.Id == p.InvoiceId))
            .SumAsync(p => (decimal?)p.Amount, cancellationToken).ConfigureAwait(false) ?? 0m;
        return order.GrandTotal + again - received - credited - creditUsed - ownCredit;
    }

    private static IQueryable<Invoice> LiveInvoices(AppDbContext db, long orderId) =>
        db.Invoices.Where(i => i.SalesOrderId == orderId && i.Status != InvoiceStatus.Draft && i.Status != InvoiceStatus.Cancelled);
}

/// <summary>
/// An order line and how many of it went out on dispatched challans; <see cref="Sent"/> null = not known, and then
/// <see cref="AtLeast"/> is what the linked rows do prove (0 = nothing). Never read null as "none sent".
/// </summary>
internal sealed record SentLine(long OrderId, long LineId, bool IsCharge, decimal Ordered, decimal? Sent, decimal AtLeast);

/// <summary>What was sent of an order, as far as its job cards say (task H.2).</summary>
internal static class OrderGoods
{
    /// <summary>
    /// A job card is Done only through a dispatched challan, so the sent quantity is that of the Done cards' components copied from the
    /// line. Nothing is guessed from a name: where a sent card has a typed or renamed row that may stand for more of the line, or the numbers do not fit it, the answer is null.
    /// </summary>
    public static async Task<List<SentLine>> SentAsync(AppDbContext db, IQueryable<long> orderIds, CancellationToken cancellationToken)
    {
        var lines = await db.SalesOrderLines.AsNoTracking().Where(l => orderIds.Contains(l.SalesOrderId))
            .Select(l => new { l.SalesOrderId, l.Id, l.IsCharge, l.Quantity }).ToListAsync(cancellationToken).ConfigureAwait(false);
        var parts = (await (
                    from c in db.JobCardComponents.AsNoTracking()
                    join j in db.JobCards.AsNoTracking() on c.JobCardId equals j.Id
                    where orderIds.Contains(j.SalesOrderId)
                    select new { j.SalesOrderId, j.Id, IsSent = j.Status == JobCardStatus.Done, LineId = c.SalesOrderLineId, c.Quantity })
                .ToListAsync(cancellationToken).ConfigureAwait(false))
            .ToLookup(p => p.SalesOrderId);
        return [.. lines.Select(l =>
        {
            var gone = parts[l.SalesOrderId].Where(p => p.IsSent).ToList();
            decimal sent = gone.Where(p => p.LineId == l.Id).Sum(p => p.Quantity);

            // A row that was typed or renamed on a sent card may be more of this line, or just a part: too few proves nothing then.
            var mayBeTyped = gone.Any(p => p.LineId is null);
            var wholeNumber = l.Quantity == decimal.Truncate(l.Quantity); // a card counts pieces, so 2.5 metres cannot be read from it
            var fits = !l.IsCharge && sent <= l.Quantity && (sent == 0m || wholeNumber);
            return new SentLine(l.SalesOrderId, l.Id, l.IsCharge, l.Quantity, fits && (sent == l.Quantity || !mayBeTyped) ? sent : null, fits ? sent : 0m);
        })];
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
