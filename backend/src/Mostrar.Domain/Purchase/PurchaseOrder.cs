using Mostrar.Domain.Common;
using Mostrar.Domain.Tax;

namespace Mostrar.Domain.Purchase;

/// <summary>Purchase order statuses (spec §8). Names match the keys in <c>Workflow.Statuses</c>. Stored as a number; never reuse a value.</summary>
public enum PurchaseOrderStatus
{
    Draft = 1,
    Approved = 2,
    Sent = 3,
    PartReceived = 4,
    Received = 5,
    Closed = 6,
    Cancelled = 7,
    PendingApproval = 8,
}

/// <summary>
/// A purchase order (spec §8, task 3.2). Decided 28 Nov 2026: only a Draft is edited; a Draft is submitted and goes straight to
/// Approved when the total is within the person's PO approval limit (no limit = Owner or a blank limit), otherwise to Pending
/// approval, where someone whose limit covers the total approves it (or returns it to Draft with a reason); an Approved order
/// is sent (WhatsApp / email box) and can be cancelled with a reason until goods are received (goods receipts: task 3.3).
/// Totals come from <see cref="GstCalculator"/> (supplier's state = seller, our state = place of supply) and are stored.
/// </summary>
public class PurchaseOrder : BranchEntity
{
    public const string RecordKey = "purchase-order";
    public const int NumberMaxLength = 30;
    public const int TermsMaxLength = 4000;
    public const int NotesMaxLength = 2000;
    public const int ReasonMaxLength = 500;
    public const int MaxLines = 200;

    public string Number { get; private set; } = string.Empty;

    public DateOnly PoDate { get; private set; }

    public long SupplierId { get; private set; }

    public DateOnly? ExpectedDate { get; private set; }

    /// <summary>The supplier's state when the totals were last worked out.</summary>
    public string SupplierStateCode { get; private set; } = string.Empty;

    /// <summary>Our branch's (else the company's) state: the place of supply.</summary>
    public string OurStateCode { get; private set; } = string.Empty;

    public string? Terms { get; private set; }

    public string? Notes { get; private set; }

    public PurchaseOrderStatus Status { get; private set; } = PurchaseOrderStatus.Draft;

    public long? ApprovedById { get; private set; }

    public DateTime? ApprovedAtUtc { get; private set; }

    /// <summary>Why an approver returned it to Draft (shown until it is submitted again).</summary>
    public string? ReturnedReason { get; private set; }

    public string? CancelledReason { get; private set; }

    public DateTime? SentAtUtc { get; private set; }

    public decimal Gross { get; private set; }

    public decimal Taxable { get; private set; }

    public decimal Cgst { get; private set; }

    public decimal Sgst { get; private set; }

    public decimal Igst { get; private set; }

    public decimal RoundOff { get; private set; }

    public decimal GrandTotal { get; private set; }

    private PurchaseOrder()
    {
    }

    public PurchaseOrder(DateOnly poDate) => PoDate = poDate;

    public bool IsEditable => Status == PurchaseOrderStatus.Draft;

    public static bool CanCancel(PurchaseOrderStatus status) =>
        status is PurchaseOrderStatus.Draft or PurchaseOrderStatus.PendingApproval or PurchaseOrderStatus.Approved or PurchaseOrderStatus.Sent;

    public void SetNumber(string number)
    {
        if (Number.Length > 0)
        {
            throw new InvalidOperationException("The purchase order already has a number.");
        }

        Number = TextRules.Required(number, NumberMaxLength, nameof(number));
    }

    /// <summary>The header of a Draft.</summary>
    public void Update(long supplierId, DateOnly? expectedDate, string? terms, string? notes)
    {
        EnsureEditable();
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(supplierId);
        if (expectedDate is { } expected && expected < PoDate)
        {
            throw new ArgumentException("The expected date cannot be before the order date.", nameof(expectedDate));
        }

        SupplierId = supplierId;
        ExpectedDate = expectedDate;
        Terms = TextRules.Optional(terms, TermsMaxLength);
        Notes = TextRules.Optional(notes, NotesMaxLength);
    }

    /// <summary>Stores the worked-out totals (the lines store their own).</summary>
    public void SetTotals(string supplierStateCode, string ourStateCode, GstTotals totals)
    {
        ArgumentNullException.ThrowIfNull(totals);
        EnsureEditable();
        SupplierStateCode = supplierStateCode;
        OurStateCode = ourStateCode;
        Gross = totals.Lines.Sum(l => l.Gross);
        Taxable = totals.Taxable;
        Cgst = totals.Cgst;
        Sgst = totals.Sgst;
        Igst = totals.Igst;
        RoundOff = totals.RoundOff;
        GrandTotal = totals.GrandTotal;
    }

    /// <summary>True when the total is above what this person may approve (null limit = no limit).</summary>
    public bool NeedsApproval(decimal? personLimit) => personLimit is { } limit && GrandTotal > limit;

    /// <summary>Draft → Approved, or Draft → Pending approval when the total is above the person's limit.</summary>
    public void Submit(bool needsApproval, long userId, DateTime utcNow)
    {
        EnsureStatus("be submitted", PurchaseOrderStatus.Draft);
        if (GrandTotal <= 0m)
        {
            throw new ArgumentException("Add at least one line with an amount before submitting.", nameof(needsApproval));
        }

        ReturnedReason = null;
        if (needsApproval)
        {
            Status = PurchaseOrderStatus.PendingApproval;
            return;
        }

        MarkApproved(userId, utcNow);
    }

