using FluentValidation;
using Mostrar.Application.Crm;
using Mostrar.Application.Exporting;
using Mostrar.Application.Paging;
using Mostrar.Application.Sales;
using Mostrar.Domain.Purchase;

namespace Mostrar.Application.Purchase;

// Payables and expenses (task 4.3, spec §10). Decided 29 Nov 2026 with the owner (all the recommended answers): a supplier bill is
// entered from a posted goods receipt (lines from its accepted quantities, one live bill per receipt) or typed directly; the
// supplier's bill number identifies it (one per supplier), there is no Draft; GST is worked out per line like a purchase order;
// edited only while nothing is paid on it, cancelled with a reason; a supplier payment is split over the supplier's open bills
// (oldest due first, changeable, never above a balance) and must be fully set against bills (no supplier advance or credit in
// version 1); only the Owner cancels a payment (reason needed); payables ageing counts days past the due date; expenses use the
// Expense head list of Settings → Lists.

// ---- Supplier bills ----

public sealed record SupplierBillListItemDto(
    long Id,
    long SupplierId,
    string Supplier,
    string BillNo,
    DateOnly BillDate,
    DateOnly DueDate,
    string? GoodsReceiptNumber,
    decimal GrandTotal,
    decimal Balance,
    string Status);

/// <param name="Status">Open, PartPaid, Paid or Cancelled; "unpaid" = Open and Part paid; blank for all.</param>
public sealed record SupplierBillListFilter(string? Status, long? SupplierId, DateOnly? From, DateOnly? To);

public static class SupplierBillExport
{
    public static IReadOnlyList<ExportColumn<SupplierBillListItemDto>> Columns { get; } =
    [
        new("supplier", "Supplier", b => b.Supplier),
        new("billNo", "Bill no.", b => b.BillNo),
        new("billDate", "Bill date", b => b.BillDate, ExportFormat.Date),
        new("dueDate", "Due date", b => b.DueDate, ExportFormat.Date),
        new("goodsReceipt", "Goods receipt", b => b.GoodsReceiptNumber),
        new("grandTotal", "Total", b => b.GrandTotal, ExportFormat.Money),
        new("balance", "Balance", b => b.Balance, ExportFormat.Money),
        new("status", "Status", b => b.Status),
    ];
}

public sealed record SupplierBillLineDto(string Description, string? HsnCode, decimal Quantity, decimal Rate, decimal GstPercent, decimal Taxable, decimal Gst, decimal Amount);

/// <summary>A supplier payment set against the bill (cancelled payments are not listed).</summary>
public sealed record BillPaymentDto(long PaymentId, string Number, DateOnly PaymentDate, decimal Amount);

public sealed record SupplierBillDto(
    long Id,
    long SupplierId,
    string Supplier,
    string BillNo,
    DateOnly BillDate,
    DateOnly DueDate,
    long? GoodsReceiptId,
    string? GoodsReceiptNumber,
    string? Notes,
    string Status,
    string? CancelReason,
    IReadOnlyList<SupplierBillLineDto> Lines,
    PurchaseOrderTotalsDto Totals,
    decimal AmountPaid,
    decimal Balance,
    IReadOnlyList<BillPaymentDto> Payments,
    bool CanEdit,
    bool CanCancel,
    bool CanPay,
    int Version);

public sealed record SaveSupplierBillLineRequest(string Description, string? HsnCode, decimal Quantity, decimal Rate, decimal GstPercent);

/// <summary>A bill (create when <see cref="Version"/> is blank). A blank due date = bill date + the supplier's payment terms.</summary>
public sealed record SaveSupplierBillRequest(
    long SupplierId,
    string BillNo,
    DateOnly BillDate,
    DateOnly? DueDate,
    long? GoodsReceiptId,
    string? Notes,
    IReadOnlyList<SaveSupplierBillLineRequest> Lines,
    int? Version);

public sealed record CancelSupplierBillRequest(string? Reason, int? Version);

public sealed record BillSupplierOptionDto(long Id, string Name, string StateCode, int? PaymentTermsDays, bool IsActive);

/// <summary>A posted goods receipt that has no live bill yet.</summary>
public sealed record BillableReceiptDto(long Id, string Number, long SupplierId, string Supplier);

