using Mostrar.Domain.Numbering;

namespace Mostrar.Tests.Unit;

/// <summary>Task 0.9: number formats (spec §2.5). Tokens {BR} and {SEQ:n}; numbers never restart.</summary>
public class NumberFormatTests
{
    [Theory]
    [InlineData("QT/{SEQ:4}", 1, null, "QT/0001")]
    [InlineData("QT/{SEQ:4}", 118, null, "QT/0118")]
    [InlineData("QT/{SEQ:4}", 10000, null, "QT/10000")]   // past its digits, the number just grows
    [InlineData("INV-{SEQ}", 7, null, "INV-7")]
    [InlineData("QT/{BR}/{SEQ:3}", 5, "cbe", "QT/CBE/005")]
    public void Apply_fills_the_tokens(string format, long sequence, string? branch, string expected) =>
        Assert.Equal(expected, NumberFormat.Apply(format, sequence, branch));

    [Theory]
    [InlineData("QT/{SEQ:4}", false)]
    [InlineData("QT/{BR}/{SEQ:4}", true)]
    [InlineData("QT/{BR}/{SEQ:4}", false)]
    [InlineData("GRN.{SEQ:6}", false)]
    public void Good_formats_pass(string format, bool perBranch) => Assert.Null(NumberFormat.Check(format, perBranch));

    [Theory]
    [InlineData("", false)]
    [InlineData("QT/0001", false)]                    // no number token
    [InlineData("QT/{SEQ:4}/{SEQ:2}", false)]         // two number tokens
    [InlineData("QT/{FY}/{SEQ:4}", false)]            // unknown token (no financial years)
    [InlineData("QT/{seq:4}", false)]                 // tokens are upper case
    [InlineData("QT/{SEQ:4}}", false)]                // stray brace
    [InlineData("QT #{SEQ:4}", false)]                // space and # are not allowed
    [InlineData("QT/{SEQ:4}", true)]                  // per branch needs {BR}
    [InlineData("ABCDEFGHIJKLMNOPQRSTUVWXY/{SEQ:4}", false)] // over 30 characters
    public void Bad_formats_are_refused(string format, bool perBranch) => Assert.NotNull(NumberFormat.Check(format, perBranch));

    [Fact]
    public void Only_invoices_and_credit_notes_have_the_GST_limit() =>
        Assert.Equal([DocumentType.Invoice, DocumentType.CreditNote], Enum.GetValues<DocumentType>().Where(t => NumberFormat.MaxLengthOf(t) == 16));

    [Fact]
    public void Same_shape_is_spotted_whatever_the_digits() =>
        Assert.Equal(NumberFormat.Shape("qt/{SEQ:4}"), NumberFormat.Shape("QT/{SEQ:6}"));

    [Fact]
    public void Next_number_never_goes_back_to_a_used_one()
    {
        var counter = new NumberCounter(1, DocumentType.Quotation, NumberCounter.AllBranches);
        counter.SetNextNumber(1000);
        counter.SetNextNumber(100);                       // nothing used yet: a typing mistake can be fixed
        Assert.Equal(100, counter.NextNumber);
        Assert.Throws<ArgumentOutOfRangeException>(() => counter.SetNextNumber(0));

        counter.RaiseTo(50);
        Assert.Equal(100, counter.NextNumber);            // RaiseTo never lowers
    }
}
