using Mostrar.Domain.Common;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Sales;

namespace Mostrar.Domain.Dispatch;

/// <summary>Challan statuses (spec §9). Names match the keys in <c>Workflow.Statuses</c>. Stored as a number.</summary>
public enum ChallanStatus
{
    Ready = 1,
    Dispatched = 2,
    Delivered = 3,
}

/// <summary>
/// A delivery challan (spec §9, task 5.1). Decided 29 Nov 2026 with the owner: a challan takes Packed job cards of one order
/// (part deliveries allowed); Ready → Dispatched (its job cards become Done) → Delivered (date and receiver); a Ready challan can be
/// deleted, a dispatched one cannot be undone, but the transport details stay editable until Delivered. No prices.
/// </summary>
public class DeliveryChallan : BranchEntity, IAssignable
{
    public const string RecordKey = "delivery-challan";
    public const int NumberMaxLength = 30;
    public const int TransporterMaxLength = 100;
    public const int VehicleMaxLength = 20;
    public const int LrMaxLength = 30;
    public const int ReceivedByMaxLength = 100;
    public const int MaxPackages = 100;
    public const int MaxJobs = 100;

    public string Number { get; private set; } = string.Empty;

    public DateOnly ChallanDate { get; private set; }

    public long SalesOrderId { get; private set; }

    public long CustomerId { get; private set; }

    /// <summary>Delivery address; blank = the customer's own address.</summary>
    public long? ShowroomId { get; private set; }

    /// <summary>The order's salesperson (Own data scope).</summary>
    public long? AssignedToId { get; private set; }

    public string? Transporter { get; private set; }

    public string? VehicleNumber { get; private set; }

    public string? LrNumber { get; private set; }

    /// <summary>10 digits.</summary>
    public string? DriverPhone { get; private set; }

    public ChallanStatus Status { get; private set; } = ChallanStatus.Ready;

    public DateOnly? DispatchedOn { get; private set; }

    public DateOnly? DeliveredOn { get; private set; }

    public string? ReceivedBy { get; private set; }

    private DeliveryChallan()
    {
    }

    public DeliveryChallan(SalesOrder order)
    {
        ArgumentNullException.ThrowIfNull(order);
        BranchId = order.BranchId;
        SalesOrderId = order.Id;
        CustomerId = order.CustomerId;
        AssignedToId = order.AssignedToId;
    }

    public void SetNumber(string number)
    {
        if (Number.Length > 0)
        {
            throw new InvalidOperationException("The challan already has a number.");
        }

        Number = TextRules.Required(number, NumberMaxLength, nameof(number));
    }

    /// <summary>Date and delivery address: only while Ready.</summary>
    public void Update(DateOnly challanDate, long? showroomId)
    {
        Expect("be changed", ChallanStatus.Ready);
        ChallanDate = challanDate;
        ShowroomId = showroomId;
    }

    /// <summary>Transport details: until the challan is Delivered.</summary>
    public void SetTransport(string? transporter, string? vehicleNumber, string? lrNumber, string? driverPhone)
    {
        Expect("be changed", ChallanStatus.Ready, ChallanStatus.Dispatched);
        Transporter = TextRules.Optional(transporter, TransporterMaxLength);
        VehicleNumber = TextRules.Optional(vehicleNumber, VehicleMaxLength)?.ToUpperInvariant();
        LrNumber = TextRules.Optional(lrNumber, LrMaxLength);
        DriverPhone = string.IsNullOrWhiteSpace(driverPhone)
            ? null
            : User.TryNormalizeMobile(driverPhone) ?? throw new ArgumentException("Enter a 10-digit mobile number.", nameof(driverPhone));
    }

    public void Dispatch(DateOnly today)
    {
        Expect("be dispatched", ChallanStatus.Ready);
        Status = ChallanStatus.Dispatched;
        DispatchedOn = today;
    }

    public void Deliver(DateOnly deliveredOn, string receivedBy)
    {
        Expect("be marked delivered", ChallanStatus.Dispatched);
        if (DispatchedOn is { } sent && deliveredOn < sent)
        {
            throw new ArgumentException("The delivery date cannot be before the dispatch date.", nameof(deliveredOn));
        }

        ReceivedBy = TextRules.Required(receivedBy, ReceivedByMaxLength, nameof(receivedBy));
        DeliveredOn = deliveredOn;
        Status = ChallanStatus.Delivered;
    }

    private void Expect(string action, params ChallanStatus[] allowed)
    {
        if (!allowed.Contains(Status))
        {
            throw new ArgumentException($"This challan can no longer {action} (it is {Status}).", nameof(action));
        }
    }
}

/// <summary>A job card sent on the challan.</summary>
public class DeliveryChallanJob : CompanyEntity, IDocumentPart
{
    public long ChallanId { get; private set; }

    (Type Type, long Id) IDocumentPart.Document => (typeof(DeliveryChallan), ChallanId);

    public long JobCardId { get; private set; }

    private DeliveryChallanJob()
    {
    }

    public DeliveryChallanJob(long challanId, long jobCardId)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(challanId);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(jobCardId);
        ChallanId = challanId;
        JobCardId = jobCardId;
    }
}

/// <summary>A box on the challan: its number (1, 2, 3… in order) and what is in it.</summary>
public class DeliveryChallanPackage : CompanyEntity, IDocumentPart
{
    public const int ContentsMaxLength = 300;

    public long ChallanId { get; private set; }

    (Type Type, long Id) IDocumentPart.Document => (typeof(DeliveryChallan), ChallanId);

    public int BoxNumber { get; private set; }

    public string Contents { get; private set; } = string.Empty;

    private DeliveryChallanPackage()
    {
    }

    public DeliveryChallanPackage(long challanId, int boxNumber, string contents)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(challanId);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(boxNumber);
        ChallanId = challanId;
        BoxNumber = boxNumber;
        Contents = TextRules.Required(contents, ContentsMaxLength, nameof(contents));
    }
}