public sealed record SupplierBillOptionsDto(
    IReadOnlyList<BillSupplierOptionDto> Suppliers,
    IReadOnlyList<decimal> GstPercents,
    IReadOnlyList<BillableReceiptDto> Receipts);

/// <summary>What a bill made from a goods receipt starts with: lines from the accepted quantities at the receipt's rates.</summary>
public sealed record BillFromReceiptDto(
    long GoodsReceiptId,
    string Number,
    long SupplierId,
    string Supplier,
    string? SupplierInvoiceNo,
    DateOnly? SupplierInvoiceDate,
    IReadOnlyList<SaveSupplierBillLineRequest> Lines);

public interface ISupplierBillService
{
    Task<PagedResult<SupplierBillListItemDto>> ListAsync(PageRequest request, SupplierBillListFilter filter, CancellationToken cancellationToken);

    Task<ExportFile> ExportAsync(PageRequest request, SupplierBillListFilter filter, string? columns, CancellationToken cancellationToken);

    Task<SupplierBillOptionsDto> OptionsAsync(CancellationToken cancellationToken);

    Task<BillFromReceiptDto> FromReceiptAsync(long goodsReceiptId, CancellationToken cancellationToken);

    Task<SupplierBillDto> GetAsync(long id, CancellationToken cancellationToken);

    Task<SupplierBillDto> CreateAsync(SaveSupplierBillRequest request, CancellationToken cancellationToken);

    /// <summary>Only while Open with nothing paid.</summary>
    Task<SupplierBillDto> UpdateAsync(long id, SaveSupplierBillRequest request, CancellationToken cancellationToken);

    /// <summary>Only while Open with nothing paid; the goods receipt can then be billed again.</summary>
    Task<SupplierBillDto> CancelAsync(long id, CancelSupplierBillRequest request, CancellationToken cancellationToken);
}

public sealed class SaveSupplierBillRequestValidator : AbstractValidator<SaveSupplierBillRequest>
{
    public SaveSupplierBillRequestValidator()
    {
        RuleFor(x => x.SupplierId).GreaterThan(0).WithMessage("Choose the supplier.");
        RuleFor(x => x.BillNo).NotEmpty().WithMessage("Enter the supplier's bill number.")
            .MaximumLength(SupplierBill.BillNoMaxLength).WithMessage($"Keep it under {SupplierBill.BillNoMaxLength} characters.");
        RuleFor(x => x.BillDate).NotEqual(default(DateOnly)).WithMessage("Enter the bill date.");
        RuleFor(x => x.Notes).MaximumLength(SupplierBill.NotesMaxLength).WithMessage($"Keep it under {SupplierBill.NotesMaxLength} characters.");
        RuleFor(x => x.Lines).NotNull().Must(l => l is { Count: > 0 }).WithMessage("Add at least one line.")
            .Must(l => l is null || l.Count <= SupplierBill.MaxLines).WithMessage($"A bill has at most {SupplierBill.MaxLines} lines.");
        RuleForEach(x => x.Lines).SetValidator(new LineValidator());
    }

    public sealed class LineValidator : AbstractValidator<SaveSupplierBillLineRequest>
    {
        public LineValidator()
        {
            RuleFor(x => x.Description).NotEmpty().WithMessage("Describe what was bought.")
                .MaximumLength(SupplierBillLine.DescriptionMaxLength).WithMessage($"Keep it under {SupplierBillLine.DescriptionMaxLength} characters.");
            RuleFor(x => x.HsnCode).MaximumLength(SupplierBillLine.HsnMaxLength).WithMessage($"Keep it under {SupplierBillLine.HsnMaxLength} characters.");
            RuleFor(x => x.Quantity).GreaterThan(0m).WithMessage("Enter a quantity above 0.")
                .LessThanOrEqualTo(SupplierBillLine.MaxQuantity).WithMessage("That quantity is too large.")
                .Must(q => decimal.Round(q, 3) == q).WithMessage("Use at most three decimals.");
            RuleFor(x => x.Rate).InclusiveBetween(0m, SupplierBillLine.MaxRate).WithMessage("Enter a rate of 0 or more.")
                .Must(r => decimal.Round(r, 2) == r).WithMessage("Use at most two decimals.");
            RuleFor(x => x.GstPercent).InclusiveBetween(0m, 100m).WithMessage("Choose the GST rate.");
        }
    }
}

