using FluentValidation;
using Mostrar.Application.Exporting;
using Mostrar.Application.Paging;
using Mostrar.Domain.Crm;
using Mostrar.Domain.Identity;

namespace Mostrar.Application.Crm;

// Leads (task 1.2, spec §3). Decided 20 Nov 2026: short form, status mostly automatic, list only (no board).
// Status values travel as their keys ("New", "RequirementTaken", "Lost"…), the same keys Settings → Workflow renames.

/// <summary>One row of the Leads list.</summary>
public sealed record LeadListItemDto(
    long Id,
    string Number,
    DateTime CreatedAtUtc,
    string BusinessName,
    string ContactName,
    string Mobile,
    string? City,
    string? Source,
    string? AssignedTo,
    string Status,
    DateOnly? NextFollowUpDate);

/// <summary>Filters of the Leads list. <see cref="Status"/>: a status key, "open" (default) or "all".</summary>
public sealed record LeadListFilter(string? Status, long? SourceId, long? AssignedToId);

public static class LeadListFilters
{
    public const string Open = "open";
    public const string All = "all";
}

/// <summary>Columns of the Leads export; keys match the list's columns on screen.</summary>
public static class LeadExport
{
    public static IReadOnlyList<ExportColumn<LeadListItemDto>> Columns(Func<string, string> statusName) =>
    [
        new("number", "Lead no.", l => l.Number),
        new("createdAtUtc", "Added on", l => l.CreatedAtUtc, ExportFormat.DateTime),
        new("businessName", "Showroom", l => l.BusinessName),
        new("contactName", "Contact", l => l.ContactName),
        new("mobile", "Mobile", l => l.Mobile),
        new("city", "City", l => l.City),
        new("source", "Source", l => l.Source),
        new("assignedTo", "Assigned to", l => l.AssignedTo),
        new("status", "Status", l => statusName(l.Status)),
        new("nextFollowUpDate", "Next follow-up", l => l.NextFollowUpDate, ExportFormat.Date),
    ];
}

/// <summary>A lead as its page and form show it.</summary>
public sealed record LeadDto(
    long Id,
    string Number,
    long SourceId,
    string? Source,
    string BusinessName,
    string ContactName,
    string Mobile,
    string? Email,
    string? City,
    string StateCode,
    long AssignedToId,
    string? AssignedTo,
    string? Notes,
    string Status,
    long? LostReasonId,
    string? LostReason,
    DateOnly? NextFollowUpDate,
    DateTime CreatedAtUtc,
    string? CreatedBy,
    bool CanEdit,
    bool CanDelete,
    long? CustomerId,
    string? CustomerCode,
    string? CustomerName,
    bool CanConvert,
    int Version);

/// <summary>Add or edit a lead. New leads start as New; the status changes only through <see cref="ChangeLeadStatusRequest"/>.</summary>
public sealed record SaveLeadRequest(
    long SourceId,
    string BusinessName,
    string ContactName,
    string Mobile,
    string? Email,
    string? City,
    string StateCode,
    long? AssignedToId,
    string? Notes,
    DateOnly? NextFollowUpDate,
    int? Version);

/// <param name="LostReasonId">Required when <paramref name="Status"/> is Lost.</param>
/// <param name="NextFollowUpDate">Asked when a closed lead is opened again (and it has no date).</param>
public sealed record ChangeLeadStatusRequest(string Status, long? LostReasonId, DateOnly? NextFollowUpDate, int? Version);

/// <summary>Another lead with the same mobile number (a warning, never a block; decided 20 Nov 2026).</summary>
/// <param name="CanOpen">False when the lead belongs to someone whose leads the person may not see.</param>
public sealed record DuplicateLeadDto(long Id, string Number, string BusinessName, string? AssignedTo, string Status, bool CanOpen);

public sealed record OptionDto(long Id, string Name);

/// <summary>A status with the name Settings → Workflow gives it.</summary>
public sealed record StatusOptionDto(string Key, string Name, bool IsOpen, bool CanSetByHand);

/// <summary>Everything the Leads pages need for their drop-downs.</summary>
/// <param name="CanAssign">False for people who see only their own leads: their leads are always assigned to them.</param>
/// <param name="FollowUpRequired">Settings → Workflow rule: an open lead must have a next follow-up date.</param>
/// <param name="DefaultStateCode">The person's branch state, else the company's: filled in on a new lead.</param>
public sealed record LeadOptionsDto(
    IReadOnlyList<OptionDto> Sources,
    IReadOnlyList<OptionDto> LostReasons,
    IReadOnlyList<OptionDto> People,
    IReadOnlyList<StatusOptionDto> Statuses,
    bool CanAssign,
    bool FollowUpRequired,
    string? DefaultStateCode);

