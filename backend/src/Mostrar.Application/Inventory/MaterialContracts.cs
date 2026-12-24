using FluentValidation;
using Mostrar.Application.Authorization;
using Mostrar.Application.Catalogue;
using Mostrar.Application.Exporting;
using Mostrar.Application.Paging;
using Mostrar.Domain.Inventory;

namespace Mostrar.Application.Inventory;

// Materials and the stock ledger (task 3.1, spec §8). Decided 28 Nov 2026: code typed; one unit; opening stock (qty, rate,
// date) on the material form, changeable while it is the only ledger line; opening rate required; low stock = on hand at or
// below the minimum; the ledger is a tab on the material page. Cost figures are [CostField]s.

public sealed record MaterialListItemDto(
    long Id,
    string Code,
    string Name,
    string Category,
    string Unit,
    decimal StockOnHand,
    decimal? MinimumStock,
    decimal? ReorderQuantity,
    [property: CostField] decimal AverageCost,
    [property: CostField] decimal StockValue,
    bool IsLow,
    bool IsActive);

/// <param name="LowStock">Only materials at or below their minimum stock.</param>
public sealed record MaterialListFilter(long? CategoryId, bool LowStock, bool ShowInactive);

public static class MaterialExport
{
    public static IReadOnlyList<ExportColumn<MaterialListItemDto>> Columns { get; } =
    [
        new("code", "Code", m => m.Code),
        new("name", "Name", m => m.Name),
        new("category", "Category", m => m.Category),
        new("unit", "Unit", m => m.Unit),
        new("stockOnHand", "Stock on hand", m => m.StockOnHand, ExportFormat.Number),
        new("minimumStock", "Minimum stock", m => m.MinimumStock, ExportFormat.Number),
        new("reorderQuantity", "Reorder qty", m => m.ReorderQuantity, ExportFormat.Number),
        new("isLow", "Low stock", m => m.IsLow ? "Yes" : "No"),
        new("isActive", "Active", m => m.IsActive ? "Yes" : "No"),
    ];

    /// <summary>Only for people with See cost.</summary>
    public static IReadOnlyList<ExportColumn<MaterialListItemDto>> CostColumns { get; } =
    [
        new("averageCost", "Average cost", m => m.AverageCost, ExportFormat.Money),
        new("stockValue", "Stock value", m => m.StockValue, ExportFormat.Money),
    ];
}

/// <param name="OpeningDate">Null when the material has no opening line.</param>
/// <param name="CanChangeOpening">True while the opening line (or no line) is the whole ledger.</param>
/// <param name="OpenOrderStatus">Some of it is still to come on a purchase order with this status (task G.6); null = on none. The order itself is named only to someone who may open it.</param>
public sealed record MaterialDto(
    long Id,
    string Code,
    string Name,
    long CategoryId,
    string Category,
    long UnitId,
    string Unit,
    decimal? MinimumStock,
    decimal? ReorderQuantity,
    long? HsnCodeId,
    string? HsnCode,
    long? TaxRateId,
    string? Gst,
    [property: CostField] decimal? LastPurchaseRate,
    [property: CostField] decimal AverageCost,
    [property: CostField] decimal StockValue,
    decimal StockOnHand,
    bool IsLow,
    bool IsActive,
    DateOnly? OpeningDate,
    decimal? OpeningQuantity,
    [property: CostField] decimal? OpeningRate,
    bool CanChangeOpening,
    bool CanEdit,
    string? OpenOrderStatus,
    long? OpenOrderId,
    string? OpenOrderNumber,
    int Version);

/// <summary>
/// A material with its opening stock (create when <see cref="Version"/> is blank). Opening quantity blank = no opening line.
/// The opening boxes are ignored for people without See cost, and once the ledger has other lines.
/// </summary>
public sealed record SaveMaterialRequest(
    string Code,
    string Name,
    long CategoryId,
    long UnitId,
    decimal? MinimumStock,
    decimal? ReorderQuantity,
    long? HsnCodeId,
    long? TaxRateId,
    bool IsActive,
    decimal? OpeningQuantity,
    decimal? OpeningRate,
    DateOnly? OpeningDate,
    int? Version);