public sealed class CancelSupplierBillRequestValidator : AbstractValidator<CancelSupplierBillRequest>
{
    public CancelSupplierBillRequestValidator()
    {
        RuleFor(x => x.Reason).NotEmpty().WithMessage("Say why the bill is cancelled.")
            .MaximumLength(SupplierBill.ReasonMaxLength).WithMessage($"Keep it under {SupplierBill.ReasonMaxLength} characters.");
        RuleFor(x => x.Version).NotNull().WithMessage("The version of the record you edited is missing. Reload and try again.");
    }
}

// ---- Supplier payments ----

public sealed record SupplierPaymentListItemDto(
    long Id,
    string Number,
    DateOnly PaymentDate,
    long SupplierId,
    string Supplier,
    string Mode,
    string? Reference,
    decimal Amount,
    string Status);

/// <param name="Status">Paid or Cancelled, or blank for all.</param>
public sealed record SupplierPaymentListFilter(string? Status, long? SupplierId, DateOnly? From, DateOnly? To);

public static class SupplierPaymentExport
{
    public static IReadOnlyList<ExportColumn<SupplierPaymentListItemDto>> Columns { get; } =
    [
        new("number", "Payment no.", p => p.Number),
        new("paymentDate", "Date", p => p.PaymentDate, ExportFormat.Date),
        new("supplier", "Supplier", p => p.Supplier),
        new("mode", "Mode", p => p.Mode),
        new("reference", "Reference", p => p.Reference),
        new("amount", "Amount", p => p.Amount, ExportFormat.Money),
        new("status", "Status", p => p.Status),
    ];
}

public sealed record PaidBillDto(long BillId, string BillNo, DateOnly BillDate, decimal Amount);

public sealed record SupplierPaymentDto(
    long Id,
    string Number,
    DateOnly PaymentDate,
    long SupplierId,
    string Supplier,
    string Mode,
    string? Reference,
    string? BankAccount,
    decimal Amount,
    string Status,
    string? CancelReason,
    IReadOnlyList<PaidBillDto> Bills,
    bool CanCancel,
    int Version);

/// <summary>How much of a payment goes to which bill.</summary>
public sealed record BillAllocationRequest(long BillId, decimal Amount);

/// <summary>A payment to a supplier. The allocations must add up to exactly the amount (no supplier credit).</summary>
public sealed record PaySupplierRequest(
    long SupplierId,
    DateOnly PaymentDate,
    long PaymentModeId,
    string? Reference,
    long? BankAccountId,
    decimal Amount,
    IReadOnlyList<BillAllocationRequest> Allocations,
    Guid? ClientKey = null);

public sealed record CancelSupplierPaymentRequest(string? Reason, int? Version);

/// <summary>An open bill of the supplier (balance above 0), oldest due first.</summary>
public sealed record OpenBillDto(long Id, string BillNo, DateOnly BillDate, DateOnly DueDate, decimal GrandTotal, decimal Balance, int DaysOverdue);

/// <summary>What Mostrar owes a supplier, with the open bills (for the Pay supplier box).</summary>
public sealed record SupplierAccountDto(long SupplierId, string Supplier, decimal Owed, decimal Overdue, IReadOnlyList<OpenBillDto> OpenBills);

public interface ISupplierPaymentService
{
    Task<PagedResult<SupplierPaymentListItemDto>> ListAsync(PageRequest request, SupplierPaymentListFilter filter, CancellationToken cancellationToken);

    Task<ExportFile> ExportAsync(PageRequest request, SupplierPaymentListFilter filter, string? columns, CancellationToken cancellationToken);

    /// <summary>Payment modes, the cash ones (no bank account needed) and bank accounts: the same shape as for receipts.</summary>
    Task<ReceiptOptionsDto> OptionsAsync(CancellationToken cancellationToken);

    Task<SupplierPaymentDto> GetAsync(long id, CancellationToken cancellationToken);

    Task<SupplierPaymentDto> PayAsync(PaySupplierRequest request, CancellationToken cancellationToken);

