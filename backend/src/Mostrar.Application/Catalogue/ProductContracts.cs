using FluentValidation;
using Mostrar.Application.Authorization;
using Mostrar.Application.Exporting;
using Mostrar.Application.Paging;
using Mostrar.Domain.Catalogue;

namespace Mostrar.Application.Catalogue;

// Catalogue (task 1.6, spec §4). Decided 26 Nov 2026: Model is a Settings list; the 8 spec categories are the starting
// categories; every product has at least one variant ("Standard" when it has no sizes); sizes are whole mm; the bulk price
// update changes sale price only, rounds to the nearest rupee and shows a preview first; the list is a photo grid.

/// <summary>One product card / row. Prices are the lowest and highest sale price of its active variants (no cost here).</summary>
public sealed record ProductListItemDto(
    long Id,
    string Code,
    string Name,
    string Category,
    string? Model,
    string Unit,
    string HsnCode,
    string Gst,
    long? MainPhotoId,
    decimal? PriceFrom,
    decimal? PriceTo,
    int VariantCount,
    bool IsActive);

/// <summary>Filters of the product list. Switched-off products are hidden unless <see cref="ShowInactive"/>.</summary>
public sealed record ProductListFilter(long? CategoryId, long? ModelId, bool ShowInactive);

/// <summary>Columns of the product export (no cost, ever).</summary>
public static class ProductExport
{
    public static IReadOnlyList<ExportColumn<ProductListItemDto>> Columns { get; } =
    [
        new("code", "Code", p => p.Code),
        new("name", "Name", p => p.Name),
        new("category", "Category", p => p.Category),
        new("model", "Model", p => p.Model),
        new("unit", "Unit", p => p.Unit),
        new("hsnCode", "HSN", p => p.HsnCode),
        new("gst", "GST", p => p.Gst),
        new("priceFrom", "Price from", p => p.PriceFrom, ExportFormat.Money),
        new("priceTo", "Price to", p => p.PriceTo, ExportFormat.Money),
        new("variantCount", "Sizes", p => p.VariantCount, ExportFormat.Number),
        new("isActive", "Active", p => p.IsActive ? "Yes" : "No"),
    ];
}

/// <param name="CostPrice">Left out of the JSON for people without See cost.</param>
public sealed record VariantDto(long Id, string Label, int? LengthMm, int? WidthMm, int? HeightMm, decimal SalePrice, [property: CostField] decimal? CostPrice, bool IsActive);

public sealed record ProductDto(
    long Id,
    string Code,
    string Name,
    long CategoryId,
    string Category,
    long? ModelId,
    string? Model,
    long UnitId,
    string Unit,
    long HsnCodeId,
    string HsnCode,
    long TaxRateId,
    string Gst,
    string? Description,
    IReadOnlyList<long> FinishIds,
    IReadOnlyList<long> ColourIds,
    long? MainPhotoId,
    bool IsActive,
    bool CanEdit,
    int Version,
    IReadOnlyList<VariantDto> Variants);

/// <param name="Id">Blank for a new size; the id of a size already saved otherwise. A saved size left out of the list is removed.</param>
/// <param name="CostPrice">Ignored for people without See cost (an existing cost stays as it is).</param>
public sealed record SaveVariantRequest(long? Id, string Label, int? LengthMm, int? WidthMm, int? HeightMm, decimal SalePrice, decimal? CostPrice, bool IsActive);

/// <summary>A product with all its sizes, saved together in one go (create when <see cref="Version"/> is blank).</summary>
public sealed record SaveProductRequest(
    string Code,
    string Name,
    long CategoryId,
    long? ModelId,
    long UnitId,
    long HsnCodeId,
    long TaxRateId,
    string? Description,
    IReadOnlyList<long>? FinishIds,
    IReadOnlyList<long>? ColourIds,
    bool IsActive,
    IReadOnlyList<SaveVariantRequest> Variants,
    int? Version);

