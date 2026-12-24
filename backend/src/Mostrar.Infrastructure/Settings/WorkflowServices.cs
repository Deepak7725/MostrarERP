using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Errors;
using Mostrar.Application.Settings;
using Mostrar.Domain.Masters;
using Mostrar.Domain.Workflow;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Infrastructure.Settings;

/// <summary>Settings → Workflow: rules, production stages and status names (task 0.11, spec §2.8).</summary>
internal sealed class WorkflowSettingsService(AppDbContext db, UsageChecker usage) : IWorkflowSettingsService
{
    private const string LastStageOn = "At least one production stage must stay on.";

    public async Task<WorkflowRulesDto> GetRulesAsync(CancellationToken cancellationToken)
    {
        await WorkflowDefaults.EnsureAsync(db, cancellationToken).ConfigureAwait(false);
        var s = await db.WorkflowSettings.AsNoTracking().SingleAsync(cancellationToken).ConfigureAwait(false);
        return ToDto(s);
    }

    public async Task<WorkflowRulesDto> SaveRulesAsync(SaveWorkflowRulesRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        await WorkflowDefaults.EnsureAsync(db, cancellationToken).ConfigureAwait(false);
        var s = await db.WorkflowSettings.SingleAsync(cancellationToken).ConfigureAwait(false);
        Concurrency.Expect(db, s, request.Version);
        DomainRules.Apply(() => s.Update(request.QuoteValidityDays, request.AdvancePercent, request.AllowNegativeStock, request.FollowUpRequired, request.MaxAttachmentMb));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return ToDto(s);
    }

    public async Task<IReadOnlyList<ProductionStageDto>> StagesAsync(CancellationToken cancellationToken)
    {
        var stages = await Ordered(db.ProductionStages.AsNoTracking()).ToListAsync(cancellationToken).ConfigureAwait(false);
        return await ToDtosAsync(stages, cancellationToken).ConfigureAwait(false);
    }

    public async Task<ProductionStageDto> CreateStageAsync(SaveProductionStageRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var existing = await db.ProductionStages.ToListAsync(cancellationToken).ConfigureAwait(false);
        if (existing.Count >= ProductionStage.MaxStages)
        {
            throw new BusinessRuleException($"You can have up to {ProductionStage.MaxStages} stages. Delete or reuse one first.");
        }

        var stage = DomainRules.Apply(() =>
        {
            var s = new ProductionStage(0, request.Name, existing.Count == 0 ? 1 : existing.Max(x => x.SortOrder) + 1, request.StandardDays);
            s.SetActive(request.IsActive);
            s.SetQc(request.IsQc);
            return s;
        });
        EnsureUnique(existing, stage.Name, null);
        db.ProductionStages.Add(stage);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return ToDto(stage, inUse: false);
    }

    public async Task<ProductionStageDto> UpdateStageAsync(long id, SaveProductionStageRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var existing = await db.ProductionStages.ToListAsync(cancellationToken).ConfigureAwait(false);
        var stage = existing.SingleOrDefault(s => s.Id == id) ?? throw new NotFoundException("That stage was not found.");
        Concurrency.Expect(db, stage, request.Version);
        DomainRules.Apply(() => stage.Update(request.Name, request.StandardDays));
        EnsureUnique(existing, stage.Name, id);
        if (!request.IsActive && !existing.Any(s => s.Id != id && s.IsActive))
        {
            throw new BusinessRuleException(LastStageOn);
        }

        stage.SetActive(request.IsActive);
        stage.SetQc(request.IsQc);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return ToDto(stage, await usage.IsUsedAsync<ProductionStage>(id, cancellationToken).ConfigureAwait(false));
    }

    public async Task DeleteStageAsync(long id, CancellationToken cancellationToken)
    {
        var existing = await db.ProductionStages.ToListAsync(cancellationToken).ConfigureAwait(false);
        var stage = existing.SingleOrDefault(s => s.Id == id) ?? throw new NotFoundException("That stage was not found.");
        if (await usage.IsUsedAsync<ProductionStage>(id, cancellationToken).ConfigureAwait(false))
        {
            throw new BusinessRuleException("This stage is in use, so it cannot be deleted. Switch it off instead.");
        }

        if (stage.IsActive && !existing.Any(s => s.Id != id && s.IsActive))
        {
            throw new BusinessRuleException(LastStageOn);
        }

        db.ProductionStages.Remove(stage);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
    }

