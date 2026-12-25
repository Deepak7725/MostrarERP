using FluentValidation;
using Mostrar.Application.Exporting;
using Mostrar.Application.Paging;
using Mostrar.Domain.Sales;

namespace Mostrar.Application.Sales;

// Collections (task 4.2, spec §10). Decided 28 Nov 2026 with the owner (all the recommended answers): a payment is received on
// the invoice or the customer page and split over the customer's open invoices (oldest first, changeable); money not set
// against an invoice is customer credit, used with "Use credit" on an invoice (never by itself); advances kept as credit when
// an order was cancelled count as credit too; credit notes credit back invoice lines by quantity; ageing counts days past the
// due date; one WhatsApp reminder per customer.

/// <summary>One part of a payment: how much of it goes to which invoice.</summary>
public sealed record PaymentAllocationRequest(long InvoiceId, decimal Amount);

/// <summary>A payment from a customer. <see cref="Allocations"/> may be empty or add up to less than the amount: the rest is customer credit.</summary>
public sealed record ReceivePaymentRequest(
    long CustomerId,
    DateOnly ReceiptDate,
    long PaymentModeId,
    string? Reference,
    long? BankAccountId,
    decimal Amount,
    IReadOnlyList<PaymentAllocationRequest> Allocations,
    Guid? ClientKey = null);

/// <summary>Uses customer credit on an invoice, up to its balance and the credit there is.</summary>
public sealed record UseCreditRequest(decimal Amount, int? Version);

/// <summary>An open invoice of the customer (raised, balance above 0), oldest due first.</summary>
/// <param name="CanOpen">The person may open the invoice itself; false for the old salesperson's invoice of a customer handed over (task J.2).</param>
public sealed record OpenInvoiceDto(long Id, string Number, DateOnly InvoiceDate, DateOnly DueDate, decimal GrandTotal, decimal Balance, int DaysOverdue, bool CanOpen);

/// <summary>What a customer owes and has as credit, with the open invoices (for "Receive payment" and the customer page).</summary>
public sealed record CustomerAccountDto(long CustomerId, string CustomerName, decimal Owed, decimal Overdue, decimal Credit, IReadOnlyList<OpenInvoiceDto> OpenInvoices);

/// <summary>One customer on the Outstanding screen: what is owed per ageing group (days past the due date). A customer with free credit and nothing owed has no <see cref="OldestDue"/>.</summary>
public sealed record OutstandingRowDto(
    long CustomerId,
    string CustomerName,
    string? Salesperson,
    int Invoices,
    DateOnly? OldestDue,
    decimal NotDue,
    decimal Days1To30,
    decimal Days31To60,
    decimal Days61To90,
    decimal Over90,
    decimal Total,
    decimal Credit);

public sealed record OutstandingTotalsDto(decimal NotDue, decimal Days1To30, decimal Days31To60, decimal Days61To90, decimal Over90, decimal Total, decimal Credit);

/// <summary>A page of the Outstanding screen, with the sums of every matching customer (not only this page).</summary>
public sealed record OutstandingPageDto(IReadOnlyList<OutstandingRowDto> Items, int Total, int Page, int PageSize, OutstandingTotalsDto Totals);

/// <summary><see cref="OverdueOnly"/>: only customers with money past the due date.</summary>
public sealed record OutstandingFilter(long? SalespersonId, bool OverdueOnly);

/// <summary>The filled-in Payment reminder text and the customer's mobile; the screen opens WhatsApp with it.</summary>
public sealed record PaymentReminderDto(string? Mobile, string Text);

public static class OutstandingExport
{
    public static IReadOnlyList<ExportColumn<OutstandingRowDto>> Columns { get; } =
    [
        new("customerName", "Customer", r => r.CustomerName),
        new("salesperson", "Salesperson", r => r.Salesperson),
        new("invoices", "Invoices", r => r.Invoices),
        new("oldestDue", "Oldest due", r => r.OldestDue, ExportFormat.Date),
        new("notDue", "Not due", r => r.NotDue, ExportFormat.Money),
        new("days1To30", "1-30 days", r => r.Days1To30, ExportFormat.Money),
        new("days31To60", "31-60 days", r => r.Days31To60, ExportFormat.Money),
        new("days61To90", "61-90 days", r => r.Days61To90, ExportFormat.Money),
        new("over90", "Over 90 days", r => r.Over90, ExportFormat.Money),
        new("total", "Total owed", r => r.Total, ExportFormat.Money),
        new("credit", "Credit", r => r.Credit, ExportFormat.Money),
    ];
}

