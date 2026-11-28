using Mostrar.Domain.Common;

namespace Mostrar.Domain.Inventory;

/// <summary>
/// A raw material kept in the store (spec §8, task 3.1): board, fabric, foam, foil… Decided 28 Nov 2026: the code is typed
/// (capitals, unique); one unit only (bought, stocked and issued in it); switched off, never deleted. Stock on hand and the
/// weighted average cost are kept here and changed only together with a <see cref="StockMovement"/> in the same save.
/// </summary>
public class Material : CompanyEntity
{
    public const string RecordKey = "material";
    public const int CodeMaxLength = 30;
    public const int NameMaxLength = 150;
    public const decimal MaxQuantity = 99_999_999m;
    public const decimal MaxRate = 99_999_999m;

    public string Code { get; private set; } = string.Empty;

    public string Name { get; private set; } = string.Empty;

    /// <summary>A "Material categories" list item.</summary>
    public long CategoryId { get; private set; }

    /// <summary>A "Units" list item. Fixed once the ledger has a line.</summary>
    public long UnitId { get; private set; }

    /// <summary>Low stock when stock on hand is at or below this. Blank = never low.</summary>
    public decimal? MinimumStock { get; private set; }

    public decimal? ReorderQuantity { get; private set; }

    public long? HsnCodeId { get; private set; }

    public long? TaxRateId { get; private set; }

    /// <summary>Set by goods receipts (task 3.3).</summary>
    public decimal? LastPurchaseRate { get; private set; }

    /// <summary>Weighted average cost per unit (4 decimals so repeated averaging does not drift).</summary>
    public decimal AverageCost { get; private set; }

    /// <summary>The sum of the ledger (in − out).</summary>
    public decimal StockOnHand { get; private set; }

    public bool IsActive { get; private set; } = true;

    private Material()
    {
    }

    public Material(string code, string name, long categoryId, long unitId, decimal? minimumStock, decimal? reorderQuantity, long? hsnCodeId, long? taxRateId)
    {
        Code = NormalizeCode(code);
        Update(name, categoryId, unitId, minimumStock, reorderQuantity, hsnCodeId, taxRateId, isActive: true);
    }

    public static string NormalizeCode(string? code) => TextRules.Required(code, CodeMaxLength, nameof(code)).ToUpperInvariant();

    public void SetCode(string code) => Code = NormalizeCode(code);

    public void Update(string name, long categoryId, long unitId, decimal? minimumStock, decimal? reorderQuantity, long? hsnCodeId, long? taxRateId, bool isActive)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(categoryId);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(unitId);
        CheckQuantity(minimumStock, nameof(minimumStock));
        CheckQuantity(reorderQuantity, nameof(reorderQuantity));
        Name = TextRules.Required(name, NameMaxLength, nameof(name));
        CategoryId = categoryId;
        UnitId = unitId;
        MinimumStock = minimumStock;
        ReorderQuantity = reorderQuantity;
        HsnCodeId = hsnCodeId;
        TaxRateId = taxRateId;
        IsActive = isActive;
    }

    public bool IsLow => MinimumStock is { } min && StockOnHand <= min;

    /// <summary>
    /// Stock comes in at a rate: the average cost becomes (old stock × old cost + qty × rate) ÷ new stock. When there was no
    /// stock (or less than none), the new rate is the cost.
    /// </summary>
    public StockMovement StockIn(StockMovementType type, DateOnly date, decimal quantity, decimal rate, string? reference, string? note, long? jobCardId = null)
    {
        var movement = new StockMovement(Id, type, date, quantity, 0m, rate, reference, note, jobCardId);
        var newStock = StockOnHand + quantity;
        AverageCost = StockOnHand <= 0m
            ? rate
            : decimal.Round(((StockOnHand * AverageCost) + (quantity * rate)) / newStock, 4, MidpointRounding.AwayFromZero);
        StockOnHand = newStock;
        return movement;
    }

    /// <summary>
    /// Stock goes out at the average cost of the moment (task 3.4); the average itself does not change. Going below zero is
    /// refused unless Settings → Workflow allows negative stock.
    /// </summary>
    public StockMovement StockOut(StockMovementType type, DateOnly date, decimal quantity, bool allowNegative, string? reference, string? note, long? jobCardId = null)
    {
        if (!allowNegative && quantity > StockOnHand)
        {
            throw new ArgumentException($"Only {StockOnHand.ToString("0.###", System.Globalization.CultureInfo.InvariantCulture)} in stock for {Code}; stock cannot go below zero.", nameof(quantity));
        }

        var movement = new StockMovement(Id, type, date, 0m, quantity, AverageCost, reference, note, jobCardId);
        StockOnHand -= quantity;
        return movement;
    }

    public void NotePurchaseRate(decimal rate) => LastPurchaseRate = rate;

    /// <summary>The opening line is changed while it is the only line of the ledger, so stock and cost are simply its own.</summary>
    public void ResetToOpening(StockMovement? opening)
    {
        StockOnHand = opening?.QuantityIn ?? 0m;
        AverageCost = opening?.Rate ?? 0m;
    }

    internal static void CheckQuantity(decimal? quantity, string name)
    {
        if (quantity is { } q && (q < 0m || q > MaxQuantity || decimal.Round(q, 3) != q))
        {
            throw new ArgumentException("Enter a quantity of 0 or more with at most three decimals.", name);
        }
    }
}

