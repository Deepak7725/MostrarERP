using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Authorization;
using Mostrar.Application.Errors;
using Mostrar.Application.Numbering;
using Mostrar.Domain.Numbering;
using Mostrar.Infrastructure.Numbering;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Infrastructure.Settings;

/// <summary>Settings → Numbering (task 0.9, spec §2.5).</summary>
internal sealed class NumberingSettingsService(AppDbContext db, ICurrentPermissions permissions) : INumberingSettingsService
{
    public async Task<IReadOnlyList<NumberSeriesDto>> ListAsync(CancellationToken cancellationToken)
    {
        await NumberingDefaults.EnsureAsync(db, cancellationToken).ConfigureAwait(false);
        var series = await db.NumberSeries.AsNoTracking().ToListAsync(cancellationToken).ConfigureAwait(false);
        var counters = await db.NumberCounters.AsNoTracking().ToListAsync(cancellationToken).ConfigureAwait(false);
        var branches = await LoadBranchesAsync(cancellationToken).ConfigureAwait(false);
        return [.. series.OrderBy(s => s.DocumentType).Select(s => ToDto(s, counters, branches))];
    }

    public async Task<NumberSeriesDto> SaveAsync(DocumentType documentType, SaveNumberSeriesRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        await NumberingDefaults.EnsureAsync(db, cancellationToken).ConfigureAwait(false);
        var series = await db.NumberSeries.SingleOrDefaultAsync(s => s.DocumentType == documentType, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That document type was not found.");
        Concurrency.Expect(db, series, request.Version);

        // Two document types with the same format would give the same numbers.
        var format = request.Format.Trim();
        var others = await db.NumberSeries.AsNoTracking().Where(s => s.DocumentType != documentType)
            .Select(s => new { s.DocumentType, s.Format }).ToListAsync(cancellationToken).ConfigureAwait(false);
        var clash = others.FirstOrDefault(o => NumberFormat.Shape(o.Format) == NumberFormat.Shape(format));
        if (clash is not null)
        {
            throw new InputValidationException("format", $"{DocumentTypeNames.Of(clash.DocumentType)} already uses this format. Use a different prefix.");
        }

        var counters = await db.NumberCounters.Where(c => c.DocumentType == documentType).ToListAsync(cancellationToken).ConfigureAwait(false);
        if (series.PerBranch != request.PerBranch)
        {
            // Switching between one series and a series per branch: the counters now used start after every number
            // given so far, so no number can come out twice.
            var highest = counters.Max(c => c.NextNumber);
            foreach (var counter in counters.Where(c => (c.BranchId == NumberCounter.AllBranches) != request.PerBranch))
            {
                counter.RaiseTo(highest);
            }
        }

        DomainRules.Apply(() => series.SetFormat(format, request.PerBranch));

        var changes = (request.NextNumbers ?? [])
            .Select(n => (Request: n, Counter: counters.SingleOrDefault(c => c.BranchId == (n.BranchId ?? NumberCounter.AllBranches))
                ?? throw new NotFoundException("That counter was not found. Reload and try again.")))
            .Where(x => x.Counter.NextNumber != x.Request.NextNumber)
            .ToList();
        if (changes.Count > 0 && !(await permissions.GetAsync(cancellationToken).ConfigureAwait(false)).IsFullAccess)
        {
            throw new ForbiddenException("Only the Owner can change the next number.");
        }

        foreach (var (next, counter) in changes)
        {
            Concurrency.Expect(db, counter, next.Version);
            DomainRules.Apply(() => counter.SetNextNumber(next.NextNumber));
        }

        var branches = await LoadBranchesAsync(cancellationToken).ConfigureAwait(false);
        CheckLength(series, counters, branches);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return ToDto(series, counters, branches);
    }

    /// <summary>
    /// GST (task H.1): the next 1,000 invoice or credit note numbers of every active branch must fit in 16 characters. Later numbers,
    /// and a branch code made longer afterwards, are caught when the number is given (NumberingService).
    /// </summary>
    private static void CheckLength(NumberSeries series, List<NumberCounter> counters, List<BranchInfo> branches)
    {
        var limit = NumberFormat.MaxLengthOf(series.DocumentType);
        if (limit == NumberFormat.NumberMaxLength)
        {
            return;
        }

        long Last(long branch) => (counters.SingleOrDefault(c => c.BranchId == branch)?.NextNumber ?? 1) + NumberFormat.NumbersAhead - 1;
        IEnumerable<string> numbers = NumberFormat.UsesBranch(series.Format)
            ? branches.Select(b => NumberFormat.Apply(series.Format, Last(series.PerBranch ? b.Id : NumberCounter.AllBranches), b.Code))
            : [NumberFormat.Apply(series.Format, Last(NumberCounter.AllBranches), null)];
        if (numbers.FirstOrDefault(n => n.Length > limit) is { } tooLong)
        {
            throw new InputValidationException("format",
                $"GST allows {limit} characters. This format soon gives {tooLong}, which has {tooLong.Length}. Use a shorter prefix, branch code or fewer digits.");
        }
    }

    private async Task<List<BranchInfo>> LoadBranchesAsync(CancellationToken cancellationToken) =>
        await db.Branches.AsNoTracking().Where(b => b.IsActive).OrderBy(b => b.Name)
            .Select(b => new BranchInfo(b.Id, b.Name, b.Code)).ToListAsync(cancellationToken).ConfigureAwait(false);

    private static NumberSeriesDto ToDto(NumberSeries s, IReadOnlyList<NumberCounter> counters, IReadOnlyList<BranchInfo> branches)
    {
        var mine = counters.Where(c => c.DocumentType == s.DocumentType).ToList();
        IEnumerable<NumberCounterDto> rows;
        if (s.PerBranch)
        {
            rows = branches.Select(b => mine.SingleOrDefault(c => c.BranchId == b.Id) is { } c
                ? new NumberCounterDto(b.Id, b.Name, b.Code, c.NextNumber, c.LastUsed, NumberFormat.Apply(s.Format, c.NextNumber, b.Code), c.Version)
                : new NumberCounterDto(b.Id, b.Name, b.Code, 1, null, NumberFormat.Apply(s.Format, 1, b.Code), 0));
        }
        else
        {
            var shared = mine.Single(c => c.BranchId == NumberCounter.AllBranches);
            var sampleCode = branches.Count > 0 ? branches[0].Code : "BR";
            rows = [new NumberCounterDto(null, null, null, shared.NextNumber, shared.LastUsed, NumberFormat.Apply(s.Format, shared.NextNumber, sampleCode), shared.Version)];
        }

        return new NumberSeriesDto(s.DocumentType.ToString(), DocumentTypeNames.Of(s.DocumentType), s.Format, s.PerBranch, [.. rows], s.Version);
    }

    private sealed record BranchInfo(long Id, string Name, string Code);
}
