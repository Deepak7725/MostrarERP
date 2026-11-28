using FluentValidation;
using Mostrar.Application.Authorization;
using Mostrar.Application.Exporting;
using Mostrar.Application.Paging;
using Mostrar.Domain.Purchase;

namespace Mostrar.Application.Purchase;

// Purchase orders (task 3.2, spec §8). Decided 28 Nov 2026: statuses Draft → (Pending approval) → Approved → Sent, Cancel with
// a reason (Part received / Received / Closed come with goods receipts, task 3.3); only a Draft is edited; a Draft goes to
// Approved by itself when the total is within the person's PO approval limit, else it waits (anyone with the Approve right
// whose limit covers the total approves it, or returns it with a reason); rates are typed, GST per line on the shared
// calculator; rates, amounts and totals are [CostField]s (entering them needs See cost); the Send box gives the text, the
// PDF is downloaded and attached by the person.

public sealed record PurchaseOrderListItemDto(
    long Id,
    string Number,
    DateOnly PoDate,
    DateOnly? ExpectedDate,
    string Supplier,
    [property: CostField] decimal GrandTotal,
    string Status);

/// <param name="Status">A status key, or blank for all.</param>
public sealed record PurchaseOrderListFilter(string? Status, long? SupplierId);

public static class PurchaseOrderExport
{
    public static IReadOnlyList<ExportColumn<PurchaseOrderListItemDto>> Columns(Func<string, string> statusName) =>
    [
        new("number", "PO no.", p => p.Number),
        new("poDate", "Date", p => p.PoDate, ExportFormat.Date),
        new("supplier", "Supplier", p => p.Supplier),
        new("expectedDate", "Expected", p => p.ExpectedDate, ExportFormat.Date),
        new("status", "Status", p => statusName(p.Status)),
    ];

    /// <summary>Only for people with See cost.</summary>
    public static IReadOnlyList<ExportColumn<PurchaseOrderListItemDto>> CostColumns { get; } =
    [
        new("grandTotal", "Total", p => p.GrandTotal, ExportFormat.Money),
    ];
}

public sealed record PurchaseOrderLineDto(
    long MaterialId,
    string MaterialCode,
    string MaterialName,
    string Unit,
    string? HsnCode,
    decimal Quantity,
    [property: CostField] decimal Rate,
    long TaxRateId,
    decimal GstPercent,
    [property: CostField] decimal Taxable,
    [property: CostField] decimal Gst,
    [property: CostField] decimal Amount);

public sealed record PurchaseOrderTotalsDto(
    bool IsInterState,
    decimal Taxable,
    decimal Cgst,
    decimal Sgst,
    decimal Igst,
    decimal RoundOff,
    decimal GrandTotal,
    string AmountInWords);

/// <param name="Approval">What Submit will do for this person: Approved at once, or wait for someone with a higher limit.</param>
public sealed record PurchaseOrderDto(
    long Id,
    string Number,
    DateOnly PoDate,
    long SupplierId,
    string Supplier,
    DateOnly? ExpectedDate,
    string? Terms,
    string? Notes,
    string Status,
    string StatusName,
    IReadOnlyList<PurchaseOrderLineDto> Lines,
    [property: CostField] PurchaseOrderTotalsDto Totals,
    string? ReturnedReason,
    string? CancelledReason,
    string? ApprovedBy,
    DateTime? ApprovedAtUtc,
    DateTime? SentAtUtc,
    bool CanEdit,
    bool CanSubmit,
    bool WillWaitForApproval,
    bool CanApprove,
    bool CanReturn,
    bool CanSend,
    bool CanCancel,
    bool CanDelete,
    bool CanReceive,
    bool CanClose,
    int Version);

public sealed record SavePurchaseOrderLineRequest(long MaterialId, decimal Quantity, decimal Rate, long? TaxRateId);

/// <summary>A purchase order (create when <see cref="Version"/> is blank).</summary>
public sealed record SavePurchaseOrderRequest(
    long SupplierId,
    DateOnly? ExpectedDate,
    string? Terms,
    string? Notes,
    IReadOnlyList<SavePurchaseOrderLineRequest> Lines,
    int? Version);

/// <summary>Live totals for the editor: nothing is saved.</summary>
public sealed record PurchaseOrderPreviewRequest(long SupplierId, IReadOnlyList<SavePurchaseOrderLineRequest> Lines);

/// <param name="LineAmounts">Each line's taxable value plus its GST, in the order sent.</param>
public sealed record PurchaseOrderPreviewDto(IReadOnlyList<decimal> LineAmounts, PurchaseOrderTotalsDto Totals);

public sealed record PurchaseOrderActionRequest(string? Reason, int? Version);

public sealed record PoSupplierOptionDto(long Id, string Name, string StateCode, bool IsActive);

public sealed record PoMaterialOptionDto(
    long Id,
    string Code,
    string Name,
    string Unit,
    string? HsnCode,
    long? TaxRateId,
    [property: CostField] decimal? LastPurchaseRate,
    bool IsActive);

public sealed record PoTaxRateOptionDto(long Id, string Name, decimal RatePercent, bool IsActive);

public sealed record PoStatusOptionDto(string Key, string Name);

public sealed record PurchaseOrderOptionsDto(
    IReadOnlyList<PoSupplierOptionDto> Suppliers,
    IReadOnlyList<PoMaterialOptionDto> Materials,
    IReadOnlyList<PoTaxRateOptionDto> TaxRates,
    IReadOnlyList<PoStatusOptionDto> Statuses,
    string? DefaultTerms,
    bool CanSeeCost);