    /// <summary>Owner only: the bills go back to Open / Part paid.</summary>
    Task<SupplierPaymentDto> CancelAsync(long id, CancelSupplierPaymentRequest request, CancellationToken cancellationToken);
}

public sealed class PaySupplierRequestValidator : AbstractValidator<PaySupplierRequest>
{
    public PaySupplierRequestValidator()
    {
        RuleFor(x => x.SupplierId).GreaterThan(0).WithMessage("Choose the supplier.");
        RuleFor(x => x.PaymentDate).NotEqual(default(DateOnly)).WithMessage("Enter the date.");
        RuleFor(x => x.PaymentModeId).GreaterThan(0).WithMessage("Choose how it was paid.");
        RuleFor(x => x.Reference).MaximumLength(SupplierPayment.ReferenceMaxLength).WithMessage($"Keep it under {SupplierPayment.ReferenceMaxLength} characters.");
        RuleFor(x => x.Amount).GreaterThan(0).WithMessage("Enter the amount.")
            .PrecisionScale(18, 2, false).WithMessage("Use at most 2 decimal places.");
        RuleFor(x => x.Allocations).NotNull().Must(a => a is { Count: > 0 and <= 200 }).WithMessage("Set the payment against at least one bill.");
        RuleForEach(x => x.Allocations).ChildRules(a =>
            a.RuleFor(x => x.Amount).GreaterThanOrEqualTo(0m).WithMessage("Enter 0 or more.")
                .PrecisionScale(18, 2, false).WithMessage("Use at most 2 decimal places."));
    }
}

public sealed class CancelSupplierPaymentRequestValidator : AbstractValidator<CancelSupplierPaymentRequest>
{
    public CancelSupplierPaymentRequestValidator()
    {
        RuleFor(x => x.Reason).NotEmpty().WithMessage("Say why the payment is cancelled.")
            .MaximumLength(SupplierPayment.ReasonMaxLength).WithMessage($"Keep it under {SupplierPayment.ReasonMaxLength} characters.");
        RuleFor(x => x.Version).NotNull().WithMessage("The version of the record you edited is missing. Reload and try again.");
    }
}

// ---- Payables (ageing per supplier) ----

/// <summary>One supplier on the Payables screen: what is owed per ageing group (days past the due date).</summary>
public sealed record PayablesRowDto(
    long SupplierId,
    string Supplier,
    int Bills,
    DateOnly OldestDue,
    decimal NotDue,
    decimal Days1To30,
    decimal Days31To60,
    decimal Days61To90,
    decimal Over90,
    decimal Total);

public sealed record PayablesTotalsDto(decimal NotDue, decimal Days1To30, decimal Days31To60, decimal Days61To90, decimal Over90, decimal Total);

/// <summary>A page of the Payables screen, with the sums of every matching supplier (not only this page).</summary>
public sealed record PayablesPageDto(IReadOnlyList<PayablesRowDto> Items, int Total, int Page, int PageSize, PayablesTotalsDto Totals);

/// <param name="OverdueOnly">Only suppliers with money past the due date.</param>
public sealed record PayablesFilter(bool OverdueOnly);

public static class PayablesExport
{
    public static IReadOnlyList<ExportColumn<PayablesRowDto>> Columns { get; } =
    [
        new("supplier", "Supplier", r => r.Supplier),
        new("bills", "Bills", r => r.Bills),
        new("oldestDue", "Oldest due", r => r.OldestDue, ExportFormat.Date),
        new("notDue", "Not due", r => r.NotDue, ExportFormat.Money),
        new("days1To30", "1-30 days", r => r.Days1To30, ExportFormat.Money),
        new("days31To60", "31-60 days", r => r.Days31To60, ExportFormat.Money),
        new("days61To90", "61-90 days", r => r.Days61To90, ExportFormat.Money),
        new("over90", "Over 90 days", r => r.Over90, ExportFormat.Money),
        new("total", "Total owed", r => r.Total, ExportFormat.Money),
    ];
}

public interface IPayablesService
{
    Task<PayablesPageDto> ListAsync(PageRequest request, PayablesFilter filter, CancellationToken cancellationToken);