public interface IOutstandingService
{
    Task<OutstandingPageDto> ListAsync(PageRequest request, OutstandingFilter filter, CancellationToken cancellationToken);

    Task<ExportFile> ExportAsync(PageRequest request, OutstandingFilter filter, string? columns, CancellationToken cancellationToken);

    Task<CustomerAccountDto> AccountAsync(long customerId, CancellationToken cancellationToken);

    /// <summary>Fills the Payment reminder template for the customer and notes it in the customer's Activity.</summary>
    Task<PaymentReminderDto> ReminderAsync(long customerId, CancellationToken cancellationToken);
}

/// <summary>One credit note in the list.</summary>
public sealed record CreditNoteListItemDto(
    long Id,
    string Number,
    DateOnly NoteDate,
    long InvoiceId,
    string InvoiceNumber,
    string CustomerName,
    string Reason,
    decimal GrandTotal,
    string Status);

/// <summary><see cref="Status"/>: "Issued", "Cancelled" or blank/"all".</summary>
public sealed record CreditNoteListFilter(string? Status, long? CustomerId, long? InvoiceId, DateOnly? From, DateOnly? To);

public sealed record CreditNoteLineDto(long InvoiceLineId, string Description, string? HsnCode, string? Unit, decimal Quantity, decimal Rate, decimal DiscountPercent,
    decimal GstPercent, decimal Taxable, decimal Gst, decimal Amount);

/// <param name="Applied">Taken off the invoice's balance; the rest of the total became customer credit.</param>
/// <param name="BillAgain">Task H.4: its quantities are free for a new invoice; it cannot be cancelled once they were billed again.</param>
/// <param name="CreditLeft">Of that customer credit, what is not used or paid back yet.</param>
public sealed record CreditNoteDto(
    long Id,
    string Number,
    DateOnly NoteDate,
    long InvoiceId,
    string InvoiceNumber,
    long CustomerId,
    string CustomerName,
    string Reason,
    string Status,
    string? CancelReason,
    IReadOnlyList<CreditNoteLineDto> Lines,
    InvoiceTotalsDto Totals,
    decimal Applied,
    bool CanCancel,
    int Version,
    bool BillAgain = false,
    decimal CreditLeft = 0m,
    decimal PaidBack = 0m);

public sealed record CreditNoteLineRequest(long InvoiceLineId, decimal Quantity);

/// <summary>Lines with quantity 0 are left out. <see cref="BillAgain"/>: "Bill these goods again" (task H.4), frees the credited quantities for a new invoice.</summary>
public sealed record CreateCreditNoteRequest(long InvoiceId, DateOnly NoteDate, string? Reason, IReadOnlyList<CreditNoteLineRequest> Lines, Guid? ClientKey = null, bool BillAgain = false);

public sealed record CancelCreditNoteRequest(string? Reason, int? Version);

/// <summary>A line of the invoice with what can still be credited back (for the credit note box).</summary>
public sealed record CreditableLineDto(long InvoiceLineId, string Description, string? Unit, decimal Billed, decimal Left, decimal Rate, decimal DiscountPercent, decimal GstPercent);

public sealed record CreditNoteFile(byte[] Content, string FileName)
{
    public const string ContentType = "application/pdf";
}

public static class CreditNoteExport
{
    public static IReadOnlyList<ExportColumn<CreditNoteListItemDto>> Columns { get; } =
    [
        new("number", "Credit note no.", c => c.Number),
        new("noteDate", "Date", c => c.NoteDate, ExportFormat.Date),
        new("customerName", "Customer", c => c.CustomerName),
        new("invoiceNumber", "Invoice", c => c.InvoiceNumber),
        new("reason", "Reason", c => c.Reason),
        new("grandTotal", "Total", c => c.GrandTotal, ExportFormat.Money),
        new("status", "Status", c => c.Status),
    ];
}

public interface ICreditNoteService
{
    Task<PagedResult<CreditNoteListItemDto>> ListAsync(PageRequest request, CreditNoteListFilter filter, CancellationToken cancellationToken);

    Task<ExportFile> ExportAsync(PageRequest request, CreditNoteListFilter filter, string? columns, CancellationToken cancellationToken);

