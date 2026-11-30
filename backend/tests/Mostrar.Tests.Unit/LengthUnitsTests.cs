using Mostrar.Application.Design;

namespace Mostrar.Tests.Unit;

public sealed class LengthUnitsTests
{
    [Theory]
    [InlineData(1000, LengthUnit.Mm, 1000)]
    [InlineData(1000, LengthUnit.Cm, 100)]
    [InlineData(1005, LengthUnit.Cm, 100.5)]
    [InlineData(254, LengthUnit.Inch, 10)]
    [InlineData(1000, LengthUnit.Inch, 39.37)]
    public void Converts_whole_mm_to_the_unit(double mm, LengthUnit unit, double expected) =>
        Assert.Equal((decimal)expected, LengthUnits.Convert(mm, unit));

    [Fact]
    public void Names_the_units() =>
        Assert.Equal(["mm", "cm", "inch"], [LengthUnits.Name(LengthUnit.Mm), LengthUnits.Name(LengthUnit.Cm), LengthUnits.Name(LengthUnit.Inch)]);
}
