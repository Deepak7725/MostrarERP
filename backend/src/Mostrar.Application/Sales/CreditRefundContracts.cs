using FluentValidation;
using Mostrar.Domain.Sales;

namespace Mostrar.Application.Sales;

// Customer credit paid back (task H.3). Uses the Receipts row of Roles & permissions: View, Create, and Delete to cancel a wrong entry.

/// <summary>One pay-back. <see cref="Sources"/>: the receipts and credit notes the money came from; <see cref="Status"/>: "Paid" or "Cancelled".</summary>
public sealed record CreditRefundDto(
    long Id,
    long CustomerId,
    DateOnly RefundDate,
    string Mode,
    string? Reference,
    string? BankAccount,
    decimal Amount,
    string Sources,
    string Status,
    string? CancelReason,
    string? PaidBy,
    bool CanCancel,
    int Version);

public sealed record CreateCreditRefundRequest(long CustomerId, DateOnly RefundDate, long PaymentModeId, string? Reference, long? BankAccountId, decimal Amount, Guid? ClientKey = null);

public sealed record CancelCreditRefundRequest(string? Reason, int? Version);

public interface ICreditRefundService
{
    /// <summary>A customer's pay-backs, newest first, cancelled ones too.</summary>
    Task<IReadOnlyList<CreditRefundDto>> ListAsync(long customerId, CancellationToken cancellationToken);

    /// <summary>Records money paid back, up to the customer's free credit, taken from its oldest receipts and credit notes first.</summary>
    Task<CreditRefundDto> CreateAsync(CreateCreditRefundRequest request, CancellationToken cancellationToken);

    /// <summary>A wrong entry: the money is free credit again.</summary>
    Task<CreditRefundDto> CancelAsync(long id, CancelCreditRefundRequest request, CancellationToken cancellationToken);
}

public sealed class CreateCreditRefundRequestValidator : AbstractValidator<CreateCreditRefundRequest>
{
    public CreateCreditRefundRequestValidator()
    {
        RuleFor(x => x.CustomerId).GreaterThan(0).WithMessage("Choose the customer.");
        RuleFor(x => x.RefundDate).NotEqual(default(DateOnly)).WithMessage("Enter the date.");
        RuleFor(x => x.PaymentModeId).GreaterThan(0).WithMessage("Choose how it was paid back.");
        RuleFor(x => x.Reference).MaximumLength(Receipt.ReferenceMaxLength).WithMessage($"Keep it under {Receipt.ReferenceMaxLength} characters.");
        RuleFor(x => x.Amount).GreaterThan(0).WithMessage("Enter the amount.").PrecisionScale(18, 2, false).WithMessage("Use at most 2 decimal places.");
    }
}

public sealed class CancelCreditRefundRequestValidator : AbstractValidator<CancelCreditRefundRequest>
{
    public CancelCreditRefundRequestValidator()
    {
        RuleFor(x => x.Reason).NotEmpty().WithMessage("Say why the entry is cancelled.")
            .MaximumLength(Receipt.ReasonMaxLength).WithMessage($"Keep it under {Receipt.ReasonMaxLength} characters.");
        RuleFor(x => x.Version).NotNull().WithMessage("The version of the record you edited is missing. Reload and try again.");
    }
}