    public async Task<IReadOnlyList<ProductionStageDto>> MoveStageAsync(long id, MoveProductionStageRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var stages = await Ordered(db.ProductionStages).ToListAsync(cancellationToken).ConfigureAwait(false);
        var stage = stages.SingleOrDefault(s => s.Id == id) ?? throw new NotFoundException("That stage was not found.");

        // Number the stages 1, 2, 3… first (older rows may share a number), then swap with the neighbour.
        for (var n = 0; n < stages.Count; n++)
        {
            if (stages[n].SortOrder != n + 1)
            {
                stages[n].SetSortOrder(n + 1);
            }
        }

        var at = stages.IndexOf(stage);
        var other = request.Direction == "up" ? at - 1 : at + 1;
        if (other >= 0 && other < stages.Count)
        {
            var neighbour = stages[other];
            var order = stage.SortOrder;
            stage.SetSortOrder(neighbour.SortOrder);
            neighbour.SetSortOrder(order);
        }

        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await ToDtosAsync([.. stages.OrderBy(s => s.SortOrder)], cancellationToken).ConfigureAwait(false);
    }

    public async Task<IReadOnlyList<StatusRecordDto>> StatusNamesAsync(CancellationToken cancellationToken)
    {
        var labels = await db.StatusLabels.AsNoTracking().ToListAsync(cancellationToken).ConfigureAwait(false);
        return [.. Statuses.Records.Select(r => ToDto(r.Record, labels))];
    }

    public async Task<StatusRecordDto> SaveStatusNamesAsync(StatusRecord record, SaveStatusNamesRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var labels = await db.StatusLabels.Where(l => l.Record == record).ToListAsync(cancellationToken).ConfigureAwait(false);
        var statuses = Statuses.Of(record).ToList();

        // The names after this save: the change if given, otherwise the current name.
        var changes = new Dictionary<string, string?>(StringComparer.Ordinal);
        for (var i = 0; i < request.Names.Count; i++)
        {
            var change = request.Names[i];
            var status = statuses.SingleOrDefault(s => s.Key == change.Key)
                ?? throw new InputValidationException($"names[{i}].key", "That status does not exist.");
            var name = string.IsNullOrWhiteSpace(change.CustomName) ? null : change.CustomName.Trim();
            changes[status.Key] = name == status.DefaultName ? null : name;
        }

        var shown = statuses.Select(s => (s.Key, Name: changes.TryGetValue(s.Key, out var c)
            ? c ?? s.DefaultName
            : labels.SingleOrDefault(l => l.StatusKey == s.Key)?.DisplayName ?? s.DefaultName)).ToList();
        foreach (var (key, name) in shown)
        {
            var clash = shown.FirstOrDefault(x => x.Key != key && string.Equals(x.Name, name, StringComparison.OrdinalIgnoreCase));
            if (clash.Key is not null && changes.ContainsKey(key))
            {
                var index = request.Names.ToList().FindIndex(n => n.Key == key);
                throw new InputValidationException($"names[{index}].customName", $"\"{name}\" is already the name of another status.");
            }
        }

        foreach (var (key, name) in changes)
        {
            var label = labels.SingleOrDefault(l => l.StatusKey == key);
            if (name is null)
            {
                if (label is not null)
                {
                    db.StatusLabels.Remove(label);
                    labels.Remove(label);
                }
            }
            else if (label is null)
            {
                var added = DomainRules.Apply(() => new StatusLabel(0, record, key, name));
                db.StatusLabels.Add(added);
                labels.Add(added);
            }
            else
            {
                DomainRules.Apply(() => label.Rename(name));
            }
        }

        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return ToDto(record, labels);
    }

    private static IQueryable<ProductionStage> Ordered(IQueryable<ProductionStage> query) =>
        query.OrderBy(s => s.SortOrder).ThenBy(s => s.Name).ThenBy(s => s.Id);

    private static void EnsureUnique(List<ProductionStage> existing, string name, long? exceptId)
    {
        if (existing.Any(s => s.Id != exceptId && string.Equals(s.Name, name, StringComparison.OrdinalIgnoreCase)))
        {
            throw new InputValidationException("name", $"There is already a stage called \"{name}\".");
        }
    }

    private async Task<IReadOnlyList<ProductionStageDto>> ToDtosAsync(List<ProductionStage> stages, CancellationToken cancellationToken)
    {
        var used = await usage.UsedAsync<ProductionStage>([.. stages.Select(s => s.Id)], cancellationToken).ConfigureAwait(false);
        return [.. stages.Select(s => ToDto(s, used.Contains(s.Id)))];
    }

