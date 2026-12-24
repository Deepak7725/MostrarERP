using Mostrar.Domain.Common;

namespace Mostrar.Domain.Masters;

/// <summary>A GST rate (spec §2.6). Settings → Tax (task 0.10). Once used, its % is locked (decided 19 Nov 2026).</summary>
public class TaxRate : CompanyEntity
{
    public const int NameMaxLength = 50;

    public string Name { get; private set; } = string.Empty;

    /// <summary>For example 18.0000 for 18%. Stored as decimal(9,4) (CLAUDE.md rule 5).</summary>
    public decimal RatePercent { get; private set; }

    public int SortOrder { get; private set; }

    public bool IsActive { get; private set; } = true;

    private TaxRate()
    {
    }

    public TaxRate(long companyId, decimal ratePercent, int sortOrder, bool isActive)
    {
        CompanyId = companyId;
        SetRate(ratePercent);
        SortOrder = sortOrder;
        IsActive = isActive;
    }

    /// <summary>0 to 100 with at most two decimals (0.25% and 1.5% exist). The name follows: "GST 18%".</summary>
    public void SetRate(decimal ratePercent)
    {
        if (ratePercent < 0m || ratePercent > 100m)
        {
            throw new ArgumentOutOfRangeException(nameof(ratePercent), "Enter a rate from 0 to 100.");
        }

        if (decimal.Round(ratePercent, 2) != ratePercent)
        {
            throw new ArgumentException("Use at most two decimals.", nameof(ratePercent));
        }

        RatePercent = ratePercent;
        Name = $"GST {ratePercent.ToString("0.##", System.Globalization.CultureInfo.InvariantCulture)}%";
    }

    public void SetActive(bool isActive) => IsActive = isActive;
}

/// <summary>An HSN (goods) or SAC (services) code with its usual GST rate (spec §2.6, task 0.10).</summary>
public class HsnCode : CompanyEntity
{
    public const int CodeMaxLength = 8;
    public const int DescriptionMaxLength = 200;

    /// <summary>4, 6 or 8 digits.</summary>
    public string Code { get; private set; } = string.Empty;

    public string Description { get; private set; } = string.Empty;

    /// <summary>The GST rate new lines get by default (optional).</summary>
    public long? DefaultTaxRateId { get; private set; }

    public bool IsActive { get; private set; } = true;

    /// <summary>SAC codes (services) start with 99; everything else is an HSN code for goods.</summary>
    public bool IsService => IsServiceCode(Code);

    private HsnCode()
    {
    }

    public HsnCode(long companyId, string code, string description, long? defaultTaxRateId)
    {
        CompanyId = companyId;
        Update(code, description, defaultTaxRateId);
    }

    public void Update(string code, string description, long? defaultTaxRateId)
    {
        Code = NormalizeCode(code);
        Description = TextRules.Required(description, DescriptionMaxLength, nameof(description));
        DefaultTaxRateId = defaultTaxRateId;
    }

    public void SetActive(bool isActive) => IsActive = isActive;

    public static bool IsServiceCode(string code) => code.StartsWith("99", StringComparison.Ordinal);

    /// <summary>Spaces removed; throws unless 4, 6 or 8 digits are left.</summary>
    public static string NormalizeCode(string? code)
    {
        var digits = (code ?? string.Empty).Replace(" ", string.Empty, StringComparison.Ordinal);
        return digits.Length is 4 or 6 or 8 && digits.All(char.IsAsciiDigit)
            ? digits
            : throw new ArgumentException("Enter 4, 6 or 8 digits.", nameof(code));
    }
}

/// <summary>The simple lists of spec §2.7. All share one table and one generic screen (task 0.10).
/// 10 was "transporters", which nothing used (removed in task F.51): never reuse it; old rows with it are ignored.</summary>
public enum MasterList
{
    Unit = 1,
    ProductCategory = 2,
    Finish = 3,
    Colour = 4,
    LeadSource = 5,
    LostReason = 6,
    PaymentMode = 7,
    ExpenseHead = 8,
    MaterialCategory = 9,
    ProductModel = 11,

    /// <summary>Prop types of the Site designer (Necklace, Earring…), task D.1.</summary>
    PropType = 12,
}

/// <summary>One item in a simple list: name, code, sort order, active (spec §2.7).</summary>
public class MasterItem : CompanyEntity
{
    public const int NameMaxLength = 100;
    public const int CodeMaxLength = 20;

    public MasterList List { get; private set; }

    public string Name { get; private set; } = string.Empty;

    /// <summary>Optional short code, stored in capitals.</summary>
    public string? Code { get; private set; }

    /// <summary>Position in drop-downs (1, 2, 3…). Set with the up/down arrows, never typed (decided 19 Nov 2026).</summary>
    public int SortOrder { get; private set; }

    public bool IsActive { get; private set; } = true;

    private MasterItem()
    {
    }

    public MasterItem(long companyId, MasterList list, string name, string? code, int sortOrder)
    {
        CompanyId = companyId;
        List = list;
        Update(name, code);
        SortOrder = sortOrder;
    }

    public void Update(string name, string? code)
    {
        Name = TextRules.Required(name, NameMaxLength, nameof(name));
        Code = TextRules.Optional(code, CodeMaxLength)?.ToUpperInvariant();
    }

    public void SetActive(bool isActive) => IsActive = isActive;

    public void SetSortOrder(int sortOrder) => SortOrder = sortOrder;
}

/// <summary>A production stage with its standard days (spec §2.8, process map §3).</summary>
public class ProductionStage : CompanyEntity
{
    public const int NameMaxLength = 100;

    public string Name { get; private set; } = string.Empty;

    public int SortOrder { get; private set; }

    /// <summary>A job is late when a stage takes longer than this.</summary>
    public decimal StandardDays { get; private set; }

    public bool IsActive { get; private set; } = true;

    /// <summary>The QC check stage: the board shows Pass / Rework instead of Done (task 2.4). Survives renaming.</summary>
    public bool IsQc { get; private set; }

    private ProductionStage()
    {
    }

    public ProductionStage(long companyId, string name, int sortOrder, decimal standardDays)
    {
        CompanyId = companyId;
        SortOrder = sortOrder;
        Update(name, standardDays);
    }

    /// <summary>Standard days go in half-day steps from 0.5 to 365 (decided 19 Nov 2026).</summary>
    public const decimal MaxStandardDays = 365m;

    /// <summary>The most stages one company may have.</summary>
    public const int MaxStages = 50;

    public static bool IsValidDays(decimal days) => days is >= 0.5m and <= MaxStandardDays && decimal.Remainder(days * 2, 1) == 0;

    public void Update(string name, decimal standardDays)
    {
        if (!IsValidDays(standardDays))
        {
            throw new ArgumentException("Enter the standard days in half-day steps, from 0.5 to 365.", nameof(standardDays));
        }

        Name = Common.TextRules.Required(name, NameMaxLength, nameof(name));
        StandardDays = standardDays;
    }

    public void SetActive(bool isActive) => IsActive = isActive;

    public void SetQc(bool isQc) => IsQc = isQc;

    public void SetSortOrder(int sortOrder) => SortOrder = sortOrder;
}
