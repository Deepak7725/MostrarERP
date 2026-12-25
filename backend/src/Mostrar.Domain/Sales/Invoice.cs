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

/// <summary>Task F.45: who sold and who bought, as printed. A block is plain text: the name on line 1, then the printed lines.</summary>
public sealed record DocumentParties(string Seller, string Buyer, string? BuyerGstin, string? ShipTo = null)
{
    public const int BlockMaxLength = 2000;
    public const int GstinMaxLength = 15;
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

    /// <summary>Task 4.2: receipts and customer credit set against the invoice after Raise (see <see cref="InvoicePayment"/>).</summary>
    public decimal AmountPaid { get; private set; }

    /// <summary>Task 4.2: credit notes against this invoice (the part that fitted its balance).</summary>
    public decimal Credited { get; private set; }

    /// <summary>Task F.45: seller and buyer as printed, kept from the day of Raise. Blank = Draft, or raised before F.45: today's details are shown.</summary>
    public string? SellerBlock { get; private set; }

    public string? BuyerBlock { get; private set; }

    /// <summary>Blank with a <see cref="BuyerBlock"/> = the buyer had no GSTIN (B2C).</summary>
    public string? BuyerGstin { get; private set; }

    public string? ShipToBlock { get; private set; }

    public decimal Balance => GrandTotal - AdvanceAdjusted - AmountPaid - Credited;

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

    /// <summary>Draft → Raised (or Part paid / Paid when the advance covers part or all of it; Paid when the total is ₹0).</summary>
    public void Raise(string number, decimal advanceAdjusted, DocumentParties parties)
    {
        ArgumentNullException.ThrowIfNull(parties);
        RequireDraft();
        if (advanceAdjusted < 0 || advanceAdjusted > GrandTotal)
        {
            throw new ArgumentException("The advance adjusted is from 0 up to the invoice total.", nameof(advanceAdjusted));
        }

        Number = TextRules.Required(number, NumberMaxLength, nameof(number));
        AdvanceAdjusted = advanceAdjusted;
        SellerBlock = parties.Seller;
        BuyerBlock = parties.Buyer;
        BuyerGstin = parties.BuyerGstin;
        ShipToBlock = parties.ShipTo;
        Status = StatusFor(advanceAdjusted);
    }

    /// <summary>Raised / Part paid / Paid → Cancelled, only while no payment or credit note is recorded against it.</summary>
    public void Cancel(string reason)
    {
        if (!IsLive)
        {
            throw new ArgumentException("Only a raised invoice can be cancelled (a Draft is deleted).", nameof(reason));
        }

        if (AmountPaid != 0 || Credited != 0)
        {
            throw new ArgumentException("A payment or credit note is recorded against this invoice, so it cannot be cancelled.", nameof(reason));
        }

        CancelReason = TextRules.Required(reason, ReasonMaxLength, nameof(reason));
        AdvanceAdjusted = 0;
        Status = InvoiceStatus.Cancelled;
    }

    /// <summary>Money received after Raise (positive) or taken back when its receipt or credit note is cancelled (negative).</summary>
    public void AddPaid(decimal amount) => Settle(amount, 0m, 0m);

    /// <summary>A credit note's amount (positive), or taken back when the credit note is cancelled (negative).</summary>
    public void AddCredited(decimal amount) => Settle(0m, amount, 0m);

    /// <summary>Task F.9: an order receipt taken after this invoice was raised is set against it.</summary>
    public void AddAdvance(decimal amount) => Settle(0m, 0m, amount);

    /// <summary>A cancelled advance receipt no longer counts on the invoice.</summary>
    public void ReleaseAdvance(decimal amount) => Settle(0m, 0m, -amount);

    private void Settle(decimal paid, decimal credited, decimal advance)
    {
        if (!IsLive)
        {
            throw new ArgumentException("Money can only be set against a raised invoice.", nameof(paid));
        }

        var newPaid = AmountPaid + paid;
        var newCredited = Credited + credited;
        var newAdvance = AdvanceAdjusted + advance;
        if (newPaid < 0 || newCredited < 0 || newAdvance < 0 || newPaid + newCredited + newAdvance > GrandTotal)
        {
            throw new ArgumentException(string.Create(System.Globalization.CultureInfo.InvariantCulture, $"That is more than the invoice balance ₹{Balance:N2}."), nameof(paid));
        }

        AmountPaid = newPaid;
        Credited = newCredited;
        AdvanceAdjusted = newAdvance;
        Status = StatusFor(newPaid + newCredited + newAdvance);
    }

    /// <summary>An invoice of ₹0 has nothing to wait for: Paid from the start, so its order can close (task J.1).</summary>
    private InvoiceStatus StatusFor(decimal settled) =>
        settled >= GrandTotal ? InvoiceStatus.Paid : settled == 0 ? InvoiceStatus.Raised : InvoiceStatus.PartPaid;

    private void RequireDraft()
    {
        if (!IsDraft)
        {
            throw new ArgumentException("A raised invoice cannot be changed. Cancel it or make a credit note.", nameof(Status));
        }
    }
}

/// <summary>One billed order line. Description, rate, discount and GST % are the order line's (they never change).</summary>
public class InvoiceLine : CompanyEntity, IDocumentPart
{
    public const int HsnMaxLength = QuotationLine.HsnMaxLength;

    public long InvoiceId { get; private set; }

    (Type Type, long Id) IDocumentPart.Document => (typeof(Invoice), InvoiceId);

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
/// Part of an order's advance taken off an invoice: from the order's own receipt, or from customer credit set on the order
/// (task H.3; exactly one of the two ids is set). One receipt can be split over several invoices; a cancelled
/// invoice's rows are removed (soft delete), so the money is free again for the next invoice.
/// </summary>
public class InvoiceAdvance : CompanyEntity
{
    public long InvoiceId { get; private set; }

    public long? ReceiptId { get; private set; }

    public long? OrderCreditId { get; private set; }

    public decimal Amount { get; private set; }

    private InvoiceAdvance()
    {
    }

    public InvoiceAdvance(long invoiceId, long? receiptId, long? orderCreditId, decimal amount)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(invoiceId);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(amount);
        if ((receiptId is null) == (orderCreditId is null))
        {
            throw new ArgumentException("The money comes from either an advance receipt or customer credit set on the order.", nameof(receiptId));
        }

        InvoiceId = invoiceId;
        ReceiptId = receiptId;
        OrderCreditId = orderCreditId;
        Amount = amount;
    }
}

/// <summary>
/// Task 4.2: money set against a raised invoice after Raise: part of a receipt ("Receive payment"), or customer credit
/// ("Use credit") from a receipt's free money or a credit note's left-over amount. Exactly one of <see cref="ReceiptId"/> and
/// <see cref="CreditNoteId"/> is set. Removed (soft delete) when its receipt or credit note is cancelled.
/// </summary>
public class InvoicePayment : CompanyEntity
{
    public long InvoiceId { get; private set; }

    public long? ReceiptId { get; private set; }

    public long? CreditNoteId { get; private set; }

    public decimal Amount { get; private set; }

    private InvoicePayment()
    {
    }

    public InvoicePayment(long invoiceId, long? receiptId, long? creditNoteId, decimal amount)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(invoiceId);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(amount);
        if ((receiptId is null) == (creditNoteId is null))
        {
            throw new ArgumentException("The money comes from either a receipt or a credit note.", nameof(receiptId));
        }

        InvoiceId = invoiceId;
        ReceiptId = receiptId;
        CreditNoteId = creditNoteId;
        Amount = amount;
    }
}
