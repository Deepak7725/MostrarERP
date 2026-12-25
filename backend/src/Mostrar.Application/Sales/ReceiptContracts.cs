using FluentValidation;
using Mostrar.Application.Crm;
using Mostrar.Application.Exporting;
using Mostrar.Application.Paging;
using Mostrar.Domain.Sales;

namespace Mostrar.Application.Sales;

// Receipts (task 2.1, spec §10): advance receipts against an order. Decided 28 Nov 2026 with the owner: see Domain/Sales/Receipt.

/// <summary>
/// One receipt, as the list, the order's Receipts tab and the customer's Receipts tab show it. An advance has an order; a
/// payment (task 4.2) has none. <see cref="Invoices"/>: the invoice numbers it is set against; <see cref="Credit"/>: its money
/// left as customer credit. <see cref="CreditOnOrders"/>: orders its credit was set on (task H.3); <see cref="PaidBack"/>: its credit
/// paid back to the customer. Money of an order cancelled with Refund is no credit: <see cref="CanMarkRefunded"/> settles that.
/// </summary>
public sealed record ReceiptDto(
    long Id,
    string Number,
    DateOnly ReceiptDate,
    long? OrderId,
    string? OrderNumber,
    long CustomerId,
    string CustomerName,
    string Mode,
    string? Reference,
    string? BankAccount,
    decimal Amount,
    string Status,
    string? CancelReason,
    string? OrderCancelOutcome,
    string? ReceivedBy,
    string? Invoices,
    decimal Credit,
    bool CanCancel,
    int Version,
    DateOnly? RefundedOn,
    string? RefundMode,
    string? RefundReference,
    bool CanMarkRefunded,
    string? CreditOnOrders = null,
    decimal PaidBack = 0m);

/// <summary>Filters of the Receipts list. <see cref="Status"/>: "Received", "Cancelled" or blank/"all".</summary>
public sealed record ReceiptListFilter(long? OrderId, long? CustomerId, long? ModeId, DateOnly? From, DateOnly? To, string? Status);

public sealed record BankAccountOptionDto(long Id, string Name);

/// <summary><see cref="CashModeIds"/>: the payment modes that need no bank account.</summary>
public sealed record ReceiptOptionsDto(IReadOnlyList<OptionDto> Modes, IReadOnlyList<long> CashModeIds, IReadOnlyList<BankAccountOptionDto> BankAccounts);

public sealed record CreateReceiptRequest(long OrderId, DateOnly ReceiptDate, long PaymentModeId, string? Reference, long? BankAccountId, decimal Amount, Guid? ClientKey = null);

public sealed record CancelReceiptRequest(string? Reason, int? Version);

/// <summary>The money of a cancelled order (outcome Refund) was paid back: when, how and the UTR/cheque number.</summary>
public sealed record MarkRefundedRequest(DateOnly RefundedOn, long PaymentModeId, string? Reference, int? Version);

public sealed record ReceiptFile(byte[] Content, string FileName)
{
    public const string ContentType = "application/pdf";
}

public static class ReceiptExport
{
    public static IReadOnlyList<ExportColumn<ReceiptDto>> Columns { get; } =
    [
        new("number", "Receipt no.", r => r.Number),
        new("receiptDate", "Date", r => r.ReceiptDate, ExportFormat.Date),
        new("customerName", "Customer", r => r.CustomerName),
        new("orderNumber", "Order", r => r.OrderNumber),
        new("invoices", "Invoices", r => r.Invoices),
        new("mode", "Mode", r => r.Mode),
        new("reference", "Reference", r => r.Reference),
        new("bankAccount", "Bank account", r => r.BankAccount),
        new("amount", "Amount", r => r.Amount, ExportFormat.Money),
        new("credit", "Credit left", r => r.Credit, ExportFormat.Money),
        new("status", "Status", r => r.Status),
    ];
}

