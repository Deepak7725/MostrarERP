using Mostrar.Domain.Common;

namespace Mostrar.Domain.Sales;

/// <summary>
/// Sales order statuses (spec §6, process map §2). Names match the keys in <c>Workflow.Statuses</c>. Stored as a number.
/// Task 2.2 only moves between Confirmed, On hold and Cancelled; the later tasks set the others from job cards, dispatch and invoices.
/// </summary>
public enum SalesOrderStatus
{
    Confirmed = 1,
    InProduction = 2,
    Ready = 3,
    Dispatched = 4,
    Installed = 5,
    Closed = 6,
    OnHold = 7,
    Cancelled = 8,
}

/// <summary>
/// A sales order (spec §6, task 2.2), made from an Approved quotation (decided 28 Nov 2026 with the owner): lines and totals are
/// copied and never change with the quotation; the advance required is the Settings advance % of the total on the day of
/// conversion, with no per-order override; only the quotation needs to be Approved (no design block); cancelling needs a reason.
/// </summary>
public class SalesOrder : BranchEntity, IAssignable
{
    public const string RecordKey = "sales-order";
    public const int NumberMaxLength = 30;
    public const int NotesMaxLength = 2000;
    public const int ReasonMaxLength = 500;

    public string Number { get; private set; } = string.Empty;

    public DateOnly OrderDate { get; private set; }

    public long CustomerId { get; private set; }

    public long? ShowroomId { get; private set; }

    public long QuotationId { get; private set; }

    public string PlaceOfSupply { get; private set; } = string.Empty;

    public string SellerStateCode { get; private set; } = string.Empty;

    /// <summary>The salesperson. The Own data scope uses it.</summary>
    public long? AssignedToId { get; private set; }

    public DateOnly PromisedDate { get; private set; }

    public bool InstallationRequired { get; private set; }

    public string? Notes { get; private set; }

    public SalesOrderStatus Status { get; private set; } = SalesOrderStatus.Confirmed;

    public string? CancelReason { get; private set; }

    public decimal Gross { get; private set; }

    public decimal Discount { get; private set; }

    public decimal Taxable { get; private set; }

    public decimal Cgst { get; private set; }

    public decimal Sgst { get; private set; }

    public decimal Igst { get; private set; }

    public decimal RoundOff { get; private set; }

    public decimal GrandTotal { get; private set; }

    /// <summary>Advance % of the total, worked out once when the order is made (0 when Settings has no advance rule).</summary>
    public decimal AdvanceRequired { get; private set; }

    private SalesOrder()
    {
    }

    public SalesOrder(Quotation quotation, long customerId, DateOnly orderDate, DateOnly promisedDate, bool installationRequired, string? notes, decimal advancePercent)
    {
        ArgumentNullException.ThrowIfNull(quotation);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(customerId);
        if (advancePercent is < 0 or > 100)
        {
            throw new ArgumentException("The advance must be from 0 to 100%.", nameof(advancePercent));
        }

        if (promisedDate < orderDate)
        {
            throw new ArgumentException("The promised delivery date cannot be before today.", nameof(promisedDate));
        }

        BranchId = quotation.BranchId;
        CustomerId = customerId;
        ShowroomId = quotation.ShowroomId;
        QuotationId = quotation.Id;
        OrderDate = orderDate;
        PromisedDate = promisedDate;
        InstallationRequired = installationRequired;
        Notes = TextRules.Optional(notes, NotesMaxLength);
        PlaceOfSupply = quotation.PlaceOfSupply;
        SellerStateCode = quotation.SellerStateCode;
        AssignedToId = quotation.AssignedToId;
        Gross = quotation.Gross;
        Discount = quotation.Discount;
        Taxable = quotation.Taxable;
        Cgst = quotation.Cgst;
        Sgst = quotation.Sgst;
        Igst = quotation.Igst;
        RoundOff = quotation.RoundOff;
        GrandTotal = quotation.GrandTotal;
        AdvanceRequired = decimal.Round(quotation.GrandTotal * advancePercent / 100m, 2, MidpointRounding.AwayFromZero);
    }

