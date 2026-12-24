using FluentValidation;
using Mostrar.Domain.Masters;
using Mostrar.Domain.Workflow;

namespace Mostrar.Application.Settings;

// Settings → Workflow, Templates and Notifications (task 0.11, spec §2.8–2.10). Permission: Permissions.SettingsWorkflow.
// These pages only store the settings; the modules that use them (quotations, job cards, alerts in 1.11) read them later.

/// <param name="AdvancePercent">0 = no advance rule.</param>
public sealed record WorkflowRulesDto(int QuoteValidityDays, decimal AdvancePercent, bool AllowNegativeStock, bool FollowUpRequired, int MaxAttachmentMb, int Version);

public sealed record SaveWorkflowRulesRequest(int QuoteValidityDays, decimal AdvancePercent, bool AllowNegativeStock, bool FollowUpRequired, int MaxAttachmentMb, int? Version);

/// <param name="InUse">Used somewhere, so it can only be switched off, not deleted.</param>
public sealed record ProductionStageDto(long Id, string Name, int SortOrder, decimal StandardDays, bool IsActive, bool InUse, int Version, bool IsQc);

/// <param name="Version">Required when editing; leave out when adding.</param>
/// <param name="IsQc">The QC check stage (Pass / Rework on the board).</param>
public sealed record SaveProductionStageRequest(string Name, decimal StandardDays, bool IsActive, int? Version, bool IsQc = false);

/// <param name="Direction">"up" or "down".</param>
public sealed record MoveProductionStageRequest(string Direction);

/// <param name="CustomName">The company's own name; null = the standard name is shown.</param>
public sealed record StatusNameDto(string Key, string DefaultName, string? CustomName);

/// <param name="Key">The <see cref="StatusRecord"/> name, used in URLs (for example "SalesOrder").</param>
public sealed record StatusRecordDto(string Key, string Name, IReadOnlyList<StatusNameDto> Statuses);

/// <param name="CustomName">Blank or null = back to the standard name.</param>
public sealed record StatusNameChange(string Key, string? CustomName);

/// <summary>The names of one record's statuses; statuses left out keep their current name.</summary>
public sealed record SaveStatusNamesRequest(IReadOnlyList<StatusNameChange> Names);

public interface IWorkflowSettingsService
{
    Task<WorkflowRulesDto> GetRulesAsync(CancellationToken cancellationToken);

    Task<WorkflowRulesDto> SaveRulesAsync(SaveWorkflowRulesRequest request, CancellationToken cancellationToken);

    /// <summary>All stages (on and off) in production order.</summary>
    Task<IReadOnlyList<ProductionStageDto>> StagesAsync(CancellationToken cancellationToken);

    /// <summary>New stages go to the end.</summary>
    Task<ProductionStageDto> CreateStageAsync(SaveProductionStageRequest request, CancellationToken cancellationToken);

    /// <summary>At least one stage must stay on.</summary>
    Task<ProductionStageDto> UpdateStageAsync(long id, SaveProductionStageRequest request, CancellationToken cancellationToken);

    /// <summary>Only an unused stage can be deleted, and never the last one that is on.</summary>
    Task DeleteStageAsync(long id, CancellationToken cancellationToken);

    /// <summary>Swaps the stage with its neighbour and returns the stages in their new order.</summary>
    Task<IReadOnlyList<ProductionStageDto>> MoveStageAsync(long id, MoveProductionStageRequest request, CancellationToken cancellationToken);

    Task<IReadOnlyList<StatusRecordDto>> StatusNamesAsync(CancellationToken cancellationToken);

    /// <summary>Names must be unique within the record (custom and standard names alike).</summary>
    Task<StatusRecordDto> SaveStatusNamesAsync(StatusRecord record, SaveStatusNamesRequest request, CancellationToken cancellationToken);
}

/// <param name="Document">The <see cref="PrintDocument"/> name, used in URLs.</param>
/// <param name="Logo">"Left", "Centre" or "Right".</param>
/// <param name="Uses">The options this document prints ("logo", "signature", "bankDetails", "terms"); the screen shows only these and the footer.</param>
public sealed record PrintLayoutDto(
    string Document,
    string Name,
    string Logo,
    bool ShowSignature,
    bool ShowBankDetails,
    string? Terms,
    string? Footer,
    int Version,
    IReadOnlyList<string> Uses);

