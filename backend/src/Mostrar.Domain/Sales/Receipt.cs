using Mostrar.Domain.Common;

namespace Mostrar.Domain.Sales;

public enum ReceiptStatus
{
    Received = 1,
    Cancelled = 2,
}

/// <summary>What happens to a receipt's money when its order is cancelled. Only a note until Billing (task 4.x) can use customer credit.</summary>
public enum ReceiptOutcome
{
    Refund = 1,
    Credit = 2,
}

/// <summary>
/// An advance receipt against a sales order (task 2.1, spec §10). Decided 28 Nov 2026 with the owner: advance only (no invoice
/// allocation until Billing); the total received on an order cannot go above the order total; a wrong receipt is cancelled with a
/// reason (never edited); cancelling an order asks Refund or Customer credit for the money received.
/// </summary>
public class Receipt : BranchEntity, IAssignable
{
    public const int NumberMaxLength = 30;
    public const int ReferenceMaxLength = 100;
    public const int ReasonMaxLength = 500;

    public string Number { get; private set; } = string.Empty;

    public DateOnly ReceiptDate { get; private set; }

    public long CustomerId { get; private set; }

    /// <summary>The order of an advance receipt; blank for a payment against invoices (task 4.2).</summary>
    public long? SalesOrderId { get; private set; }

    /// <summary>The order's salesperson, so the Own data scope works.</summary>
    public long? AssignedToId { get; private set; }

    public long PaymentModeId { get; private set; }

    /// <summary>UTR or cheque number.</summary>
    public string? Reference { get; private set; }

    public long? BankAccountId { get; private set; }

    public decimal Amount { get; private set; }

    public ReceiptStatus Status { get; private set; } = ReceiptStatus.Received;

    public string? CancelReason { get; private set; }

    public ReceiptOutcome? OrderCancelOutcome { get; private set; }

    /// <summary>The part of an advance its order no longer needs, now customer credit: the order was closed with what was sent (task H.3).</summary>
    public decimal Released { get; private set; }

    /// <summary>When the money of a cancelled order (outcome Refund) was paid back; blank until then (live walk-through, 1 Dec 2026).</summary>
    public DateOnly? RefundedOn { get; private set; }

    public long? RefundModeId { get; private set; }

    /// <summary>UTR or cheque number of the refund.</summary>
    public string? RefundReference { get; private set; }

    public bool CanMarkRefunded => Status == ReceiptStatus.Received && OrderCancelOutcome == ReceiptOutcome.Refund && RefundedOn is null;

    /// <summary>A key the form picks (task F.45), so the same save sent again after a lost answer never makes a second one.</summary>
    public Guid? ClientKey { get; init; }

    private Receipt()
    {
    }

    /// <summary>An advance against an order (task 2.1).</summary>
    public Receipt(SalesOrder order, DateOnly receiptDate, long paymentModeId, string? reference, long? bankAccountId, decimal amount)
        : this((order ?? throw new ArgumentNullException(nameof(order))).BranchId, order.CustomerId, order.AssignedToId, receiptDate, paymentModeId, reference, bankAccountId, amount)
    {
        SalesOrderId = order.Id;
    }

    /// <summary>A payment from a customer against invoices (task 4.2); what is not set against an invoice is customer credit.</summary>
    public Receipt(long? branchId, long customerId, long? assignedToId, DateOnly receiptDate, long paymentModeId, string? reference, long? bankAccountId, decimal amount)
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
        ReceiptDate = receiptDate;
        PaymentModeId = paymentModeId;
        Reference = TextRules.Optional(reference, ReferenceMaxLength);
        BankAccountId = bankAccountId;
        Amount = amount;
    }

    public void SetNumber(string number)
    {
        if (Number.Length > 0)
        {
            throw new InvalidOperationException("The receipt already has a number.");
        }

        Number = TextRules.Required(number, NumberMaxLength, nameof(number));
    }

    public void Cancel(string reason)
    {
        if (Status != ReceiptStatus.Received)
        {
            throw new ArgumentException("This receipt is already cancelled.", nameof(reason));
        }

        CancelReason = TextRules.Required(reason, ReasonMaxLength, nameof(reason));
        Status = ReceiptStatus.Cancelled;
    }

    public void SetOrderCancelled(ReceiptOutcome outcome)
    {
        if (Status != ReceiptStatus.Received)
        {
            throw new ArgumentException("Only a receipt that is still valid can be marked.", nameof(outcome));
        }

        OrderCancelOutcome = outcome;
    }

    /// <summary>Turns part of an order's advance into customer credit (see <see cref="Released"/>); the service checks that no invoice uses it.</summary>
    public void Release(decimal amount)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(amount);
        if (Status != ReceiptStatus.Received || SalesOrderId is null || OrderCancelOutcome is not null || Released + amount > Amount)
        {
            throw new ArgumentException("Only unused money of a valid advance can become customer credit.", nameof(amount));
        }

        Released += amount;
    }

    /// <summary>Records that the money of a cancelled order was paid back to the customer.</summary>
    public void MarkRefunded(DateOnly refundedOn, long paymentModeId, string? reference)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(paymentModeId);
        if (!CanMarkRefunded)
        {
            throw new ArgumentException("Only money of a cancelled order that is still to be refunded can be marked refunded.", nameof(refundedOn));
        }

        RefundedOn = refundedOn;
        RefundModeId = paymentModeId;
        RefundReference = TextRules.Optional(reference, ReferenceMaxLength);
    }
}