    Task<CreditNoteDto> GetAsync(long id, CancellationToken cancellationToken);

    /// <summary>The invoice's lines with the quantity not yet credited back.</summary>
    Task<IReadOnlyList<CreditableLineDto>> CreditableAsync(long invoiceId, CancellationToken cancellationToken);

    /// <summary>Issues a credit note at once (number given); it lowers the invoice's balance, any rest is customer credit.</summary>
    Task<CreditNoteDto> CreateAsync(CreateCreditNoteRequest request, CancellationToken cancellationToken);

    /// <summary>Cancels with a reason: the invoice's balance goes back up and any of its credit used on other invoices is taken back.</summary>
    Task<CreditNoteDto> CancelAsync(long id, CancelCreditNoteRequest request, CancellationToken cancellationToken);

    Task<CreditNoteFile> PdfAsync(long id, CancellationToken cancellationToken);
}

public sealed class ReceivePaymentRequestValidator : AbstractValidator<ReceivePaymentRequest>
{
    public ReceivePaymentRequestValidator()
    {
        RuleFor(x => x.CustomerId).GreaterThan(0).WithMessage("Choose the customer.");
        RuleFor(x => x.ReceiptDate).NotEqual(default(DateOnly)).WithMessage("Enter the date.");
        RuleFor(x => x.PaymentModeId).GreaterThan(0).WithMessage("Choose how it was paid.");
        RuleFor(x => x.Reference).MaximumLength(Receipt.ReferenceMaxLength).WithMessage($"Keep it under {Receipt.ReferenceMaxLength} characters.");
        RuleFor(x => x.Amount).GreaterThan(0).WithMessage("Enter the amount.")
            .PrecisionScale(18, 2, false).WithMessage("Use at most 2 decimal places.");
        RuleFor(x => x.Allocations).NotNull().Must(a => a is null || a.Count <= 200).WithMessage("Split it over at most 200 invoices.");
        RuleForEach(x => x.Allocations).ChildRules(a =>
            a.RuleFor(x => x.Amount).GreaterThanOrEqualTo(0m).WithMessage("Enter 0 or more.")
                .PrecisionScale(18, 2, false).WithMessage("Use at most 2 decimal places."));
    }
}

public sealed class UseCreditRequestValidator : AbstractValidator<UseCreditRequest>
{
    public UseCreditRequestValidator()
    {
        RuleFor(x => x.Amount).GreaterThan(0).WithMessage("Enter the amount.")
            .PrecisionScale(18, 2, false).WithMessage("Use at most 2 decimal places.");
        RuleFor(x => x.Version).NotNull().WithMessage("The version of the record you edited is missing. Reload and try again.");
    }
}

public sealed class CreateCreditNoteRequestValidator : AbstractValidator<CreateCreditNoteRequest>
{
    public CreateCreditNoteRequestValidator()
    {
        RuleFor(x => x.InvoiceId).GreaterThan(0).WithMessage("Choose the invoice.");
        RuleFor(x => x.NoteDate).NotEqual(default(DateOnly)).WithMessage("Enter the date.");
        RuleFor(x => x.Reason).NotEmpty().WithMessage("Say why the amount is credited back.")
            .MaximumLength(CreditNote.ReasonMaxLength).WithMessage($"Keep it under {CreditNote.ReasonMaxLength} characters.");
        RuleFor(x => x.Lines).NotNull().Must(l => l is null || l.Count <= Invoice.MaxLines).WithMessage($"At most {Invoice.MaxLines} lines.");
        RuleForEach(x => x.Lines).ChildRules(line =>
            line.RuleFor(l => l.Quantity).GreaterThanOrEqualTo(0m).WithMessage("Enter 0 or more.")
                .Must(q => decimal.Round(q, 3) == q).WithMessage("Use at most three decimals."));
    }
}

public sealed class CancelCreditNoteRequestValidator : AbstractValidator<CancelCreditNoteRequest>
{
    public CancelCreditNoteRequestValidator()
    {
        RuleFor(x => x.Reason).NotEmpty().WithMessage("Say why the credit note is cancelled.")
            .MaximumLength(CreditNote.ReasonMaxLength).WithMessage($"Keep it under {CreditNote.ReasonMaxLength} characters.");
        RuleFor(x => x.Version).NotNull().WithMessage("The version of the record you edited is missing. Reload and try again.");
    }
}
