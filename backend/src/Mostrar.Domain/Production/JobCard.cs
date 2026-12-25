using Mostrar.Domain.Common;
using Mostrar.Domain.Sales;

namespace Mostrar.Domain.Production;

/// <summary>Job card statuses (spec §7). Names match the keys in <c>Workflow.Statuses</c>. Done comes with dispatch; On hold is not used (a job follows its order's hold, decided 28 Nov 2026).</summary>
public enum JobCardStatus
{
    Open = 1,
    InProduction = 2,
    QC = 3,
    Packed = 4,
    Done = 5,
    OnHold = 6,
    Rework = 7,

    /// <summary>Its order was closed with what was sent, so this was never sent (task H.3). Its material can still be returned.</summary>
    Cancelled = 8,
}

/// <summary>Why a job is late (task J.4), the most serious first. The words are on the screens.</summary>
public enum LateReason
{
    TargetPassed,
    StageOver,
    TimeShort,
}

/// <summary>
/// A job card (task 2.3, spec §7): one piece of an order's work for the workshop, for example "Counter 1, main showcase".
/// Decided 28 Nov 2026 with the owner: components are typed (or copied from the order lines); the production stages are copied
/// from Settings when the card is made; the print shows no prices; only an Open card can be changed or deleted.
/// </summary>
public class JobCard : BranchEntity, IAssignable
{
    public const string RecordKey = "job-card";

    /// <summary>How long a Start or Done can be undone: enough for a slip of the finger.</summary>
    private static readonly TimeSpan UndoWindow = TimeSpan.FromMinutes(2);

    private const string ReworkNote = "Rework: ";
    public const int NumberMaxLength = 30;
    public const int TitleMaxLength = 150;
    public const int NotesMaxLength = 2000;
    public const int MaxComponents = 100;

    public string Number { get; private set; } = string.Empty;

    public long SalesOrderId { get; private set; }

    /// <summary>The order's salesperson, so the Own data scope works.</summary>
    public long? AssignedToId { get; private set; }

    public string Title { get; private set; } = string.Empty;

    public DateOnly TargetDate { get; private set; }

    public string? Notes { get; private set; }

    public JobCardStatus Status { get; private set; } = JobCardStatus.Open;

    private JobCard()
    {
    }

    public JobCard(SalesOrder order, string title, DateOnly targetDate, string? notes)
    {
        ArgumentNullException.ThrowIfNull(order);
        BranchId = order.BranchId;
        SalesOrderId = order.Id;
        AssignedToId = order.AssignedToId;
        Set(order.OrderDate, title, targetDate, notes);
    }

    public bool IsEditable => Status == JobCardStatus.Open;

    public void SetNumber(string number)
    {
        if (Number.Length > 0)
        {
            throw new InvalidOperationException("The job card already has a number.");
        }

        Number = TextRules.Required(number, NumberMaxLength, nameof(number));
    }

    public void Update(DateOnly orderDate, string title, DateOnly targetDate, string? notes)
    {
        EnsureEditable("be changed");
        Set(orderDate, title, targetDate, notes);
    }

    public void EnsureEditable(string action)
    {
        if (!IsEditable)
        {
            throw new ArgumentException($"This job card can no longer {action}: production has started.", nameof(action));
        }
    }

    /// <summary>On the board: Open, in a stage, at QC, back in rework, or Packed (waiting for dispatch).</summary>
    public bool IsOnBoard => Status is JobCardStatus.Open or JobCardStatus.InProduction or JobCardStatus.QC or JobCardStatus.Rework or JobCardStatus.Packed;

    /// <summary>Open → In production: the first stage starts. The service checks the advance first.</summary>
    public void Start(IReadOnlyList<JobCardStage> stages, DateTime nowUtc)
    {
        ArgumentNullException.ThrowIfNull(stages);
        Expect("be started", JobCardStatus.Open);
        if (stages.Count == 0)
        {
            throw new ArgumentException("This job card has no production stages.", nameof(stages));
        }

        Status = JobCardStatus.InProduction;
        Enter(stages, 0, nowUtc);
    }

    /// <summary>The current stage is done and the next one starts; after the last stage the job is Packed. A QC stage is passed with <see cref="PassQc"/>.</summary>
    public void FinishStage(IReadOnlyList<JobCardStage> stages, DateTime nowUtc)
    {
        Expect("move to the next stage", JobCardStatus.InProduction, JobCardStatus.Rework);
        var current = CurrentIndex(stages);
        stages[current].Finish(nowUtc, null);
        Next(stages, current, nowUtc);
    }

