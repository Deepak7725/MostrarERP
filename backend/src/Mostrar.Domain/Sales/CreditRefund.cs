using Mostrar.Domain.Common;

namespace Mostrar.Domain.Sales;

public enum CreditRefundStatus
{
    Paid = 1,
    Cancelled = 2,
}

/// <summary>
/// Customer credit paid back to the customer (task H.3): that money can never be used again. A mistaken entry is cancelled with a
/// reason, never edited. Money of an order cancelled with Refund is not customer credit; it is settled on its receipt
/// (<see cref="Receipt.MarkRefunded"/>), so no rupee can go both ways.
/// </summary>
public class CreditRefund : BranchEntity, IAssignable
{
    public long CustomerId { get; private set; }

    /// <summary>The customer's salesperson, so the Own data scope works.</summary>
    public long? AssignedToId { get; private set; }

    public DateOnly RefundDate { get; private set; }

    public long PaymentModeId { get; private set; }

    /// <summary>UTR or cheque number.</summary>
    public string? Reference { get; private set; }

    public long? BankAccountId { get; private set; }

    public decimal Amount { get; private set; }

    public CreditRefundStatus Status { get; private set; } = CreditRefundStatus.Paid;

    public string? CancelReason { get; private set; }

    /// <summary>A key the form picks (task F.45), so the same save sent again after a lost answer never makes a second one.</summary>
    public Guid? ClientKey { get; init; }

    private CreditRefund()
    {
    }

    public CreditRefund(long? branchId, long customerId, long? assignedToId, DateOnly refundDate, long paymentModeId, string? reference, long? bankAccountId, decimal amount)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(customerId);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(paymentModeId);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(amount);
        if (decimal.Round(amount, 2) != amount)
        {
            throw new ArgumentException("The amount can have at most 2 decimal places.", nameof(amount));
        }

        BranchId = branchId;
        CustomerId = customerId;
        AssignedToId = assignedToId;
        RefundDate = refundDate;
        PaymentModeId = paymentModeId;
        Reference = TextRules.Optional(reference, Receipt.ReferenceMaxLength);
        BankAccountId = bankAccountId;
        Amount = amount;
    }

    public void Cancel(string reason)
    {
        if (Status != CreditRefundStatus.Paid)
        {
            throw new ArgumentException("This entry is already cancelled.", nameof(reason));
        }

        CancelReason = TextRules.Required(reason, Receipt.ReasonMaxLength, nameof(reason));
        Status = CreditRefundStatus.Cancelled;
    }
}

/// <summary>Which receipt or credit note a paid-back rupee came from; exactly one of the two is set. Counts while its refund is not cancelled.</summary>
public class CreditRefundPart : CompanyEntity
{
    public long CreditRefundId { get; private set; }

    public long? ReceiptId { get; private set; }

    public long? CreditNoteId { get; private set; }

    public decimal Amount { get; private set; }

    private CreditRefundPart()
    {
    }

    public CreditRefundPart(long creditRefundId, long? receiptId, long? creditNoteId, decimal amount)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(creditRefundId);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(amount);
        if ((receiptId is null) == (creditNoteId is null))
        {
            throw new ArgumentException("The money comes from either a receipt or a credit note.", nameof(receiptId));
        }

        CreditRefundId = creditRefundId;
        ReceiptId = receiptId;
        CreditNoteId = creditNoteId;
        Amount = amount;
    }
}
