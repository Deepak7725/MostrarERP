using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Storage;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Errors;
using Mostrar.Application.Numbering;
using Mostrar.Domain.Numbering;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Infrastructure.Numbering;

/// <summary>
/// The numbering engine (task 0.9). It raises the counter with one UPDATE inside the caller's transaction: the
/// database locks that counter row until the document is saved (or the save fails and the number goes back).
/// Plain EF (ExecuteUpdate), so it works the same on SQL Server and PostgreSQL.
/// </summary>
public sealed class NumberingService(AppDbContext db, ICurrentUser currentUser, IClock clock) : INumberingService
{
    public async Task<string> NextAsync(DocumentType documentType, long? branchId, CancellationToken cancellationToken)
    {
        if (db.Database.CurrentTransaction is null)
        {
            throw new InvalidOperationException(
                "Take a document number inside the save transaction (BeginTransactionAsync first), so a failed save gives the number back.");
        }

        var series = await LoadSeriesAsync(documentType, cancellationToken).ConfigureAwait(false);
        if (series is null)
        {
            await EnsureInSameTransactionAsync(documentType, null, cancellationToken).ConfigureAwait(false);
            series = await LoadSeriesAsync(documentType, cancellationToken).ConfigureAwait(false)
                ?? throw new InvalidOperationException("The numbering series could not be created.");
        }

        if ((series.PerBranch || NumberFormat.UsesBranch(series.Format)) && branchId is null)
        {
            throw new BusinessRuleException($"{DocumentTypeNames.Of(documentType)} numbers include the branch. Choose a branch first.");
        }

        var counterBranch = series.PerBranch ? branchId!.Value : NumberCounter.AllBranches;
        var sequence = await RaiseAsync(documentType, counterBranch, cancellationToken).ConfigureAwait(false);
        if (sequence is null)
        {
            // A branch added after the counters were made: create its counter (in the same transaction), then retry.
            await EnsureInSameTransactionAsync(documentType, counterBranch, cancellationToken).ConfigureAwait(false);
            sequence = await RaiseAsync(documentType, counterBranch, cancellationToken).ConfigureAwait(false)
                ?? throw new BusinessRuleException("That branch was not found.");
        }

        string? branchCode = null;
        if (NumberFormat.UsesBranch(series.Format))
        {
            branchCode = await db.Branches.AsNoTracking().Where(b => b.Id == branchId).Select(b => b.Code)
                .SingleOrDefaultAsync(cancellationToken).ConfigureAwait(false)
                ?? throw new BusinessRuleException("That branch was not found.");
        }

        var number = NumberFormat.Apply(series.Format, sequence.Value, branchCode);
        return number.Length <= NumberFormat.MaxLengthOf(documentType)
            ? number
            : throw new BusinessRuleException($"The next number, {number}, has {number.Length} characters. GST allows {NumberFormat.MaxLengthOf(documentType)}. "
                + $"Ask the Owner to shorten the {DocumentTypeNames.Of(documentType).ToLowerInvariant()} format in Settings → Numbering.");
    }

    private async Task<SeriesInfo?> LoadSeriesAsync(DocumentType documentType, CancellationToken cancellationToken) =>
        await db.NumberSeries.AsNoTracking().Where(s => s.DocumentType == documentType)
            .Select(s => new SeriesInfo(s.Format, s.PerBranch))
            .SingleOrDefaultAsync(cancellationToken).ConfigureAwait(false);

    /// <summary>Raises the counter and returns the number taken, or null when the counter row does not exist.</summary>
    private async Task<long?> RaiseAsync(DocumentType documentType, long counterBranch, CancellationToken cancellationToken)
    {
        // One UPDATE: LastUsed takes the old NextNumber (SQL reads the old row values on the right-hand side).
        // Version goes up too, so an Owner editing the next number at the same time gets "someone else saved first".
        var counter = db.NumberCounters.Where(c => c.DocumentType == documentType && c.BranchId == counterBranch);
        var updated = await counter.ExecuteUpdateAsync(
            set => set
                .SetProperty(c => c.LastUsed, c => (long?)c.NextNumber)
                .SetProperty(c => c.NextNumber, c => c.NextNumber + 1)
                .SetProperty(c => c.Version, c => c.Version + 1),
            cancellationToken).ConfigureAwait(false);
        if (updated == 0)
        {
            return null;
        }

        return await counter.AsNoTracking().Select(c => c.LastUsed).SingleAsync(cancellationToken).ConfigureAwait(false);
    }

