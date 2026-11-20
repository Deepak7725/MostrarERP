using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Authorization;
using Mostrar.Application.Crm;
using Mostrar.Application.Errors;
using Mostrar.Application.Exporting;
using Mostrar.Application.Numbering;
using Mostrar.Application.Paging;
using Mostrar.Application.Records;
using Mostrar.Application.Search;
using Mostrar.Application.Settings;
using Mostrar.Domain.Common;
using Mostrar.Domain.Crm;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Masters;
using Mostrar.Domain.Numbering;
using Mostrar.Domain.Records;
using Mostrar.Domain.Workflow;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;

namespace Mostrar.Infrastructure.Crm;

/// <summary>
/// Leads (task 1.2, spec §3). Rules decided 19–20 Nov 2026: a Salesperson sees only their own leads (data scope);
/// only people who see more than their own leads can assign a lead to someone else; a duplicate mobile number is a
/// warning (see <see cref="FindByMobileAsync"/>), never a block; an open lead needs a next follow-up date when
/// Settings → Workflow says so; Lost needs a reason; Won comes only from converting the lead (task 1.4);
/// a lead can be deleted only while it is New.
/// </summary>
internal sealed class LeadService(
    AppDbContext db,
    ICurrentUser currentUser,
    ICurrentPermissions permissions,
    INumberingService numbering,
    IActivityRecorder activity,
    IClock clock,
    ITextSearch search,
    IExcelExporter exporter) : ILeadService
{
    private static readonly Dictionary<string, Expression<Func<Lead, object?>>> Sortable = new(StringComparer.OrdinalIgnoreCase)
    {
        ["number"] = l => l.Id, // numbers are given in order, and "LD/0010" vs "LD/9" would sort wrongly as text
        ["createdAtUtc"] = l => l.CreatedAtUtc,
        ["businessName"] = l => l.BusinessName,
        ["contactName"] = l => l.ContactName,
        ["city"] = l => l.City,
        ["status"] = l => l.Status,
        ["nextFollowUpDate"] = l => l.NextFollowUpDate,
    };

    private const string DefaultSort = "-createdAtUtc";

    /// <summary>A list row before the status is turned into its key (EF reads the enum as a number).</summary>
    private sealed record Row(
        long Id, string Number, DateTime CreatedAtUtc, string BusinessName, string ContactName, string Mobile, string? City,
        string? Source, string? AssignedTo, LeadStatus Status, DateOnly? NextFollowUpDate)
    {
        public LeadListItemDto ToDto() => new(Id, Number, CreatedAtUtc, BusinessName, ContactName, Mobile, City, Source, AssignedTo,
            Status.ToString(), NextFollowUpDate);
    }

    public async Task<PagedResult<LeadListItemDto>> ListAsync(PageRequest request, LeadListFilter filter, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var page = await Rows(me, request, filter).ToPagedResultAsync(request, cancellationToken).ConfigureAwait(false);
        return new PagedResult<LeadListItemDto>([.. page.Items.Select(r => r.ToDto())], page.Total, page.Page, page.PageSize);
    }

    public async Task<ExportFile> ExportAsync(PageRequest request, LeadListFilter filter, string? columns, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var names = await StatusNamesAsync(cancellationToken).ConfigureAwait(false);
        var picked = ExportRules.Pick(LeadExport.Columns(key => names.GetValueOrDefault(key, key)), columns);
        var rows = await Rows(me, request, filter).ToExportRowsAsync(cancellationToken).ConfigureAwait(false);
        return exporter.Build("Leads", picked, [.. rows.Select(r => r.ToDto())]);
    }

    /// <summary>The searched, filtered and sorted list, shared by the page and its export.</summary>
    private IQueryable<Row> Rows(EffectivePermissions me, PageRequest request, LeadListFilter filter)
    {
        ArgumentNullException.ThrowIfNull(request);
        ArgumentNullException.ThrowIfNull(filter);
        var query = Visible(me).AsNoTracking();

        var status = string.IsNullOrWhiteSpace(filter.Status) ? LeadListFilters.Open : filter.Status;
        if (string.Equals(status, LeadListFilters.Open, StringComparison.OrdinalIgnoreCase))
        {
            query = query.Where(l => l.Status != LeadStatus.Won && l.Status != LeadStatus.Lost);
        }
        else if (!string.Equals(status, LeadListFilters.All, StringComparison.OrdinalIgnoreCase))
        {
            var wanted = ParseStatus(status, "status");
            query = query.Where(l => l.Status == wanted);
        }

        if (filter.SourceId is { } sourceId)
        {
            query = query.Where(l => l.SourceId == sourceId);
        }

        if (filter.AssignedToId is { } assignedToId)
        {
            query = query.Where(l => l.AssignedToId == assignedToId);
        }

        query = search.Apply(query, request.Search, l => l.Number, l => l.BusinessName, l => l.ContactName, l => l.Mobile, l => l.City)
            .ApplySort(request.Sort, Sortable, DefaultSort);

        var items = db.MasterItems.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        var users = db.Users.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        return query.Select(l => new Row(
            l.Id,
            l.Number,
            l.CreatedAtUtc,
            l.BusinessName,
            l.ContactName,
            l.Mobile,
            l.City,
            items.Where(m => m.Id == l.SourceId).Select(m => m.Name).FirstOrDefault(),
            users.Where(u => u.Id == l.AssignedToId).Select(u => u.FullName).FirstOrDefault(),
            l.Status,
            l.NextFollowUpDate));
    }

    public async Task<LeadOptionsDto> OptionsAsync(CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var sources = await ListItemsAsync(MasterList.LeadSource, cancellationToken).ConfigureAwait(false);
        var lostReasons = await ListItemsAsync(MasterList.LostReason, cancellationToken).ConfigureAwait(false);
        var people = await db.Users.AsNoTracking()
            .Where(u => u.CompanyId == db.CurrentCompanyId && !u.IsSuperAdmin && u.IsActive)
            .OrderBy(u => u.FullName)
            .Select(u => new OptionDto(u.Id, u.FullName))
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var names = await StatusNamesAsync(cancellationToken).ConfigureAwait(false);
        var statuses = Enum.GetValues<LeadStatus>()
            .Select(s => new StatusOptionDto(s.ToString(), names.GetValueOrDefault(s.ToString(), s.ToString()), Lead.IsOpenStatus(s), Lead.CanSetByHand(s)))
            .ToList();
        return new LeadOptionsDto(
            sources,
            lostReasons,
            people,
            statuses,
            CanAssign(me),
            await FollowUpRequiredAsync(cancellationToken).ConfigureAwait(false),
            await DefaultStateCodeAsync(me, cancellationToken).ConfigureAwait(false));
    }

    public async Task<IReadOnlyList<DuplicateLeadDto>> FindByMobileAsync(string? mobile, long? exceptId, CancellationToken cancellationToken)
    {
        var number = User.TryNormalizeMobile(mobile);
        if (number is null)
        {
            return [];
        }

        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var matches = await db.Leads.AsNoTracking()
            .Where(l => l.Mobile == number && l.Id != exceptId)
            .OrderByDescending(l => l.Id)
            .Take(5)
            .Select(l => new { l.Id, l.Number, l.BusinessName, l.AssignedToId, l.Status })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        if (matches.Count == 0)
        {
            return [];
        }

        var ids = matches.Select(m => m.Id).ToList();
        var visible = await Visible(me).Where(l => ids.Contains(l.Id)).Select(l => l.Id).ToListAsync(cancellationToken).ConfigureAwait(false);
        var people = await UserNamesAsync(matches.Select(m => m.AssignedToId), cancellationToken).ConfigureAwait(false);
        var names = await StatusNamesAsync(cancellationToken).ConfigureAwait(false);
        return
        [
            .. matches.Select(m => new DuplicateLeadDto(
                m.Id,
                m.Number,
                m.BusinessName,
                m.AssignedToId is { } a ? people.GetValueOrDefault(a) : null,
                names.GetValueOrDefault(m.Status.ToString(), m.Status.ToString()),
                visible.Contains(m.Id))),
        ];
    }

    public async Task<LeadDto> GetAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var lead = await Visible(me).AsNoTracking().SingleOrDefaultAsync(l => l.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That lead was not found.");
        return await ToDtoAsync(me, lead, cancellationToken).ConfigureAwait(false);
    }

    public async Task<LeadDto> CreateAsync(SaveLeadRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var assignedToId = CanAssign(me) ? request.AssignedToId ?? me.UserId!.Value : me.UserId!.Value;
        await CheckSourceAsync(request.SourceId, null, cancellationToken).ConfigureAwait(false);
        await CheckPersonAsync(assignedToId, null, cancellationToken).ConfigureAwait(false);
        await CheckFollowUpAsync(request.NextFollowUpDate, null, cancellationToken).ConfigureAwait(false);

        var lead = DomainRules.Apply(() => new Lead(request.SourceId, request.BusinessName, request.ContactName, request.Mobile,
            request.Email, request.City, request.StateCode, assignedToId, request.Notes, request.NextFollowUpDate));

        // The number is taken inside the save's transaction: a failed save gives it back (no gaps).
        await using (var tx = await db.Database.BeginTransactionAsync(cancellationToken).ConfigureAwait(false))
        {
            db.Leads.Add(lead);
            lead.SetNumber(await numbering.NextAsync(DocumentType.Lead, currentUser.BranchId, cancellationToken).ConfigureAwait(false));
            await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
            await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        }

        return await GetAsync(lead.Id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<LeadDto> UpdateAsync(long id, SaveLeadRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var lead = await Visible(me).SingleOrDefaultAsync(l => l.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That lead was not found.");
        Concurrency.Expect(db, lead, request.Version);

        // People who see only their own leads cannot hand one to someone else (decided 19 Nov 2026).
        var assignedToId = CanAssign(me) ? request.AssignedToId ?? lead.AssignedToId!.Value : lead.AssignedToId!.Value;
        await CheckSourceAsync(request.SourceId, lead.SourceId, cancellationToken).ConfigureAwait(false);
        await CheckPersonAsync(assignedToId, lead.AssignedToId, cancellationToken).ConfigureAwait(false);
        if (lead.IsOpen)
        {
            await CheckFollowUpAsync(request.NextFollowUpDate, lead.NextFollowUpDate, cancellationToken).ConfigureAwait(false);
        }

        DomainRules.Apply(() => lead.Update(request.SourceId, request.BusinessName, request.ContactName, request.Mobile, request.Email,
            request.City, request.StateCode, assignedToId, request.Notes, request.NextFollowUpDate));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<LeadDto> ChangeStatusAsync(long id, ChangeLeadStatusRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var lead = await Visible(me).SingleOrDefaultAsync(l => l.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That lead was not found.");
        Concurrency.Expect(db, lead, request.Version);

        var to = ParseStatus(request.Status, "status");
        if (!Lead.CanSetByHand(to))
        {
            throw new InputValidationException("status", "A lead becomes Won when it is converted to a customer.");
        }

        if (to == lead.Status)
        {
            return await ToDtoAsync(me, lead, cancellationToken).ConfigureAwait(false);
        }

        var reason = await LostReasonNameAsync(to, request.LostReasonId, cancellationToken).ConfigureAwait(false);
        if (Lead.IsOpenStatus(to) && !lead.IsOpen)
        {
            // Opening a closed lead again: it needs a follow-up date like any open lead.
            await CheckFollowUpAsync(request.NextFollowUpDate, null, cancellationToken).ConfigureAwait(false);
        }

        await ApplyStatusAsync(lead, to, request.LostReasonId, reason, request.NextFollowUpDate, cancellationToken).ConfigureAwait(false);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<FollowUpsDto> FollowUpsAsync(long? assignedToId, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var today = IndiaTime.DateOf(clock.UtcNow);
        var until = today.AddDays(FollowUpRules.UpcomingDays);
        var query = db.Leads.WithinScope(me, Permissions.FollowUps).AsNoTracking()
            .Where(l => l.Status != LeadStatus.Won && l.Status != LeadStatus.Lost && l.NextFollowUpDate != null && l.NextFollowUpDate <= until);
        if (assignedToId is { } person)
        {
            query = query.Where(l => l.AssignedToId == person);
        }

        var users = db.Users.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        var typed = new[] { ActivityKind.Call, ActivityKind.Visit, ActivityKind.WhatsApp, ActivityKind.Note };
        var rows = await query
            .OrderBy(l => l.NextFollowUpDate).ThenBy(l => l.Id)
            .Take(FollowUpRules.MaxItems + 1)
            .Select(l => new
            {
                l.Id,
                l.Number,
                l.BusinessName,
                l.ContactName,
                l.Mobile,
                l.City,
                AssignedTo = users.Where(u => u.Id == l.AssignedToId).Select(u => u.FullName).FirstOrDefault(),
                l.Status,
                Date = l.NextFollowUpDate!.Value,
                l.Version,
                Last = db.ActivityEntries
                    .Where(a => a.RecordType == Lead.RecordKey && a.RecordId == l.Id && typed.Contains(a.Kind))
                    .OrderByDescending(a => a.Id)
                    .Select(a => new { a.Kind, a.Text, a.CreatedAtUtc })
                    .FirstOrDefault(),
            })
            .ToListAsync(cancellationToken).ConfigureAwait(false);

        var items = rows.Take(FollowUpRules.MaxItems).Select(r => new FollowUpItemDto(
            r.Id, r.Number, r.BusinessName, r.ContactName, r.Mobile, r.City, r.AssignedTo, r.Status.ToString(), r.Date, r.Version,
            r.Last is null ? null : new LastActivityDto(r.Last.Kind.ToString(), OneLine(r.Last.Text), r.Last.CreatedAtUtc)));
        return new FollowUpsDto(today, [.. items], rows.Count > FollowUpRules.MaxItems);
    }

    public async Task<FollowUpOptionsDto> FollowUpOptionsAsync(CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var canPick = me.ScopeFor(Permissions.FollowUps) != DataScope.Own;
        var people = canPick
            ? await db.Users.AsNoTracking()
                .Where(u => u.CompanyId == db.CurrentCompanyId && !u.IsSuperAdmin && u.IsActive)
                .OrderBy(u => u.FullName)
                .Select(u => new OptionDto(u.Id, u.FullName))
                .ToListAsync(cancellationToken).ConfigureAwait(false)
            : [];
        var names = await StatusNamesAsync(cancellationToken).ConfigureAwait(false);
        var statuses = Enum.GetValues<LeadStatus>()
            .Select(s => new StatusOptionDto(s.ToString(), names.GetValueOrDefault(s.ToString(), s.ToString()), Lead.IsOpenStatus(s), Lead.CanSetByHand(s)))
            .ToList();
        return new FollowUpOptionsDto(
            people,
            canPick,
            statuses,
            await ListItemsAsync(MasterList.LostReason, cancellationToken).ConfigureAwait(false),
            await FollowUpRequiredAsync(cancellationToken).ConfigureAwait(false));
    }

    public async Task FollowUpDoneAsync(long id, FollowUpDoneRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var lead = await db.Leads.WithinScope(me, Permissions.FollowUps).SingleOrDefaultAsync(l => l.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That lead was not found.");
        Concurrency.Expect(db, lead, request.Version);
        if (!lead.IsOpen)
        {
            throw new BusinessRuleException("This lead is closed. Open it again from the lead page first.");
        }

        if (!Enum.TryParse<ActivityKind>(request.Kind, ignoreCase: true, out var kind) || !ActivityEntry.IsTyped(kind))
        {
            throw new InputValidationException("kind", "Choose call, visit, WhatsApp or note.");
        }

        var to = string.IsNullOrWhiteSpace(request.Status) ? lead.Status : ParseStatus(request.Status, "status");
        if (to != lead.Status && !Lead.CanSetByHand(to))
        {
            throw new InputValidationException("status", "A lead becomes Won when it is converted to a customer.");
        }

        // Check everything before changing anything. A done follow-up always needs a new date (today or later) while open.
        var reason = to == lead.Status ? null : await LostReasonNameAsync(to, request.LostReasonId, cancellationToken).ConfigureAwait(false);
        if (Lead.IsOpenStatus(to))
        {
            await CheckFollowUpAsync(request.NextFollowUpDate, null, cancellationToken).ConfigureAwait(false);
        }

        activity.Add(Lead.RecordKey, lead.Id, kind, request.Text.Trim());
        if (to != lead.Status)
        {
            await ApplyStatusAsync(lead, to, request.LostReasonId, reason, null, cancellationToken).ConfigureAwait(false);
        }

        if (lead.IsOpen)
        {
            DomainRules.Apply(() => lead.SetNextFollowUp(request.NextFollowUpDate));
        }

        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
    }

    /// <summary>The lost reason's name when the new status is Lost (an active "Lost reasons" item), else null.</summary>
    private async Task<string?> LostReasonNameAsync(LeadStatus to, long? lostReasonId, CancellationToken cancellationToken) =>
        to != LeadStatus.Lost
            ? null
            : await db.MasterItems.AsNoTracking()
                .Where(m => m.Id == lostReasonId && m.List == MasterList.LostReason && m.IsActive)
                .Select(m => m.Name).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
              ?? throw new InputValidationException("lostReasonId", "Choose why the lead was lost.");

    /// <summary>Changes the status and adds its Activity line ("Contacted → Lost (No reply)"); the caller saves.</summary>
    private async Task ApplyStatusAsync(Lead lead, LeadStatus to, long? lostReasonId, string? reason, DateOnly? nextFollowUpDate, CancellationToken cancellationToken)
    {
        var names = await StatusNamesAsync(cancellationToken).ConfigureAwait(false);
        var from = lead.Status;
        DomainRules.Apply(() => lead.ChangeStatus(to, lostReasonId, nextFollowUpDate, clock.UtcNow));
        var text = $"{names[from.ToString()]} → {names[to.ToString()]}" + (reason is null ? string.Empty : $" ({reason})");
        activity.Add(Lead.RecordKey, lead.Id, ActivityKind.StatusChange, text);
    }

    /// <summary>The first line of a note, cut to fit one line on a card.</summary>
    private static string OneLine(string text)
    {
        var line = text.ReplaceLineEndings(" ").Trim();
        return line.Length <= FollowUpRules.LastNoteLength ? line : string.Concat(line.AsSpan(0, FollowUpRules.LastNoteLength - 1).TrimEnd(), "…");
    }

    public async Task DeleteAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var lead = await Visible(me).SingleOrDefaultAsync(l => l.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That lead was not found.");
        if (lead.Status != LeadStatus.New)
        {
            throw new BusinessRuleException("Only a New lead can be deleted. Mark it Lost instead.");
        }

        db.Leads.Remove(lead); // soft delete: hidden, never erased
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
    }

    /// <summary>Leads the person may see (company filter is automatic; data scope applied here).</summary>
    private IQueryable<Lead> Visible(EffectivePermissions me) => db.Leads.WithinScope(me, Permissions.Leads);

    private static bool CanAssign(EffectivePermissions me) => me.ScopeFor(Permissions.Leads) != DataScope.Own;

    private static LeadStatus ParseStatus(string? value, string field) =>
        Enum.TryParse<LeadStatus>(value, ignoreCase: true, out var status) && Enum.IsDefined(status)
            ? status
            : throw new InputValidationException(field, "Choose a status.");

    private async Task<List<OptionDto>> ListItemsAsync(MasterList list, CancellationToken cancellationToken) =>
        await db.MasterItems.AsNoTracking()
            .Where(m => m.List == list && m.IsActive)
            .OrderBy(m => m.SortOrder)
            .Select(m => new OptionDto(m.Id, m.Name))
            .ToListAsync(cancellationToken).ConfigureAwait(false);

    /// <summary>Status key → the name shown (Settings → Workflow renames; blank = standard name).</summary>
    private async Task<Dictionary<string, string>> StatusNamesAsync(CancellationToken cancellationToken)
    {
        var labels = await db.StatusLabels.AsNoTracking().Where(l => l.Record == StatusRecord.Lead)
            .ToDictionaryAsync(l => l.StatusKey, l => l.DisplayName, cancellationToken).ConfigureAwait(false);
        return Statuses.Of(StatusRecord.Lead).ToDictionary(s => s.Key, s => labels.GetValueOrDefault(s.Key, s.DefaultName));
    }

    private async Task<bool> FollowUpRequiredAsync(CancellationToken cancellationToken) =>
        await db.WorkflowSettings.AsNoTracking().Select(w => (bool?)w.FollowUpRequired).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
        ?? true;

    /// <summary>The person's branch state, else the company's (most enquiries come from nearby).</summary>
    private async Task<string?> DefaultStateCodeAsync(EffectivePermissions me, CancellationToken cancellationToken)
    {
        var branchId = me.UserId is { } userId
            ? await db.Users.AsNoTracking().Where(u => u.Id == userId).Select(u => u.DefaultBranchId).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
            : null;
        var branchState = branchId is null
            ? null
            : await db.Branches.AsNoTracking().Where(b => b.Id == branchId).Select(b => b.StateCode).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        return branchState
            ?? await db.Companies.AsNoTracking().Where(c => c.Id == db.CurrentCompanyId).Select(c => c.StateCode).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
    }

    /// <summary>A lead source from the list. A switched-off source may stay on a lead that already has it.</summary>
    private async Task CheckSourceAsync(long sourceId, long? currentId, CancellationToken cancellationToken)
    {
        if (!await db.MasterItems.AnyAsync(m => m.Id == sourceId && m.List == MasterList.LeadSource && (m.IsActive || m.Id == currentId), cancellationToken).ConfigureAwait(false))
        {
            throw new InputValidationException("sourceId", "Choose where the enquiry came from.");
        }
    }

    /// <summary>An active person of this company. A switched-off person may stay on a lead that already has them.</summary>
    private async Task CheckPersonAsync(long userId, long? currentId, CancellationToken cancellationToken)
    {
        if (!await db.Users.AnyAsync(u => u.Id == userId && u.CompanyId == db.CurrentCompanyId && !u.IsSuperAdmin && (u.IsActive || u.Id == currentId), cancellationToken).ConfigureAwait(false))
        {
            throw new InputValidationException("assignedToId", "Choose who looks after this lead.");
        }
    }

    /// <summary>Follow-up rule (spec §2.8): needed while open when the setting is on; a new or changed date is today or later.</summary>
    private async Task CheckFollowUpAsync(DateOnly? date, DateOnly? current, CancellationToken cancellationToken)
    {
        if (date is null)
        {
            if (await FollowUpRequiredAsync(cancellationToken).ConfigureAwait(false))
            {
                throw new InputValidationException("nextFollowUpDate", "Pick the next follow-up date.");
            }

            return;
        }

        if (date != current && date < IndiaTime.DateOf(clock.UtcNow))
        {
            throw new InputValidationException("nextFollowUpDate", "Pick today or a later date.");
        }
    }

    private async Task<Dictionary<long, string>> UserNamesAsync(IEnumerable<long?> ids, CancellationToken cancellationToken)
    {
        var wanted = ids.OfType<long>().Distinct().ToList();
        return wanted.Count == 0
            ? []
            : await db.Users.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking()
                .Where(u => wanted.Contains(u.Id))
                .ToDictionaryAsync(u => u.Id, u => u.FullName, cancellationToken).ConfigureAwait(false);
    }

    private async Task<LeadDto> ToDtoAsync(EffectivePermissions me, Lead l, CancellationToken cancellationToken)
    {
        var people = await UserNamesAsync([l.AssignedToId, l.CreatedById], cancellationToken).ConfigureAwait(false);
        long?[] itemIds = [l.SourceId, l.LostReasonId];
        var items = await db.MasterItems.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking()
            .Where(m => itemIds.Contains(m.Id))
            .ToDictionaryAsync(m => m.Id, m => m.Name, cancellationToken).ConfigureAwait(false);
        return new LeadDto(
            l.Id,
            l.Number,
            l.SourceId,
            items.GetValueOrDefault(l.SourceId),
            l.BusinessName,
            l.ContactName,
            l.Mobile,
            l.Email,
            l.City,
            l.StateCode,
            l.AssignedToId!.Value,
            people.GetValueOrDefault(l.AssignedToId!.Value),
            l.Notes,
            l.Status.ToString(),
            l.LostReasonId,
            l.LostReasonId is { } r ? items.GetValueOrDefault(r) : null,
            l.NextFollowUpDate,
            l.CreatedAtUtc,
            l.CreatedById is { } c ? people.GetValueOrDefault(c) : null,
            me.Can(Permissions.Leads, PermissionActions.Edit),
            me.Can(Permissions.Leads, PermissionActions.Delete) && l.Status == LeadStatus.New,
            l.Version);
    }
}

/// <summary>Leads have Attachments and an Activity timeline (task 1.1 page kit).</summary>
internal sealed class LeadRecordType(AppDbContext db, ICurrentPermissions permissions) : IRecordType
{
    public string Key => Lead.RecordKey;

    public string ScreenKey => Permissions.Leads;

    public async Task<bool> IsVisibleAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        return await db.Leads.WithinScope(me, Permissions.Leads).AnyAsync(l => l.Id == id, cancellationToken).ConfigureAwait(false);
    }
}

/// <summary>Top-bar search: leads by number, showroom, contact or mobile (only leads the person may see).</summary>
internal sealed class LeadSearchProvider(AppDbContext db, ICurrentPermissions permissions, ITextSearch search) : IGlobalSearchProvider
{
    public string Group => "Leads";

    public int Order => 20;

    public async Task<IReadOnlyList<SearchHitDto>> SearchAsync(string term, int take, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        if (!me.Can(Permissions.Leads, PermissionActions.View))
        {
            return [];
        }

        var digits = User.TryNormalizeMobile(term);
        var query = db.Leads.AsNoTracking().WithinScope(me, Permissions.Leads);
        query = digits is not null
            ? query.Where(l => l.Mobile == digits)
            : search.Apply(query, term, l => l.Number, l => l.BusinessName, l => l.ContactName, l => l.Mobile);
        var rows = await query.OrderByDescending(l => l.Id).Take(take)
            .Select(l => new { l.Id, l.Number, l.BusinessName, l.ContactName, l.Mobile })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        return [.. rows.Select(r => new SearchHitDto(r.BusinessName, $"{r.Number} · {r.ContactName} · {r.Mobile}", $"/leads/{r.Id}"))];
    }
}

/// <summary>A lead source or lost reason used by a lead (even a deleted one) cannot be deleted, only switched off.</summary>
internal sealed class LeadsUseListItems(AppDbContext db) : IUsageCheck<MasterItem>
{
    public async Task<IReadOnlySet<long>> FindUsedAsync(IReadOnlyCollection<long> ids, CancellationToken cancellationToken)
    {
        var leads = db.Leads.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking();
        var sources = await leads.Where(l => ids.Contains(l.SourceId)).Select(l => l.SourceId).Distinct()
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        long?[] wanted = [.. ids.Select(id => (long?)id)];
        var reasons = await leads.Where(l => wanted.Contains(l.LostReasonId)).Select(l => l.LostReasonId!.Value).Distinct()
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        return sources.Concat(reasons).ToHashSet();
    }
}
