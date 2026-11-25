using Mostrar.Domain.Common;

namespace Mostrar.Domain.Catalogue;

/// <summary>
/// Something Mostrar sells (spec §4, task 1.6). Decided 26 Nov 2026: every product has at least one variant (the sale
/// price lives on the variant); Model is a Settings list; "Show on website" and "3D prop" come with tasks 1.12 and D.1;
/// products are switched off, never deleted.
/// </summary>
public class Product : CompanyEntity
{
    public const string RecordKey = "product";
    public const int CodeMaxLength = 30;
    public const int NameMaxLength = 150;
    public const int DescriptionMaxLength = 2000;

    /// <summary>Typed by the Owner, stored in capitals, unique within the company.</summary>
    public string Code { get; private set; } = string.Empty;

    public string Name { get; private set; } = string.Empty;

    /// <summary>A "Product categories" list item.</summary>
    public long CategoryId { get; private set; }

    /// <summary>A "Models" list item (for example UVI Neck); optional.</summary>
    public long? ModelId { get; private set; }

    /// <summary>A "Units" list item.</summary>
    public long UnitId { get; private set; }

    public long HsnCodeId { get; private set; }

    public long TaxRateId { get; private set; }

    /// <summary>Printed on quotations.</summary>
    public string? Description { get; private set; }

    /// <summary>The photo (an attachment of this product) shown on cards; blank = the oldest photo.</summary>
    public long? MainPhotoId { get; private set; }

    public bool IsActive { get; private set; } = true;

    private Product()
    {
    }

    public Product(string code, string name, long categoryId, long? modelId, long unitId, long hsnCodeId, long taxRateId, string? description)
    {
        Code = NormalizeCode(code);
        Update(name, categoryId, modelId, unitId, hsnCodeId, taxRateId, description, isActive: true);
    }

    public static string NormalizeCode(string? code) => TextRules.Required(code, CodeMaxLength, nameof(code)).ToUpperInvariant();

    public void Update(string name, long categoryId, long? modelId, long unitId, long hsnCodeId, long taxRateId, string? description, bool isActive)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(categoryId);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(unitId);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(hsnCodeId);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(taxRateId);
        Name = TextRules.Required(name, NameMaxLength, nameof(name));
        CategoryId = categoryId;
        ModelId = modelId;
        UnitId = unitId;
        HsnCodeId = hsnCodeId;
        TaxRateId = taxRateId;
        Description = TextRules.Optional(description, DescriptionMaxLength);
        IsActive = isActive;
    }

    public void SetCode(string code) => Code = NormalizeCode(code);

    public void SetMainPhoto(long? attachmentId) => MainPhotoId = attachmentId;
}

/// <summary>A size of a product with its own prices (spec §4). Sizes are kept in whole millimetres (like the Site designer).</summary>
public class ProductVariant : CompanyEntity
{
    public const int LabelMaxLength = 60;
    public const int MaxSizeMm = 100_000;
    public const decimal MaxPrice = 99_999_999m;

    public long ProductId { get; private set; }

    /// <summary>For example "H 30 cm" or "Standard". Free text, so the unit is only a label.</summary>
    public string Label { get; private set; } = string.Empty;

    public int? LengthMm { get; private set; }

    public int? WidthMm { get; private set; }

    public int? HeightMm { get; private set; }

    public decimal SalePrice { get; private set; }

    /// <summary>Only people with See cost can read or change it. Null = not entered.</summary>
    public decimal? CostPrice { get; private set; }

    public bool IsActive { get; private set; } = true;

    private ProductVariant()
    {
    }

    public ProductVariant(long productId, string label, int? lengthMm, int? widthMm, int? heightMm, decimal salePrice, decimal? costPrice, bool isActive)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(productId);
        ProductId = productId;
        Update(label, lengthMm, widthMm, heightMm, salePrice, costPrice, isActive);
    }

    public void Update(string label, int? lengthMm, int? widthMm, int? heightMm, decimal salePrice, decimal? costPrice, bool isActive)
    {
        foreach (var size in new[] { lengthMm, widthMm, heightMm })
        {
            if (size is < 1 or > MaxSizeMm)
            {
                throw new ArgumentException($"Sizes are 1 to {MaxSizeMm} mm.", nameof(lengthMm));
            }
        }

        CheckPrice(salePrice, nameof(salePrice));
        if (costPrice is { } cost)
        {
            CheckPrice(cost, nameof(costPrice));
        }

        Label = TextRules.Required(label, LabelMaxLength, nameof(label));
        LengthMm = lengthMm;
        WidthMm = widthMm;
        HeightMm = heightMm;
        SalePrice = salePrice;
        CostPrice = costPrice;
        IsActive = isActive;
    }

    /// <summary>Used by the bulk price update (sale price only).</summary>
    public void SetSalePrice(decimal salePrice)
    {
        CheckPrice(salePrice, nameof(salePrice));
        SalePrice = salePrice;
    }

    private static void CheckPrice(decimal price, string name)
    {
        if (price < 0m || price > MaxPrice || decimal.Round(price, 2) != price)
        {
            throw new ArgumentException("Enter a price from 0 to 9,99,99,999 with at most two decimals.", name);
        }
    }
}

/// <summary>A finish or colour offered for a product: points at a Finishes or Colours list item (spec §4 "multi lookups").</summary>
public class ProductOption : CompanyEntity
{
    public long ProductId { get; private set; }

    public long MasterItemId { get; private set; }

    private ProductOption()
    {
    }

    public ProductOption(long productId, long masterItemId)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(productId);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(masterItemId);
        ProductId = productId;
        MasterItemId = masterItemId;
    }
}
