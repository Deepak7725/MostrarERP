using Microsoft.EntityFrameworkCore;
using Mostrar.Domain.Sales;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Infrastructure.Sales;

/// <summary>
/// Customer credit (task 4.2): money of a customer not set against any invoice. It comes from payment receipts (no order),
/// advances kept as credit when their order was cancelled, and the part of a credit note that did not fit its invoice.
/// Worked out from the rows each time (nothing stored), so a cancelled receipt or credit note simply stops counting.
/// </summary>
internal static class CustomerCredit
{
    /// <summary>One piece of free money; exactly one of the two ids is set.</summary>
    public sealed record Source(long CustomerId, long? ReceiptId, long? CreditNoteId, DateOnly Date, decimal Free);

    /// <summary>Free money per customer, oldest first (receipts before credit notes on the same day). Null = every customer.</summary>
    public static async Task<Dictionary<long, List<Source>>> SourcesAsync(AppDbContext db, IReadOnlyCollection<long>? customerIds, CancellationToken cancellationToken)
    {
        var receipts = db.Receipts.AsNoTracking()
            .Where(r => r.Status == ReceiptStatus.Received && (r.SalesOrderId == null || r.OrderCancelOutcome == ReceiptOutcome.Credit));
        var notes = db.CreditNotes.AsNoTracking().Where(n => n.Status == CreditNoteStatus.Issued);
        if (customerIds is not null)
        {
            receipts = receipts.Where(r => customerIds.Contains(r.CustomerId));
            notes = notes.Where(n => customerIds.Contains(n.CustomerId));
        }

        var fromReceipts = await receipts
            .Select(r => new
            {
                r.Id,
                r.CustomerId,
                r.ReceiptDate,
                Free = r.Amount
                    - (db.InvoiceAdvances.Where(a => a.ReceiptId == r.Id).Sum(a => (decimal?)a.Amount) ?? 0m)
                    - (db.InvoicePayments.Where(p => p.ReceiptId == r.Id).Sum(p => (decimal?)p.Amount) ?? 0m),
            })
            .Where(x => x.Free > 0)
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var fromNotes = await notes
            .Select(n => new
            {
                n.Id,
                n.CustomerId,
                n.NoteDate,
                Free = n.GrandTotal - n.Applied - (db.InvoicePayments.Where(p => p.CreditNoteId == n.Id).Sum(p => (decimal?)p.Amount) ?? 0m),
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
}
