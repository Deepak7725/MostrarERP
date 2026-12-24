using Mostrar.Domain.Common;
using Mostrar.Domain.Tax;

namespace Mostrar.Domain.Purchase;

public enum SupplierBillStatus
{
    Open = 1,
    PartPaid = 2,
    Paid = 3,
    Cancelled = 4,
}

/// <summary>
/// A bill from a supplier (task 4.3, spec §10). Decided 29 Nov 2026 with the owner (all the recommended answers): no Draft and no
/// number of our own (the supplier's bill number identifies it, one per supplier); it may be made from a posted goods receipt
/// (one live bill per receipt); GST is worked out per line like a purchase order (supplier's state = seller, ours = place of
/// supply); edited only while nothing is paid on it; cancelled with a reason (no payment on it). Due date = bill date + the
/// supplier's payment terms, changeable.
/// </summary>
public class SupplierBill : BranchEntity, IAssignable
{
    public const string RecordKey = "supplier-bill";
    public const int BillNoMaxLength = 60;
    public const int NotesMaxLength = 2000;
    public const int ReasonMaxLength = 500;
    public const int MaxLines = 200;

    public long SupplierId { get; private set; }

    public string BillNo { get; private set; } = string.Empty;

    public DateOnly BillDate { get; private set; }

    public DateOnly DueDate { get; private set; }

    public long? GoodsReceiptId { get; private set; }

    /// <summary>The person who entered it, so the Own data scope works.</summary>
    public long? AssignedToId { get; private set; }

    public string SupplierStateCode { get; private set; } = string.Empty;

    public string OurStateCode { get; private set; } = string.Empty;

    public string? Notes { get; private set; }

    public SupplierBillStatus Status { get; private set; } = SupplierBillStatus.Open;

    public string? CancelReason { get; private set; }

    public decimal Taxable { get; private set; }

    public decimal Cgst { get; private set; }

    public decimal Sgst { get; private set; }

    public decimal Igst { get; private set; }

    public decimal RoundOff { get; private set; }

    public decimal GrandTotal { get; private set; }

    /// <summary>Supplier payments set against this bill (see <see cref="SupplierPaymentAllocation"/>).</summary>
    public decimal AmountPaid { get; private set; }

    public decimal Balance => GrandTotal - AmountPaid;

    /// <summary>Open or Part paid: money can still be paid on it.</summary>
    public bool IsLive => Status is SupplierBillStatus.Open or SupplierBillStatus.PartPaid;

    /// <summary>Edited only while open with nothing paid.</summary>
    public bool IsEditable => Status == SupplierBillStatus.Open && AmountPaid == 0;

    private SupplierBill()
    {
    }

    public SupplierBill(long? assignedToId) => AssignedToId = assignedToId;

    public void Update(long supplierId, string billNo, DateOnly billDate, DateOnly dueDate, long? goodsReceiptId, string supplierStateCode, string ourStateCode, string? notes)
    {
        if (!IsEditable)
        {
            throw new InvalidOperationException("A bill with a payment on it cannot be changed. Cancel the payment first.");
        }

        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(supplierId);
        if (dueDate < billDate)
        {
            throw new ArgumentException("The due date cannot be before the bill date.", nameof(dueDate));
        }

        SupplierId = supplierId;
        BillNo = TextRules.Required(billNo, BillNoMaxLength, nameof(billNo));
        BillDate = billDate;
        DueDate = dueDate;
        GoodsReceiptId = goodsReceiptId;
        SupplierStateCode = supplierStateCode;
        OurStateCode = ourStateCode;
        Notes = TextRules.Optional(notes, NotesMaxLength);
    }

    public void SetTotals(GstTotals totals)
    {
        ArgumentNullException.ThrowIfNull(totals);
        Taxable = totals.Taxable;
        Cgst = totals.Cgst;
        Sgst = totals.Sgst;
        Igst = totals.Igst;
        RoundOff = totals.RoundOff;
        GrandTotal = totals.GrandTotal;
    }

