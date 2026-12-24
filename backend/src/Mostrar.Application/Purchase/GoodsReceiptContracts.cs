using FluentValidation;
using Mostrar.Application.Authorization;
using Mostrar.Application.Exporting;
using Mostrar.Application.Paging;
using Mostrar.Domain.Purchase;

namespace Mostrar.Application.Purchase;

// Goods receipts (task 3.3, spec §8). Decided 28 Nov 2026: a receipt is a Draft until Posted; Post puts the accepted quantities
// into stock (weighted average cost, last purchase rate) and moves the linked purchase order to Part received / Received;
// against a purchase order the lines come from its open balance and cannot go above it; a direct receipt (no order) types
// its lines; rejected = received − accepted and never reaches stock; a posted receipt is never edited. Rates are [CostField]s
// (entering them needs See cost, as on purchase orders).

public sealed record GoodsReceiptListItemDto(
    long Id,
    string Number,
    DateOnly GrnDate,
    string Supplier,
    string? PurchaseOrderNumber,
    string? SupplierInvoiceNo,
    string Status);

/// <param name="Status">Draft or Posted, or blank for all.</param>
public sealed record GoodsReceiptListFilter(string? Status, long? SupplierId, long? PurchaseOrderId);

public static class GoodsReceiptExport
{
    public static IReadOnlyList<ExportColumn<GoodsReceiptListItemDto>> Columns { get; } =
    [
        new("number", "GRN no.", g => g.Number),
        new("grnDate", "Date", g => g.GrnDate, ExportFormat.Date),
        new("supplier", "Supplier", g => g.Supplier),
        new("purchaseOrder", "Purchase order", g => g.PurchaseOrderNumber),
        new("supplierInvoiceNo", "Supplier invoice", g => g.SupplierInvoiceNo),
        new("status", "Status", g => g.Status),
    ];
}

/// <param name="Ordered">On a purchase order line: what was ordered; blank on a direct receipt.</param>
/// <param name="AcceptedBefore">On a purchase order line: accepted by other posted receipts.</param>
public sealed record GoodsReceiptLineDto(
    long MaterialId,
    string MaterialCode,
    string MaterialName,
    string Unit,
    long? PurchaseOrderLineId,
    decimal? Ordered,
    decimal? AcceptedBefore,
    decimal ReceivedQuantity,
    decimal AcceptedQuantity,
    decimal RejectedQuantity,
    [property: CostField] decimal Rate,
    string? Note);

/// <param name="OrderClosed">A Draft whose purchase order takes no more goods (all received, closed or cancelled): it can only be deleted (task G.6).</param>
/// <param name="IsBilled">It has a supplier bill that is not cancelled (task G.6). The bill itself is named only to someone who may open it.</param>
public sealed record GoodsReceiptDto(
    long Id,
    string Number,
    DateOnly GrnDate,
    long SupplierId,
    string Supplier,
    long? PurchaseOrderId,
    string? PurchaseOrderNumber,
    string? SupplierInvoiceNo,
    DateOnly? SupplierInvoiceDate,
    string? Notes,
    string Status,
    IReadOnlyList<GoodsReceiptLineDto> Lines,
    bool CanEdit,
    bool CanPost,
    bool CanDelete,
    bool OrderClosed,
    bool IsBilled,
    long? BillId,
    string? BillNo,
    int Version);

public sealed record SaveGoodsReceiptLineRequest(
    long MaterialId,
    long? PurchaseOrderLineId,
    decimal ReceivedQuantity,
    decimal AcceptedQuantity,
    decimal Rate,
    string? Note);

/// <summary>A receipt (create when <see cref="Version"/> is blank). With a purchase order the supplier is the order's.</summary>
public sealed record SaveGoodsReceiptRequest(
    DateOnly? GrnDate,
    long SupplierId,
    long? PurchaseOrderId,
    string? SupplierInvoiceNo,
    DateOnly? SupplierInvoiceDate,
    string? Notes,
    IReadOnlyList<SaveGoodsReceiptLineRequest> Lines,
    int? Version);

public sealed record GoodsReceiptActionRequest(int? Version);

public sealed record GrSupplierOptionDto(long Id, string Name, bool IsActive);

public sealed record GrMaterialOptionDto(long Id, string Code, string Name, string Unit, [property: CostField] decimal? LastPurchaseRate, bool IsActive);

public sealed record GrOpenOrderDto(long Id, string Number, long SupplierId, string Supplier);

public sealed record GoodsReceiptOptionsDto(
    IReadOnlyList<GrSupplierOptionDto> Suppliers,
    IReadOnlyList<GrMaterialOptionDto> Materials,
    IReadOnlyList<GrOpenOrderDto> OpenOrders,
    bool CanSeeCost);

