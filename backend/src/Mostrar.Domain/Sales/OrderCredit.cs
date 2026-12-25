using Mostrar.Domain.Common;

namespace Mostrar.Domain.Sales;

/// <summary>
/// Customer credit set against an order as its advance (task H.3). The money keeps its source: exactly one of
/// <see cref="ReceiptId"/> and <see cref="CreditNoteId"/> is set, and no receipt number is made. An invoice of the order takes it
/// like an advance receipt (<see cref="InvoiceAdvance.OrderCreditId"/>); what no invoice took can be given back to the customer.
/// </summary>
public class OrderCredit : CompanyEntity, IDocumentPart
{
    public long SalesOrderId { get; private set; }

    (Type Type, long Id) IDocumentPart.Document => (typeof(SalesOrder), SalesOrderId);

    public long? ReceiptId { get; private set; }

    public long? CreditNoteId { get; private set; }

    public decimal Amount { get; private set; }

    private OrderCredit()
    {
    }

    public OrderCredit(long salesOrderId, long? receiptId, long? creditNoteId, decimal amount)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(salesOrderId);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(amount);
        if ((receiptId is null) == (creditNoteId is null))
        {
            throw new ArgumentException("The money comes from either a receipt or a credit note.", nameof(receiptId));
        }

        SalesOrderId = salesOrderId;
        ReceiptId = receiptId;
        CreditNoteId = creditNoteId;
        Amount = amount;
    }

    /// <summary>Gives part of it back to the customer; a row given back whole is removed instead.</summary>
    public void GiveBack(decimal amount)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(amount);
        ArgumentOutOfRangeException.ThrowIfGreaterThanOrEqual(amount, Amount);
        Amount -= amount;
    }
}
