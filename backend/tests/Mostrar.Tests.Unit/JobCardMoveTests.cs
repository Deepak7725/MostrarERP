using Mostrar.Domain.Production;
using Mostrar.Domain.Sales;

namespace Mostrar.Tests.Unit;

/// <summary>Task 2.4: stage moves on a job card, the late rule (calendar days) and the order following its jobs.</summary>
public class JobCardMoveTests
{
    private static readonly DateTime Now = new(2026, 12, 1, 4, 30, 0, DateTimeKind.Utc); // 10:00 IST

    private static (JobCard Card, List<JobCardStage> Stages) NewCard()
    {
        var card = (JobCard)Activator.CreateInstance(typeof(JobCard), nonPublic: true)!; // Open
        List<JobCardStage> stages = [new(1, 0, "Cutting", 2m), new(1, 1, "QC", 0.5m, isQc: true), new(1, 2, "Packing", 1m)];
        return (card, stages);
    }

    [Fact]
    public void Stages_are_done_in_order_with_qc_pass_or_rework()
    {
        var (card, stages) = NewCard();
        Assert.Throws<ArgumentException>(() => card.FinishStage(stages, Now)); // not started

        card.Start(stages, Now);
        card.FinishStage(stages, Now.AddDays(1));
        Assert.Equal(JobCardStatus.QC, card.Status);
        Assert.Throws<ArgumentException>(() => card.FinishStage(stages, Now)); // QC is Pass / Rework

        card.SendToRework(stages, 0, Now.AddDays(1), "Glue marks");
        Assert.Equal((JobCardStatus.Rework, JobCardStageStatus.InProgress, JobCardStageStatus.Waiting), (card.Status, stages[0].Status, stages[1].Status));

        card.FinishStage(stages, Now.AddDays(2));
        Assert.Equal(JobCardStatus.QC, card.Status); // the Rework badge ends at QC
        card.PassQc(stages, Now.AddDays(2), null);
        card.FinishStage(stages, Now.AddDays(3));
        Assert.Equal(JobCardStatus.Packed, card.Status);
        Assert.All(stages, s => Assert.Equal(JobCardStageStatus.Done, s.Status));

        card.MoveBack(stages, 2, Now.AddDays(3), "Carton torn");
        Assert.Equal((JobCardStatus.InProduction, 2), (card.Status, JobCard.CurrentIndex(stages)));
    }

    [Fact]
    public void Late_when_a_stage_overruns_or_the_target_is_too_close()
    {
        var (card, stages) = NewCard();
        var target = new DateOnly(2026, 12, 10);
        Assert.False(JobCard.IsLate(card.Status, stages, target, Now)); // 3.5 days planned, 9+ days left
        Assert.True(JobCard.IsLate(card.Status, stages, new DateOnly(2026, 12, 3), Now)); // 2.6 days left < 3.5

        card.Start(stages, Now);
        Assert.False(JobCard.IsLate(card.Status, stages, target, Now.AddDays(2))); // exactly the planned 2 days
        Assert.True(JobCard.IsLate(card.Status, stages, target, Now.AddDays(2.1))); // Cutting overran

        card.FinishStage(stages, Now.AddDays(1));
        card.PassQc(stages, Now.AddDays(1), null);
        card.FinishStage(stages, Now.AddDays(1));
        Assert.False(JobCard.IsLate(card.Status, stages, new DateOnly(2026, 11, 1), Now.AddDays(30))); // Packed is never late
    }

    [Theory]
    [InlineData(SalesOrderStatus.Confirmed, true, false, SalesOrderStatus.InProduction)]
    [InlineData(SalesOrderStatus.Confirmed, false, false, SalesOrderStatus.Confirmed)]
    [InlineData(SalesOrderStatus.InProduction, true, true, SalesOrderStatus.Ready)]
    [InlineData(SalesOrderStatus.Ready, true, false, SalesOrderStatus.InProduction)]
    [InlineData(SalesOrderStatus.OnHold, true, true, SalesOrderStatus.OnHold)]
    public void The_order_follows_its_jobs(SalesOrderStatus from, bool anyStarted, bool allPacked, SalesOrderStatus expected)
    {
        var order = (SalesOrder)Activator.CreateInstance(typeof(SalesOrder), nonPublic: true)!;
        typeof(SalesOrder).GetProperty(nameof(SalesOrder.Status))!.SetValue(order, from);
        order.FollowJobs(anyStarted, allPacked);
        Assert.Equal(expected, order.Status);
    }
}