public sealed record SavePrintLayoutRequest(string Logo, bool ShowSignature, bool ShowBankDetails, string? Terms, string? Footer, int? Version);

/// <param name="Kind">The <see cref="MessageKind"/> name, used in URLs.</param>
/// <param name="UsesEmail">False when the message only opens in WhatsApp; the screen then hides the email texts.</param>
/// <param name="Placeholders">The blanks this message may use, for example "{CustomerName}".</param>
public sealed record MessageTemplateDto(
    string Kind,
    string Name,
    IReadOnlyList<string> Placeholders,
    string WhatsAppText,
    string EmailSubject,
    string EmailBody,
    int Version,
    bool UsesEmail);

public sealed record SaveMessageTemplateRequest(string WhatsAppText, string EmailSubject, string EmailBody, int? Version);

public interface ITemplateSettingsService
{
    Task<IReadOnlyList<PrintLayoutDto>> PrintLayoutsAsync(CancellationToken cancellationToken);

    Task<PrintLayoutDto> SavePrintLayoutAsync(PrintDocument document, SavePrintLayoutRequest request, CancellationToken cancellationToken);

    Task<IReadOnlyList<MessageTemplateDto>> MessagesAsync(CancellationToken cancellationToken);

    /// <summary>A blank the message does not know (for example "{Custmer}") is refused beside its field.</summary>
    Task<MessageTemplateDto> SaveMessageAsync(MessageKind kind, SaveMessageTemplateRequest request, CancellationToken cancellationToken);
}

/// <param name="Kind">The <see cref="AlertKind"/> name, used in URLs.</param>
/// <param name="When">Plain words; "{days}" stands for <paramref name="Days"/>.</param>
/// <param name="Timing">"None", "DaysBefore" or "DaysAfter".</param>
/// <param name="CanNotifyResponsible">The record has a person responsible who can receive it.</param>
public sealed record AlertRuleDto(
    string Kind,
    string Name,
    string When,
    string Timing,
    bool CanNotifyResponsible,
    bool IsOn,
    bool NotifyResponsible,
    int? Days,
    IReadOnlyList<long> RoleIds,
    IReadOnlyList<long> UserIds,
    int Version);

public sealed record RecipientOptionDto(long Id, string Name);

/// <param name="Roles">The company's roles, for the recipient picker.</param>
/// <param name="Users">Active users, for the recipient picker.</param>
public sealed record NotificationSettingsDto(IReadOnlyList<AlertRuleDto> Alerts, IReadOnlyList<RecipientOptionDto> Roles, IReadOnlyList<RecipientOptionDto> Users);

public sealed record SaveAlertRuleRequest(
    bool IsOn,
    bool NotifyResponsible,
    int? Days,
    IReadOnlyList<long> RoleIds,
    IReadOnlyList<long> UserIds,
    int? Version);

public interface INotificationSettingsService
{
    Task<NotificationSettingsDto> GetAsync(CancellationToken cancellationToken);

    /// <summary>An alert that is on needs at least one recipient. Deleted roles drop out of the lists.</summary>
    Task<AlertRuleDto> SaveAsync(AlertKind kind, SaveAlertRuleRequest request, CancellationToken cancellationToken);
}

/// <summary>Case-insensitive match of an enum key in a URL ("SalesOrder", "salesorder"). Numbers are not accepted.</summary>
public static class EnumKey
{
    public static bool TryParse<T>(string? key, out T value)
        where T : struct, Enum
    {
        value = default;
        return !string.IsNullOrWhiteSpace(key) && !int.TryParse(key, out _)
            && Enum.TryParse(key, ignoreCase: true, out value) && Enum.IsDefined(value);
    }
}

public sealed class SaveWorkflowRulesRequestValidator : AbstractValidator<SaveWorkflowRulesRequest>
{
    public SaveWorkflowRulesRequestValidator()
    {
        RuleFor(x => x.QuoteValidityDays).InclusiveBetween(1, WorkflowSettings.MaxQuoteValidityDays)
            .WithMessage($"Enter 1 to {WorkflowSettings.MaxQuoteValidityDays} days.");
        RuleFor(x => x.MaxAttachmentMb).InclusiveBetween(1, WorkflowSettings.MaxAttachmentMbLimit)
            .WithMessage($"Enter 1 to {WorkflowSettings.MaxAttachmentMbLimit} MB.");
        RuleFor(x => x.AdvancePercent).InclusiveBetween(0m, 100m).WithMessage("Enter a % from 0 to 100.")
            .Must(r => decimal.Round(r, 2) == r).WithMessage("Use at most two decimals.");
        RuleFor(x => x.Version).NotNull().WithMessage("The version of the record you edited is missing. Reload and try again.");
    }
}