    public void PassQc(IReadOnlyList<JobCardStage> stages, DateTime nowUtc, string? note)
    {
        Expect("pass QC", JobCardStatus.QC);
        var current = CurrentIndex(stages);
        stages[current].Finish(nowUtc, note);
        Status = JobCardStatus.InProduction;
        Next(stages, current, nowUtc);
    }

    /// <summary>QC failed: back to an earlier stage with a note; the job shows Rework until it reaches QC again.</summary>
    public void SendToRework(IReadOnlyList<JobCardStage> stages, int toIndex, DateTime nowUtc, string note)
    {
        Expect("be sent to rework", JobCardStatus.QC);
        var current = CurrentIndex(stages);
        if (toIndex < 0 || toIndex >= current)
        {
            throw new ArgumentException("Choose an earlier stage to send the job back to.", nameof(toIndex));
        }

        var text = TextRules.Required(note, JobCardStage.NoteMaxLength, nameof(note));
        Status = JobCardStatus.Rework;
        Back(stages, toIndex, nowUtc);
        stages[current].SetNote(ReworkNote + text);
    }

    /// <summary>Packed → Done: its delivery challan is dispatched (task 5.1).</summary>
    public void MarkDispatched()
    {
        Expect("be dispatched", JobCardStatus.Packed);
        Status = JobCardStatus.Done;
    }

    /// <summary>Task H.3: the customer dropped these goods. A card that went out (Done) stays as it is.</summary>
    public void Cancel()
    {
        Expect("be cancelled", JobCardStatus.Open, JobCardStatus.InProduction, JobCardStatus.QC, JobCardStatus.Rework, JobCardStatus.Packed);
        Status = JobCardStatus.Cancelled;
    }

    /// <summary>The Owner moves a started job back to an earlier stage (spec §7), with a note.</summary>
    public void MoveBack(IReadOnlyList<JobCardStage> stages, int toIndex, DateTime nowUtc, string note)
    {
        Expect("be moved back", JobCardStatus.InProduction, JobCardStatus.QC, JobCardStatus.Rework, JobCardStatus.Packed);
        ArgumentNullException.ThrowIfNull(stages);
        var current = Status == JobCardStatus.Packed ? stages.Count : CurrentIndex(stages);
        if (toIndex < 0 || toIndex >= current)
        {
            throw new ArgumentException("Choose an earlier stage to move the job back to.", nameof(toIndex));
        }

        var text = TextRules.Required(note, JobCardStage.NoteMaxLength, nameof(note));
        if (Status is JobCardStatus.Packed or JobCardStatus.QC)
        {
            Status = JobCardStatus.InProduction;
        }

        Back(stages, toIndex, nowUtc);
        stages[toIndex].SetNote("Moved back: " + text);
    }

    /// <summary>
    /// Undoes the last Start or Done, while it is fresh (task F.46, question 5): the stage before goes on with its own start time.
    /// A QC pass, Rework and Move back are decisions made in a box and are not undone here.
    /// </summary>
    public void UndoMove(IReadOnlyList<JobCardStage> stages, DateTime nowUtc)
    {
        Expect("be undone", JobCardStatus.InProduction, JobCardStatus.QC, JobCardStatus.Rework, JobCardStatus.Packed);
        ArgumentNullException.ThrowIfNull(stages);
        var current = Status == JobCardStatus.Packed ? stages.Count : CurrentIndex(stages);
        var previous = current > 0 ? stages[current - 1] : null;
        var movedAt = current == stages.Count ? previous!.DoneAtUtc : stages[current].StartedAtUtc;

        // Done writes the same time on both stages; Rework and Move back start a stage alone (on the first stage, only they leave a mark).
        var forward = previous is null ? Status != JobCardStatus.Rework && stages[0].Note is null : !previous.IsQc && previous.DoneAtUtc == movedAt;
        if (!forward || nowUtc - movedAt > UndoWindow)
        {
            throw new ArgumentException("This move can no longer be undone. Ask the Owner to move the job back.", nameof(stages));
        }

        if (current < stages.Count)
        {
            stages[current].Reset();
        }

        previous?.Reopen();
        // shortcut: Rework is known by the QC stage's note, so after an Owner's Move back the badge can show once too often; store it when that matters.
        Status = previous is null ? JobCardStatus.Open
            : Status == JobCardStatus.Rework || Status == JobCardStatus.QC && stages[current].Note?.StartsWith(ReworkNote, StringComparison.Ordinal) == true ? JobCardStatus.Rework
            : JobCardStatus.InProduction;
    }