/// <param name="Balance">Stock on hand after this line.</param>
public sealed record StockLedgerLineDto(
    long Id,
    DateOnly Date,
    StockMovementType Type,
    string? Reference,
    string? Note,
    decimal QuantityIn,
    decimal QuantityOut,
    decimal Balance,
    [property: CostField] decimal Rate);

public sealed record MaterialOptionsDto(
    IReadOnlyList<ListOptionDto> Categories,
    IReadOnlyList<ListOptionDto> Units,
    IReadOnlyList<HsnOptionDto> HsnCodes,
    IReadOnlyList<TaxOptionDto> TaxRates,
    bool CanSeeCost);

public interface IMaterialService
{
    Task<PagedResult<MaterialListItemDto>> ListAsync(PageRequest request, MaterialListFilter filter, CancellationToken cancellationToken);

    Task<ExportFile> ExportAsync(PageRequest request, MaterialListFilter filter, string? columns, CancellationToken cancellationToken);

    Task<MaterialOptionsDto> OptionsAsync(CancellationToken cancellationToken);

    Task<MaterialDto> GetAsync(long id, CancellationToken cancellationToken);

    Task<MaterialDto> CreateAsync(SaveMaterialRequest request, CancellationToken cancellationToken);

    Task<MaterialDto> UpdateAsync(long id, SaveMaterialRequest request, CancellationToken cancellationToken);

    /// <summary>The ledger, newest line first, with the running balance.</summary>
    Task<PagedResult<StockLedgerLineDto>> LedgerAsync(long id, PageRequest request, CancellationToken cancellationToken);
}

public sealed class SaveMaterialRequestValidator : AbstractValidator<SaveMaterialRequest>
{
    public SaveMaterialRequestValidator()
    {
        RuleFor(x => x.Code).NotEmpty().WithMessage("Enter the material code.")
            .MaximumLength(Material.CodeMaxLength).WithMessage($"Keep it under {Material.CodeMaxLength} characters.");
        RuleFor(x => x.Name).NotEmpty().WithMessage("Enter the material name.")
            .MaximumLength(Material.NameMaxLength).WithMessage($"Keep it under {Material.NameMaxLength} characters.");
        RuleFor(x => x.CategoryId).GreaterThan(0).WithMessage("Choose the category.");
        RuleFor(x => x.UnitId).GreaterThan(0).WithMessage("Choose the unit.");
        RuleFor(x => x.MinimumStock).Must(Quantity).WithMessage("Enter 0 or more, with at most three decimals.");
        RuleFor(x => x.ReorderQuantity).Must(Quantity).WithMessage("Enter 0 or more, with at most three decimals.");
        RuleFor(x => x.OpeningQuantity!.Value).GreaterThan(0m).When(x => x.OpeningQuantity is not null)
            .WithMessage("Enter a quantity above 0, or leave it empty.")
            .Must(q => Quantity(q)).When(x => x.OpeningQuantity is not null).WithMessage("Use at most three decimals.");
        RuleFor(x => x.OpeningRate).NotNull().When(x => x.OpeningQuantity is not null).WithMessage("Enter the rate per unit.");
        RuleFor(x => x.OpeningRate!.Value).InclusiveBetween(0m, Material.MaxRate).When(x => x.OpeningRate is not null)
            .WithMessage("Enter a rate of 0 or more.")
            .Must(r => decimal.Round(r, 2) == r).When(x => x.OpeningRate is not null).WithMessage("Use at most two decimals.");
        RuleFor(x => x.OpeningDate).NotNull().When(x => x.OpeningQuantity is not null).WithMessage("Enter the date of the opening stock.");
    }

    private static bool Quantity(decimal? q) => q is null || (q >= 0m && q <= Material.MaxQuantity && decimal.Round(q.Value, 3) == q);
}