public sealed class SaveProductionStageRequestValidator : AbstractValidator<SaveProductionStageRequest>
{
    public SaveProductionStageRequestValidator()
    {
        RuleFor(x => x.Name).NotEmpty().WithMessage("Enter a name.").MaximumLength(ProductionStage.NameMaxLength);
        RuleFor(x => x.StandardDays).Must(ProductionStage.IsValidDays).WithMessage("Enter the standard days in half-day steps, from 0.5 to 365.");
    }
}

public sealed class MoveProductionStageRequestValidator : AbstractValidator<MoveProductionStageRequest>
{
    public MoveProductionStageRequestValidator()
    {
        RuleFor(x => x.Direction).Must(d => d is "up" or "down").WithMessage("Move up or down.");
    }
}

public sealed class SaveStatusNamesRequestValidator : AbstractValidator<SaveStatusNamesRequest>
{
    public SaveStatusNamesRequestValidator()
    {
        RuleFor(x => x.Names).NotNull();
        RuleForEach(x => x.Names).ChildRules(n =>
        {
            n.RuleFor(x => x.Key).NotEmpty();
            n.RuleFor(x => x.CustomName).MaximumLength(StatusLabel.NameMaxLength).WithMessage($"Use at most {StatusLabel.NameMaxLength} characters.");
        });
    }
}

public sealed class SavePrintLayoutRequestValidator : AbstractValidator<SavePrintLayoutRequest>
{
    public SavePrintLayoutRequestValidator()
    {
        RuleFor(x => x.Logo).Must(l => l is "Left" or "Centre" or "Right").WithMessage("Choose where the logo goes.");
        RuleFor(x => x.Terms).MaximumLength(PrintLayout.TermsMaxLength).WithMessage($"Use at most {PrintLayout.TermsMaxLength} characters.");
        RuleFor(x => x.Footer).MaximumLength(PrintLayout.FooterMaxLength).WithMessage($"Use at most {PrintLayout.FooterMaxLength} characters.");
        RuleFor(x => x.Version).NotNull().WithMessage("The version of the record you edited is missing. Reload and try again.");
    }
}

public sealed class SaveMessageTemplateRequestValidator : AbstractValidator<SaveMessageTemplateRequest>
{
    public SaveMessageTemplateRequestValidator()
    {
        RuleFor(x => x.WhatsAppText).NotEmpty().WithMessage("Enter the WhatsApp text.").MaximumLength(MessageTemplate.WhatsAppMaxLength)
            .WithMessage($"Use at most {MessageTemplate.WhatsAppMaxLength} characters.");
        RuleFor(x => x.EmailSubject).NotEmpty().WithMessage("Enter the email subject.").MaximumLength(MessageTemplate.SubjectMaxLength)
            .WithMessage($"Use at most {MessageTemplate.SubjectMaxLength} characters.");
        RuleFor(x => x.EmailBody).NotEmpty().WithMessage("Enter the email text.").MaximumLength(MessageTemplate.BodyMaxLength)
            .WithMessage($"Use at most {MessageTemplate.BodyMaxLength} characters.");
        RuleFor(x => x.Version).NotNull().WithMessage("The version of the record you edited is missing. Reload and try again.");
    }
}

public sealed class SaveAlertRuleRequestValidator : AbstractValidator<SaveAlertRuleRequest>
{
    public SaveAlertRuleRequestValidator()
    {
        RuleFor(x => x.Days).InclusiveBetween(0, Alerts.MaxDays).When(x => x.Days is not null).WithMessage($"Enter 0 to {Alerts.MaxDays} days.");
        RuleFor(x => x.RoleIds).NotNull();
        RuleFor(x => x.UserIds).NotNull();
        RuleFor(x => x.Version).NotNull().WithMessage("The version of the record you edited is missing. Reload and try again.");
    }
}