    /// <summary>
    /// Late (spec §7, calendar days, decided 28 Nov 2026): the stage in progress has run longer than its planned days, or the
    /// time left until the end of the target day (IST) is less than the planned days still to go. Packed, Done and Cancelled jobs are never late.
    /// </summary>
    public static bool IsLate(JobCardStatus status, IReadOnlyList<JobCardStage> stages, DateOnly targetDate, DateTime nowUtc) =>
        WhyLate(status, stages, targetDate, nowUtc) is not null;

    /// <summary>Why the job is late, the most serious reason first (task J.4); null = not late.</summary>
    public static LateReason? WhyLate(JobCardStatus status, IReadOnlyList<JobCardStage> stages, DateOnly targetDate, DateTime nowUtc)
    {
        ArgumentNullException.ThrowIfNull(stages);
        if (status is JobCardStatus.Packed or JobCardStatus.Done or JobCardStatus.Cancelled)
        {
            return null;
        }

        var endOfTarget = targetDate.AddDays(1).ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc) - IndiaTime.Offset;
        if (nowUtc > endOfTarget)
        {
            return LateReason.TargetPassed;
        }

        var left = 0m;
        foreach (var stage in stages)
        {
            if (stage.Status == JobCardStageStatus.Waiting)
            {
                left += stage.PlannedDays;
            }
            else if (stage.Status == JobCardStageStatus.InProgress && stage.StartedAtUtc is { } started)
            {
                var spent = (decimal)(nowUtc - started).TotalDays;
                if (spent > stage.PlannedDays)
                {
                    return LateReason.StageOver;
                }

                left += stage.PlannedDays - spent;
            }
        }

        return (decimal)(endOfTarget - nowUtc).TotalDays < left ? LateReason.TimeShort : null;
    }

    /// <summary>Index of the stage in progress.</summary>
    public static int CurrentIndex(IReadOnlyList<JobCardStage> stages)
    {
        ArgumentNullException.ThrowIfNull(stages);
        for (var i = 0; i < stages.Count; i++)
        {
            if (stages[i].Status == JobCardStageStatus.InProgress)
            {
                return i;
            }
        }

        throw new InvalidOperationException("No stage is in progress.");
    }

    private void Next(IReadOnlyList<JobCardStage> stages, int current, DateTime nowUtc)
    {
        if (current + 1 >= stages.Count)
        {
            Status = JobCardStatus.Packed;
            return;
        }

        Enter(stages, current + 1, nowUtc);
    }

    /// <summary>The stages from <paramref name="toIndex"/> on go back to Waiting, then that stage starts again.</summary>
    private void Back(IReadOnlyList<JobCardStage> stages, int toIndex, DateTime nowUtc)
    {
        for (var i = toIndex; i < stages.Count; i++)
        {
            stages[i].Reset();
        }

        Enter(stages, toIndex, nowUtc);
    }

    private void Enter(IReadOnlyList<JobCardStage> stages, int index, DateTime nowUtc)
    {
        stages[index].Begin(nowUtc);
        if (stages[index].IsQc)
        {
            Status = JobCardStatus.QC;
        }
    }

    private void Expect(string action, params JobCardStatus[] allowed)
    {
        if (!allowed.Contains(Status))
        {
            throw new ArgumentException($"This job card cannot {action} now (it is {Status}).", nameof(action));
        }
    }

    private void Set(DateOnly orderDate, string title, DateOnly targetDate, string? notes)
    {
        if (targetDate < orderDate)
        {
            throw new ArgumentException("The target date cannot be before the order date.", nameof(targetDate));
        }

        Title = TextRules.Required(title, TitleMaxLength, nameof(title));
        TargetDate = targetDate;
        Notes = TextRules.Optional(notes, NotesMaxLength);
    }
}

/// <summary>One part to make: "Main base 86.4 × 40.4 × 1, qty 1, MDF 18 mm, Navy velvet". Kept in <see cref="SortOrder"/>.</summary>
public class JobCardComponent : CompanyEntity, IDocumentPart
{
    public const int NameMaxLength = 150;
    public const int SizeMaxLength = 60;
    public const int TextMaxLength = 100;
    public const int NotesMaxLength = 300;
    public const int MaxQuantity = 100_000;

    public long JobCardId { get; private set; }

    (Type Type, long Id) IDocumentPart.Document => (typeof(JobCard), JobCardId);