public sealed record SetMainPhotoRequest(long AttachmentId);

public sealed record ListOptionDto(long Id, string Name, bool IsActive);

public sealed record HsnOptionDto(long Id, string Code, string Description, long? DefaultTaxRateId, bool IsActive);

public sealed record TaxOptionDto(long Id, string Name, bool IsActive);

/// <summary>Everything the product form and list need for their drop-downs (switched-off items are flagged, so a product keeps showing its old choice).</summary>
public sealed record ProductOptionsDto(
    IReadOnlyList<ListOptionDto> Categories,
    IReadOnlyList<ListOptionDto> Models,
    IReadOnlyList<ListOptionDto> Units,
    IReadOnlyList<ListOptionDto> Finishes,
    IReadOnlyList<ListOptionDto> Colours,
    IReadOnlyList<HsnOptionDto> HsnCodes,
    IReadOnlyList<TaxOptionDto> TaxRates,
    bool CanSeeCost);

/// <summary>Bulk price change: every size of the products in the category (all categories when blank), by a percentage.</summary>
public sealed record PriceUpdateRequest(long? CategoryId, decimal Percent);

/// <summary>Applies the change. <see cref="ExpectedCount"/> is the number of sizes the preview showed; if prices or products changed meanwhile it is refused.</summary>
public sealed record ApplyPriceUpdateRequest(long? CategoryId, decimal Percent, int ExpectedCount);

public sealed record PriceChangeDto(long ProductId, string Code, string Name, long VariantId, string Label, decimal OldPrice, decimal NewPrice);

/// <param name="Total">Sizes that would change. <paramref name="Rows"/> shows the first <see cref="ProductRules.PreviewRows"/>.</param>
public sealed record PriceUpdatePreviewDto(IReadOnlyList<PriceChangeDto> Rows, int Total, int Products);

public sealed record PriceUpdateResultDto(int Variants, int Products);

public static class ProductRules
{
    public const int MaxVariants = 50;
    public const int PreviewRows = 300;
    public const decimal MinPercent = -90m;
    public const decimal MaxPercent = 100m;
}

public interface IProductService
{
    Task<PagedResult<ProductListItemDto>> ListAsync(PageRequest request, ProductListFilter filter, CancellationToken cancellationToken);

    Task<ExportFile> ExportAsync(PageRequest request, ProductListFilter filter, string? columns, CancellationToken cancellationToken);

    Task<ProductOptionsDto> OptionsAsync(CancellationToken cancellationToken);

    Task<ProductDto> GetAsync(long id, CancellationToken cancellationToken);

    Task<ProductDto> CreateAsync(SaveProductRequest request, CancellationToken cancellationToken);

    Task<ProductDto> UpdateAsync(long id, SaveProductRequest request, CancellationToken cancellationToken);

    Task<ProductDto> SetMainPhotoAsync(long id, long attachmentId, CancellationToken cancellationToken);

    Task<PriceUpdatePreviewDto> PreviewPriceUpdateAsync(PriceUpdateRequest request, CancellationToken cancellationToken);

    Task<PriceUpdateResultDto> ApplyPriceUpdateAsync(ApplyPriceUpdateRequest request, CancellationToken cancellationToken);
}

