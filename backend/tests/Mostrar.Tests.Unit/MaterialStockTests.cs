using Mostrar.Domain.Inventory;

namespace Mostrar.Tests.Unit;

/// <summary>Weighted average cost (task 3.1, spec §8).</summary>
public class MaterialStockTests
{
    private static readonly DateOnly Day = new(2026, 11, 28);

    private static Material NewMaterial() => new("MDF-18", "MDF board", 1, 2, null, null, null, null);

    [Fact]
    public void Stock_in_at_a_new_rate_averages_by_quantity()
    {
        var m = NewMaterial();
        m.StockIn(StockMovementType.Opening, Day, 10m, 100m, null, null);
        m.StockIn(StockMovementType.GoodsReceipt, Day, 10m, 120m, "GRN/0001", null);
        Assert.Equal((20m, 110m), (m.StockOnHand, m.AverageCost));

        m.StockIn(StockMovementType.GoodsReceipt, Day, 5m, 150m, null, null);
        Assert.Equal((25m, 118m), (m.StockOnHand, m.AverageCost)); // (20 × 110 + 5 × 150) ÷ 25
    }

    [Fact]
    public void Odd_averages_keep_four_decimals()
    {
        var m = NewMaterial();
        m.StockIn(StockMovementType.Opening, Day, 3m, 10m, null, null);
        m.StockIn(StockMovementType.GoodsReceipt, Day, 0.5m, 11m, null, null);
        Assert.Equal(10.1429m, m.AverageCost); // 35.5 ÷ 3.5
    }

    [Fact]
    public void Opening_line_change_resets_stock_and_cost()
    {
        var m = NewMaterial();
        var opening = m.StockIn(StockMovementType.Opening, Day, 10m, 100m, null, null);
        opening.ChangeOpening(Day, 4m, 90m);
        m.ResetToOpening(opening);
        Assert.Equal((4m, 90m), (m.StockOnHand, m.AverageCost));
        m.ResetToOpening(null);
        Assert.Equal((0m, 0m), (m.StockOnHand, m.AverageCost));
    }

    [Fact]
    public void Bad_quantities_are_refused()
    {
        var m = NewMaterial();
        Assert.Throws<ArgumentException>(() => m.StockIn(StockMovementType.Opening, Day, 0m, 1m, null, null));
        Assert.Throws<ArgumentException>(() => m.StockIn(StockMovementType.Opening, Day, 1.0001m, 1m, null, null));
    }

    [Fact]
    public void Stock_out_uses_the_average_cost_and_blocks_negative_stock()
    {
        var m = NewMaterial();
        m.StockIn(StockMovementType.Opening, Day, 5m, 20m, null, null);
        var issue = m.StockOut(StockMovementType.IssueToJob, Day, 3m, allowNegative: false, "JC/0001", null, 7);
        Assert.Equal((0m, 3m, 20m, 7L), (issue.QuantityIn, issue.QuantityOut, issue.Rate, issue.JobCardId!.Value));
        Assert.Equal((2m, 20m), (m.StockOnHand, m.AverageCost));
        Assert.Throws<ArgumentException>(() => m.StockOut(StockMovementType.IssueToJob, Day, 3m, allowNegative: false, null, null));
        m.StockOut(StockMovementType.Adjustment, Day, 3m, allowNegative: true, null, "Count");
        Assert.Equal(-1m, m.StockOnHand);
    }
}