/// <summary>One open line of a purchase order, to start a receipt from.</summary>
public sealed record GrOrderLineDto(
    long PurchaseOrderLineId,
    long MaterialId,
    string MaterialCode,
    string MaterialName,
    string Unit,
    decimal Ordered,
    decimal AcceptedBefore,
    decimal Balance,
    [property: CostField] decimal Rate);

public sealed record GoodsReceiptOrderDto(long PurchaseOrderId, string Number, long SupplierId, string Supplier, IReadOnlyList<GrOrderLineDto> Lines);

public interface IGoodsReceiptService
{
    Task<PagedResult<GoodsReceiptListItemDto>> ListAsync(PageRequest request, GoodsReceiptListFilter filter, CancellationToken cancellationToken);

    Task<ExportFile> ExportAsync(PageRequest request, GoodsReceiptListFilter filter, string? columns, CancellationToken cancellationToken);

    Task<GoodsReceiptOptionsDto> OptionsAsync(CancellationToken cancellationToken);

    /// <summary>The open balance of a purchase order that can still receive goods.</summary>
    Task<GoodsReceiptOrderDto> OrderBalanceAsync(long purchaseOrderId, CancellationToken cancellationToken);

    Task<GoodsReceiptDto> GetAsync(long id, CancellationToken cancellationToken);

    Task<GoodsReceiptDto> CreateAsync(SaveGoodsReceiptRequest request, CancellationToken cancellationToken);

    Task<GoodsReceiptDto> UpdateAsync(long id, SaveGoodsReceiptRequest request, CancellationToken cancellationToken);

    /// <summary>Draft → Posted: stock goes up by the accepted quantities and the purchase order follows.</summary>
    Task<GoodsReceiptDto> PostAsync(long id, GoodsReceiptActionRequest request, CancellationToken cancellationToken);

    /// <summary>Only a Draft (soft delete; the number is not given again).</summary>
    Task DeleteAsync(long id, CancellationToken cancellationToken);
}

public sealed class SaveGoodsReceiptRequestValidator : AbstractValidator<SaveGoodsReceiptRequest>
{
    public SaveGoodsReceiptRequestValidator()
    {
        RuleFor(x => x.SupplierId).GreaterThan(0).WithMessage("Choose the supplier.");
        RuleFor(x => x.SupplierInvoiceNo).MaximumLength(GoodsReceipt.InvoiceNoMaxLength).WithMessage($"Keep it under {GoodsReceipt.InvoiceNoMaxLength} characters.");
        RuleFor(x => x.Notes).MaximumLength(GoodsReceipt.NotesMaxLength).WithMessage($"Keep it under {GoodsReceipt.NotesMaxLength} characters.");
        RuleFor(x => x.Lines).NotNull().Must(l => l is { Count: > 0 }).WithMessage("Add at least one line.")
            .Must(l => l is null || l.Count <= GoodsReceipt.MaxLines).WithMessage($"A goods receipt has at most {GoodsReceipt.MaxLines} lines.");
        RuleForEach(x => x.Lines).SetValidator(new LineValidator());
    }

    public sealed class LineValidator : AbstractValidator<SaveGoodsReceiptLineRequest>
    {
        public LineValidator()
        {
            RuleFor(x => x.MaterialId).GreaterThan(0).WithMessage("Choose the material.");
            RuleFor(x => x.ReceivedQuantity).GreaterThan(0m).WithMessage("Enter the received quantity above 0.")
                .LessThanOrEqualTo(PurchaseOrderLine.MaxQuantity).WithMessage("That quantity is too large.")
                .Must(q => decimal.Round(q, 3) == q).WithMessage("Use at most three decimals.");
            RuleFor(x => x.AcceptedQuantity).GreaterThanOrEqualTo(0m).WithMessage("Enter the accepted quantity (0 or more).")
                .LessThanOrEqualTo(x => x.ReceivedQuantity).WithMessage("Accepted cannot be more than received.")
                .Must(q => decimal.Round(q, 3) == q).WithMessage("Use at most three decimals.");
            RuleFor(x => x.Rate).InclusiveBetween(0m, PurchaseOrderLine.MaxRate).WithMessage("Enter a rate of 0 or more.")
                .Must(r => decimal.Round(r, 2) == r).WithMessage("Use at most two decimals.");
            RuleFor(x => x.Note).MaximumLength(GoodsReceiptLine.NoteMaxLength).WithMessage($"Keep it under {GoodsReceiptLine.NoteMaxLength} characters.");
        }
    }
}