    private static ProductionStageDto ToDto(ProductionStage s, bool inUse) =>
        new(s.Id, s.Name, s.SortOrder, s.StandardDays, s.IsActive, inUse, s.Version, s.IsQc);

    private static WorkflowRulesDto ToDto(WorkflowSettings s) =>
        new(s.QuoteValidityDays, s.AdvancePercent, s.AllowNegativeStock, s.FollowUpRequired, s.MaxAttachmentMb, s.Version);

    private static StatusRecordDto ToDto(StatusRecord record, IReadOnlyCollection<StatusLabel> labels) =>
        new(
            record.ToString(),
            Statuses.Records.Single(r => r.Record == record).Name,
            [.. Statuses.Of(record).Select(s => new StatusNameDto(
                s.Key, s.DefaultName, labels.SingleOrDefault(l => l.Record == record && l.StatusKey == s.Key)?.DisplayName))]);
}

/// <summary>Settings → Templates: print options and customer message texts (task 0.11, spec §2.9).</summary>
internal sealed class TemplateSettingsService(AppDbContext db) : ITemplateSettingsService
{
    public async Task<IReadOnlyList<PrintLayoutDto>> PrintLayoutsAsync(CancellationToken cancellationToken)
    {
        await WorkflowDefaults.EnsureAsync(db, cancellationToken).ConfigureAwait(false);
        var layouts = await db.PrintLayouts.AsNoTracking().ToListAsync(cancellationToken).ConfigureAwait(false);
        return [.. PrintLayout.Documents.Select(d => layouts.SingleOrDefault(l => l.Document == d.Document)).OfType<PrintLayout>().Select(ToDto)];
    }

    public async Task<PrintLayoutDto> SavePrintLayoutAsync(PrintDocument document, SavePrintLayoutRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        await WorkflowDefaults.EnsureAsync(db, cancellationToken).ConfigureAwait(false);
        var layout = await db.PrintLayouts.SingleAsync(l => l.Document == document, cancellationToken).ConfigureAwait(false);
        Concurrency.Expect(db, layout, request.Version);
        DomainRules.Apply(() => layout.Update(Enum.Parse<LogoPosition>(request.Logo), request.ShowSignature, request.ShowBankDetails, request.Terms, request.Footer));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return ToDto(layout);
    }

    public async Task<IReadOnlyList<MessageTemplateDto>> MessagesAsync(CancellationToken cancellationToken)
    {
        await WorkflowDefaults.EnsureAsync(db, cancellationToken).ConfigureAwait(false);
        var messages = await db.MessageTemplates.AsNoTracking().ToListAsync(cancellationToken).ConfigureAwait(false);
        return [.. MessageTexts.Kinds.Select(k => messages.SingleOrDefault(m => m.Kind == k.Kind)).OfType<MessageTemplate>().Select(ToDto)];
    }

    public async Task<MessageTemplateDto> SaveMessageAsync(MessageKind kind, SaveMessageTemplateRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        CheckPlaceholders(kind, "whatsAppText", request.WhatsAppText);
        CheckPlaceholders(kind, "emailSubject", request.EmailSubject);
        CheckPlaceholders(kind, "emailBody", request.EmailBody);

        await WorkflowDefaults.EnsureAsync(db, cancellationToken).ConfigureAwait(false);
        var message = await db.MessageTemplates.SingleAsync(m => m.Kind == kind, cancellationToken).ConfigureAwait(false);
        Concurrency.Expect(db, message, request.Version);
        DomainRules.Apply(() => message.Update(request.WhatsAppText, request.EmailSubject, request.EmailBody));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return ToDto(message);
    }

    private static void CheckPlaceholders(MessageKind kind, string field, string text)
    {
        var unknown = MessageTexts.UnknownPlaceholders(kind, text ?? string.Empty);
        if (unknown.Count > 0)
        {
            throw new InputValidationException(
                field, $"{string.Join(", ", unknown)} is not a blank this message knows. Use: {string.Join(" ", MessageTexts.Placeholders(kind))}");
        }
    }

    private static PrintLayoutDto ToDto(PrintLayout l)
    {
        var (_, name, uses) = PrintLayout.Documents.Single(d => d.Document == l.Document);
        return new PrintLayoutDto(l.Document.ToString(), name, l.Logo.ToString(), l.ShowSignature, l.ShowBankDetails, l.Terms, l.Footer, l.Version,
            [.. Enum.GetValues<PrintOptions>().Where(o => o != PrintOptions.None && uses.HasFlag(o)).Select(o => JsonNamingPolicy.CamelCase.ConvertName(o.ToString()))]);
    }

