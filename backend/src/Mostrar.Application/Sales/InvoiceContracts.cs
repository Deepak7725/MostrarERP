using FluentValidation;
using Mostrar.Application.Exporting;
using Mostrar.Application.Paging;
using Mostrar.Domain.Sales;

namespace Mostrar.Application.Sales;

// Invoices (task 4.1, spec §10). Decided 28 Nov 2026 with the owner: see Domain/Sales/Invoice. Status values travel as their
// keys ("Draft", "Raised", "PartPaid"…), the same keys Settings → Workflow renames.

/// <summary>One row of the Invoices list. <see cref="Number"/> is blank on a Draft.</summary>
public sealed record InvoiceListItemDto(
    long Id,
    string? Number,
    DateOnly InvoiceDate,
    DateOnly DueDate,
    string CustomerName,
    string OrderNumber,
    decimal GrandTotal,
    decimal Balance,
    string Status);

/// <summary><see cref="Status"/>: a status key, or blank/"all".</summary>
public sealed record InvoiceListFilter(string? Status, long? CustomerId, long? OrderId, DateOnly? From, DateOnly? To);

public static class InvoiceExport
{
    public static IReadOnlyList<ExportColumn<InvoiceListItemDto>> Columns(Func<string, string> statusName) =>
    [
        new("number", "Invoice no.", i => i.Number ?? "Draft"),
        new("invoiceDate", "Date", i => i.InvoiceDate, ExportFormat.Date),
        new("customerName", "Customer", i => i.CustomerName),
        new("orderNumber", "Order", i => i.OrderNumber),
        new("grandTotal", "Total", i => i.GrandTotal, ExportFormat.Money),
        new("balance", "Balance", i => i.Balance, ExportFormat.Money),
        new("dueDate", "Due date", i => i.DueDate, ExportFormat.Date),
        new("status", "Status", i => statusName(i.Status)),
    ];
}

/// <summary>
/// One order line on the invoice. On a Draft every order line still open is listed (<see cref="Quantity"/> 0 = not billed now);
/// once raised only the billed lines. <see cref="LeftToBill"/> = ordered − billed on other raised invoices.
/// <see cref="HsnFromOrder"/> false = the HSN can be typed on the Draft. <see cref="Sent"/> (Draft only, task H.2): how many went out on
/// dispatched challans, for information; null = not known (a charge, typed job cards, or cards made before the link was kept).
/// </summary>
public sealed record InvoiceLineDto(
    long SalesOrderLineId,
    bool IsCharge,
    string Description,
    string? Details,
    string? Unit,
    string? HsnCode,
    bool HsnFromOrder,
    decimal Ordered,
    decimal LeftToBill,
    decimal Quantity,
    decimal Rate,
    decimal DiscountPercent,
    decimal GstPercent,
    decimal Taxable,
    decimal Gst,
    decimal Amount,
    decimal? Sent);

public sealed record InvoiceTotalsDto(
    bool IsInterState,
    decimal Taxable,
    decimal Cgst,
    decimal Sgst,
    decimal Igst,
    decimal RoundOff,
    decimal GrandTotal,
    string AmountInWords);

/// <summary>
/// The order's advance taken off the invoice. <see cref="IsCredit"/>: customer credit that was set on the order (task H.3);
/// <see cref="ReceiptNumber"/> and <see cref="ReceiptDate"/> are then its source's, a receipt or (with <see cref="CreditNoteId"/>) a credit note.
/// </summary>
public sealed record InvoiceAdvanceDto(long? ReceiptId, string ReceiptNumber, DateOnly ReceiptDate, decimal Amount, bool IsCredit = false, long? CreditNoteId = null);

/// <summary>
/// Task 4.2: money set against the invoice after Raise. <see cref="Kind"/>: "Payment" (a receipt), "Credit" (customer credit used)
/// or "CreditNote". <see cref="SourceId"/> is the receipt or the credit note.
/// </summary>
public sealed record InvoiceMoneyDto(string Kind, long SourceId, string Number, DateOnly Date, decimal Amount);

/// <summary>An issued credit note of the invoice, with its whole amount (the <see cref="InvoiceMoneyDto"/> row has only what it took off this invoice).</summary>
public sealed record InvoiceCreditNoteDto(long Id, string Number, DateOnly Date, decimal Amount, bool BillAgain);

/// <param name="CanCreditNote">False too when everything on the invoice is credited back.</param>
/// <param name="CreditNotes">Empty without the right to see credit notes.</param>
/// <param name="AdvanceAvailable">On a Draft: advance received on the order and not yet used by another invoice (taken off at Raise).</param>
/// <param name="CreditAvailable">The customer's credit that "Use credit" can set against this invoice (0 when nothing is owed on it).</param>
public sealed record InvoiceDto(
    long Id,
    string? Number,
    DateOnly InvoiceDate,
    DateOnly DueDate,
    long CustomerId,
    string CustomerName,
    string? CustomerGstin,
    long OrderId,
    string OrderNumber,
    string? ShipTo,
    string PlaceOfSupply,
    string SellerStateCode,
    string Status,
    string? CancelReason,
    IReadOnlyList<InvoiceLineDto> Lines,
    InvoiceTotalsDto Totals,
    IReadOnlyList<InvoiceAdvanceDto> Advances,
    decimal AdvanceAvailable,
    decimal AdvanceAdjusted,
    decimal AmountPaid,
    decimal Credited,
    IReadOnlyList<InvoiceMoneyDto> Payments,
    decimal Balance,
    decimal CreditAvailable,
    bool CanEdit,
    bool CanRaise,
    bool CanCancel,
    bool CanDelete,
    bool CanReceivePayment,
    bool CanUseCredit,
    bool CanCreditNote,
    int Version,
    IReadOnlyList<InvoiceCreditNoteDto> CreditNotes);