    /// <summary>
    /// Creates a missing series or counter with a second DbContext, so the caller's pending changes are not saved early.
    /// It shares the caller's connection and transaction: a second connection would wait on locks held by other
    /// callers while this caller keeps its own locks, a loop the database cannot see as a deadlock (50 saves at once
    /// hung on SQL Server), and it doubled the connections (PostgreSQL ran out). A clash with a request creating the
    /// same row is undone by EF's automatic savepoint, so the caller's transaction carries on.
    /// </summary>
    private async Task EnsureInSameTransactionAsync(DocumentType documentType, long? counterBranch, CancellationToken cancellationToken)
    {
        var options = (DbContextOptions<AppDbContext>)db.GetService<IDbContextOptions>();
        await using var own = new AppDbContext(options, currentUser, clock);
        own.Database.SetDbConnection(db.Database.GetDbConnection());
        await own.Database.UseTransactionAsync(db.Database.CurrentTransaction!.GetDbTransaction(), cancellationToken).ConfigureAwait(false);
        await NumberingDefaults.EnsureOneAsync(own, documentType, counterBranch, cancellationToken).ConfigureAwait(false);
    }

    private sealed record SeriesInfo(string Format, bool PerBranch);
}

/// <summary>Creates the starting number series and the counters a company needs (setup, the Numbering screen, the engine).</summary>
internal static class NumberingDefaults
{
    /// <summary>
    /// Adds what is missing for the current user's company: the 12 series (starting formats), the shared counters, and a
    /// counter per branch. Safe to call at any time; if another request creates the same rows first, nothing is lost.
    /// </summary>
    public static async Task EnsureAsync(AppDbContext db, CancellationToken cancellationToken, long? companyId = null)
    {
        var company = companyId ?? db.CurrentCompanyId ?? throw new InvalidOperationException("Numbering needs a company.");
        var series = await db.NumberSeries.IgnoreQueryFilters([AppDbContext.CompanyFilter]).Where(s => s.CompanyId == company)
            .Select(s => s.DocumentType).ToListAsync(cancellationToken).ConfigureAwait(false);
        var counters = await db.NumberCounters.IgnoreQueryFilters([AppDbContext.CompanyFilter]).Where(c => c.CompanyId == company)
            .Select(c => new { c.DocumentType, c.BranchId }).ToListAsync(cancellationToken).ConfigureAwait(false);
        var branches = await db.Branches.IgnoreQueryFilters([AppDbContext.CompanyFilter]).Where(b => b.CompanyId == company)
            .Select(b => b.Id).ToListAsync(cancellationToken).ConfigureAwait(false);

        var added = new List<object>();
        foreach (var (type, format) in NumberSeries.Defaults)
        {
            if (!series.Contains(type))
            {
                added.Add(new NumberSeries(company, type, format));
            }

            foreach (var branch in branches.Prepend(NumberCounter.AllBranches))
            {
                if (!counters.Any(c => c.DocumentType == type && c.BranchId == branch))
                {
                    added.Add(new NumberCounter(company, type, branch));
                }
            }
        }

        if (added.Count == 0)
        {
            return;
        }

        db.AddRange(added);
        await TrySaveAsync(db, cancellationToken).ConfigureAwait(false);
    }

    /// <summary>
    /// Creates one series (when missing) and, when <paramref name="counterBranch"/> is given, its counter, without reading
    /// any counter row: the counter is simply inserted, and "already there" (unique index) is fine.
    /// </summary>
    public static async Task EnsureOneAsync(AppDbContext db, DocumentType documentType, long? counterBranch, CancellationToken cancellationToken)
    {
        var company = db.CurrentCompanyId ?? throw new InvalidOperationException("Numbering needs a company.");
        if (!await db.NumberSeries.AnyAsync(s => s.DocumentType == documentType, cancellationToken).ConfigureAwait(false))
        {
            var format = NumberSeries.Defaults.Single(d => d.Type == documentType).Format;
            db.NumberSeries.Add(new NumberSeries(company, documentType, format));
            await TrySaveAsync(db, cancellationToken).ConfigureAwait(false);
        }

        if (counterBranch is not { } branch
            || (branch != NumberCounter.AllBranches && !await db.Branches.AnyAsync(b => b.Id == branch, cancellationToken).ConfigureAwait(false)))
        {
            return;
        }

        db.NumberCounters.Add(new NumberCounter(company, documentType, branch));
        await TrySaveAsync(db, cancellationToken).ConfigureAwait(false);
    }

    private static async Task TrySaveAsync(AppDbContext db, CancellationToken cancellationToken)
    {
        try
        {
            await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        }
        catch (DbUpdateException) when (db.Database.CurrentTransaction is null || db.Database.AutoSavepointsEnabled)
        {
            // Another request created the same rows at the same moment (unique index). Theirs are used.
            // Inside a caller's transaction EF has already rolled back to its savepoint, so that transaction is still usable.
            foreach (var entry in db.ChangeTracker.Entries().Where(e => e.State == EntityState.Added).ToList())
            {
                entry.State = EntityState.Detached;
            }
        }
    }
}