    /// <summary>Pending approval → Approved by someone whose limit covers the total.</summary>
    public void Approve(long userId, DateTime utcNow)
    {
        EnsureStatus("be approved", PurchaseOrderStatus.PendingApproval);
        MarkApproved(userId, utcNow);
    }

    /// <summary>Pending approval → Draft, with the reason.</summary>
    public void Return(string reason)
    {
        EnsureStatus("be returned", PurchaseOrderStatus.PendingApproval);
        ReturnedReason = TextRules.Required(reason, ReasonMaxLength, nameof(reason));
        Status = PurchaseOrderStatus.Draft;
    }

    /// <summary>Approved → Sent (the person sent it to the supplier).</summary>
    public void MarkSent(DateTime utcNow)
    {
        EnsureStatus("be marked sent", PurchaseOrderStatus.Approved);
        Status = PurchaseOrderStatus.Sent;
        SentAtUtc = utcNow;
    }

    public void Cancel(string reason)
    {
        if (!CanCancel(Status))
        {
            throw new ArgumentException("This purchase order can no longer be cancelled.", nameof(reason));
        }

        CancelledReason = TextRules.Required(reason, ReasonMaxLength, nameof(reason));
        Status = PurchaseOrderStatus.Cancelled;
    }

    public static bool CanReceive(PurchaseOrderStatus status) =>
        status is PurchaseOrderStatus.Approved or PurchaseOrderStatus.Sent or PurchaseOrderStatus.PartReceived;

    /// <summary>A posted goods receipt: Part received, or Received when every line is fully accepted.</summary>
    public void Receive(bool complete)
    {
        if (!CanReceive(Status))
        {
            throw new ArgumentException("Goods cannot be received against this purchase order (it must be Approved, Sent or Part received).", nameof(complete));
        }

        Status = complete ? PurchaseOrderStatus.Received : PurchaseOrderStatus.PartReceived;
    }

    /// <summary>Part received / Received → Closed (the Owner ends it; rejected goods are not chased).</summary>
    public void Close()
    {
        if (Status is not (PurchaseOrderStatus.PartReceived or PurchaseOrderStatus.Received))
        {
            throw new ArgumentException("Only an order with goods received can be closed.", nameof(Status));
        }

        Status = PurchaseOrderStatus.Closed;
    }

    private void MarkApproved(long userId, DateTime utcNow)
    {
        Status = PurchaseOrderStatus.Approved;
        ApprovedById = userId;
        ApprovedAtUtc = utcNow;
    }

    private void EnsureEditable()
    {
        if (!IsEditable)
        {
            throw new InvalidOperationException("Only a Draft can be changed. Cancel it and make a new one.");
        }
    }

    private void EnsureStatus(string action, PurchaseOrderStatus expected)
    {
        if (Status != expected)
        {
            throw new ArgumentException($"This purchase order can no longer {action} (it is not {expected}).", nameof(expected));
        }
    }
}

/// <summary>One line of a purchase order. Lines are kept in <see cref="SortOrder"/>; a save updates them by position.</summary>
public class PurchaseOrderLine : CompanyEntity, IDocumentPart
{
    public const decimal MaxQuantity = 99_999_999m;
    public const decimal MaxRate = 99_999_999m;
    public const int HsnMaxLength = 8;

    public long PurchaseOrderId { get; private set; }

    (Type Type, long Id) IDocumentPart.Document => (typeof(PurchaseOrder), PurchaseOrderId);

    public int SortOrder { get; private set; }

    public long MaterialId { get; private set; }

    /// <summary>The material's unit when the line was saved.</summary>
    public long UnitId { get; private set; }

    public string? HsnCode { get; private set; }

    public decimal Quantity { get; private set; }

    public decimal Rate { get; private set; }

    public long TaxRateId { get; private set; }

    public decimal GstPercent { get; private set; }

    public decimal Taxable { get; private set; }

    public decimal Cgst { get; private set; }

    public decimal Sgst { get; private set; }

    public decimal Igst { get; private set; }

    private PurchaseOrderLine()
    {
    }

    public PurchaseOrderLine(long purchaseOrderId, int sortOrder)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(purchaseOrderId);
        PurchaseOrderId = purchaseOrderId;
        SortOrder = sortOrder;
    }

    public GstLineInput ToGstInput() => new(Quantity, Rate, 0, GstPercent);

    public void Set(long materialId, long unitId, string? hsnCode, decimal quantity, decimal rate, long taxRateId, decimal gstPercent)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(materialId);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(unitId);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(taxRateId);
        if (quantity <= 0 || quantity > MaxQuantity || decimal.Round(quantity, 3) != quantity)
        {
            throw new ArgumentException("Enter a quantity above 0 with at most three decimals.", nameof(quantity));
        }

        if (rate < 0 || rate > MaxRate || decimal.Round(rate, 2) != rate)
        {
            throw new ArgumentException("Enter a rate from 0 to 9,99,99,999 with at most two decimals.", nameof(rate));
        }

        MaterialId = materialId;
        UnitId = unitId;
        HsnCode = TextRules.Optional(hsnCode, HsnMaxLength);
        Quantity = quantity;
        Rate = rate;
        TaxRateId = taxRateId;
        GstPercent = gstPercent;
    }

    public void SetResult(GstLineResult result)
    {
        ArgumentNullException.ThrowIfNull(result);
        Taxable = result.Taxable;
        Cgst = result.Cgst;
        Sgst = result.Sgst;
        Igst = result.Igst;
    }
}
