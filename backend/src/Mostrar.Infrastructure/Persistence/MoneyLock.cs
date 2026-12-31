using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Mostrar.Application.Errors;
using Mostrar.Domain.Common;

namespace Mostrar.Infrastructure.Persistence;

/// <summary>
/// Lets one person at a time change a customer's money: receipts, invoices, credit notes, credit used, and order cancels;
/// since task F.46 also job card moves, challans, installations and Hold / Resume, because the order's status follows them all.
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
        return await LockAsync(db, db.Customers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).Where(c => c.Id == id), cancellationToken).ConfigureAwait(false);
    }

    /// <summary>The same for a supplier: payments, bills, posting a goods receipt and closing its purchase order (task H.1).</summary>
    public static Task<IDbContextTransaction> BeginForSupplierAsync(AppDbContext db, long supplierId, CancellationToken cancellationToken) =>
        LockAsync(db, db.Suppliers.Where(s => s.Id == supplierId), cancellationToken);

    /// <summary>For an expense, which belongs to no customer or supplier: one save at a time per person, enough to see their repeat (task F.45).</summary>
    public static Task<IDbContextTransaction> BeginForUserAsync(AppDbContext db, long? userId, CancellationToken cancellationToken) =>
        LockAsync(db, db.Users.Where(u => u.Id == userId), cancellationToken);

    /// <summary>For adding a user or switching one on: one at a time per company, so two together cannot pass its user limit (task K.7).</summary>
    public static Task<IDbContextTransaction> BeginForCompanyAsync(AppDbContext db, long? companyId, CancellationToken cancellationToken) =>
        LockAsync(db, db.Companies.Where(c => c.Id == companyId), cancellationToken);

    /// <summary>Task F.45: the form's key belongs to a record already saved, but with other details, or it was cancelled or deleted since.</summary>
    public static BusinessRuleException AlreadySaved(string saved, decimal amount, DateOnly date, string? since = null) => new(string.Create(CultureInfo.InvariantCulture,
        $"Already saved as {saved}: ₹{amount:N2} on {date:dd-MMM-yyyy}{(since is null ? string.Empty : $", {since} since")}. Nothing new was recorded. Save again only if this is another one."));

    private static async Task<IDbContextTransaction> LockAsync<T>(AppDbContext db, IQueryable<T> row, CancellationToken cancellationToken)
        where T : AuditableEntity
    {
        var tx = await db.Database.BeginTransactionAsync(cancellationToken).ConfigureAwait(false);
        try
        {
            // Version = Version changes nothing (no audit row, open edits stay valid) but takes the row lock on both databases.
            await row.ExecuteUpdateAsync(s => s.SetProperty(c => c.Version, c => c.Version), cancellationToken).ConfigureAwait(false);
            return tx;
        }
        catch
        {
            await tx.DisposeAsync().ConfigureAwait(false);
            throw;
        }
    }
}
