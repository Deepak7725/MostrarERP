using Mostrar.Domain.Common;
using Mostrar.Domain.Tax;

namespace Mostrar.Domain.Sales;

/// <summary>Invoice statuses (spec §10, process map §2). Names match the keys in <c>Workflow.Statuses</c>. Stored as a number.</summary>
public enum InvoiceStatus
{
    Draft = 1,
    Raised = 2,
    PartPaid = 3,
    Paid = 4,
    Cancelled = 5,
}

/// <summary>
/// A GST tax invoice made from a sales order (task 4.1, spec §10). Decided 28 Nov 2026 with the owner: lines come from the
/// order and only their quantity (and a missing HSN) can change; part of an order can be billed; the number is given at
/// <b>Raise</b> (deleted drafts leave no gaps); the order's advance receipts are adjusted at Raise, oldest first; a raised
/// invoice is never edited, only cancelled with a reason (the adjusted advance goes back to the order).
/// </summary>
public class Invoice : BranchEntity, IAssignable
{
    public const string RecordKey = "invoice";
    public const int NumberMaxLength = 30;
    public const int ReasonMaxLength = 500;
    public const int MaxLines = 200;

    /// <summary>Blank while Draft.</summary>
    public string? Number { get; private set; }

    public DateOnly InvoiceDate { get; private set; }

    public DateOnly DueDate { get; private set; }

    public long CustomerId { get; private set; }

    public long SalesOrderId { get; private set; }

    /// <summary>Ship to (the order's showroom); blank = the billing address.</summary>
    public long? ShowroomId { get; private set; }

    /// <summary>The order's salesperson, so the Own data scope works.</summary>
    public long? AssignedToId { get; private set; }

    public string PlaceOfSupply { get; private set; } = string.Empty;

    public string SellerStateCode { get; private set; } = string.Empty;

    public InvoiceStatus Status { get; private set; } = InvoiceStatus.Draft;

    public string? CancelReason { get; private set; }

    public decimal Taxable { get; private set; }

    public decimal Cgst { get; private set; }

    public decimal Sgst { get; private set; }

    public decimal Igst { get; private set; }

    public decimal RoundOff { get; private set; }

    public decimal GrandTotal { get; private set; }

    /// <summary>Advance receipts of the order taken off this invoice at Raise (see <see cref="InvoiceAdvance"/>).</summary>
    public decimal AdvanceAdjusted { get; private set; }

    public decimal Balance => GrandTotal - AdvanceAdjusted;

    public bool IsDraft => Status == InvoiceStatus.Draft;

    public bool IsLive => Status is InvoiceStatus.Raised or InvoiceStatus.PartPaid or InvoiceStatus.Paid;

    private Invoice()
    {
    }

    public Invoice(SalesOrder order)
    {
        ArgumentNullException.ThrowIfNull(order);
        BranchId = order.BranchId;
        CustomerId = order.CustomerId;
        SalesOrderId = order.Id;
        ShowroomId = order.ShowroomId;
        AssignedToId = order.AssignedToId;
        PlaceOfSupply = order.PlaceOfSupply;
        SellerStateCode = order.SellerStateCode;
    }

    public void Update(DateOnly invoiceDate, string placeOfSupply, int paymentTermDays)
    {
        RequireDraft();
        if (!IndianStates.IsValidCode(placeOfSupply))
        {
            throw new ArgumentException("Choose the place of supply.", nameof(placeOfSupply));
        }

        ArgumentOutOfRangeException.ThrowIfNegative(paymentTermDays);
        InvoiceDate = invoiceDate;
        DueDate = invoiceDate.AddDays(paymentTermDays);
        PlaceOfSupply = placeOfSupply;
    }

    public void SetTotals(GstTotals totals)
    {
        ArgumentNullException.ThrowIfNull(totals);
        RequireDraft();
        Taxable = totals.Taxable;
        Cgst = totals.Cgst;
        Sgst = totals.Sgst;
        Igst = totals.Igst;
        RoundOff = totals.RoundOff;
        GrandTotal = totals.GrandTotal;
    }

