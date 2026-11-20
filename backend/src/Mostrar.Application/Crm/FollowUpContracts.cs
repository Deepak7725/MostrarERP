using FluentValidation;
using Mostrar.Domain.Crm;
using Mostrar.Domain.Records;

namespace Mostrar.Application.Crm;

// My follow-ups (task 1.3, spec §3). Decided 20 Nov 2026: a follow-up is the lead's own Next follow-up date (no separate
// follow-up records). The page lists open leads due up to 7 days ahead; "Done" logs what happened, can change the
// status and sets the next date, in one save. Rights come from the "Follow-ups" permission row (View to see, Edit for Done).

public static class FollowUpRules
{
    /// <summary>How far ahead the Upcoming group looks (decided 20 Nov 2026).</summary>
    public const int UpcomingDays = 7;

    /// <summary>The page shows at most this many leads (oldest dates first).</summary>
    public const int MaxItems = 500;

    /// <summary>The last note on a card is cut to this many characters.</summary>
    public const int LastNoteLength = 140;
}

/// <summary>The latest call, visit, WhatsApp or note logged on the lead (cut to one line).</summary>
public sealed record LastActivityDto(string Kind, string Text, DateTime AtUtc);

/// <summary>One card on My follow-ups. <see cref="Status"/> is the status key.</summary>
public sealed record FollowUpItemDto(
    long Id,
    string Number,
    string BusinessName,
    string ContactName,
    string Mobile,
    string? City,
    string? AssignedTo,
    string Status,
    DateOnly NextFollowUpDate,
    int Version,
    LastActivityDto? LastActivity);

/// <param name="Today">Today in India; dates before it are overdue.</param>
/// <param name="HasMore">True when more than <see cref="FollowUpRules.MaxItems"/> leads are due.</param>
public sealed record FollowUpsDto(DateOnly Today, IReadOnlyList<FollowUpItemDto> Items, bool HasMore);

/// <summary>What the follow-ups page and the "Follow-up done" box need.</summary>
/// <param name="CanPickPerson">False for people who see only their own follow-ups (no Person filter).</param>
/// <param name="FollowUpRequired">Settings → Workflow rule: an open lead must have a next follow-up date.</param>
public sealed record FollowUpOptionsDto(
    IReadOnlyList<OptionDto> People,
    bool CanPickPerson,
    IReadOnlyList<StatusOptionDto> Statuses,
    IReadOnlyList<OptionDto> LostReasons,
    bool FollowUpRequired);

/// <summary>A follow-up was done: what happened, an optional new status and the next date.</summary>
/// <param name="Kind">Call, Visit, WhatsApp or Note.</param>
/// <param name="Status">Empty = keep the status.</param>
/// <param name="LostReasonId">Required when <paramref name="Status"/> is Lost.</param>
/// <param name="NextFollowUpDate">Today or later; not used when the lead becomes Lost.</param>
public sealed record FollowUpDoneRequest(string Kind, string Text, string? Status, long? LostReasonId, DateOnly? NextFollowUpDate, int? Version);

public sealed class FollowUpDoneRequestValidator : AbstractValidator<FollowUpDoneRequest>
{
    public FollowUpDoneRequestValidator()
    {
        RuleFor(x => x.Kind)
            .Must(k => Enum.TryParse<ActivityKind>(k, ignoreCase: true, out var kind) && ActivityEntry.IsTyped(kind))
            .WithMessage("Choose call, visit, WhatsApp or note.");
        RuleFor(x => x.Text).NotEmpty().WithMessage("Write what happened.")
            .MaximumLength(ActivityEntry.TextMaxLength).WithMessage($"Keep it under {ActivityEntry.TextMaxLength} characters.");
        RuleFor(x => x.Status)
            .Must(s => Enum.TryParse<LeadStatus>(s, ignoreCase: false, out var status) && Lead.CanSetByHand(status))
            .When(x => !string.IsNullOrWhiteSpace(x.Status)).WithMessage("Choose a status.");
        RuleFor(x => x.LostReasonId).NotNull().GreaterThan(0)
            .When(x => x.Status == nameof(LeadStatus.Lost)).WithMessage("Choose why the lead was lost.");
        RuleFor(x => x.Version).NotNull().WithMessage("The version of the record you edited is missing. Reload and try again.");
    }
}