public interface IReceiptService
{
    Task<PagedResult<ReceiptDto>> ListAsync(PageRequest request, ReceiptListFilter filter, CancellationToken cancellationToken);

    Task<ExportFile> ExportAsync(PageRequest request, ReceiptListFilter filter, string? columns, CancellationToken cancellationToken);

    Task<ReceiptOptionsDto> OptionsAsync(CancellationToken cancellationToken);

    Task<ReceiptDto> GetAsync(long id, CancellationToken cancellationToken);

    /// <summary>
    /// Records an advance against an open order: the total received cannot go above the order total, and a bank account is
    /// needed unless the mode is Cash.
    /// </summary>
    Task<ReceiptDto> CreateAsync(CreateReceiptRequest request, CancellationToken cancellationToken);

    /// <summary>
    /// Task 4.2: a payment from a customer, split over their open invoices (never above an invoice's balance); the rest is
    /// customer credit. Same mode and bank rules as an advance.
    /// </summary>
    Task<ReceiptDto> ReceivePaymentAsync(ReceivePaymentRequest request, CancellationToken cancellationToken);

    /// <summary>
    /// Cancels a wrong receipt (reason needed); it stays in the list and no longer counts as received. Whatever it paid on
    /// invoices is taken back, so they go back to Raised or Part paid.
    /// </summary>
    Task<ReceiptDto> CancelAsync(long id, CancelReceiptRequest request, CancellationToken cancellationToken);

    /// <summary>Records the refund of a receipt whose order was cancelled with Refund; it then shows "Refunded".</summary>
    Task<ReceiptDto> MarkRefundedAsync(long id, MarkRefundedRequest request, CancellationToken cancellationToken);

    /// <summary>The A5 receipt PDF.</summary>
    Task<ReceiptFile> PdfAsync(long id, CancellationToken cancellationToken);
}

public sealed class CreateReceiptRequestValidator : AbstractValidator<CreateReceiptRequest>
{
    public CreateReceiptRequestValidator()
    {
        RuleFor(x => x.OrderId).GreaterThan(0).WithMessage("Choose the order.");
        RuleFor(x => x.ReceiptDate).NotEqual(default(DateOnly)).WithMessage("Enter the date.");
        RuleFor(x => x.PaymentModeId).GreaterThan(0).WithMessage("Choose how it was paid.");
        RuleFor(x => x.Reference).MaximumLength(Receipt.ReferenceMaxLength).WithMessage($"Keep it under {Receipt.ReferenceMaxLength} characters.");
        RuleFor(x => x.Amount).GreaterThan(0).WithMessage("Enter the amount.")
            .PrecisionScale(18, 2, false).WithMessage("Use at most 2 decimal places.");
    }
}

public sealed class CancelReceiptRequestValidator : AbstractValidator<CancelReceiptRequest>
{
    public CancelReceiptRequestValidator()
    {
        RuleFor(x => x.Reason).NotEmpty().WithMessage("Say why the receipt is cancelled.")
            .MaximumLength(Receipt.ReasonMaxLength).WithMessage($"Keep it under {Receipt.ReasonMaxLength} characters.");
        RuleFor(x => x.Version).NotNull().WithMessage("The version of the record you edited is missing. Reload and try again.");
    }
}

public sealed class MarkRefundedRequestValidator : AbstractValidator<MarkRefundedRequest>
{
    public MarkRefundedRequestValidator()
    {
        RuleFor(x => x.RefundedOn).NotEqual(default(DateOnly)).WithMessage("Enter the date.");
        RuleFor(x => x.PaymentModeId).GreaterThan(0).WithMessage("Choose how it was paid back.");
        RuleFor(x => x.Reference).MaximumLength(Receipt.ReferenceMaxLength).WithMessage($"Keep it under {Receipt.ReferenceMaxLength} characters.");
        RuleFor(x => x.Version).NotNull().WithMessage("The version of the record you edited is missing. Reload and try again.");
    }
}