    private static MessageTemplateDto ToDto(MessageTemplate m) =>
        new(m.Kind.ToString(), MessageTexts.Kinds.Single(k => k.Kind == m.Kind).Name, MessageTexts.Placeholders(m.Kind),
            m.WhatsAppText, m.EmailSubject, m.EmailBody, m.Version, MessageTexts.UsesEmail(m.Kind));
}

/// <summary>Settings → Notifications: who gets each alert, how and when (task 0.11, spec §2.10).</summary>
internal sealed class NotificationSettingsService(AppDbContext db) : INotificationSettingsService
{
    public async Task<NotificationSettingsDto> GetAsync(CancellationToken cancellationToken)
    {
        await WorkflowDefaults.EnsureAsync(db, cancellationToken).ConfigureAwait(false);
        var rules = await db.AlertRules.AsNoTracking().Include(r => r.Recipients).ToListAsync(cancellationToken).ConfigureAwait(false);
        var roles = await db.Roles.AsNoTracking().OrderBy(r => r.Name)
            .Select(r => new RecipientOptionDto(r.Id, r.Name)).ToListAsync(cancellationToken).ConfigureAwait(false);
        var roleIds = roles.Select(r => r.Id).ToHashSet();

        // Active users, plus switched-off users who are still chosen somewhere (so their name can be shown and removed).
        var chosenUsers = rules.SelectMany(r => r.Recipients).Where(x => x.UserId is not null).Select(x => x.UserId!.Value).Distinct().ToList();
        var users = await CompanyUsers().Where(u => u.IsActive || chosenUsers.Contains(u.Id)).OrderBy(u => u.FullName)
            .Select(u => new RecipientOptionDto(u.Id, u.IsActive ? u.FullName : u.FullName + " (switched off)"))
            .ToListAsync(cancellationToken).ConfigureAwait(false);

        var alerts = Alerts.All.Select(a => rules.SingleOrDefault(r => r.Kind == a.Kind)).OfType<AlertRule>().Select(r => ToDto(r, roleIds)).ToList();
        return new NotificationSettingsDto(alerts, roles, users);
    }

    public async Task<AlertRuleDto> SaveAsync(AlertKind kind, SaveAlertRuleRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        await WorkflowDefaults.EnsureAsync(db, cancellationToken).ConfigureAwait(false);
        var rule = await db.AlertRules.Include(r => r.Recipients).SingleAsync(r => r.Kind == kind, cancellationToken).ConfigureAwait(false);
        Concurrency.Expect(db, rule, request.Version);

        var roleIds = request.RoleIds.Distinct().ToList();
        var liveRoles = await db.Roles.Where(r => roleIds.Contains(r.Id)).Select(r => r.Id).ToListAsync(cancellationToken).ConfigureAwait(false);
        if (liveRoles.Count != roleIds.Count)
        {
            throw new InputValidationException("roleIds", "Choose roles from the list.");
        }

        var userIds = request.UserIds.Distinct().ToList();
        var chosenBefore = rule.Recipients.Where(x => x.UserId is not null).Select(x => x.UserId!.Value).ToList();
        var okUsers = await CompanyUsers().Where(u => userIds.Contains(u.Id) && (u.IsActive || chosenBefore.Contains(u.Id)))
            .Select(u => u.Id).ToListAsync(cancellationToken).ConfigureAwait(false);
        if (okUsers.Count != userIds.Count)
        {
            throw new InputValidationException("userIds", "Choose active users from the list.");
        }

        DomainRules.Apply(() => rule.Update(
            request.IsOn, request.NotifyResponsible, request.Days, roleIds.Count + userIds.Count > 0));

        foreach (var old in rule.Recipients.ToList())
        {
            var keep = old.RoleId is { } r ? roleIds.Remove(r) : old.UserId is { } u && userIds.Remove(u);
            if (!keep)
            {
                db.AlertRecipients.Remove(old);
            }
        }

        foreach (var r in roleIds)
        {
            rule.Recipients.Add(AlertRecipient.ForRole(rule.CompanyId, r));
        }

        foreach (var u in userIds)
        {
            rule.Recipients.Add(AlertRecipient.ForUser(rule.CompanyId, u));
        }

        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        var d = Alerts.Of(rule.Kind);
        return new AlertRuleDto(
            rule.Kind.ToString(), d.Name, d.When, d.Timing.ToString(), d.Responsible, rule.IsOn, rule.NotifyResponsible,
            rule.Days, [.. request.RoleIds.Distinct()], [.. request.UserIds.Distinct()], rule.Version);
    }