    /// <summary>Draft → Raised (or Part paid / Paid when the advance covers part or all of it).</summary>
    public void Raise(string number, decimal advanceAdjusted)
    {
        RequireDraft();
        if (advanceAdjusted < 0 || advanceAdjusted > GrandTotal)
        {
            throw new ArgumentException("The advance adjusted is from 0 up to the invoice total.", nameof(advanceAdjusted));
        }

        Number = TextRules.Required(number, NumberMaxLength, nameof(number));
        AdvanceAdjusted = advanceAdjusted;
        Status = advanceAdjusted == 0 ? InvoiceStatus.Raised : advanceAdjusted >= GrandTotal ? InvoiceStatus.Paid : InvoiceStatus.PartPaid;
    }

    /// <summary>Raised / Part paid / Paid → Cancelled. The service first checks that no payment is recorded against it.</summary>
    public void Cancel(string reason)
    {
        if (!IsLive)
        {
            throw new ArgumentException("Only a raised invoice can be cancelled (a Draft is deleted).", nameof(reason));
        }

        CancelReason = TextRules.Required(reason, ReasonMaxLength, nameof(reason));
        AdvanceAdjusted = 0;
        Status = InvoiceStatus.Cancelled;
    }

    private void RequireDraft()
    {
        if (!IsDraft)
        {
            throw new ArgumentException("A raised invoice cannot be changed. Cancel it or make a credit note.", nameof(Status));
        }
    }
}

/// <summary>One billed order line. Description, rate, discount and GST % are the order line's (they never change).</summary>
public class InvoiceLine : CompanyEntity
{
    public const int HsnMaxLength = QuotationLine.HsnMaxLength;

    public long InvoiceId { get; private set; }

    public int SortOrder { get; private set; }

    public long SalesOrderLineId { get; private set; }

    public decimal Quantity { get; private set; }

    /// <summary>The order line's HSN, or one typed on the Draft when the order line has none.</summary>
    public string? HsnCode { get; private set; }

    public decimal GstPercent { get; private set; }

    public decimal Taxable { get; private set; }

    public decimal Cgst { get; private set; }

    public decimal Sgst { get; private set; }

    public decimal Igst { get; private set; }

    private InvoiceLine()
    {
    }

    public InvoiceLine(long invoiceId, long salesOrderLineId)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(invoiceId);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(salesOrderLineId);
        InvoiceId = invoiceId;
        SalesOrderLineId = salesOrderLineId;
    }

    public void Set(int sortOrder, decimal quantity, string? hsnCode, GstLineResult amounts)
    {
        ArgumentNullException.ThrowIfNull(amounts);
        if (quantity <= 0 || decimal.Round(quantity, 3) != quantity)
        {
            throw new ArgumentException("Enter a quantity above 0 with at most three decimals.", nameof(quantity));
        }

        SortOrder = sortOrder;
        Quantity = quantity;
        HsnCode = TextRules.Optional(hsnCode, HsnMaxLength);
        GstPercent = amounts.GstPercent;
        Taxable = amounts.Taxable;
        Cgst = amounts.Cgst;
        Sgst = amounts.Sgst;
        Igst = amounts.Igst;
    }
}

/// <summary>
/// Part of an advance receipt taken off an invoice at Raise. One receipt can be split over several invoices; a cancelled
/// invoice's rows are removed (soft delete), so the money is free again for the next invoice.
/// </summary>
public class InvoiceAdvance : CompanyEntity
{
    public long InvoiceId { get; private set; }

    public long ReceiptId { get; private set; }

    public decimal Amount { get; private set; }

    private InvoiceAdvance()
    {
    }

    public InvoiceAdvance(long invoiceId, long receiptId, decimal amount)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(invoiceId);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(receiptId);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(amount);
        InvoiceId = invoiceId;
        ReceiptId = receiptId;
        Amount = amount;
    }
}
