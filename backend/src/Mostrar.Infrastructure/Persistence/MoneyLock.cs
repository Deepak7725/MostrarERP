using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace Mostrar.Infrastructure.Persistence;

/// <summary>
/// Lets one person at a time change a customer's money: receipts, invoices, credit notes, credit used, and order cancels.
/// Every such document belongs to one customer, so one lock on the customer row covers order advances, quantities left to bill
/// or credit back, and customer credit, and there is no second lock to take in the wrong order.
/// Open the save with this instead of BeginTransactionAsync, BEFORE loading what the checks use: anything read earlier may be stale.
/// </summary>
internal static class MoneyLock
{
    /// <summary>Starts the transaction and waits for the customer row; it stays locked until commit or rollback.</summary>
    /// <param name="db">The context of this request.</param>
    /// <param name="customerId">Finds the customer, e.g. from the invoice's id. No row = no lock; the caller then answers "not found".</param>
    /// <param name="cancellationToken">Stops the wait.</param>
    public static async Task<IDbContextTransaction> BeginAsync(AppDbContext db, IQueryable<long> customerId, CancellationToken cancellationToken)
    {
        var id = await customerId.FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        var tx = await db.Database.BeginTransactionAsync(cancellationToken).ConfigureAwait(false);
        try
        {
            // Version = Version changes nothing (no audit row, open edits stay valid) but takes the row lock on both databases.
            await db.Customers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).Where(c => c.Id == id)
                .ExecuteUpdateAsync(s => s.SetProperty(c => c.Version, c => c.Version), cancellationToken).ConfigureAwait(false);
            return tx;
        }
        catch
        {
            await tx.DisposeAsync().ConfigureAwait(false);
            throw;
        }
    }
}