public sealed record CreateInvoiceRequest(long OrderId);

public sealed record SaveInvoiceLineRequest(long SalesOrderLineId, decimal Quantity, string? HsnCode);

/// <summary>Saves a Draft. Lines with quantity 0 are left off the invoice.</summary>
public sealed record SaveInvoiceRequest(DateOnly InvoiceDate, string? PlaceOfSupply, IReadOnlyList<SaveInvoiceLineRequest> Lines, int? Version);

public sealed record InvoiceActionRequest(int? Version);

public sealed record CancelInvoiceRequest(string? Reason, int? Version);

/// <summary>Which copy the print is marked as (GST rule 48: original for the buyer, duplicate for the transporter, triplicate for us).</summary>
public enum InvoiceCopy
{
    Original = 1,
    Duplicate = 2,
    Triplicate = 3,
}

public sealed record InvoiceFile(byte[] Content, string FileName)
{
    public const string ContentType = "application/pdf";
}

public interface IInvoiceService
{
    Task<PagedResult<InvoiceListItemDto>> ListAsync(PageRequest request, InvoiceListFilter filter, CancellationToken cancellationToken);

    Task<ExportFile> ExportAsync(PageRequest request, InvoiceListFilter filter, string? columns, CancellationToken cancellationToken);

    Task<InvoiceDto> GetAsync(long id, CancellationToken cancellationToken);

    /// <summary>The invoice statuses with the names Settings → Workflow gives them.</summary>
    Task<IReadOnlyList<Crm.StatusOptionDto>> StatusesAsync(CancellationToken cancellationToken);

    /// <summary>A Draft from an order (not Cancelled or On hold), with every line's quantity left to bill.</summary>
    Task<InvoiceDto> CreateAsync(CreateInvoiceRequest request, CancellationToken cancellationToken);

    Task<InvoiceDto> UpdateAsync(long id, SaveInvoiceRequest request, CancellationToken cancellationToken);

    /// <summary>Draft → Raised: takes the number, checks what is left to bill and HSN codes, adjusts the order's free advance.</summary>
    Task<InvoiceDto> RaiseAsync(long id, InvoiceActionRequest request, CancellationToken cancellationToken);

    /// <summary>Cancels a raised invoice with a reason, when no payment is recorded against it; the advance goes back to the order.</summary>
    Task<InvoiceDto> CancelAsync(long id, CancelInvoiceRequest request, CancellationToken cancellationToken);

    /// <summary>Task 4.2: sets the customer's credit against the invoice, oldest credit first.</summary>
    Task<InvoiceDto> UseCreditAsync(long id, UseCreditRequest request, CancellationToken cancellationToken);

    /// <summary>Only a Draft (soft delete).</summary>
    Task DeleteAsync(long id, CancellationToken cancellationToken);

    Task<InvoiceFile> PdfAsync(long id, InvoiceCopy copy, CancellationToken cancellationToken);
}

public sealed class SaveInvoiceRequestValidator : AbstractValidator<SaveInvoiceRequest>
{
    public SaveInvoiceRequestValidator()
    {
        RuleFor(x => x.InvoiceDate).NotEqual(default(DateOnly)).WithMessage("Enter the invoice date.");
        RuleFor(x => x.PlaceOfSupply).NotEmpty().WithMessage("Choose the place of supply.");
        RuleFor(x => x.Version).NotNull().WithMessage("The version of the record you edited is missing. Reload and try again.");
        RuleFor(x => x.Lines).NotNull().Must(l => l is null || l.Count <= Invoice.MaxLines).WithMessage($"An invoice has at most {Invoice.MaxLines} lines.");
        RuleForEach(x => x.Lines).ChildRules(line =>
        {
            line.RuleFor(l => l.Quantity).GreaterThanOrEqualTo(0m).WithMessage("Enter 0 or more.")
                .Must(q => decimal.Round(q, 3) == q).WithMessage("Use at most three decimals.");
            line.RuleFor(l => l.HsnCode).MaximumLength(InvoiceLine.HsnMaxLength).WithMessage($"Keep it under {InvoiceLine.HsnMaxLength} characters.");
        });
    }
}

public sealed class CancelInvoiceRequestValidator : AbstractValidator<CancelInvoiceRequest>
{
    public CancelInvoiceRequestValidator()
    {
        RuleFor(x => x.Reason).NotEmpty().WithMessage("Say why the invoice is cancelled.")
            .MaximumLength(Invoice.ReasonMaxLength).WithMessage($"Keep it under {Invoice.ReasonMaxLength} characters.");
        RuleFor(x => x.Version).NotNull().WithMessage("The version of the record you edited is missing. Reload and try again.");
    }
}
