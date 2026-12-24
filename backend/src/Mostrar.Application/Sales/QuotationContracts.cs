using FluentValidation;
using Mostrar.Application.Catalogue;
using Mostrar.Application.Crm;
using Mostrar.Application.Exporting;
using Mostrar.Application.Paging;
using Mostrar.Domain.Sales;

namespace Mostrar.Application.Sales;

// Quotations (task 1.8, spec §5). Decided 25 Nov 2026 with the owner: see Domain/Sales/Quotation.
// Status values travel as their keys ("Draft", "PendingApproval"…), the same keys Settings → Workflow renames.

/// <summary>One row of the Quotations list.</summary>
public sealed record QuotationListItemDto(
    long Id,
    string Number,
    int VersionNumber,
    DateOnly QuoteDate,
    DateOnly ValidTill,
    string PartyName,
    bool IsLead,
    string? AssignedTo,
    decimal GrandTotal,
    string Status);

/// <summary>
/// Filters of the Quotations list. <see cref="Status"/>: a status key, "current" (default: every status but Revised) or "all".
/// <see cref="CustomerId"/> also finds quotations made for the customer's leads before they were converted.
/// </summary>
public sealed record QuotationListFilter(string? Status, long? AssignedToId, long? CustomerId, long? LeadId);

public static class QuotationListFilters
{
    public const string Current = "current";
    public const string All = "all";
}

public static class QuotationExport
{
    public static IReadOnlyList<ExportColumn<QuotationListItemDto>> Columns(Func<string, string> statusName) =>
    [
        new("number", "Quotation no.", q => q.Number),
        new("versionNumber", "Version", q => q.VersionNumber, ExportFormat.Number),
        new("quoteDate", "Date", q => q.QuoteDate, ExportFormat.Date),
        new("partyName", "Customer / lead", q => q.PartyName),
        new("assignedTo", "Salesperson", q => q.AssignedTo),
        new("validTill", "Valid till", q => q.ValidTill, ExportFormat.Date),
        new("grandTotal", "Total", q => q.GrandTotal, ExportFormat.Money),
        new("status", "Status", q => statusName(q.Status)),
    ];
}

/// <summary>A line or charge as the quotation page and editor show it. Amounts are worked out by the GST calculator.</summary>
public sealed record QuotationLineDto(
    bool IsCharge,
    long? ProductVariantId,
    long? ProductId,
    string? ProductCode,
    string? VariantLabel,
    long? PhotoId,
    string Description,
    long? FinishId,
    string? Finish,
    long? ColourId,
    string? Colour,
    long? UnitId,
    string? Unit,
    string? HsnCode,
    decimal Quantity,
    decimal Rate,
    decimal DiscountPercent,
    long TaxRateId,
    decimal GstPercent,
    decimal Gross,
    decimal Discount,
    decimal Taxable,
    decimal Cgst,
    decimal Sgst,
    decimal Igst,
    decimal Amount,
    bool FromDesign,
    int? LengthMm = null,
    int? WidthMm = null,
    int? HeightMm = null);

public sealed record QuotationTotalsDto(
    bool IsInterState,
    decimal Gross,
    decimal Discount,
    decimal Taxable,
    decimal Cgst,
    decimal Sgst,
    decimal Igst,
    decimal RoundOff,
    decimal GrandTotal,
    string AmountInWords,
    decimal HighestDiscountPercent);

/// <summary>Another version of the same quotation number.</summary>
public sealed record QuotationVersionDto(long Id, int VersionNumber, string Status, DateOnly QuoteDate, decimal GrandTotal);