    Task<ExportFile> ExportAsync(PageRequest request, PayablesFilter filter, string? columns, CancellationToken cancellationToken);

    Task<SupplierAccountDto> AccountAsync(long supplierId, CancellationToken cancellationToken);
}

// ---- Expenses ----

public sealed record ExpenseListItemDto(long Id, DateOnly ExpenseDate, string Head, decimal Amount, decimal? GstAmount, string? Mode, string? PaidTo, string? Note);

public sealed record ExpenseListFilter(long? HeadId, DateOnly? From, DateOnly? To);

public static class ExpenseExport
{
    public static IReadOnlyList<ExportColumn<ExpenseListItemDto>> Columns { get; } =
    [
        new("expenseDate", "Date", e => e.ExpenseDate, ExportFormat.Date),
        new("head", "Head", e => e.Head),
        new("amount", "Amount", e => e.Amount, ExportFormat.Money),
        new("gstAmount", "GST included", e => e.GstAmount, ExportFormat.Money),
        new("mode", "Mode", e => e.Mode),
        new("paidTo", "Paid to", e => e.PaidTo),
        new("note", "Note", e => e.Note),
    ];
}

public sealed record ExpenseDto(
    long Id,
    DateOnly ExpenseDate,
    long ExpenseHeadId,
    string Head,
    decimal Amount,
    decimal? GstAmount,
    long? PaymentModeId,
    string? Mode,
    string? PaidTo,
    string? Note,
    bool CanEdit,
    bool CanDelete,
    int Version);

/// <summary>An expense (create when <see cref="Version"/> is blank). <see cref="Amount"/> is the total paid, GST included.</summary>
public sealed record SaveExpenseRequest(
    DateOnly? ExpenseDate,
    long ExpenseHeadId,
    decimal Amount,
    decimal? GstAmount,
    long? PaymentModeId,
    string? PaidTo,
    string? Note,
    int? Version,
    Guid? ClientKey = null);

public sealed record ExpenseOptionsDto(IReadOnlyList<OptionDto> Heads, IReadOnlyList<OptionDto> Modes);

public interface IExpenseService
{
    Task<PagedResult<ExpenseListItemDto>> ListAsync(PageRequest request, ExpenseListFilter filter, CancellationToken cancellationToken);

    Task<ExportFile> ExportAsync(PageRequest request, ExpenseListFilter filter, string? columns, CancellationToken cancellationToken);

    Task<ExpenseOptionsDto> OptionsAsync(CancellationToken cancellationToken);

    Task<ExpenseDto> GetAsync(long id, CancellationToken cancellationToken);

    Task<ExpenseDto> CreateAsync(SaveExpenseRequest request, CancellationToken cancellationToken);

    Task<ExpenseDto> UpdateAsync(long id, SaveExpenseRequest request, CancellationToken cancellationToken);

    /// <summary>Soft delete: hidden, never erased.</summary>
    Task DeleteAsync(long id, CancellationToken cancellationToken);
}

public sealed class SaveExpenseRequestValidator : AbstractValidator<SaveExpenseRequest>
{
    public SaveExpenseRequestValidator()
    {
        RuleFor(x => x.ExpenseHeadId).GreaterThan(0).WithMessage("Choose the expense head.");
        RuleFor(x => x.Amount).GreaterThan(0m).WithMessage("Enter the amount.")
            .LessThanOrEqualTo(Expense.MaxAmount).WithMessage("That amount is too large.")
            .PrecisionScale(18, 2, false).WithMessage("Use at most 2 decimal places.");
        RuleFor(x => x.GstAmount).GreaterThanOrEqualTo(0m).WithMessage("Enter 0 or more.")
            .LessThanOrEqualTo(x => x.Amount).WithMessage("The GST part cannot be more than the amount.")
            .PrecisionScale(18, 2, false).WithMessage("Use at most 2 decimal places.")
            .When(x => x.GstAmount.HasValue);
        RuleFor(x => x.PaidTo).MaximumLength(Expense.PaidToMaxLength).WithMessage($"Keep it under {Expense.PaidToMaxLength} characters.");
        RuleFor(x => x.Note).MaximumLength(Expense.NoteMaxLength).WithMessage($"Keep it under {Expense.NoteMaxLength} characters.");
    }
}
