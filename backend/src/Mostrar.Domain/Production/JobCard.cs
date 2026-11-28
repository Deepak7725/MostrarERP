using Mostrar.Domain.Common;
using Mostrar.Domain.Sales;

namespace Mostrar.Domain.Production;

/// <summary>Job card statuses (spec §7). Names match the keys in <c>Workflow.Statuses</c>. Task 2.3 only makes cards Open; 2.4 moves them.</summary>
public enum JobCardStatus
{
    Open = 1,
    InProduction = 2,
    QC = 3,
    Packed = 4,
    Done = 5,
    OnHold = 6,
    Rework = 7,
}

/// <summary>
/// A job card (task 2.3, spec §7): one piece of an order's work for the workshop, for example "Counter 1, main showcase".
/// Decided 28 Nov 2026 with the owner: components are typed (or copied from the order lines); the production stages are copied
/// from Settings when the card is made; the print shows no prices; only an Open card can be changed or deleted.
/// </summary>
public class JobCard : BranchEntity, IAssignable
{
    public const string RecordKey = "job-card";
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
public class JobCardComponent : CompanyEntity
{
    public const int NameMaxLength = 150;
    public const int SizeMaxLength = 60;
    public const int TextMaxLength = 100;
    public const int NotesMaxLength = 300;
    public const int MaxQuantity = 100_000;

    public long JobCardId { get; private set; }

    public int SortOrder { get; private set; }

    public string Name { get; private set; } = string.Empty;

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

    public JobCardComponent(long jobCardId, int sortOrder, string name, string? size, int quantity, string? material, string? finish, string? notes)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(jobCardId);
        JobCardId = jobCardId;
        SortOrder = sortOrder;
        Update(sortOrder, name, size, quantity, material, finish, notes);
    }

    public void Update(int sortOrder, string name, string? size, int quantity, string? material, string? finish, string? notes)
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
    }
}

/// <summary>A production stage copied from Settings when the card was made, so later Settings changes do not alter old cards. Task 2.4 adds start/done.</summary>
public class JobCardStage : CompanyEntity
{
    public long JobCardId { get; private set; }

    public int SortOrder { get; private set; }

    public string Name { get; private set; } = string.Empty;

    public decimal PlannedDays { get; private set; }

    private JobCardStage()
    {
    }

    public JobCardStage(long jobCardId, int sortOrder, string name, decimal plannedDays)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(jobCardId);
        JobCardId = jobCardId;
        SortOrder = sortOrder;
        Name = TextRules.Required(name, Masters.ProductionStage.NameMaxLength, nameof(name));
        PlannedDays = plannedDays;
    }
}
