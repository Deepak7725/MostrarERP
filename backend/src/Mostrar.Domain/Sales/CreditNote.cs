using Mostrar.Domain.Common;
using Mostrar.Domain.Tax;

namespace Mostrar.Domain.Sales;

public enum CreditNoteStatus
{
    Issued = 1,
    Cancelled = 2,
}

/// <summary>
/// A credit note against a raised invoice (task 4.2, spec §10). Decided 28 Nov 2026 with the owner: invoice lines and the
/// quantity credited back, GST worked out like the invoice (same split); no Draft, saving gives the CN number; the part that
/// fits the invoice balance lowers it (<see cref="Applied"/>), the rest is customer credit; cancelled with a reason (Owner).
/// </summary>
public class CreditNote : BranchEntity, IAssignable
{
    public const string RecordKey = "credit-note";
    public const int NumberMaxLength = 30;
    public const int ReasonMaxLength = 500;

    public string Number { get; private set; } = string.Empty;

    public DateOnly NoteDate { get; private set; }

    public long InvoiceId { get; private set; }

    public long CustomerId { get; private set; }

    /// <summary>The invoice's salesperson, so the Own data scope works.</summary>
    public long? AssignedToId { get; private set; }

    public string Reason { get; private set; } = string.Empty;

    public string PlaceOfSupply { get; private set; } = string.Empty;

    public string SellerStateCode { get; private set; } = string.Empty;

    public decimal Taxable { get; private set; }

    public decimal Cgst { get; private set; }

    public decimal Sgst { get; private set; }

    public decimal Igst { get; private set; }

    public decimal RoundOff { get; private set; }

    public decimal GrandTotal { get; private set; }

    /// <summary>The part taken off its own invoice's balance; <see cref="GrandTotal"/> − this is customer credit.</summary>
    public decimal Applied { get; private set; }

    /// <summary>Task H.4: the credited quantities are free for a new invoice. Otherwise credited goods still count as billed.</summary>
    public bool BillAgain { get; init; }

    public CreditNoteStatus Status { get; private set; } = CreditNoteStatus.Issued;

    public string? CancelReason { get; private set; }

    /// <summary>A key the form picks (task F.45), so the same save sent again after a lost answer never makes a second one.</summary>
    public Guid? ClientKey { get; init; }

    /// <summary>Task F.45: seller and buyer as printed, kept from the day of the note. Blank = made before F.45: today's details are shown.</summary>
    public string? SellerBlock { get; private set; }

    public string? BuyerBlock { get; private set; }

    /// <summary>Blank with a <see cref="BuyerBlock"/> = the buyer had no GSTIN (B2C).</summary>
    public string? BuyerGstin { get; private set; }

    private CreditNote()
    {
    }

    public CreditNote(Invoice invoice, DateOnly noteDate, string reason, GstTotals totals, DocumentParties parties)
    {
        ArgumentNullException.ThrowIfNull(invoice);
        ArgumentNullException.ThrowIfNull(totals);
        ArgumentNullException.ThrowIfNull(parties);
        if (!invoice.IsLive)
        {
            throw new ArgumentException("A credit note is made only against a raised invoice.", nameof(invoice));
        }

        if (noteDate < invoice.InvoiceDate)
        {
            throw new ArgumentException("The credit note date cannot be before the invoice date.", nameof(noteDate));
        }

        if (totals.GrandTotal <= 0)
        {
            throw new ArgumentException("The amount comes to ₹0 after rounding. Credit back more.", nameof(totals));
        }

        BranchId = invoice.BranchId;
        InvoiceId = invoice.Id;
        CustomerId = invoice.CustomerId;
        AssignedToId = invoice.AssignedToId;
        PlaceOfSupply = invoice.PlaceOfSupply;
        SellerStateCode = invoice.SellerStateCode;
        NoteDate = noteDate;
        Reason = TextRules.Required(reason, ReasonMaxLength, nameof(reason));
        Taxable = totals.Taxable;
        Cgst = totals.Cgst;
        Sgst = totals.Sgst;
        Igst = totals.Igst;
        RoundOff = totals.RoundOff;
        GrandTotal = totals.GrandTotal;
        SellerBlock = parties.Seller;
        BuyerBlock = parties.Buyer;
        BuyerGstin = parties.BuyerGstin;
    }

    /// <summary>Takes the number and lowers the invoice by as much as fits its balance.</summary>
    public void Issue(string number, Invoice invoice)
    {
        ArgumentNullException.ThrowIfNull(invoice);
        Number = TextRules.Required(number, NumberMaxLength, nameof(number));
        Applied = Math.Min(GrandTotal, invoice.Balance);
        if (Applied > 0)
        {
            invoice.AddCredited(Applied);
        }
    }

    /// <summary>Issued → Cancelled; the service also takes back what was used of it on other invoices.</summary>
    public void Cancel(string reason, Invoice invoice)
    {
        ArgumentNullException.ThrowIfNull(invoice);
        if (Status != CreditNoteStatus.Issued)
        {
            throw new ArgumentException("This credit note is already cancelled.", nameof(reason));
        }

        CancelReason = TextRules.Required(reason, ReasonMaxLength, nameof(reason));
        if (Applied > 0)
        {
            invoice.AddCredited(-Applied);
        }

        Status = CreditNoteStatus.Cancelled;
    }
}

/// <summary>One invoice line credited back: its quantity, with GST worked out at the invoice line's rate.</summary>
public class CreditNoteLine : CompanyEntity
{
    public long CreditNoteId { get; private set; }

    public long InvoiceLineId { get; private set; }

    public int SortOrder { get; private set; }

    public decimal Quantity { get; private set; }

    public string? HsnCode { get; private set; }

    public decimal GstPercent { get; private set; }

    public decimal Taxable { get; private set; }

    public decimal Cgst { get; private set; }

    public decimal Sgst { get; private set; }

    public decimal Igst { get; private set; }

    private CreditNoteLine()
    {
    }

    public CreditNoteLine(long creditNoteId, long invoiceLineId, int sortOrder, decimal quantity, string? hsnCode, GstLineResult amounts)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(creditNoteId);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(invoiceLineId);
        ArgumentNullException.ThrowIfNull(amounts);
        if (quantity <= 0 || decimal.Round(quantity, 3) != quantity)
        {
            throw new ArgumentException("Enter a quantity above 0 with at most three decimals.", nameof(quantity));
        }

        CreditNoteId = creditNoteId;
        InvoiceLineId = invoiceLineId;
        SortOrder = sortOrder;
        Quantity = quantity;
        HsnCode = hsnCode;
        GstPercent = amounts.GstPercent;
        Taxable = amounts.Taxable;
        Cgst = amounts.Cgst;
        Sgst = amounts.Sgst;
        Igst = amounts.Igst;
    }
}

/// <summary>Ageing groups of the Outstanding screen (spec §10), counted in days past the invoice's due date.</summary>
public enum AgeBucket
{
    NotDue = 0,
    Days1To30 = 1,
    Days31To60 = 2,
    Days61To90 = 3,
    Over90 = 4,
}

public static class Ageing
{
    /// <summary>Not due on or before the due date; then 1–30, 31–60, 61–90 and over 90 days late.</summary>
    public static AgeBucket Of(DateOnly dueDate, DateOnly today) => (today.DayNumber - dueDate.DayNumber) switch
    {
        <= 0 => AgeBucket.NotDue,
        <= 30 => AgeBucket.Days1To30,
        <= 60 => AgeBucket.Days31To60,
        <= 90 => AgeBucket.Days61To90,
        _ => AgeBucket.Over90,
    };
}
