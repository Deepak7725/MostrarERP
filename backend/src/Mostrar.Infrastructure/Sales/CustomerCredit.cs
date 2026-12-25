using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Errors;
using Mostrar.Domain.Sales;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Infrastructure.Sales;

/// <summary>
/// Customer credit (task 4.2): money of a customer not set against any invoice or order. It comes from payment receipts (no order),
/// advances kept as credit when their order was cancelled, the spare advance of an order closed with what was sent (task H.3), and the
/// part of a credit note that did not fit its invoice. It is used on an invoice, set on an order, or paid back to the customer.
/// Worked out from the rows each time (nothing stored), so a cancelled receipt or credit note simply stops counting.
/// Every use must be taken off here: that is what keeps one rupee from being used twice.
/// </summary>
internal static class CustomerCredit
{
    /// <summary>One piece of free money; exactly one of the two ids is set.</summary>
    public sealed record Source(long CustomerId, long? ReceiptId, long? CreditNoteId, DateOnly Date, decimal Free);

    /// <summary>Free money per customer, oldest first (receipts before credit notes on the same day). Null = every customer.</summary>
    public static async Task<Dictionary<long, List<Source>>> SourcesAsync(AppDbContext db, IReadOnlyCollection<long>? customerIds, CancellationToken cancellationToken)
    {
        var receipts = db.Receipts.AsNoTracking()
            .Where(r => r.Status == ReceiptStatus.Received && (r.SalesOrderId == null || r.OrderCancelOutcome == ReceiptOutcome.Credit || r.Released > 0m));
        var notes = db.CreditNotes.AsNoTracking().Where(n => n.Status == CreditNoteStatus.Issued);
        if (customerIds is not null)
        {
            receipts = receipts.Where(r => customerIds.Contains(r.CustomerId));
            notes = notes.Where(n => customerIds.Contains(n.CustomerId));
        }

        var paidBack = PaidBack(db);

        // An advance used on invoices of its own order (InvoiceAdvance) never touches the released part, so it is not taken off here.
        var fromReceipts = await receipts
            .Select(r => new
            {
                r.Id,
                r.CustomerId,
                r.ReceiptDate,
                Free = (r.SalesOrderId == null || r.OrderCancelOutcome == ReceiptOutcome.Credit ? r.Amount : r.Released)
                    - (db.InvoicePayments.Where(p => p.ReceiptId == r.Id).Sum(p => (decimal?)p.Amount) ?? 0m)
                    - (db.OrderCredits.Where(c => c.ReceiptId == r.Id).Sum(c => (decimal?)c.Amount) ?? 0m)
                    - (paidBack.Where(p => p.ReceiptId == r.Id).Sum(p => (decimal?)p.Amount) ?? 0m),
            })
            .Where(x => x.Free > 0)
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var fromNotes = await notes
            .Select(n => new
            {
                n.Id,
                n.CustomerId,
                n.NoteDate,
                Free = n.GrandTotal - n.Applied
                    - (db.InvoicePayments.Where(p => p.CreditNoteId == n.Id).Sum(p => (decimal?)p.Amount) ?? 0m)
                    - (db.OrderCredits.Where(c => c.CreditNoteId == n.Id).Sum(c => (decimal?)c.Amount) ?? 0m)
                    - (paidBack.Where(p => p.CreditNoteId == n.Id).Sum(p => (decimal?)p.Amount) ?? 0m),
            })
            .Where(x => x.Free > 0)
            .ToListAsync(cancellationToken).ConfigureAwait(false);

        return fromReceipts.Select(r => (Order: 0, r.Id, Source: new Source(r.CustomerId, r.Id, null, r.ReceiptDate, r.Free)))
            .Concat(fromNotes.Select(n => (Order: 1, n.Id, Source: new Source(n.CustomerId, null, n.Id, n.NoteDate, n.Free))))
            .OrderBy(x => x.Source.Date).ThenBy(x => x.Order).ThenBy(x => x.Id)
            .GroupBy(x => x.Source.CustomerId)
            .ToDictionary(g => g.Key, g => g.Select(x => x.Source).ToList());
    }

    public static async Task<decimal> TotalAsync(AppDbContext db, long customerId, CancellationToken cancellationToken) =>
        (await SourcesAsync(db, [customerId], cancellationToken).ConfigureAwait(false)).GetValueOrDefault(customerId)?.Sum(s => s.Free) ?? 0m;

    /// <summary>Takes an amount from the customer's free credit, oldest first; refused (field "amount") above what is free or above <paramref name="limit"/>. Hold the customer's <see cref="MoneyLock"/>.</summary>
    public static async Task<List<Source>> TakeAsync(AppDbContext db, long customerId, decimal amount, decimal limit, CancellationToken cancellationToken)
    {
        var sources = (await SourcesAsync(db, [customerId], cancellationToken).ConfigureAwait(false)).GetValueOrDefault(customerId) ?? [];
        var most = Math.Min(sources.Sum(x => x.Free), limit);
        if (amount > most)
        {
            throw new InputValidationException("amount", most <= 0 ? "This customer has no credit." : $"You can use up to ₹{Money(most)}.");
        }

        var taken = new List<Source>();
        foreach (var source in sources)
        {
            if (amount <= 0)
            {
                break;
            }

            var take = Math.Min(source.Free, amount);
            taken.Add(source with { Free = take });
            amount -= take;
        }

        return taken;
    }

    /// <summary>The parts of credit paid back to customers that still count (their entry is not cancelled).</summary>
    public static IQueryable<CreditRefundPart> PaidBack(AppDbContext db) =>
        db.CreditRefundParts.AsNoTracking().Where(p => db.CreditRefunds.Any(r => r.Id == p.CreditRefundId && r.Status == CreditRefundStatus.Paid));

    /// <summary>A receipt or credit note whose money went back to the customer cannot be cancelled: it would leave that money without a source.</summary>
    public static async Task CheckNotPaidBackAsync(AppDbContext db, long? receiptId, long? creditNoteId, string document, CancellationToken cancellationToken)
    {
        var paid = await PaidBack(db).Where(p => receiptId != null ? p.ReceiptId == receiptId : p.CreditNoteId == creditNoteId)
            .SumAsync(p => (decimal?)p.Amount, cancellationToken).ConfigureAwait(false) ?? 0m;
        if (paid > 0)
        {
            throw new BusinessRuleException($"₹{Money(paid)} of {document} was paid back to the customer, so it cannot be cancelled. If that entry is wrong, cancel it first under Credit paid back.");
        }
    }

    internal static string Money(decimal value) => value.ToString("N2", CultureInfo.InvariantCulture);
}
