using Mostrar.Domain.Common;
using Mostrar.Domain.Sales;

namespace Mostrar.Domain.Dispatch;

/// <summary>Installation statuses (spec §9). Names match the keys in <c>Workflow.Statuses</c>. Stored as a number.</summary>
public enum InstallationStatus
{
    Planned = 1,
    Done = 2,
}

/// <summary>
/// An installation visit (spec §9, task 5.1). Decided 29 Nov 2026 with the owner: one per order, planned only for an order with
/// Installation required once something is dispatched; photos (before, after, signature) are its attachments; Done needs the
/// customer's sign-off name and at least one photo (the service checks the photo) and cannot be undone.
/// </summary>
public class Installation : BranchEntity, IAssignable
{
    public const string RecordKey = "installation";
    public const int DoneByMaxLength = 100;
    public const int SignOffMaxLength = 100;
    public const int NotesMaxLength = 2000;

    public long SalesOrderId { get; private set; }

    public long CustomerId { get; private set; }

    public long? ShowroomId { get; private set; }

    /// <summary>The order's salesperson (Own data scope).</summary>
    public long? AssignedToId { get; private set; }

    public DateOnly PlannedDate { get; private set; }

    public DateOnly? DoneOn { get; private set; }

    /// <summary>Who fitted it (free text: staff or a fitter from outside).</summary>
    public string? DoneBy { get; private set; }

    public string? Notes { get; private set; }

    public string? SignOffName { get; private set; }

    public InstallationStatus Status { get; private set; } = InstallationStatus.Planned;

    private Installation()
    {
    }

    public Installation(SalesOrder order)
    {
        ArgumentNullException.ThrowIfNull(order);
        BranchId = order.BranchId;
        SalesOrderId = order.Id;
        CustomerId = order.CustomerId;
        ShowroomId = order.ShowroomId;
        AssignedToId = order.AssignedToId;
    }

    public void Update(DateOnly plannedDate, string? doneBy, string? notes)
    {
        EnsurePlanned("be changed");
        PlannedDate = plannedDate;
        DoneBy = TextRules.Optional(doneBy, DoneByMaxLength);
        Notes = TextRules.Optional(notes, NotesMaxLength);
    }

    public void MarkDone(DateOnly doneOn, string doneBy, string signOffName, string? notes)
    {
        EnsurePlanned("be marked done");
        DoneBy = TextRules.Required(doneBy, DoneByMaxLength, nameof(doneBy));
        SignOffName = TextRules.Required(signOffName, SignOffMaxLength, nameof(signOffName));
        Notes = TextRules.Optional(notes, NotesMaxLength);
        DoneOn = doneOn;
        Status = InstallationStatus.Done;
    }

    private void EnsurePlanned(string action)
    {
        if (Status != InstallationStatus.Planned)
        {
            throw new ArgumentException($"This installation can no longer {action} (it is done).", nameof(action));
        }
    }
}
