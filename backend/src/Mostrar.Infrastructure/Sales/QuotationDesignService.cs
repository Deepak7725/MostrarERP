using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Authorization;
using Mostrar.Application.Errors;
using Mostrar.Application.Records;
using Mostrar.Application.Sales;
using Mostrar.Domain.Common;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Records;
using Mostrar.Domain.Sales;
using Mostrar.Domain.Workflow;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;

namespace Mostrar.Infrastructure.Sales;

/// <summary>
/// Design revisions (task 1.10, spec §5). Every call names a quotation the person may see (Quotations scope); the revisions
/// belong to its number, so all versions show the same panel. Viewing needs the Quotations View right, changing it the Edit
/// right (owner's choice 25 Nov 2026: no separate permission row). Status changes write an Activity line on that quotation.
/// </summary>
internal sealed class QuotationDesignService(
    AppDbContext db,
    ICurrentPermissions permissions,
    IActivityRecorder activity,
    IClock clock) : IQuotationDesignService
{
    public async Task<QuotationDesignListDto> ListAsync(long quotationId, CancellationToken cancellationToken)
    {
        var (_, quotation) = await FindQuotationAsync(quotationId, PermissionActions.View, cancellationToken).ConfigureAwait(false);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var rows = await Designs(quotation.Number).AsNoTracking().OrderByDescending(d => d.Id).ToListAsync(cancellationToken).ConfigureAwait(false);
        var items = await ToDtosAsync(rows, cancellationToken).ConfigureAwait(false);

        var names = quotation.CustomerId is { } customerId
            ? await db.CustomerContacts.AsNoTracking().Where(c => c.CustomerId == customerId)
                .OrderByDescending(c => c.IsPrimary).ThenBy(c => c.Id).Select(c => c.Name).ToListAsync(cancellationToken).ConfigureAwait(false)
            : await db.Leads.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(l => l.Id == quotation.LeadId)
                .Select(l => l.ContactName).ToListAsync(cancellationToken).ConfigureAwait(false);
        return new QuotationDesignListDto(items, [.. names.Where(n => !string.IsNullOrWhiteSpace(n)).Distinct()],
            await StatusNamesAsync(cancellationToken).ConfigureAwait(false), me.Can(Permissions.Quotations, PermissionActions.Edit));
    }

    public async Task<QuotationDesignDto> AddAsync(long quotationId, CancellationToken cancellationToken)
    {
        var (_, quotation) = await FindQuotationAsync(quotationId, PermissionActions.Edit, cancellationToken).ConfigureAwait(false);
        // Deleted revisions count too, so a letter is never given twice.
        var count = await db.QuotationDesigns.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).CountAsync(d => d.QuotationNumber == quotation.Number, cancellationToken).ConfigureAwait(false);
        var design = new QuotationDesign(quotation.Number, QuotationDesign.LetterFor(count + 1));
        db.QuotationDesigns.Add(design);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        activity.Add(Quotation.RecordKey, quotation.Id, ActivityKind.Note, $"Design Rev {design.Revision} added.");
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return (await ToDtosAsync([design], cancellationToken).ConfigureAwait(false))[0];
    }

    public async Task<QuotationDesignDto> UpdateAsync(long quotationId, long designId, SaveQuotationDesignRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var (quotation, design) = await FindAsync(quotationId, designId, request.Version, cancellationToken).ConfigureAwait(false);
        DomainRules.Apply(() => design.Update(request.SentOn, request.Feedback));
        activity.Add(Quotation.RecordKey, quotation.Id, ActivityKind.Note, $"Design Rev {design.Revision} details changed.");
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await ReadAsync(design, cancellationToken).ConfigureAwait(false);
    }

    public async Task<QuotationDesignDto> SendAsync(long quotationId, long designId, QuotationDesignActionRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var (quotation, design) = await FindAsync(quotationId, designId, request.Version, cancellationToken).ConfigureAwait(false);
        await ChangeAsync(quotation, design, d => d.Send(IndiaTime.DateOf(clock.UtcNow)), null, cancellationToken).ConfigureAwait(false);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await ReadAsync(design, cancellationToken).ConfigureAwait(false);
    }

    public async Task<QuotationDesignDto> AskChangesAsync(long quotationId, long designId, QuotationDesignActionRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var (quotation, design) = await FindAsync(quotationId, designId, request.Version, cancellationToken).ConfigureAwait(false);
        await ChangeAsync(quotation, design, d => d.AskChanges(request.Feedback), request.Feedback?.Trim(), cancellationToken).ConfigureAwait(false);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await ReadAsync(design, cancellationToken).ConfigureAwait(false);
    }

    public async Task<QuotationDesignDto> ApproveAsync(long quotationId, long designId, QuotationDesignActionRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        if (string.IsNullOrWhiteSpace(request.ApprovedBy))
        {
            throw new InputValidationException("approvedBy", "Say who approved the design.");
        }

        var (quotation, design) = await FindAsync(quotationId, designId, request.Version, cancellationToken).ConfigureAwait(false);
        var on = request.ApprovedOn ?? IndiaTime.DateOf(clock.UtcNow);
        if (on > IndiaTime.DateOf(clock.UtcNow))
        {
            throw new InputValidationException("approvedOn", "The approval date cannot be in the future.");
        }

        // One approved design at a time: an earlier approved revision goes back to Sent for approval.
        var earlier = await Designs(quotation.Number).Where(d => d.Id != design.Id && d.Status == DesignStatus.Approved).ToListAsync(cancellationToken).ConfigureAwait(false);
        foreach (var other in earlier)
        {
            await ChangeAsync(quotation, other, d => d.Unapprove(), $"Rev {design.Revision} approved instead", cancellationToken).ConfigureAwait(false);
        }

        await ChangeAsync(quotation, design, d => d.Approve(request.ApprovedBy!, on), $"by {request.ApprovedBy!.Trim()}, {on.ToString("dd-MMM-yyyy", CultureInfo.InvariantCulture)}", cancellationToken).ConfigureAwait(false);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await ReadAsync(design, cancellationToken).ConfigureAwait(false);
    }

    public async Task<QuotationDesignDto> UnapproveAsync(long quotationId, long designId, QuotationDesignActionRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var (quotation, design) = await FindAsync(quotationId, designId, request.Version, cancellationToken).ConfigureAwait(false);
        await ChangeAsync(quotation, design, d => d.Unapprove(), null, cancellationToken).ConfigureAwait(false);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await ReadAsync(design, cancellationToken).ConfigureAwait(false);
    }

    public async Task DeleteAsync(long quotationId, long designId, CancellationToken cancellationToken)
    {
        var (quotation, design) = await FindAsync(quotationId, designId, null, cancellationToken, checkVersion: false).ConfigureAwait(false);
        if (design.WasSent)
        {
            throw new BusinessRuleException("A design that was sent for approval cannot be deleted.");
        }

        db.QuotationDesigns.Remove(design); // soft delete: hidden, never erased; the letter is not given again
        activity.Add(Quotation.RecordKey, quotation.Id, ActivityKind.Note, $"Design Rev {design.Revision} deleted.");
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
    }

    /// <summary>The one place a design's status changes: applies the domain step and adds the Activity line on the quotation.</summary>
    private async Task ChangeAsync(Quotation quotation, QuotationDesign design, Action<QuotationDesign> step, string? detail, CancellationToken cancellationToken)
    {
        var names = await StatusNamesAsync(cancellationToken).ConfigureAwait(false);
        var from = design.Status;
        DomainRules.Apply(() => step(design));
        var text = $"Design Rev {design.Revision}: {names[from.ToString()]} → {names[design.Status.ToString()]}" + (string.IsNullOrEmpty(detail) ? string.Empty : $" ({detail})");
        activity.Add(Quotation.RecordKey, quotation.Id, ActivityKind.StatusChange, text);
    }

    private async Task<(EffectivePermissions Me, Quotation Quotation)> FindQuotationAsync(long quotationId, PermissionActions action, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        if (!me.Can(Permissions.Quotations, action))
        {
            throw new ForbiddenException("You don't have access to this.");
        }

        var quotation = await db.Quotations.WithinScope(me, Permissions.Quotations).AsNoTracking().SingleOrDefaultAsync(q => q.Id == quotationId, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That quotation was not found.");
        return (me, quotation);
    }

    private async Task<(Quotation Quotation, QuotationDesign Design)> FindAsync(long quotationId, long designId, int? version, CancellationToken cancellationToken, bool checkVersion = true)
    {
        var (_, quotation) = await FindQuotationAsync(quotationId, PermissionActions.Edit, cancellationToken).ConfigureAwait(false);
        var design = await Designs(quotation.Number).SingleOrDefaultAsync(d => d.Id == designId, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That design was not found.");
        if (checkVersion)
        {
            Concurrency.Expect(db, design, version);
        }

        return (quotation, design);
    }

    private IQueryable<QuotationDesign> Designs(string number) => db.QuotationDesigns.Where(d => d.QuotationNumber == number);

    private async Task<Dictionary<string, string>> StatusNamesAsync(CancellationToken cancellationToken)
    {
        var labels = await db.StatusLabels.AsNoTracking().Where(l => l.Record == StatusRecord.Design)
            .ToDictionaryAsync(l => l.StatusKey, l => l.DisplayName, cancellationToken).ConfigureAwait(false);
        return Statuses.Of(StatusRecord.Design).ToDictionary(s => s.Key, s => labels.GetValueOrDefault(s.Key, s.DefaultName));
    }

    private async Task<QuotationDesignDto> ReadAsync(QuotationDesign design, CancellationToken cancellationToken) =>
        (await ToDtosAsync([design], cancellationToken).ConfigureAwait(false))[0];

    private async Task<List<QuotationDesignDto>> ToDtosAsync(List<QuotationDesign> rows, CancellationToken cancellationToken)
    {
        var ids = rows.Select(d => d.Id).ToList();
        var files = await db.Attachments.AsNoTracking()
            .Where(a => a.RecordType == QuotationDesign.RecordKey && ids.Contains(a.RecordId))
            .Select(a => new { a.RecordId, a.Id, Image = a.ContentType.StartsWith("image/") })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        return
        [
            .. rows.Select(d =>
            {
                var mine = files.Where(f => f.RecordId == d.Id).OrderBy(f => f.Id).ToList();
                return new QuotationDesignDto(d.Id, d.Revision, d.Status.ToString(), d.SentOn, d.Feedback, d.ApprovedOn, d.ApprovedBy,
                    mine.Where(f => f.Image).Select(f => (long?)f.Id).FirstOrDefault(), mine.Count, !d.WasSent, d.Version);
            }),
        ];
    }
}

/// <summary>Design revisions have Attachments (renders and PDFs) with the quotation's rights (task 1.10).</summary>
internal sealed class QuotationDesignRecordType(AppDbContext db, ICurrentPermissions permissions) : IRecordType
{
    public string Key => QuotationDesign.RecordKey;

    public string ScreenKey => Permissions.Quotations;

    public async Task<bool> IsVisibleAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var quotations = db.Quotations.WithinScope(me, Permissions.Quotations);
        return await db.QuotationDesigns.AnyAsync(d => d.Id == id && quotations.Any(q => q.Number == d.QuotationNumber), cancellationToken).ConfigureAwait(false);
    }
}
