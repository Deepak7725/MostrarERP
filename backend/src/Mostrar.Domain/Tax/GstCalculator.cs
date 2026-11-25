namespace Mostrar.Domain.Tax;

/// <summary>
/// One document line (or, with <see cref="Charge"/>, one other charge such as transport, installation or packing).
/// Rates and amounts are before GST.
/// </summary>
public sealed record GstLineInput(decimal Quantity, decimal Rate, decimal DiscountPercent, decimal GstPercent)
{
    /// <summary>An other charge: a lump sum with its own GST %, never discounted (spec §5).</summary>
    public static GstLineInput Charge(decimal amount, decimal gstPercent) => new(1, amount, 0, gstPercent);
}

/// <summary>A worked-out line. Every amount is in rupees, rounded to paise. Only one of CGST + SGST or IGST is used.</summary>
public sealed record GstLineResult(
    decimal Gross, decimal Discount, decimal Taxable, decimal GstPercent, decimal Cgst, decimal Sgst, decimal Igst)
{
    public decimal Tax => Cgst + Sgst + Igst;

    public decimal Amount => Taxable + Tax;
}

/// <summary>The document's totals. <see cref="GrandTotal"/> = taxable + taxes + round off.</summary>
public sealed record GstTotals(
    bool IsInterState,
    IReadOnlyList<GstLineResult> Lines,
    IReadOnlyList<GstLineResult> Charges,
    decimal Discount,
    decimal Taxable,
    decimal Cgst,
    decimal Sgst,
    decimal Igst,
    decimal RoundOff,
    decimal GrandTotal);

/// <summary>
/// The one GST calculation used by quotations, orders and invoices (spec §5 and §10 rules).
/// Seller's state = place of supply → CGST + SGST at half the rate each; otherwise IGST.
/// GST is worked out per line and rounded to paise (half away from zero); CGST and SGST are each rounded on their own,
/// so they always print the same. The grand total follows the company's <see cref="RoundOffRule"/>.
/// </summary>
public static class GstCalculator
{
    public static bool IsInterState(string sellerStateCode, string placeOfSupplyCode)
    {
        CheckState(sellerStateCode, nameof(sellerStateCode));
        CheckState(placeOfSupplyCode, nameof(placeOfSupplyCode));
        return !string.Equals(sellerStateCode, placeOfSupplyCode, StringComparison.Ordinal);
    }

    public static GstTotals Calculate(
        string sellerStateCode,
        string placeOfSupplyCode,
        IEnumerable<GstLineInput> lines,
        IEnumerable<GstLineInput> charges,
        RoundOffRule roundOff)
    {
        ArgumentNullException.ThrowIfNull(lines);
        ArgumentNullException.ThrowIfNull(charges);
        var inter = IsInterState(sellerStateCode, placeOfSupplyCode);
        var lineResults = lines.Select(l => Line(l, inter)).ToList();
        var chargeResults = charges.Select(c => Line(c, inter)).ToList();
        var all = lineResults.Concat(chargeResults).ToList();

        var taxable = all.Sum(r => r.Taxable);
        var cgst = all.Sum(r => r.Cgst);
        var sgst = all.Sum(r => r.Sgst);
        var igst = all.Sum(r => r.Igst);
        var exact = taxable + cgst + sgst + igst;
        var grand = roundOff == RoundOffRule.NearestRupee ? Math.Round(exact, 0, MidpointRounding.AwayFromZero) : exact;

        return new GstTotals(inter, lineResults, chargeResults, all.Sum(r => r.Discount), taxable, cgst, sgst, igst, grand - exact, grand);
    }

    private static GstLineResult Line(GstLineInput input, bool inter)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(input.Quantity);
        ArgumentOutOfRangeException.ThrowIfNegative(input.Rate);
        ArgumentOutOfRangeException.ThrowIfNegative(input.DiscountPercent);
        ArgumentOutOfRangeException.ThrowIfGreaterThan(input.DiscountPercent, 100);
        ArgumentOutOfRangeException.ThrowIfNegative(input.GstPercent);
        ArgumentOutOfRangeException.ThrowIfGreaterThan(input.GstPercent, 100);

        var gross = Paise(input.Quantity * input.Rate);
        var discount = Paise(gross * input.DiscountPercent / 100);
        var taxable = gross - discount;
        if (inter)
        {
            return new GstLineResult(gross, discount, taxable, input.GstPercent, 0, 0, Paise(taxable * input.GstPercent / 100));
        }

        var half = Paise(taxable * input.GstPercent / 200);
        return new GstLineResult(gross, discount, taxable, input.GstPercent, half, half, 0);
    }

    private static decimal Paise(decimal value) => Math.Round(value, 2, MidpointRounding.AwayFromZero);

    private static void CheckState(string code, string name)
    {
        if (!IndianStates.IsValidCode(code))
        {
            throw new ArgumentException("Not a GST state code.", name);
        }
    }
}