public interface ILeadService
{
    Task<PagedResult<LeadListItemDto>> ListAsync(PageRequest request, LeadListFilter filter, CancellationToken cancellationToken);

    Task<ExportFile> ExportAsync(PageRequest request, LeadListFilter filter, string? columns, CancellationToken cancellationToken);

    Task<LeadOptionsDto> OptionsAsync(CancellationToken cancellationToken);

    /// <summary>Other leads (any person's) with this mobile number. Empty for an invalid number.</summary>
    Task<IReadOnlyList<DuplicateLeadDto>> FindByMobileAsync(string? mobile, long? exceptId, CancellationToken cancellationToken);

    Task<LeadDto> GetAsync(long id, CancellationToken cancellationToken);

    Task<LeadDto> CreateAsync(SaveLeadRequest request, CancellationToken cancellationToken);

    Task<LeadDto> UpdateAsync(long id, SaveLeadRequest request, CancellationToken cancellationToken);

    Task<LeadDto> ChangeStatusAsync(long id, ChangeLeadStatusRequest request, CancellationToken cancellationToken);

    /// <summary>Only while the lead is New (decided 20 Nov 2026); the row is hidden, never erased.</summary>
    Task DeleteAsync(long id, CancellationToken cancellationToken);

    /// <summary>My follow-ups (task 1.3): open leads due up to 7 days ahead, oldest date first, within the Follow-ups scope.</summary>
    Task<FollowUpsDto> FollowUpsAsync(long? assignedToId, CancellationToken cancellationToken);

    Task<FollowUpOptionsDto> FollowUpOptionsAsync(CancellationToken cancellationToken);

    /// <summary>Logs what happened, changes the status if asked and sets the next date, in one save.</summary>
    Task FollowUpDoneAsync(long id, FollowUpDoneRequest request, CancellationToken cancellationToken);
}

public sealed class SaveLeadRequestValidator : AbstractValidator<SaveLeadRequest>
{
    public SaveLeadRequestValidator()
    {
        RuleFor(x => x.SourceId).GreaterThan(0).WithMessage("Choose where the enquiry came from.");
        RuleFor(x => x.BusinessName).NotEmpty().WithMessage("Enter the showroom name.")
            .MaximumLength(Lead.BusinessNameMaxLength).WithMessage($"Keep it under {Lead.BusinessNameMaxLength} characters.");
        RuleFor(x => x.ContactName).NotEmpty().WithMessage("Enter the contact person's name.")
            .MaximumLength(Lead.ContactNameMaxLength).WithMessage($"Keep it under {Lead.ContactNameMaxLength} characters.");
        RuleFor(x => x.Mobile).Must(m => User.TryNormalizeMobile(m) is not null).WithMessage("Enter a 10-digit mobile number.");
        RuleFor(x => x.Email).EmailAddress().WithMessage("Enter a valid email, or leave it empty.")
            .MaximumLength(Lead.EmailMaxLength).WithMessage($"Keep it under {Lead.EmailMaxLength} characters.")
            .When(x => !string.IsNullOrWhiteSpace(x.Email));
        RuleFor(x => x.City).MaximumLength(Lead.CityMaxLength).WithMessage($"Keep it under {Lead.CityMaxLength} characters.");
        RuleFor(x => x.StateCode).Must(Domain.Tax.IndianStates.IsValidCode).WithMessage("Choose the state.");
        RuleFor(x => x.Notes).MaximumLength(Lead.NotesMaxLength).WithMessage($"Keep it under {Lead.NotesMaxLength} characters.");
    }
}

public sealed class ChangeLeadStatusRequestValidator : AbstractValidator<ChangeLeadStatusRequest>
{
    public ChangeLeadStatusRequestValidator()
    {
        RuleFor(x => x.Status).Must(s => Enum.TryParse<LeadStatus>(s, ignoreCase: false, out var status) && Lead.CanSetByHand(status))
            .WithMessage("Choose a status.");
        RuleFor(x => x.LostReasonId).NotNull().GreaterThan(0)
            .When(x => x.Status == nameof(LeadStatus.Lost)).WithMessage("Choose why the lead was lost.");
        RuleFor(x => x.Version).NotNull().WithMessage("The version of the record you edited is missing. Reload and try again.");
    }
}