    /// <summary>Money paid (positive) or taken back when its payment is cancelled (negative).</summary>
    public void AddPaid(decimal amount)
    {
        if (!IsLive && !(Status == SupplierBillStatus.Paid && amount < 0))
        {
            throw new ArgumentException("Money can only be paid on an open bill.", nameof(amount));
        }

        var paid = AmountPaid + amount;
        if (paid < 0 || paid > GrandTotal)
        {
            throw new ArgumentException(string.Create(System.Globalization.CultureInfo.InvariantCulture, $"That is more than the bill balance ₹{Balance:N2}."), nameof(amount));
        }

        AmountPaid = paid;
        Status = paid == 0 ? SupplierBillStatus.Open : paid >= GrandTotal ? SupplierBillStatus.Paid : SupplierBillStatus.PartPaid;
    }

    public void Cancel(string reason)
    {
        if (Status != SupplierBillStatus.Open || AmountPaid != 0)
        {
            throw new ArgumentException("Only an open bill with no payment on it can be cancelled. Cancel its payments first.", nameof(reason));
        }

        CancelReason = TextRules.Required(reason, ReasonMaxLength, nameof(reason));
        Status = SupplierBillStatus.Cancelled;
    }
}

public class SupplierBillLine : CompanyEntity, IDocumentPart
{
    public const int DescriptionMaxLength = 200;
    public const int HsnMaxLength = 8;
    public const decimal MaxQuantity = 9_999_999m;
    public const decimal MaxRate = 99_999_999m;

    public long SupplierBillId { get; private set; }

    (Type Type, long Id) IDocumentPart.Document => (typeof(SupplierBill), SupplierBillId);

    public int SortOrder { get; private set; }

    public string Description { get; private set; } = string.Empty;

    public string? HsnCode { get; private set; }

    public decimal Quantity { get; private set; }

    public decimal Rate { get; private set; }

    public decimal GstPercent { get; private set; }

    public decimal Taxable { get; private set; }

    public decimal Cgst { get; private set; }

    public decimal Sgst { get; private set; }

    public decimal Igst { get; private set; }

    private SupplierBillLine()
    {
    }

    public SupplierBillLine(long supplierBillId, int sortOrder)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(supplierBillId);
        SupplierBillId = supplierBillId;
        SortOrder = sortOrder;
    }

    public void Set(string description, string? hsnCode, decimal quantity, decimal rate, GstLineResult amounts)
    {
        ArgumentNullException.ThrowIfNull(amounts);
        if (quantity <= 0 || quantity > MaxQuantity || decimal.Round(quantity, 3) != quantity)
        {
            throw new ArgumentException("Enter a quantity above 0 with at most three decimals.", nameof(quantity));
        }

        if (rate < 0 || rate > MaxRate || decimal.Round(rate, 2) != rate)
        {
            throw new ArgumentException("Enter a rate of 0 or more with at most two decimals.", nameof(rate));
        }

        Description = TextRules.Required(description, DescriptionMaxLength, nameof(description));
        HsnCode = TextRules.Optional(hsnCode, HsnMaxLength);
        Quantity = quantity;
        Rate = rate;
        GstPercent = amounts.GstPercent;
        Taxable = amounts.Taxable;
        Cgst = amounts.Cgst;
        Sgst = amounts.Sgst;
        Igst = amounts.Igst;
    }
}

public enum SupplierPaymentStatus
{
    Paid = 1,
    Cancelled = 2,
}

/// <summary>
/// Money paid to a supplier (task 4.3, spec §10), split over the supplier's open bills (oldest due first, changeable, never above a
/// bill's balance). Everything paid is set against bills: there is no supplier advance or credit in version 1. Only the Owner (Delete
/// right) cancels one, with a reason; the bills go back to Open / Part paid.
/// </summary>
public class SupplierPayment : BranchEntity, IAssignable
{
    public const string RecordKey = "supplier-payment";
    public const int NumberMaxLength = 30;
    public const int ReferenceMaxLength = 100;
    public const int ReasonMaxLength = 500;

    public string Number { get; private set; } = string.Empty;

    public DateOnly PaymentDate { get; private set; }

    public long SupplierId { get; private set; }

    public long? AssignedToId { get; private set; }

    public long PaymentModeId { get; private set; }

    /// <summary>UTR or cheque number.</summary>
    public string? Reference { get; private set; }

    public long? BankAccountId { get; private set; }

    public decimal Amount { get; private set; }

    public SupplierPaymentStatus Status { get; private set; } = SupplierPaymentStatus.Paid;

    public string? CancelReason { get; private set; }