public sealed record PurchaseOrderFile(byte[] Content, string FileName)
{
    public const string ContentType = "application/pdf";
}

/// <summary>What the Send box starts with. <see cref="Mobile"/> is 10 digits (or null).</summary>
public sealed record PurchaseOrderShareDto(string? Mobile, string? Email, string WhatsAppText, string EmailSubject, string EmailBody);

public interface IPurchaseOrderService
{
    Task<PagedResult<PurchaseOrderListItemDto>> ListAsync(PageRequest request, PurchaseOrderListFilter filter, CancellationToken cancellationToken);

    Task<ExportFile> ExportAsync(PageRequest request, PurchaseOrderListFilter filter, string? columns, CancellationToken cancellationToken);

    Task<PurchaseOrderOptionsDto> OptionsAsync(CancellationToken cancellationToken);

    Task<PurchaseOrderPreviewDto> PreviewAsync(PurchaseOrderPreviewRequest request, CancellationToken cancellationToken);

    Task<PurchaseOrderDto> GetAsync(long id, CancellationToken cancellationToken);

    Task<PurchaseOrderDto> CreateAsync(SavePurchaseOrderRequest request, CancellationToken cancellationToken);

    Task<PurchaseOrderDto> UpdateAsync(long id, SavePurchaseOrderRequest request, CancellationToken cancellationToken);

    /// <summary>Draft → Approved, or → Pending approval when the total is above the person's PO approval limit.</summary>
    Task<PurchaseOrderDto> SubmitAsync(long id, PurchaseOrderActionRequest request, CancellationToken cancellationToken);

    Task<PurchaseOrderDto> ApproveAsync(long id, PurchaseOrderActionRequest request, CancellationToken cancellationToken);

    Task<PurchaseOrderDto> ReturnAsync(long id, PurchaseOrderActionRequest request, CancellationToken cancellationToken);

    Task<PurchaseOrderDto> MarkSentAsync(long id, PurchaseOrderActionRequest request, CancellationToken cancellationToken);

    Task<PurchaseOrderDto> CancelAsync(long id, PurchaseOrderActionRequest request, CancellationToken cancellationToken);

    /// <summary>Part received / Received → Closed (rejected goods are not chased).</summary>
    Task<PurchaseOrderDto> CloseAsync(long id, PurchaseOrderActionRequest request, CancellationToken cancellationToken);

    /// <summary>Only a Draft (soft delete; the number is not given again).</summary>
    Task DeleteAsync(long id, CancellationToken cancellationToken);
}

public interface IPurchaseOrderDocuments
{
    Task<PurchaseOrderFile> PdfAsync(long id, CancellationToken cancellationToken);

    Task<PurchaseOrderShareDto> ShareAsync(long id, CancellationToken cancellationToken);
}

public sealed class SavePurchaseOrderRequestValidator : AbstractValidator<SavePurchaseOrderRequest>
{
    public SavePurchaseOrderRequestValidator()
    {
        RuleFor(x => x.SupplierId).GreaterThan(0).WithMessage("Choose the supplier.");
        RuleFor(x => x.Terms).MaximumLength(PurchaseOrder.TermsMaxLength).WithMessage($"Keep it under {PurchaseOrder.TermsMaxLength} characters.");
        RuleFor(x => x.Notes).MaximumLength(PurchaseOrder.NotesMaxLength).WithMessage($"Keep it under {PurchaseOrder.NotesMaxLength} characters.");
        RuleFor(x => x.Lines).NotNull().Must(l => l is { Count: > 0 }).WithMessage("Add at least one line.")
            .Must(l => l is null || l.Count <= PurchaseOrder.MaxLines).WithMessage($"A purchase order has at most {PurchaseOrder.MaxLines} lines.");
        RuleForEach(x => x.Lines).SetValidator(new LineValidator());
    }

    public sealed class LineValidator : AbstractValidator<SavePurchaseOrderLineRequest>
    {
        public LineValidator()
        {
            RuleFor(x => x.MaterialId).GreaterThan(0).WithMessage("Choose the material.");
            RuleFor(x => x.Quantity).GreaterThan(0m).WithMessage("Enter a quantity above 0.")
                .LessThanOrEqualTo(PurchaseOrderLine.MaxQuantity).WithMessage("That quantity is too large.")
                .Must(q => decimal.Round(q, 3) == q).WithMessage("Use at most three decimals.");
            RuleFor(x => x.Rate).InclusiveBetween(0m, PurchaseOrderLine.MaxRate).WithMessage("Enter a rate of 0 or more.")
                .Must(r => decimal.Round(r, 2) == r).WithMessage("Use at most two decimals.");
            RuleFor(x => x.TaxRateId).NotNull().WithMessage("Choose the GST rate.");
        }
    }
}

public sealed class PurchaseOrderPreviewRequestValidator : AbstractValidator<PurchaseOrderPreviewRequest>
{
    public PurchaseOrderPreviewRequestValidator()
    {
        RuleFor(x => x.SupplierId).GreaterThan(0).WithMessage("Choose the supplier.");
        RuleFor(x => x.Lines).NotNull();
        RuleForEach(x => x.Lines).SetValidator(new SavePurchaseOrderRequestValidator.LineValidator());
    }
}

public sealed class PurchaseOrderActionRequestValidator : AbstractValidator<PurchaseOrderActionRequest>
{
    public PurchaseOrderActionRequestValidator() =>
        RuleFor(x => x.Reason).MaximumLength(PurchaseOrder.ReasonMaxLength).WithMessage($"Keep it under {PurchaseOrder.ReasonMaxLength} characters.");
}