    private IQueryable<Domain.Identity.User> CompanyUsers() =>
        db.Users.AsNoTracking().Where(u => !u.IsSuperAdmin && u.CompanyId == db.CurrentCompanyId);

    private static AlertRuleDto ToDto(AlertRule r, HashSet<long> liveRoleIds)
    {
        var d = Alerts.Of(r.Kind);
        var list = r.Recipients.ToList();
        return new AlertRuleDto(
            r.Kind.ToString(), d.Name, d.When, d.Timing.ToString(), d.Responsible, r.IsOn, r.NotifyResponsible, r.Days,
            [.. list.Where(x => x.RoleId is { } id && liveRoleIds.Contains(id)).Select(x => x.RoleId!.Value)],
            [.. list.Where(x => x.UserId is not null).Select(x => x.UserId!.Value)],
            r.Version);
    }
}

/// <summary>
/// Creates the starting workflow rules, print options, message texts and alert rules of a company when they are missing
/// (new install, or a database made before task 0.11). Safe to call at any time.
/// </summary>
public static class WorkflowDefaults
{
    public static async Task EnsureAsync(AppDbContext db, CancellationToken cancellationToken, long? companyId = null)
    {
        ArgumentNullException.ThrowIfNull(db);
        var company = companyId ?? db.CurrentCompanyId ?? throw new InvalidOperationException("Workflow settings need a company.");
        var hasRules = await db.WorkflowSettings.IgnoreQueryFilters([AppDbContext.CompanyFilter])
            .AnyAsync(s => s.CompanyId == company, cancellationToken).ConfigureAwait(false);
        var layouts = await db.PrintLayouts.IgnoreQueryFilters([AppDbContext.CompanyFilter]).Where(l => l.CompanyId == company)
            .Select(l => l.Document).ToListAsync(cancellationToken).ConfigureAwait(false);
        var messages = await db.MessageTemplates.IgnoreQueryFilters([AppDbContext.CompanyFilter]).Where(m => m.CompanyId == company)
            .Select(m => m.Kind).ToListAsync(cancellationToken).ConfigureAwait(false);
        var alerts = await db.AlertRules.IgnoreQueryFilters([AppDbContext.CompanyFilter]).Where(a => a.CompanyId == company)
            .Select(a => a.Kind).ToListAsync(cancellationToken).ConfigureAwait(false);

        var added = new List<object>();
        if (!hasRules)
        {
            added.Add(new WorkflowSettings(company));
        }

        added.AddRange(PrintLayout.Documents.Where(d => !layouts.Contains(d.Document)).Select(d => new PrintLayout(company, d.Document)));
        added.AddRange(MessageTexts.Kinds.Where(k => !messages.Contains(k.Kind)).Select(k => new MessageTemplate(company, k.Kind)));

        var missingAlerts = Alerts.All.Where(a => !alerts.Contains(a.Kind)).ToList();
        if (missingAlerts.Count > 0)
        {
            var roles = await db.Roles.IgnoreQueryFilters([AppDbContext.CompanyFilter]).Where(r => r.CompanyId == company && r.IsSystem)
                .Select(r => new { r.Id, r.Name, r.IsFullAccess }).ToListAsync(cancellationToken).ConfigureAwait(false);
            foreach (var definition in missingAlerts)
            {
                var rule = new AlertRule(company, definition.Kind);
                foreach (var name in definition.StartingRoles)
                {
                    var role = name == Domain.Identity.Role.Owner ? roles.FirstOrDefault(r => r.IsFullAccess) : roles.FirstOrDefault(r => r.Name == name);
                    if (role is not null)
                    {
                        rule.Recipients.Add(AlertRecipient.ForRole(company, role.Id));
                    }
                }

                added.Add(rule);
            }
        }

        if (added.Count == 0)
        {
            return;
        }

        db.AddRange(added);
        try
        {
            await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        }
        catch (DbUpdateException) when (db.Database.CurrentTransaction is null)
        {
            // Another request added the same rows at the same moment (unique index). Theirs are used.
            foreach (var entry in db.ChangeTracker.Entries().Where(e => e.State == EntityState.Added).ToList())
            {
                entry.State = EntityState.Detached;
            }
        }
    }
}