public sealed class SaveVariantRequestValidator : AbstractValidator<SaveVariantRequest>
{
    public SaveVariantRequestValidator()
    {
        RuleFor(x => x.Label).NotEmpty().WithMessage("Enter the size name, for example Standard or H 30 cm.")
            .MaximumLength(ProductVariant.LabelMaxLength).WithMessage($"Keep it under {ProductVariant.LabelMaxLength} characters.");
        RuleFor(x => x.LengthMm).InclusiveBetween(1, ProductVariant.MaxSizeMm).When(x => x.LengthMm is not null).WithMessage("Enter a size above 0.");
        RuleFor(x => x.WidthMm).InclusiveBetween(1, ProductVariant.MaxSizeMm).When(x => x.WidthMm is not null).WithMessage("Enter a size above 0.");
        RuleFor(x => x.HeightMm).InclusiveBetween(1, ProductVariant.MaxSizeMm).When(x => x.HeightMm is not null).WithMessage("Enter a size above 0.");
        RuleFor(x => x.SalePrice).InclusiveBetween(0m, ProductVariant.MaxPrice).WithMessage("Enter a price of 0 or more.")
            .Must(p => decimal.Round(p, 2) == p).WithMessage("Use at most two decimals.");
        RuleFor(x => x.CostPrice!.Value).InclusiveBetween(0m, ProductVariant.MaxPrice).When(x => x.CostPrice is not null)
            .WithMessage("Enter a price of 0 or more.")
            .Must(p => decimal.Round(p, 2) == p).When(x => x.CostPrice is not null).WithMessage("Use at most two decimals.");
    }
}

public sealed class SaveProductRequestValidator : AbstractValidator<SaveProductRequest>
{
    public SaveProductRequestValidator()
    {
        RuleFor(x => x.Code).NotEmpty().WithMessage("Enter the product code.")
            .MaximumLength(Product.CodeMaxLength).WithMessage($"Keep it under {Product.CodeMaxLength} characters.");
        RuleFor(x => x.Name).NotEmpty().WithMessage("Enter the product name.")
            .MaximumLength(Product.NameMaxLength).WithMessage($"Keep it under {Product.NameMaxLength} characters.");
        RuleFor(x => x.CategoryId).GreaterThan(0).WithMessage("Choose the category.");
        RuleFor(x => x.UnitId).GreaterThan(0).WithMessage("Choose the unit.");
        RuleFor(x => x.HsnCodeId).GreaterThan(0).WithMessage("Choose the HSN code.");
        RuleFor(x => x.TaxRateId).GreaterThan(0).WithMessage("Choose the GST rate.");
        RuleFor(x => x.Description).MaximumLength(Product.DescriptionMaxLength).WithMessage($"Keep it under {Product.DescriptionMaxLength} characters.");
        RuleFor(x => x.Variants).NotEmpty().WithMessage("Add at least one size.");
        RuleFor(x => x.Variants).Must(v => v is null || v.Count <= ProductRules.MaxVariants)
            .WithMessage($"A product can have up to {ProductRules.MaxVariants} sizes.");
        RuleForEach(x => x.Variants).SetValidator(new SaveVariantRequestValidator());
    }
}

public sealed class PriceUpdateRequestValidator : AbstractValidator<PriceUpdateRequest>
{
    public PriceUpdateRequestValidator()
    {
        RuleFor(x => x.Percent).Must(p => p != 0m).WithMessage("Enter a percentage other than 0.")
            .InclusiveBetween(ProductRules.MinPercent, ProductRules.MaxPercent).WithMessage($"Enter a percentage from {ProductRules.MinPercent:0} to +{ProductRules.MaxPercent:0}.")
            .Must(p => decimal.Round(p, 2) == p).WithMessage("Use at most two decimals.");
    }
}

public sealed class ApplyPriceUpdateRequestValidator : AbstractValidator<ApplyPriceUpdateRequest>
{
    public ApplyPriceUpdateRequestValidator()
    {
        RuleFor(x => x.Percent).Must(p => p != 0m).WithMessage("Enter a percentage other than 0.")
            .InclusiveBetween(ProductRules.MinPercent, ProductRules.MaxPercent).WithMessage($"Enter a percentage from {ProductRules.MinPercent:0} to +{ProductRules.MaxPercent:0}.")
            .Must(p => decimal.Round(p, 2) == p).WithMessage("Use at most two decimals.");
        RuleFor(x => x.ExpectedCount).GreaterThan(0).WithMessage("Preview the change first.");
    }
}
