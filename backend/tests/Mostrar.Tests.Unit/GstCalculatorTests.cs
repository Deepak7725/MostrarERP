using Mostrar.Domain.Tax;

namespace Mostrar.Tests.Unit;

/// <summary>Task 1.7: GST per line, CGST + SGST vs IGST, other charges, round off, amount in words.</summary>
public class GstCalculatorTests
{
    private const string TamilNadu = "33";
    private const string Kerala = "32";

    // The lines of docs/samples/quotation.html (installation is a line there, at 0% discount).
    private static readonly GstLineInput[] SampleLines =
    [
        new(4, 3200, 8, 18),
        new(1, 86000, 8, 18),
        new(6, 1450, 8, 18),
        new(1, 4000, 0, 18),
    ];

    [Fact]
    public void Other_state_gets_IGST_and_matches_the_sample_quotation()
    {
        var t = GstCalculator.Calculate(TamilNadu, Kerala, SampleLines, [], RoundOffRule.NearestRupee);

        Assert.True(t.IsInterState);
        Assert.Equal([11776m, 79120m, 8004m, 4000m], t.Lines.Select(l => l.Taxable));
        Assert.Equal(8600m, t.Discount);
        Assert.Equal(102900m, t.Taxable);
        Assert.Equal(18522m, t.Igst);
        Assert.Equal(0m, t.Cgst + t.Sgst);
        Assert.Equal(0m, t.RoundOff);
        Assert.Equal(121422m, t.GrandTotal);
        Assert.Equal("Rupees One Lakh Twenty-One Thousand Four Hundred Twenty-Two Only", AmountInWords.Rupees(t.GrandTotal));
    }

    [Fact]
    public void Same_state_splits_into_equal_CGST_and_SGST()
    {
        var t = GstCalculator.Calculate(TamilNadu, TamilNadu, SampleLines, [], RoundOffRule.NearestRupee);

        Assert.False(t.IsInterState);
        Assert.Equal(9261m, t.Cgst);
        Assert.Equal(9261m, t.Sgst);
        Assert.Equal(0m, t.Igst);
        Assert.Equal(121422m, t.GrandTotal);
        Assert.All(t.Lines, l => Assert.Equal(l.Cgst, l.Sgst));
        Assert.Equal(1059.84m, t.Lines[0].Cgst);
    }

    [Fact]
    public void Each_half_is_rounded_to_paise_on_its_own_half_going_up()
    {
        // ₹0.20 at 5%: each 2.5% half is exactly 0.005 → 0.01, so 0.02 in all, while IGST is 0.01.
        var same = GstCalculator.Calculate(TamilNadu, TamilNadu, [new(1, 0.20m, 0, 5)], [], RoundOffRule.None);
        var other = GstCalculator.Calculate(TamilNadu, Kerala, [new(1, 0.20m, 0, 5)], [], RoundOffRule.None);

        Assert.Equal((0.01m, 0.01m), (same.Cgst, same.Sgst));
        Assert.Equal(0.01m, other.Igst);
    }

    [Fact]
    public void Discount_is_rounded_to_paise_per_line()
    {
        var line = GstCalculator.Calculate(TamilNadu, Kerala, [new(3, 33.33m, 10, 18)], [], RoundOffRule.None).Lines[0];

        Assert.Equal(99.99m, line.Gross);
        Assert.Equal(10.00m, line.Discount);
        Assert.Equal(89.99m, line.Taxable);
        Assert.Equal(16.20m, line.Igst);
        Assert.Equal(106.19m, line.Amount);
    }

    [Fact]
    public void Other_charges_use_their_own_rate_and_are_never_discounted()
    {
        var t = GstCalculator.Calculate(
            TamilNadu, Kerala, [new(2, 1000, 10, 18)],
            [GstLineInput.Charge(1500, 18), GstLineInput.Charge(500, 5)],
            RoundOffRule.NearestRupee);

        Assert.Equal([270m, 25m], t.Charges.Select(c => c.Igst));
        Assert.Equal(200m, t.Discount);
        Assert.Equal(3800m, t.Taxable);
        Assert.Equal(324m + 270m + 25m, t.Igst);
        Assert.Equal(4419m, t.GrandTotal);
    }

    [Theory]
    [InlineData(100.50, RoundOffRule.NearestRupee, 0.50, 101)]
    [InlineData(100.49, RoundOffRule.NearestRupee, -0.49, 100)]
    [InlineData(100.50, RoundOffRule.None, 0, 100.50)]
    public void Grand_total_follows_the_round_off_rule(decimal rate, RoundOffRule rule, decimal roundOff, decimal grand)
    {
        var t = GstCalculator.Calculate(TamilNadu, TamilNadu, [new(1, rate, 0, 0)], [], rule);

        Assert.Equal(roundOff, t.RoundOff);
        Assert.Equal(grand, t.GrandTotal);
        Assert.Equal(t.GrandTotal, t.Taxable + t.Cgst + t.Sgst + t.Igst + t.RoundOff);
    }

    [Fact]
    public void Bad_input_is_refused()
    {
        Assert.Throws<ArgumentException>(() => GstCalculator.IsInterState("99", TamilNadu));
        Assert.ThrowsAny<ArgumentOutOfRangeException>(() => Calc(new(-1, 10, 0, 18)));
        Assert.ThrowsAny<ArgumentOutOfRangeException>(() => Calc(new(1, -10, 0, 18)));
        Assert.ThrowsAny<ArgumentOutOfRangeException>(() => Calc(new(1, 10, 101, 18)));
        Assert.ThrowsAny<ArgumentOutOfRangeException>(() => Calc(new(1, 10, 0, -5)));

        static GstTotals Calc(GstLineInput line) => GstCalculator.Calculate(TamilNadu, Kerala, [line], [], RoundOffRule.None);
    }

    [Theory]
    [InlineData(125000, "Rupees One Lakh Twenty-Five Thousand Only")]
    [InlineData(0, "Rupees Zero Only")]
    [InlineData(19, "Rupees Nineteen Only")]
    [InlineData(40, "Rupees Forty Only")]
    [InlineData(101, "Rupees One Hundred One Only")]
    [InlineData(1200.50, "Rupees One Thousand Two Hundred and Fifty Paise Only")]
    [InlineData(0.05, "Rupees Zero and Five Paise Only")]
    [InlineData(99999.99, "Rupees Ninety-Nine Thousand Nine Hundred Ninety-Nine and Ninety-Nine Paise Only")]
    [InlineData(10000000, "Rupees One Crore Only")]
    [InlineData(10101011, "Rupees One Crore One Lakh One Thousand Eleven Only")]
    [InlineData(1250000000, "Rupees One Hundred Twenty-Five Crore Only")]
    public void Amount_in_Indian_words(decimal amount, string expected) => Assert.Equal(expected, AmountInWords.Rupees(amount));

    [Fact]
    public void Negative_amount_in_words_is_refused() =>
        Assert.Throws<ArgumentOutOfRangeException>(() => AmountInWords.Rupees(-1));
}