/// <summary>
/// A quotation as its page and editor show it, with what the person may do next. <c>CanShare</c> (task 1.9): Send on
/// WhatsApp / Email is offered for a Draft that can go out without approval, and for a Sent or Approved one whose link works.
/// <c>OrderId</c>: the order made from it, when the person may see that order (task G.3).
/// </summary>
public sealed record QuotationDto(
    long Id,
    string Number,
    int VersionNumber,
    DateOnly QuoteDate,
    DateOnly ValidTill,
    long? CustomerId,
    long? LeadId,
    string PartyName,
    string? PartyCode,
    string? ContactName,
    string? Mobile,
    string? Gstin,
    long? ShowroomId,
    string? Showroom,
    string PlaceOfSupply,
    string SellerStateCode,
    long AssignedToId,
    string? AssignedTo,
    string? Terms,
    string? Notes,
    string Status,
    string? TurnedDownReason,
    string? RejectedReason,
    decimal? ApprovedDiscountPercent,
    string? DiscountApprovedBy,
    IReadOnlyList<QuotationLineDto> Lines,
    IReadOnlyList<QuotationLineDto> Charges,
    QuotationTotalsDto Totals,
    IReadOnlyList<QuotationVersionDto> Versions,
    DateTime CreatedAtUtc,
    string? CreatedBy,
    bool CanEdit,
    bool CanDelete,
    bool NeedsApproval,
    bool CanSend,
    bool CanApprove,
    bool CanRecordAnswer,
    bool CanRevise,
    bool CanShare,
    QuotationDesignLinkDto? ShopDesign,
    int Version,
    IReadOnlyList<string>? NotCarried = null,
    long? OrderId = null);

/// <summary>
/// The shop design revision a quotation was made from (task D.7). <see cref="Changed"/>: the newest revision of that design
/// now counts different lines ("Design changed after this quotation"); <see cref="CanUpdate"/>: the person may run
/// Update quotation (a Draft is updated, a Sent / Approved / Rejected / Expired one becomes the next version).
/// </summary>
public sealed record QuotationDesignLinkDto(long Id, string Number, string Revision, long NewestId, string NewestRevision, bool Changed, bool CanUpdate);

/// <summary>
/// A product line has <see cref="ProductVariantId"/>: rate, unit, HSN and GST come from the catalogue (the rate cannot be
/// changed, decided 25 Nov 2026). A typed line has none: <see cref="UnitId"/>, <see cref="Rate"/> and
/// <see cref="TaxRateId"/> are required, <see cref="HsnCodeId"/>, finish, colour and L × W × H in mm optional (task E.11).
/// </summary>
public sealed record SaveQuotationLineRequest(
    long? ProductVariantId,
    string? Description,
    long? FinishId,
    long? ColourId,
    decimal Quantity,
    long? UnitId,
    decimal? Rate,
    decimal DiscountPercent,
    long? TaxRateId,
    long? HsnCodeId,
    bool FromDesign = false,
    int? LengthMm = null,
    int? WidthMm = null,
    int? HeightMm = null);

/// <summary>Transport, installation, packing…: a name, an amount and its own GST rate. Never discounted.</summary>
public sealed record SaveQuotationChargeRequest(string? Name, decimal Amount, long? TaxRateId, long? HsnCodeId = null);

/// <summary>
/// Add or edit a Draft. <see cref="CustomerId"/> or <see cref="LeadId"/> is read only when adding (a quotation keeps its
/// customer or lead). The date is set when the quotation is made; Valid till may move but not before it.
/// <see cref="ClientKey"/> is read only when adding: the same key again updates the quotation it already made.
/// </summary>
public sealed record SaveQuotationRequest(
    long? CustomerId,
    long? LeadId,
    long? ShowroomId,
    DateOnly ValidTill,
    string PlaceOfSupply,
    long? AssignedToId,
    string? Terms,
    string? Notes,
    IReadOnlyList<SaveQuotationLineRequest> Lines,
    IReadOnlyList<SaveQuotationChargeRequest> Charges,
    int? Version,
    Guid? ClientKey = null);

/// <summary>The live totals of an editor that has not been saved yet.</summary>
public sealed record QuotationPreviewRequest(
    string PlaceOfSupply,
    IReadOnlyList<SaveQuotationLineRequest> Lines,
    IReadOnlyList<SaveQuotationChargeRequest> Charges);

public sealed record QuotationPreviewDto(IReadOnlyList<QuotationLineDto> Lines, IReadOnlyList<QuotationLineDto> Charges, QuotationTotalsDto Totals, bool NeedsApproval);

/// <summary>Send, approve, mark approved, revise… <see cref="Reason"/> is needed to turn a discount down or record a rejection.</summary>
public sealed record QuotationActionRequest(string? Reason, int? Version);

