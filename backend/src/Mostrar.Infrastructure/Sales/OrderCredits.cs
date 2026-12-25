using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Records;
using Mostrar.Domain.Records;
using Mostrar.Domain.Sales;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;

namespace Mostrar.Infrastructure.Sales;

/// <summary>
/// An order's advance: its own receipts, and customer credit set on it (task H.3). One set of rules for both, so invoices, the
/// order and a cancelled receipt or credit note never treat them differently. Hold the customer's <see cref="MoneyLock"/>.
/// </summary>
internal static class OrderCredits
{
    /// <summary>Advance of an order that no invoice has taken yet; exactly one of the two ids is set.</summary>
    public sealed record FreeAdvance(long? ReceiptId, long? OrderCreditId, DateOnly Date, decimal Free);

    /// <summary>The order's advance not yet on an invoice, oldest money first.</summary>
    public static async Task<List<FreeAdvance>> FreeAsync(AppDbContext db, long orderId, CancellationToken cancellationToken)
    {
        var receipts = await db.Receipts.AsNoTracking().Where(r => r.SalesOrderId == orderId && r.Status == ReceiptStatus.Received)
            .Select(r => new
            {
                r.Id,
                Date = r.ReceiptDate,
                Free = r.Amount - r.Released - (db.InvoiceAdvances.Where(a => a.ReceiptId == r.Id).Sum(a => (decimal?)a.Amount) ?? 0m),
            }).ToListAsync(cancellationToken).ConfigureAwait(false);
        var credits = await ListAsync(db, orderId, cancellationToken).ConfigureAwait(false);
        return [.. receipts.Select(r => (r.Id, Advance: new FreeAdvance(r.Id, null, r.Date, r.Free)))
            .Concat(credits.Select(c => (c.Id, Advance: new FreeAdvance(null, c.Id, c.Date, c.Unused))))
            .Where(x => x.Advance.Free > 0).OrderBy(x => x.Advance.Date).ThenBy(x => x.Advance.OrderCreditId.HasValue).ThenBy(x => x.Id).Select(x => x.Advance)];
    }

    /// <summary>One piece of credit on an order, with the receipt or credit note it came from.</summary>
    public sealed record Row(long Id, long? ReceiptId, long? CreditNoteId, string Number, DateOnly Date, decimal Amount, decimal Unused);

    public static async Task<List<Row>> ListAsync(AppDbContext db, long orderId, CancellationToken cancellationToken) =>
        [.. (await db.OrderCredits.AsNoTracking().Where(c => c.SalesOrderId == orderId).OrderBy(c => c.Id)
            .Select(c => new
            {
                c.Id,
                c.ReceiptId,
                c.CreditNoteId,
                c.Amount,
                Used = db.InvoiceAdvances.Where(a => a.OrderCreditId == c.Id).Sum(a => (decimal?)a.Amount) ?? 0m,
                Receipt = db.Receipts.Where(r => r.Id == c.ReceiptId).Select(r => new { r.Number, Date = r.ReceiptDate }).FirstOrDefault(),
                Note = db.CreditNotes.Where(n => n.Id == c.CreditNoteId).Select(n => new { n.Number, Date = n.NoteDate }).FirstOrDefault(),
            }).ToListAsync(cancellationToken).ConfigureAwait(false))
            .Select(c => new Row(c.Id, c.ReceiptId, c.CreditNoteId, (c.Receipt?.Number ?? c.Note?.Number)!, c.Receipt?.Date ?? c.Note!.Date, c.Amount, c.Amount - c.Used))];

    /// <summary>
    /// Task F.9: advance that comes in on an order whose invoice is already raised goes against that invoice's balance (oldest first),
    /// the same way it is used when an invoice is raised; any rest stays free for the next invoice. True when an invoice changed.
    /// </summary>
    public static async Task<bool> SetAgainstRaisedInvoicesAsync(AppDbContext db, IActivityRecorder activity, long orderId, IEnumerable<(long? ReceiptId, long? OrderCreditId, decimal Amount)> money,
        Func<decimal, string> text, CancellationToken cancellationToken)
    {
        var open = new Queue<Invoice>((await db.Invoices.Where(i => i.SalesOrderId == orderId
                && (i.Status == InvoiceStatus.Raised || i.Status == InvoiceStatus.PartPaid)).OrderBy(i => i.Id).ToListAsync(cancellationToken).ConfigureAwait(false))
            .Where(i => i.Balance > 0));
        if (open.Count == 0)
        {
            return false;
        }

        var names = await InvoiceService.StatusNamesAsync(db, cancellationToken).ConfigureAwait(false);
        foreach (var piece in money)
        {
            var left = piece.Amount;
            while (left > 0 && open.TryPeek(out var invoice))
            {
                var take = Math.Min(left, invoice.Balance);
                var from = invoice.Status;
                DomainRules.Apply(() => invoice.AddAdvance(take));
                db.InvoiceAdvances.Add(new InvoiceAdvance(invoice.Id, piece.ReceiptId, piece.OrderCreditId, take));
                activity.Add(Invoice.RecordKey, invoice.Id, ActivityKind.Note, text(take) + Moved(names, from, invoice));
                left -= take;
                if (invoice.Balance <= 0)
                {
                    open.Dequeue();
                }
            }
        }

        return true;
    }

