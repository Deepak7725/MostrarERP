using Mostrar.Domain.Common;
using Mostrar.Domain.Tax;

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

    /// <summary>Why the order was closed with what was sent (task H.3); blank = it was not. The first quantities are in the activity and the audit log.</summary>
    public string? ShortCloseReason { get; private set; }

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

    /// <summary>The status the order was in when it was put on hold; Resume goes back to it.</summary>
    public SalesOrderStatus? HeldFrom { get; private set; }

    /// <summary>Confirmed, or On hold from Confirmed: the whole header can change and the order can be cancelled.</summary>
    public bool IsOpen => Status is SalesOrderStatus.Confirmed || (Status == SalesOrderStatus.OnHold && HeldFrom is null or SalesOrderStatus.Confirmed);

    /// <summary>Task G.1: the promised date and the installation tick can be put right until the order is over; the rest only while <see cref="IsOpen"/>.</summary>
    public bool CanEdit => Status is not (SalesOrderStatus.Closed or SalesOrderStatus.Cancelled);

    /// <summary>Task F.47: also after production started (then only the Owner may, and nothing may be dispatched or invoiced: the service checks).</summary>
    public bool CanCancel => Status is SalesOrderStatus.Confirmed or SalesOrderStatus.InProduction or SalesOrderStatus.Ready or SalesOrderStatus.OnHold;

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
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(assignedToId);
        if (!CanEdit)
        {
            throw new ArgumentException($"This order can no longer be changed (it is {Status}).", nameof(promisedDate));
        }

        notes = TextRules.Optional(notes, NotesMaxLength);
        if (!IsOpen && (assignedToId != AssignedToId || notes != Notes))
        {
            throw new ArgumentException("Production has started: only the promised date and Installation required can still be changed.", nameof(notes));
        }

        if (promisedDate < OrderDate)
        {
            throw new ArgumentException("The promised delivery date cannot be before the order date.", nameof(promisedDate));
        }

        PromisedDate = promisedDate;
        InstallationRequired = installationRequired;
        AssignedToId = assignedToId;
        Notes = notes;
    }

    public void Hold()
    {
        if (Status is not (SalesOrderStatus.Confirmed or SalesOrderStatus.InProduction or SalesOrderStatus.Ready))
        {
            throw new ArgumentException($"This order can no longer be put on hold (it is {Status}).", nameof(Status));
        }

        HeldFrom = Status;
        Status = SalesOrderStatus.OnHold;
    }

    /// <summary>Back to the status it was held from (task 2.4).</summary>
    public void Resume()
    {
        EnsureStatus("be resumed", SalesOrderStatus.OnHold);
        Status = HeldFrom ?? SalesOrderStatus.Confirmed;
        HeldFrom = null;
    }

    /// <summary>
    /// Follows the job cards (spec §6, task 2.4): a started job makes a Confirmed order In production; when every job is Packed it is
    /// Ready, and back to In production if one is moved back (Confirmed when the only Start is undone). Returns true when the status changed. Other statuses are left alone.
    /// </summary>
    public bool FollowJobs(bool anyStarted, bool allPacked)
    {
        var to = Status switch
        {
            SalesOrderStatus.Confirmed when allPacked => SalesOrderStatus.Ready,
            SalesOrderStatus.Confirmed when anyStarted => SalesOrderStatus.InProduction,
            SalesOrderStatus.InProduction when allPacked => SalesOrderStatus.Ready,
            SalesOrderStatus.InProduction when !anyStarted => SalesOrderStatus.Confirmed,
            SalesOrderStatus.Ready when !allPacked => SalesOrderStatus.InProduction,
            _ => Status,
        };
        var changed = to != Status;
        Status = to;
        return changed;
    }

    /// <summary>
    /// Follows dispatch, installation and money (spec §6, task 5.1): a Ready order whose job cards are all dispatched becomes
    /// Dispatched (Installed when its installation is already done); a Dispatched order with Installation required becomes Installed
    /// when the installation is done; the last of these becomes Closed once everything is invoiced and paid, and goes back if that
    /// stops being true (for example a receipt is cancelled). Returns true when the status changed.
    /// </summary>
    public bool FollowDelivery(bool allJobsDispatched, bool installed, bool settled)
    {
        var from = Status;
        var last = InstallationRequired ? SalesOrderStatus.Installed : SalesOrderStatus.Dispatched;
        if (Status == SalesOrderStatus.Ready && allJobsDispatched)
        {
            Status = SalesOrderStatus.Dispatched;
        }

        if (Status == SalesOrderStatus.Dispatched && InstallationRequired && installed)
        {
            Status = SalesOrderStatus.Installed;
        }

        if (Status == last && settled)
        {
            Status = SalesOrderStatus.Closed;
        }
        else if (Status == SalesOrderStatus.Closed && !settled)
        {
            Status = last;
        }

        return from != Status;
    }

    /// <summary>Task H.3: part of the goods is out, so the customer can drop the rest. The service checks what was sent and who asks.</summary>
    public bool CanCloseShort => ShortCloseReason is null
        && Status is SalesOrderStatus.InProduction or SalesOrderStatus.Ready or SalesOrderStatus.Dispatched or SalesOrderStatus.Installed;

    /// <summary>The order stops at the final quantities: new totals, same status; it then follows its jobs, invoices and money as always.</summary>
    public void CloseShort(string reason, GstTotals totals)
    {
        ArgumentNullException.ThrowIfNull(totals);
        if (!CanCloseShort)
        {
            throw new ArgumentException(ShortCloseReason is null
                ? $"This order cannot be closed with what was sent (it is {Status})."
                : "This order was already closed with what was sent.", nameof(reason));
        }

        if (totals.GrandTotal > GrandTotal)
        {
            throw new ArgumentException("The new total cannot be above the order total.", nameof(totals));
        }

        ShortCloseReason = TextRules.Required(reason, ReasonMaxLength, nameof(reason));
        Gross = totals.Lines.Concat(totals.Charges).Sum(l => l.Gross);
        Discount = totals.Discount;
        Taxable = totals.Taxable;
        Cgst = totals.Cgst;
        Sgst = totals.Sgst;
        Igst = totals.Igst;
        RoundOff = totals.RoundOff;
        GrandTotal = totals.GrandTotal;
        AdvanceRequired = Math.Min(AdvanceRequired, GrandTotal);
    }

    public void Cancel(string reason)
    {
        if (!CanCancel)
        {
            throw new ArgumentException($"This order can no longer be cancelled (it is {Status}).", nameof(reason));
        }

        CancelReason = TextRules.Required(reason, ReasonMaxLength, nameof(reason));
        Status = SalesOrderStatus.Cancelled;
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

    /// <summary>A typed line's own size (task E.11); a catalogue line reads its product size.</summary>
    public int? LengthMm { get; private set; }

    public int? WidthMm { get; private set; }

    public int? HeightMm { get; private set; }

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
        LengthMm = line.LengthMm;
        WidthMm = line.WidthMm;
        HeightMm = line.HeightMm;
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
    /// <summary>Closed with what was sent (task H.3): the quantity goes down, never up; the rate stays.</summary>
    public void Reduce(decimal quantity, GstLineResult amounts)
    {
        ArgumentNullException.ThrowIfNull(amounts);
        if (quantity < 0 || quantity > Quantity || decimal.Round(quantity, 3) != quantity)
        {
            throw new ArgumentException("The final quantity is from 0 up to the quantity ordered, with at most three decimals.", nameof(quantity));
        }

        Quantity = quantity;
        Taxable = amounts.Taxable;
        Cgst = amounts.Cgst;
        Sgst = amounts.Sgst;
        Igst = amounts.Igst;
    }
}