/// <summary>Everything the Quotations pages need for their drop-downs.</summary>
/// <param name="CanAssign">False for people who see only their own quotations: theirs are always theirs.</param>
/// <param name="Doers">Next step → who may do it, for "Waiting for the Owner" (task G.3). No entry: the module is off.</param>
/// <param name="MaxDiscountPercent">The person's own limit (null = no limit); above it a quotation needs approval.</param>
public sealed record QuotationOptionsDto(
    IReadOnlyList<OptionDto> People,
    IReadOnlyList<StatusOptionDto> Statuses,
    IReadOnlyList<ListOptionDto> Units,
    IReadOnlyList<TaxRateOptionDto> TaxRates,
    IReadOnlyList<HsnOptionDto> HsnCodes,
    bool CanAssign,
    bool CanApprove,
    decimal? MaxDiscountPercent,
    int ValidityDays,
    string? DefaultTerms,
    string? SellerStateCode,
    IReadOnlyList<ExtraChargeOptionDto> ExtraCharges,
    IReadOnlyDictionary<string, string> Doers);

/// <summary>A charge from the Design library list (task D.1): a % is of the items' taxable value, worked out by the editor.</summary>
public sealed record ExtraChargeOptionDto(long Id, string Name, decimal? DefaultAmount, decimal? DefaultPercent, long TaxRateId, long? HsnCodeId);

public sealed record TaxRateOptionDto(long Id, string Name, decimal RatePercent, bool IsActive);

public interface IQuotationService
{
    Task<PagedResult<QuotationListItemDto>> ListAsync(PageRequest request, QuotationListFilter filter, CancellationToken cancellationToken);

    Task<ExportFile> ExportAsync(PageRequest request, QuotationListFilter filter, string? columns, CancellationToken cancellationToken);

    Task<QuotationOptionsDto> OptionsAsync(CancellationToken cancellationToken);

    Task<QuotationPreviewDto> PreviewAsync(QuotationPreviewRequest request, CancellationToken cancellationToken);

    Task<QuotationDto> GetAsync(long id, CancellationToken cancellationToken);

    Task<QuotationDto> CreateAsync(SaveQuotationRequest request, CancellationToken cancellationToken);

    Task<QuotationDto> UpdateAsync(long id, SaveQuotationRequest request, CancellationToken cancellationToken);

    /// <summary>Draft → Sent, or → Pending approval when a line discount is above the person's limit.</summary>
    Task<QuotationDto> SendAsync(long id, QuotationActionRequest request, CancellationToken cancellationToken);

    Task<QuotationDto> ApproveDiscountAsync(long id, QuotationActionRequest request, CancellationToken cancellationToken);

    Task<QuotationDto> TurnDownAsync(long id, QuotationActionRequest request, CancellationToken cancellationToken);

    Task<QuotationDto> CustomerApprovedAsync(long id, QuotationActionRequest request, CancellationToken cancellationToken);

    Task<QuotationDto> CustomerRejectedAsync(long id, QuotationActionRequest request, CancellationToken cancellationToken);

    /// <summary>Makes the next version (a Draft) and returns it; this version becomes Revised.</summary>
    Task<QuotationDto> ReviseAsync(long id, QuotationActionRequest request, CancellationToken cancellationToken);

    /// <summary>
    /// Make quotation (task D.7): a Draft counted from the shop design revision, linked to it; the revision becomes Quoted.
    /// When a quotation was already made from this revision, returns that one.
    /// </summary>
    Task<QuotationDto> MakeFromDesignAsync(long shopDesignId, CancellationToken cancellationToken);

    /// <summary>
    /// Update quotation (task D.7): the design lines are counted again from the newest revision; other lines and charges stay.
    /// A Draft is changed; a Sent, Approved, Rejected or Expired quotation becomes the next version first. Returns the result.
    /// </summary>
    Task<QuotationDto> UpdateFromDesignAsync(long id, QuotationActionRequest request, CancellationToken cancellationToken);

    /// <summary>Only a Draft v1; the row is hidden, never erased, and the number is not reused.</summary>
    Task DeleteAsync(long id, CancellationToken cancellationToken);

    /// <summary>Marks the current company's quotations past Valid till as Expired (background job). Returns how many.</summary>
    Task<int> ExpireDueAsync(CancellationToken cancellationToken);
}

