using Mostrar.Domain.Sales;

namespace Mostrar.Tests.Unit;

/// <summary>Task 4.2: ageing groups count days past the due date.</summary>
public class AgeingTests
{
    private static readonly DateOnly Today = new(2026, 11, 28);

    [Theory]
    [InlineData(-5, AgeBucket.NotDue)]
    [InlineData(0, AgeBucket.NotDue)]
    [InlineData(1, AgeBucket.Days1To30)]
    [InlineData(30, AgeBucket.Days1To30)]
    [InlineData(31, AgeBucket.Days31To60)]
    [InlineData(60, AgeBucket.Days31To60)]
    [InlineData(61, AgeBucket.Days61To90)]
    [InlineData(90, AgeBucket.Days61To90)]
    [InlineData(91, AgeBucket.Over90)]
    [InlineData(400, AgeBucket.Over90)]
    public void Days_past_due_fall_in_the_right_group(int daysLate, AgeBucket expected) =>
        Assert.Equal(expected, Ageing.Of(Today.AddDays(-daysLate), Today));
}
