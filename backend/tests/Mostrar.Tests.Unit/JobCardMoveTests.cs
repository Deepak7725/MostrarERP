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
    public void A_dropped_job_is_cancelled_for_good_and_never_late()
    {
        var (card, stages) = NewCard();
        card.Start(stages, Now);
        card.Cancel();
        Assert.Equal((JobCardStatus.Cancelled, false), (card.Status, card.IsOnBoard));
        Assert.False(JobCard.IsLate(card.Status, stages, new DateOnly(2026, 1, 1), Now));
        Assert.Throws<ArgumentException>(() => card.FinishStage(stages, Now));
        Assert.Throws<ArgumentException>(card.Cancel);

        var (sent, sentStages) = NewCard();
        sent.Start(sentStages, Now);
        sent.FinishStage(sentStages, Now);
        sent.PassQc(sentStages, Now, null);
        sent.FinishStage(sentStages, Now);
        sent.MarkDispatched();
        Assert.Throws<ArgumentException>(sent.Cancel); // what went out stays Done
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
    public void Only_a_fresh_forward_move_is_undone()
    {
        var (card, stages) = NewCard();
        card.Start(stages, Now);
        card.UndoMove(stages, Now.AddMinutes(1));
        Assert.Equal((JobCardStatus.Open, JobCardStageStatus.Waiting, null), (card.Status, stages[0].Status, stages[0].StartedAtUtc));
        Assert.Throws<ArgumentException>(() => card.UndoMove(stages, Now.AddMinutes(1))); // nothing to undo

        card.Start(stages, Now);
        card.FinishStage(stages, Now.AddDays(1));
        Assert.Throws<ArgumentException>(() => card.UndoMove(stages, Now.AddDays(1).AddMinutes(3))); // too late
        card.UndoMove(stages, Now.AddDays(1).AddMinutes(1));
        Assert.Equal((JobCardStatus.InProduction, 0, Now, null, JobCardStageStatus.Waiting), (card.Status, JobCard.CurrentIndex(stages), stages[0].StartedAtUtc, stages[0].DoneAtUtc, stages[1].Status));
        Assert.Throws<ArgumentException>(() => card.UndoMove(stages, Now.AddDays(1).AddMinutes(1))); // the start itself is long ago

        // Rework and Move back are decisions with a reason: not undone. A Done after Rework is, and shows Rework again.
        card.FinishStage(stages, Now.AddDays(2));
        card.SendToRework(stages, 0, Now.AddDays(2), "Glue marks");
        Assert.Throws<ArgumentException>(() => card.UndoMove(stages, Now.AddDays(2)));
        card.FinishStage(stages, Now.AddDays(3));
        card.UndoMove(stages, Now.AddDays(3));
        Assert.Equal((JobCardStatus.Rework, 0), (card.Status, JobCard.CurrentIndex(stages)));

        card.FinishStage(stages, Now.AddDays(4));
        card.PassQc(stages, Now.AddDays(4), null);
        Assert.Throws<ArgumentException>(() => card.UndoMove(stages, Now.AddDays(4)));
        card.FinishStage(stages, Now.AddDays(5));
        card.UndoMove(stages, Now.AddDays(5));
        Assert.Equal((JobCardStatus.InProduction, 2, null), (card.Status, JobCard.CurrentIndex(stages), stages[2].DoneAtUtc));
        card.MoveBack(stages, 0, Now.AddDays(6), "Wrong colour");
        Assert.Throws<ArgumentException>(() => card.UndoMove(stages, Now.AddDays(6)));
    }

    [Fact]
    public void Undo_keeps_the_rework_badge_until_qc()
    {
        var card = NewCard().Card;
        List<JobCardStage> stages = [new(1, 0, "Cutting", 2m), new(1, 1, "Assembly", 1m), new(1, 2, "QC", 0.5m, isQc: true), new(1, 3, "Packing", 1m)];
        card.Start(stages, Now);
        card.FinishStage(stages, Now);
        card.FinishStage(stages, Now);
        card.SendToRework(stages, 0, Now.AddDays(1), "Glue marks");
        card.FinishStage(stages, Now.AddDays(2)); // Assembly, still Rework
        card.UndoMove(stages, Now.AddDays(2));
        Assert.Equal((JobCardStatus.Rework, 0), (card.Status, JobCard.CurrentIndex(stages)));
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

    [Fact]
    public void Says_why_a_job_is_late_the_most_serious_reason_first()
    {
        var (card, stages) = NewCard(); // 3.5 days planned
        LateReason? Why(DateOnly target, DateTime now) => JobCard.WhyLate(card.Status, stages, target, now);
        var far = new DateOnly(2026, 12, 20);
        var today = new DateOnly(2026, 12, 1);
        var midnight = new DateTime(2026, 12, 1, 18, 30, 0, DateTimeKind.Utc); // the end of 1 Dec in India

        Assert.Null(Why(far, Now));
        Assert.Equal(LateReason.TimeShort, Why(today, Now)); // due today: not passed yet
        Assert.Equal(LateReason.TimeShort, Why(today, midnight));
        Assert.Equal(LateReason.TargetPassed, Why(today, midnight.AddSeconds(1)));
        Assert.Null(Why(new DateOnly(2026, 12, 4), midnight.AddDays(-0.5))); // exactly the 3.5 days
        Assert.Equal(LateReason.TimeShort, Why(new DateOnly(2026, 12, 4), midnight.AddDays(-0.5).AddMinutes(1)));

        card.Start(stages, Now);
        Assert.Null(Why(far, Now.AddDays(2))); // exactly the planned 2 days
        Assert.Equal(LateReason.StageOver, Why(far, Now.AddDays(2).AddMinutes(1)));
        Assert.Equal(LateReason.StageOver, Why(new DateOnly(2026, 12, 4), Now.AddDays(2.5))); // before Too few days left
        Assert.Equal(LateReason.TargetPassed, Why(today, Now.AddDays(5))); // before Stage over
    }

    [Theory]
    [InlineData(SalesOrderStatus.Confirmed, true, false, SalesOrderStatus.InProduction)]
    [InlineData(SalesOrderStatus.Confirmed, false, false, SalesOrderStatus.Confirmed)]
    [InlineData(SalesOrderStatus.InProduction, true, true, SalesOrderStatus.Ready)]
    [InlineData(SalesOrderStatus.InProduction, false, false, SalesOrderStatus.Confirmed)] // the only Start was undone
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
