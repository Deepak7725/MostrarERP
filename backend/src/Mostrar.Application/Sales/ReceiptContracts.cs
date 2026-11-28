using FluentValidation;
using Mostrar.Application.Crm;
using Mostrar.Application.Exporting;
using Mostrar.Application.Paging;
using Mostrar.Domain.Sales;

namespace Mostrar.Application.Sales;

// Receipts (task 2.1, spec §10): advance receipts against an order. Decided 28 Nov 2026 with the owner: see Domain/Sales/Receipt.

/// <summary>One receipt, as the list, the order's Receipts tab and the customer's Receipts tab show it.</summary>
public sealed record ReceiptDto(
    long Id,
    string Number,
    DateOnly ReceiptDate,
    long OrderId,
    string OrderNumber,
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
    bool CanCancel,
    int Version);

/// <summary>Filters of the Receipts list. <see cref="Status"/>: "Received", "Cancelled" or blank/"all".</summary>
public sealed record ReceiptListFilter(long? OrderId, long? CustomerId, long? ModeId, DateOnly? From, DateOnly? To, string? Status);

public sealed record BankAccountOptionDto(long Id, string Name);

/// <summary><see cref="CashModeIds"/>: the payment modes that need no bank account.</summary>
public sealed record ReceiptOptionsDto(IReadOnlyList<OptionDto> Modes, IReadOnlyList<long> CashModeIds, IReadOnlyList<BankAccountOptionDto> BankAccounts);

public sealed record CreateReceiptRequest(long OrderId, DateOnly ReceiptDate, long PaymentModeId, string? Reference, long? BankAccountId, decimal Amount);

public sealed record CancelReceiptRequest(string? Reason, int? Version);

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
        new("mode", "Mode", r => r.Mode),
        new("reference", "Reference", r => r.Reference),
        new("bankAccount", "Bank account", r => r.BankAccount),
        new("amount", "Amount", r => r.Amount, ExportFormat.Money),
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

    /// <summary>Cancels a wrong receipt (reason needed); it stays in the list and no longer counts as received.</summary>
    Task<ReceiptDto> CancelAsync(long id, CancelReceiptRequest request, CancellationToken cancellationToken);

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
