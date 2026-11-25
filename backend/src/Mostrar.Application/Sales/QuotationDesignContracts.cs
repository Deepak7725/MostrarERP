using FluentValidation;
using Mostrar.Domain.Sales;

namespace Mostrar.Application.Sales;

// Design revisions of a quotation (task 1.10, spec §5). Decided 25 Nov 2026: see Domain/Sales/QuotationDesign.
// Status values travel as their keys ("InDesign", "SentForApproval"…), the same keys Settings → Workflow renames.

/// <summary>One revision with a thumbnail (its first image) and what the person may do with it.</summary>
public sealed record QuotationDesignDto(
    long Id,
    string Revision,
    string Status,
    DateOnly? SentOn,
    string? Feedback,
    DateOnly? ApprovedOn,
    string? ApprovedBy,
    long? PhotoId,
    int FileCount,
    bool CanDelete,
    int Version);

/// <summary>
/// The Design panel: every revision (newest first) and the names the approval box offers (the customer's contacts, or the
/// lead's contact). <see cref="StatusNames"/> carries Settings → Workflow's display names.
/// </summary>
public sealed record QuotationDesignListDto(
    IReadOnlyList<QuotationDesignDto> Items,
    IReadOnlyList<string> ContactNames,
    IReadOnlyDictionary<string, string> StatusNames,
    bool CanEdit);

/// <summary>Sent-on date and customer feedback (a team member can fix them at any time).</summary>
public sealed record SaveQuotationDesignRequest(DateOnly? SentOn, string? Feedback, int? Version);

/// <summary>Send, ask changes, approve, un-approve. <see cref="ApprovedBy"/> is needed to approve.</summary>
public sealed record QuotationDesignActionRequest(string? Feedback, string? ApprovedBy, DateOnly? ApprovedOn, int? Version);

/// <summary>The approved design of a quotation, for the PDF and the page badge.</summary>
public sealed record ApprovedDesignDto(string Revision, DateOnly? ApprovedOn, string? ApprovedBy);

public interface IQuotationDesignService
{
    /// <summary>The panel of the quotation (any version of it): view right and data scope of Quotations apply.</summary>
    Task<QuotationDesignListDto> ListAsync(long quotationId, CancellationToken cancellationToken);

    /// <summary>Adds the next revision letter, status In design.</summary>
    Task<QuotationDesignDto> AddAsync(long quotationId, CancellationToken cancellationToken);

    Task<QuotationDesignDto> UpdateAsync(long quotationId, long designId, SaveQuotationDesignRequest request, CancellationToken cancellationToken);

    Task<QuotationDesignDto> SendAsync(long quotationId, long designId, QuotationDesignActionRequest request, CancellationToken cancellationToken);

    Task<QuotationDesignDto> AskChangesAsync(long quotationId, long designId, QuotationDesignActionRequest request, CancellationToken cancellationToken);

    /// <summary>Approves this revision; an earlier approved one goes back to Sent for approval.</summary>
    Task<QuotationDesignDto> ApproveAsync(long quotationId, long designId, QuotationDesignActionRequest request, CancellationToken cancellationToken);

    Task<QuotationDesignDto> UnapproveAsync(long quotationId, long designId, QuotationDesignActionRequest request, CancellationToken cancellationToken);

    /// <summary>Only a revision that was never sent; the row is hidden, never erased.</summary>
    Task DeleteAsync(long quotationId, long designId, CancellationToken cancellationToken);
}

public sealed class SaveQuotationDesignRequestValidator : AbstractValidator<SaveQuotationDesignRequest>
{
    public SaveQuotationDesignRequestValidator()
    {
        RuleFor(x => x.Feedback).MaximumLength(QuotationDesign.FeedbackMaxLength).WithMessage($"Keep it under {QuotationDesign.FeedbackMaxLength} characters.");
        RuleFor(x => x.Version).NotNull().WithMessage("The version of the record you edited is missing. Reload and try again.");
    }
}

public sealed class QuotationDesignActionRequestValidator : AbstractValidator<QuotationDesignActionRequest>
{
    public QuotationDesignActionRequestValidator()
    {
        RuleFor(x => x.Feedback).MaximumLength(QuotationDesign.FeedbackMaxLength).WithMessage($"Keep it under {QuotationDesign.FeedbackMaxLength} characters.");
        RuleFor(x => x.ApprovedBy).MaximumLength(QuotationDesign.ApprovedByMaxLength).WithMessage($"Keep it under {QuotationDesign.ApprovedByMaxLength} characters.");
        RuleFor(x => x.Version).NotNull().WithMessage("The version of the record you edited is missing. Reload and try again.");
    }
}
