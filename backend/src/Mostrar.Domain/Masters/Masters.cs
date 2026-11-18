using Mostrar.Domain.Common;

namespace Mostrar.Domain.Masters;

/// <summary>A GST rate (spec §2.6). Editable in Settings → Tax (task 0.10).</summary>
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
        ArgumentOutOfRangeException.ThrowIfNegative(ratePercent);
        ArgumentOutOfRangeException.ThrowIfGreaterThan(ratePercent, 100m);
        CompanyId = companyId;
        RatePercent = ratePercent;
        Name = $"GST {ratePercent.ToString("0.##", System.Globalization.CultureInfo.InvariantCulture)}%";
        SortOrder = sortOrder;
        IsActive = isActive;
    }
}

/// <summary>The simple lists of spec §2.7. All share one table and one generic screen (task 0.10).</summary>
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
    Transporter = 10,
}

/// <summary>One item in a simple list: name, code, sort order, active (spec §2.7).</summary>
public class MasterItem : CompanyEntity
{
    public const int NameMaxLength = 100;
    public const int CodeMaxLength = 20;

    public MasterList List { get; private set; }

    public string Name { get; private set; } = string.Empty;

    public string? Code { get; private set; }

    public int SortOrder { get; private set; }

    public bool IsActive { get; private set; } = true;

    private MasterItem()
    {
    }

    public MasterItem(long companyId, MasterList list, string name, string? code, int sortOrder)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(name);
        CompanyId = companyId;
        List = list;
        Name = name.Trim();
        Code = code?.Trim();
        SortOrder = sortOrder;
    }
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

    private ProductionStage()
    {
    }

    public ProductionStage(long companyId, string name, int sortOrder, decimal standardDays)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(name);
        ArgumentOutOfRangeException.ThrowIfNegative(standardDays);
        CompanyId = companyId;
        Name = name.Trim();
        SortOrder = sortOrder;
        StandardDays = standardDays;
    }
}