    public int SortOrder { get; private set; }

    public string Name { get; private set; } = string.Empty;

    /// <summary>
    /// The order line this row was copied from (task H.2): <see cref="Quantity"/> is then how many of that line are on the card.
    /// Null = a typed part, or a card made before the link was kept; nothing is guessed from the name.
    /// </summary>
    public long? SalesOrderLineId { get; private set; }

    /// <summary>Typed the way the workshop writes it, in cm: "86.4 × 40.4 × 1", "24 high", "13.4 × 6 × 4/2".</summary>
    public string? Size { get; private set; }

    public int Quantity { get; private set; }

    public string? Material { get; private set; }

    /// <summary>Finish and colour together, for example "Navy velvet".</summary>
    public string? Finish { get; private set; }

    public string? Notes { get; private set; }

    private JobCardComponent()
    {
    }

    public JobCardComponent(long jobCardId, int sortOrder, string name, string? size, int quantity, string? material, string? finish, string? notes, long? salesOrderLineId = null)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(jobCardId);
        JobCardId = jobCardId;
        SortOrder = sortOrder;
        Update(sortOrder, name, size, quantity, material, finish, notes, salesOrderLineId);
    }

    public void Update(int sortOrder, string name, string? size, int quantity, string? material, string? finish, string? notes, long? salesOrderLineId = null)
    {
        if (quantity is < 1 or > MaxQuantity)
        {
            throw new ArgumentException($"Enter a quantity from 1 to {MaxQuantity:N0}.", nameof(quantity));
        }

        SortOrder = sortOrder;
        Name = TextRules.Required(name, NameMaxLength, nameof(name));
        Size = TextRules.Optional(size, SizeMaxLength);
        Quantity = quantity;
        Material = TextRules.Optional(material, TextMaxLength);
        Finish = TextRules.Optional(finish, TextMaxLength);
        Notes = TextRules.Optional(notes, NotesMaxLength);
        SalesOrderLineId = salesOrderLineId;
    }
}

/// <summary>Where a job card's stage is (task 2.4).</summary>
public enum JobCardStageStatus
{
    Waiting = 1,
    InProgress = 2,
    Done = 3,
}

/// <summary>A production stage copied from Settings when the card was made, so later Settings changes do not alter old cards. Moved only by <see cref="JobCard"/>.</summary>
public class JobCardStage : CompanyEntity, IDocumentPart
{
    public const int NoteMaxLength = 500;

    public long JobCardId { get; private set; }

    (Type Type, long Id) IDocumentPart.Document => (typeof(JobCard), JobCardId);

    public int SortOrder { get; private set; }

    public string Name { get; private set; } = string.Empty;

    public decimal PlannedDays { get; private set; }

    /// <summary>Copied from the Settings stage's QC check tick.</summary>
    public bool IsQc { get; private set; }

    public JobCardStageStatus Status { get; private set; } = JobCardStageStatus.Waiting;

    public DateTime? StartedAtUtc { get; private set; }

    public DateTime? DoneAtUtc { get; private set; }

    /// <summary>QC note, rework reason or the Owner's reason for moving back.</summary>
    public string? Note { get; private set; }

    private JobCardStage()
    {
    }

    public JobCardStage(long jobCardId, int sortOrder, string name, decimal plannedDays, bool isQc = false)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(jobCardId);
        JobCardId = jobCardId;
        SortOrder = sortOrder;
        Name = TextRules.Required(name, Masters.ProductionStage.NameMaxLength, nameof(name));
        PlannedDays = plannedDays;
        IsQc = isQc;
    }

    internal void Begin(DateTime nowUtc)
    {
        Status = JobCardStageStatus.InProgress;
        StartedAtUtc = nowUtc;
        DoneAtUtc = null;
    }

    internal void Finish(DateTime nowUtc, string? note)
    {
        Status = JobCardStageStatus.Done;
        DoneAtUtc = nowUtc;
        if (TextRules.Optional(note, NoteMaxLength) is { } text)
        {
            Note = text;
        }
    }

    /// <summary>Done was a slip: the stage goes on as if nothing happened.</summary>
    internal void Reopen()
    {
        Status = JobCardStageStatus.InProgress;
        DoneAtUtc = null;
    }

    internal void Reset()
    {
        Status = JobCardStageStatus.Waiting;
        StartedAtUtc = null;
        DoneAtUtc = null;
    }

    internal void SetNote(string note) => Note = note.Length > NoteMaxLength ? note[..NoteMaxLength] : note;
}