    /// <summary>
    /// Gives unused advance of the order back to the customer as credit, up to <paramref name="most"/> (null = all): first the credit set on the
    /// order, then its own receipts, newest first, so the oldest money stays for the invoices. The order must be loaded. Returns the rupees given back.
    /// </summary>
    public static async Task<decimal> GiveBackAsync(AppDbContext db, long orderId, decimal? most, bool ownReceiptsToo, CancellationToken cancellationToken)
    {
        var advances = (await FreeAsync(db, orderId, cancellationToken).ConfigureAwait(false)).AsEnumerable().Reverse()
            .Where(a => ownReceiptsToo || a.OrderCreditId is not null).OrderBy(a => a.OrderCreditId is null).ToList();
        var free = advances.Sum(a => a.Free);
        var given = Math.Min(most ?? free, free);
        var left = given;
        foreach (var advance in advances)
        {
            var take = Math.Min(left, advance.Free);
            if (take <= 0)
            {
                break;
            }

            left -= take;
            if (advance.OrderCreditId is { } creditId)
            {
                var credit = await db.OrderCredits.FirstAsync(c => c.Id == creditId, cancellationToken).ConfigureAwait(false);
                if (take == credit.Amount)
                {
                    db.OrderCredits.Remove(credit);
                }
                else
                {
                    credit.GiveBack(take);
                }
            }
            else
            {
                var receipt = await db.Receipts.FirstAsync(r => r.Id == advance.ReceiptId, cancellationToken).ConfigureAwait(false);
                DomainRules.Apply(() => receipt.Release(take));
            }
        }

        return given;
    }

    /// <summary>
    /// The order needs less than it did (closed with what was sent, or a "bill again" credit note cancelled). Its unused advance pays its open
    /// invoices first; what no later invoice can take becomes customer credit. The order must be loaded and all else saved. Returns the rupees given back.
    /// </summary>
    public static async Task<decimal> FreeSpareAsync(AppDbContext db, IActivityRecorder activity, SalesOrder order, CancellationToken cancellationToken)
    {
        var free = await FreeAsync(db, order.Id, cancellationToken).ConfigureAwait(false);
        await SetAgainstRaisedInvoicesAsync(db, activity, order.Id, free.Select(f => (f.ReceiptId, f.OrderCreditId, f.Free)),
            take => $"Advance of the order used: ₹{CustomerCredit.Money(take)}.", cancellationToken).ConfigureAwait(false);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);

        // Nothing left to bill: no later invoice can take the rest, whatever the rounding of several invoices left.
        var lines = await db.SalesOrderLines.AsNoTracking().Where(l => l.SalesOrderId == order.Id).ToListAsync(cancellationToken).ConfigureAwait(false);
        decimal? spare = await InvoiceBalances.LeftToBillAsync(db, lines, cancellationToken).ConfigureAwait(false)
            ? Math.Max(-await OrderMoney.BalanceAsync(db, order, cancellationToken).ConfigureAwait(false), 0m)
            : null;
        return await GiveBackAsync(db, order.Id, spare, ownReceiptsToo: true, cancellationToken).ConfigureAwait(false);
    }

    /// <summary>A receipt or credit note is cancelled: its credit comes off the orders it was set on, and off their invoices. Returns those orders.</summary>
    public static async Task<List<long>> TakeOffAsync(AppDbContext db, IActivityRecorder activity, long? receiptId, long? creditNoteId, string document, string reason, CancellationToken cancellationToken)
    {
        var credits = await db.OrderCredits.Where(c => receiptId != null ? c.ReceiptId == receiptId : c.CreditNoteId == creditNoteId).ToListAsync(cancellationToken).ConfigureAwait(false);
        if (credits.Count == 0)
        {
            return [];
        }

        var orderIds = credits.Select(c => c.SalesOrderId).Distinct().ToList();
        await db.SalesOrders.Where(o => orderIds.Contains(o.Id)).LoadAsync(cancellationToken).ConfigureAwait(false); // their Version goes up with the rows
        var creditIds = credits.Select(c => c.Id).ToList();
        var advances = await db.InvoiceAdvances.Where(a => a.OrderCreditId != null && creditIds.Contains(a.OrderCreditId.Value)).ToListAsync(cancellationToken).ConfigureAwait(false);
        var names = await InvoiceService.StatusNamesAsync(db, cancellationToken).ConfigureAwait(false);
        foreach (var group in advances.GroupBy(a => a.InvoiceId))
        {
            var invoice = await db.Invoices.FirstAsync(i => i.Id == group.Key, cancellationToken).ConfigureAwait(false);
            var from = invoice.Status;
            var amount = group.Sum(a => a.Amount);
            DomainRules.Apply(() => invoice.ReleaseAdvance(amount));
            activity.Add(Invoice.RecordKey, invoice.Id, ActivityKind.Note, $"{document} cancelled ({reason}): ₹{CustomerCredit.Money(amount)} no longer paid." + Moved(names, from, invoice));
        }

        foreach (var group in credits.GroupBy(c => c.SalesOrderId))
        {
            activity.Add(SalesOrder.RecordKey, group.Key, ActivityKind.Note, $"{document} cancelled ({reason}): ₹{CustomerCredit.Money(group.Sum(c => c.Amount))} of its credit no longer on this order.");
        }

        db.InvoiceAdvances.RemoveRange(advances);
        db.OrderCredits.RemoveRange(credits);
        return orderIds;
    }

    private static string Moved(Dictionary<string, string> names, InvoiceStatus from, Invoice invoice) =>
        from == invoice.Status ? string.Empty : $" {names[from.ToString()]} → {names[invoice.Status.ToString()]}.";
}