    /// <summary>A key the form picks (task F.45), so the same save sent again after a lost answer never makes a second one.</summary>
    public Guid? ClientKey { get; init; }

    private SupplierPayment()
    {
    }

    public SupplierPayment(long? branchId, long supplierId, long? assignedToId, DateOnly paymentDate, long paymentModeId, string? reference, long? bankAccountId, decimal amount)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(supplierId);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(paymentModeId);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(amount);
        if (decimal.Round(amount, 2) != amount)
        {
            throw new ArgumentException("The amount can have at most 2 decimal places.", nameof(amount));
        }

        BranchId = branchId;
        SupplierId = supplierId;
        AssignedToId = assignedToId;
        PaymentDate = paymentDate;
        PaymentModeId = paymentModeId;
        Reference = TextRules.Optional(reference, ReferenceMaxLength);
        BankAccountId = bankAccountId;
        Amount = amount;
    }

    public void SetNumber(string number)
    {
        if (Number.Length > 0)
        {
            throw new InvalidOperationException("The payment already has a number.");
        }

        Number = TextRules.Required(number, NumberMaxLength, nameof(number));
    }

    public void Cancel(string reason)
    {
        if (Status != SupplierPaymentStatus.Paid)
        {
            throw new ArgumentException("This payment is already cancelled.", nameof(reason));
        }

        CancelReason = TextRules.Required(reason, ReasonMaxLength, nameof(reason));
        Status = SupplierPaymentStatus.Cancelled;
    }
}

/// <summary>Part of a supplier payment set against one bill. Removed (soft delete) when the payment is cancelled.</summary>
public class SupplierPaymentAllocation : CompanyEntity
{
    public long SupplierPaymentId { get; private set; }

    public long SupplierBillId { get; private set; }

    public decimal Amount { get; private set; }

    private SupplierPaymentAllocation()
    {
    }

    public SupplierPaymentAllocation(long supplierPaymentId, long supplierBillId, decimal amount)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(supplierPaymentId);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(supplierBillId);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(amount);
        SupplierPaymentId = supplierPaymentId;
        SupplierBillId = supplierBillId;
        Amount = amount;
    }
}

/// <summary>
/// A day-to-day expense (task 4.3, spec §10): date, head (Settings → Lists), amount paid, the GST part of it (optional, for the
/// accountant), mode, paid to, note; photos of the bill go to Attachments.
/// </summary>
public class Expense : BranchEntity, IAssignable
{
    public const string RecordKey = "expense";
    public const int PaidToMaxLength = 150;
    public const int NoteMaxLength = 1000;
    public const decimal MaxAmount = 999_999_999m;

    public DateOnly ExpenseDate { get; private set; }

    public long ExpenseHeadId { get; private set; }

    /// <summary>The total paid, GST included.</summary>
    public decimal Amount { get; private set; }

    /// <summary>The GST inside <see cref="Amount"/>, when known.</summary>
    public decimal? GstAmount { get; private set; }

    public long? PaymentModeId { get; private set; }

    public string? PaidTo { get; private set; }

    public string? Note { get; private set; }

    public long? AssignedToId { get; private set; }

    /// <summary>A key the form picks (task F.45), so the same save sent again after a lost answer never makes a second one.</summary>
    public Guid? ClientKey { get; init; }

    private Expense()
    {
    }

    public Expense(long? assignedToId) => AssignedToId = assignedToId;

    public void Update(DateOnly expenseDate, long expenseHeadId, decimal amount, decimal? gstAmount, long? paymentModeId, string? paidTo, string? note)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(expenseHeadId);
        if (amount <= 0 || amount > MaxAmount || decimal.Round(amount, 2) != amount)
        {
            throw new ArgumentException("Enter an amount above 0 with at most two decimals.", nameof(amount));
        }

        if (gstAmount is { } g && (g < 0 || g > amount || decimal.Round(g, 2) != g))
        {
            throw new ArgumentException("The GST part is from 0 up to the amount, with at most two decimals.", nameof(gstAmount));
        }

        ExpenseDate = expenseDate;
        ExpenseHeadId = expenseHeadId;
        Amount = amount;
        GstAmount = gstAmount;
        PaymentModeId = paymentModeId;
        PaidTo = TextRules.Optional(paidTo, PaidToMaxLength);
        Note = TextRules.Optional(note, NoteMaxLength);
    }
}