    /// <summary>Confirmed or On hold: the header can change and the order can be held, resumed or cancelled.</summary>
    public bool IsOpen => Status is SalesOrderStatus.Confirmed or SalesOrderStatus.OnHold;

    public void SetNumber(string number)
    {
        if (Number.Length > 0)
        {
            throw new InvalidOperationException("The order already has a number.");
        }

        Number = TextRules.Required(number, NumberMaxLength, nameof(number));
    }

    public void Update(DateOnly promisedDate, bool installationRequired, long assignedToId, string? notes)
    {
        EnsureOpen("be changed");
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(assignedToId);
        if (promisedDate < OrderDate)
        {
            throw new ArgumentException("The promised delivery date cannot be before the order date.", nameof(promisedDate));
        }

        PromisedDate = promisedDate;
        InstallationRequired = installationRequired;
        AssignedToId = assignedToId;
        Notes = TextRules.Optional(notes, NotesMaxLength);
    }

    public void Hold()
    {
        EnsureStatus("be put on hold", SalesOrderStatus.Confirmed);
        Status = SalesOrderStatus.OnHold;
    }

    // shortcut: resume always goes back to Confirmed; once job cards exist (2.3/2.4) it must return to the status held from.
    public void Resume()
    {
        EnsureStatus("be resumed", SalesOrderStatus.OnHold);
        Status = SalesOrderStatus.Confirmed;
    }

    public void Cancel(string reason)
    {
        EnsureOpen("be cancelled");
        CancelReason = TextRules.Required(reason, ReasonMaxLength, nameof(reason));
        Status = SalesOrderStatus.Cancelled;
    }

    private void EnsureOpen(string action)
    {
        if (!IsOpen)
        {
            throw new ArgumentException($"This order can no longer {action} (it is {Status}).", nameof(action));
        }
    }

    private void EnsureStatus(string action, SalesOrderStatus expected)
    {
        if (Status != expected)
        {
            throw new ArgumentException($"This order can no longer {action} (it is not {expected}).", nameof(expected));
        }
    }
}

/// <summary>A line or charge copied from the quotation. Kept in <see cref="SortOrder"/>.</summary>
public class SalesOrderLine : CompanyEntity
{
    public long SalesOrderId { get; private set; }

    public int SortOrder { get; private set; }

    public bool IsCharge { get; private set; }

    public long? ProductVariantId { get; private set; }

    public string Description { get; private set; } = string.Empty;

    public long? FinishId { get; private set; }

    public long? ColourId { get; private set; }

    public long? UnitId { get; private set; }

    public string? HsnCode { get; private set; }

    public decimal Quantity { get; private set; }

    public decimal Rate { get; private set; }

    public decimal DiscountPercent { get; private set; }

    public long TaxRateId { get; private set; }

    public decimal GstPercent { get; private set; }

    public decimal Taxable { get; private set; }

    public decimal Cgst { get; private set; }

    public decimal Sgst { get; private set; }

    public decimal Igst { get; private set; }

    private SalesOrderLine()
    {
    }

    public SalesOrderLine(long salesOrderId, QuotationLine line)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(salesOrderId);
        ArgumentNullException.ThrowIfNull(line);
        SalesOrderId = salesOrderId;
        SortOrder = line.SortOrder;
        IsCharge = line.IsCharge;
        ProductVariantId = line.ProductVariantId;
        Description = line.Description;
        FinishId = line.FinishId;
        ColourId = line.ColourId;
        UnitId = line.UnitId;
        HsnCode = line.HsnCode;
        Quantity = line.Quantity;
        Rate = line.Rate;
        DiscountPercent = line.DiscountPercent;
        TaxRateId = line.TaxRateId;
        GstPercent = line.GstPercent;
        Taxable = line.Taxable;
        Cgst = line.Cgst;
        Sgst = line.Sgst;
        Igst = line.Igst;
    }
}