public sealed class SaveQuotationRequestValidator : AbstractValidator<SaveQuotationRequest>
{
    public SaveQuotationRequestValidator()
    {
        RuleFor(x => x.PlaceOfSupply).Must(Domain.Tax.IndianStates.IsValidCode).WithMessage("Choose the place of supply.");
        RuleFor(x => x.Terms).MaximumLength(Quotation.TermsMaxLength).WithMessage($"Keep it under {Quotation.TermsMaxLength} characters.");
        RuleFor(x => x.Notes).MaximumLength(Quotation.NotesMaxLength).WithMessage($"Keep it under {Quotation.NotesMaxLength} characters.");
        RuleFor(x => x.Lines).NotEmpty().WithMessage("Add at least one line.");
        Include(new QuotationContentValidator<SaveQuotationRequest>(x => x.Lines, x => x.Charges));
    }
}

public sealed class QuotationPreviewRequestValidator : AbstractValidator<QuotationPreviewRequest>
{
    public QuotationPreviewRequestValidator()
    {
        RuleFor(x => x.PlaceOfSupply).Must(Domain.Tax.IndianStates.IsValidCode).WithMessage("Choose the place of supply.");
        Include(new QuotationContentValidator<QuotationPreviewRequest>(x => x.Lines, x => x.Charges));
    }
}

/// <summary>Line and charge checks shared by save and preview. Field names match the editor ("lines[0].quantity").</summary>
internal sealed class QuotationContentValidator<T> : AbstractValidator<T>
{
    public QuotationContentValidator(
        System.Linq.Expressions.Expression<Func<T, IEnumerable<SaveQuotationLineRequest>>> lines,
        System.Linq.Expressions.Expression<Func<T, IEnumerable<SaveQuotationChargeRequest>>> charges)
    {
        RuleFor(lines).NotNull().Must(l => l.Count() <= Quotation.MaxLines).WithMessage($"A quotation has at most {Quotation.MaxLines} lines.");
        RuleFor(charges).NotNull().Must(c => c.Count() <= 20).WithMessage("A quotation has at most 20 charges.");
        RuleForEach(lines).ChildRules(line =>
        {
            line.RuleFor(l => l.Description).NotEmpty().When(l => l.ProductVariantId is null).WithMessage("Enter the description.");
            line.RuleFor(l => l.Description).MaximumLength(QuotationLine.DescriptionMaxLength).WithMessage($"Keep it under {QuotationLine.DescriptionMaxLength} characters.");
            line.RuleFor(l => l.Quantity).GreaterThan(0).LessThanOrEqualTo(QuotationLine.MaxQuantity)
                .Must(q => decimal.Round(q, 3) == q).WithMessage("Enter a quantity above 0.");
            line.RuleFor(l => l.DiscountPercent).InclusiveBetween(0, 100)
                .Must(d => decimal.Round(d, 2) == d).WithMessage("Enter a discount from 0 to 100%.");
            line.RuleFor(l => l.UnitId).NotNull().When(l => l.ProductVariantId is null).WithMessage("Choose the unit.");
            line.RuleFor(l => l.Rate).NotNull().InclusiveBetween(0, QuotationLine.MaxRate)
                .Must(r => r is null || decimal.Round(r.Value, 2) == r).When(l => l.ProductVariantId is null).WithMessage("Enter the rate.");
            line.RuleFor(l => l.TaxRateId).NotNull().When(l => l.ProductVariantId is null).WithMessage("Choose the GST rate.");
        });
        RuleForEach(charges).ChildRules(charge =>
        {
            charge.RuleFor(c => c.Name).NotEmpty().WithMessage("Enter the charge's name.")
                .MaximumLength(QuotationLine.DescriptionMaxLength).WithMessage($"Keep it under {QuotationLine.DescriptionMaxLength} characters.");
            charge.RuleFor(c => c.Amount).InclusiveBetween(0, QuotationLine.MaxRate)
                .Must(a => decimal.Round(a, 2) == a).WithMessage("Enter the amount.");
            charge.RuleFor(c => c.TaxRateId).NotNull().WithMessage("Choose the GST rate.");
        });
    }
}

public sealed class QuotationActionRequestValidator : AbstractValidator<QuotationActionRequest>
{
    public QuotationActionRequestValidator()
    {
        RuleFor(x => x.Reason).MaximumLength(Quotation.ReasonMaxLength).WithMessage($"Keep it under {Quotation.ReasonMaxLength} characters.");
        RuleFor(x => x.Version).NotNull().WithMessage("The version of the record you edited is missing. Reload and try again.");
    }
}