/// <summary>Kinds of stock movement (spec §8). Stored as numbers; never reuse a value.</summary>
public enum StockMovementType
{
    Opening = 1,
    GoodsReceipt = 2,
    IssueToJob = 3,
    ReturnFromJob = 4,
    Adjustment = 5,
}

/// <summary>One line of a material's stock ledger (spec §8). Stock on hand = the sum of these lines.</summary>
public class StockMovement : CompanyEntity
{
    public const int ReferenceMaxLength = 60;
    public const int NoteMaxLength = 500;

    public long MaterialId { get; private set; }

    public StockMovementType Type { get; private set; }

    public DateOnly Date { get; private set; }

    public decimal QuantityIn { get; private set; }

    public decimal QuantityOut { get; private set; }

    /// <summary>Rate per unit: the purchase/opening rate for stock in, the average cost at the time for stock out.</summary>
    public decimal Rate { get; private set; }

    /// <summary>The document number, for example GRN/0003 or JC/0012.</summary>
    public string? Reference { get; private set; }

    public string? Note { get; private set; }

    /// <summary>The job card of an issue or return (task 3.4); the order's material cost is worked out from these lines.</summary>
    public long? JobCardId { get; private set; }

    private StockMovement()
    {
    }

    internal StockMovement(long materialId, StockMovementType type, DateOnly date, decimal quantityIn, decimal quantityOut, decimal rate, string? reference, string? note, long? jobCardId)
    {
        MaterialId = materialId;
        JobCardId = jobCardId;
        Type = type;
        Change(date, quantityIn, quantityOut, rate);
        Reference = TextRules.Optional(reference, ReferenceMaxLength);
        Note = TextRules.Optional(note, NoteMaxLength);
    }

    /// <summary>Used only to correct the opening line while it is the only line.</summary>
    public void ChangeOpening(DateOnly date, decimal quantity, decimal rate)
    {
        if (Type != StockMovementType.Opening)
        {
            throw new InvalidOperationException("Only the opening line can be changed.");
        }

        Change(date, quantity, 0m, rate);
    }

    private void Change(DateOnly date, decimal quantityIn, decimal quantityOut, decimal rate)
    {
        Material.CheckQuantity(quantityIn, nameof(quantityIn));
        Material.CheckQuantity(quantityOut, nameof(quantityOut));
        if ((quantityIn > 0m) == (quantityOut > 0m))
        {
            throw new ArgumentException("A line has a quantity in or a quantity out, above 0.", nameof(quantityIn));
        }

        if (rate < 0m || rate > Material.MaxRate || decimal.Round(rate, 4) != rate)
        {
            throw new ArgumentException("Enter a rate of 0 or more.", nameof(rate));
        }

        Date = date;
        QuantityIn = quantityIn;
        QuantityOut = quantityOut;
        Rate = rate;
    }
}
