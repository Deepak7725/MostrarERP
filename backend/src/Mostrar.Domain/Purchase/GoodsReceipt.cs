using Mostrar.Domain.Common;

namespace Mostrar.Domain.Purchase;

public enum GoodsReceiptStatus
{
    Draft = 1,
    Posted = 2,
}

/// <summary>
/// A goods receipt (GRN, spec §8, task 3.3). Decided 28 Nov 2026: edited only while Draft; <b>Post</b> puts the accepted
/// quantities into stock and moves the linked purchase order to Part received / Received; a posted GRN is never edited
/// (a mistake is fixed with a stock adjustment). Rejected = received − accepted and never touches stock.
/// </summary>
public class GoodsReceipt : BranchEntity
{
    public const string RecordKey = "goods-receipt";
    public const int NumberMaxLength = 30;
    public const int InvoiceNoMaxLength = 60;
    public const int NotesMaxLength = 2000;
    public const int MaxLines = 200;

    public string Number { get; private set; } = string.Empty;

    public DateOnly GrnDate { get; private set; }

    public long SupplierId { get; private set; }

    public long? PurchaseOrderId { get; private set; }

    public string? SupplierInvoiceNo { get; private set; }

    public DateOnly? SupplierInvoiceDate { get; private set; }

    public string? Notes { get; private set; }

    public GoodsReceiptStatus Status { get; private set; } = GoodsReceiptStatus.Draft;

    private GoodsReceipt()
    {
    }

    public GoodsReceipt(DateOnly grnDate) => GrnDate = grnDate;

    public bool IsEditable => Status == GoodsReceiptStatus.Draft;

    public void SetNumber(string number)
    {
        if (Number.Length > 0)
        {
            throw new InvalidOperationException("The goods receipt already has a number.");
        }

        Number = TextRules.Required(number, NumberMaxLength, nameof(number));
    }

    public void Update(DateOnly grnDate, long supplierId, long? purchaseOrderId, string? invoiceNo, DateOnly? invoiceDate, string? notes)
    {
        if (!IsEditable)
        {
            throw new InvalidOperationException("Only a Draft can be changed.");
        }

        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(supplierId);
        if (invoiceDate is { } d && d > grnDate)
        {
            throw new ArgumentException("The supplier's invoice date cannot be after the receipt date.", nameof(invoiceDate));
        }

        GrnDate = grnDate;
        SupplierId = supplierId;
        PurchaseOrderId = purchaseOrderId;
        SupplierInvoiceNo = TextRules.Optional(invoiceNo, InvoiceNoMaxLength);
        SupplierInvoiceDate = invoiceDate;
        Notes = TextRules.Optional(notes, NotesMaxLength);
    }

    /// <summary>Draft → Posted. Stock and the purchase order are changed by the service in the same save.</summary>
    public void Post()
    {
        if (!IsEditable)
        {
            throw new ArgumentException("This goods receipt is already posted.", nameof(Status));
        }

        Status = GoodsReceiptStatus.Posted;
    }
}

public class GoodsReceiptLine : CompanyEntity, IDocumentPart
{
    public const int NoteMaxLength = 200;

    public long GoodsReceiptId { get; private set; }

    (Type Type, long Id) IDocumentPart.Document => (typeof(GoodsReceipt), GoodsReceiptId);

    public int SortOrder { get; private set; }

    public long MaterialId { get; private set; }

    /// <summary>The purchase order line this receives against (blank on a direct receipt).</summary>
    public long? PurchaseOrderLineId { get; private set; }

    public decimal ReceivedQuantity { get; private set; }

    public decimal AcceptedQuantity { get; private set; }

    public decimal Rate { get; private set; }

    /// <summary>Why goods were rejected (optional).</summary>
    public string? Note { get; private set; }

    public decimal RejectedQuantity => ReceivedQuantity - AcceptedQuantity;

    private GoodsReceiptLine()
    {
    }

    public GoodsReceiptLine(long goodsReceiptId, int sortOrder)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(goodsReceiptId);
        GoodsReceiptId = goodsReceiptId;
        SortOrder = sortOrder;
    }

    public void Set(long materialId, long? purchaseOrderLineId, decimal received, decimal accepted, decimal rate, string? note)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(materialId);
        if (received <= 0 || received > PurchaseOrderLine.MaxQuantity || decimal.Round(received, 3) != received)
        {
            throw new ArgumentException("Enter a received quantity above 0 with at most three decimals.", nameof(received));
        }

        if (accepted < 0 || accepted > received || decimal.Round(accepted, 3) != accepted)
        {
            throw new ArgumentException("The accepted quantity is from 0 up to the received quantity.", nameof(accepted));
        }

        if (rate < 0 || rate > PurchaseOrderLine.MaxRate || decimal.Round(rate, 2) != rate)
        {
            throw new ArgumentException("Enter a rate of 0 or more with at most two decimals.", nameof(rate));
        }

        MaterialId = materialId;
        PurchaseOrderLineId = purchaseOrderLineId;
        ReceivedQuantity = received;
        AcceptedQuantity = accepted;
        Rate = rate;
        Note = TextRules.Optional(note, NoteMaxLength);
    }
}
