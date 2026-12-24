using FluentValidation;
using Mostrar.Application.Crm;
using Mostrar.Application.Exporting;
using Mostrar.Application.Paging;
using Mostrar.Domain.Sales;

namespace Mostrar.Application.Sales;

// Sales orders (task 2.2, spec §6). Decided 28 Nov 2026 with the owner: see Domain/Sales/SalesOrder.
// Status values travel as their keys ("Confirmed", "InProduction"…), the same keys Settings → Workflow renames.

/// <summary>One row of the Orders list. <see cref="IsLate"/>: the promised date has passed and the goods have not gone out.</summary>
public sealed record SalesOrderListItemDto(
    long Id,
    string Number,
    DateOnly OrderDate,
    DateOnly PromisedDate,
    string CustomerName,
    string? AssignedTo,
    string QuotationNumber,
    decimal GrandTotal,
    decimal AdvanceRequired,
    bool IsLate,
    string Status);

/// <summary>
/// Filters of the Orders list. <see cref="Status"/>: a status key or "all" (default). <see cref="Due"/>: "week" (promised in
/// the next 7 days, still open) or "late".
/// </summary>
public sealed record SalesOrderListFilter(string? Status, long? AssignedToId, long? CustomerId, string? Due);

public static class SalesOrderListFilters
{
    public const string All = "all";

    /// <summary>Ready, Dispatched or Installed with something still to invoice (the dashboard's "Not yet invoiced").</summary>
    public const string ToBill = "ToBill";
    public const string Week = "week";
    public const string Late = "late";
}

public static class SalesOrderExport
{
    public static IReadOnlyList<ExportColumn<SalesOrderListItemDto>> Columns(Func<string, string> statusName) =>
    [
        new("number", "Order no.", o => o.Number),
        new("orderDate", "Date", o => o.OrderDate, ExportFormat.Date),
        new("customerName", "Customer", o => o.CustomerName),
        new("assignedTo", "Salesperson", o => o.AssignedTo),
        new("quotationNumber", "Quotation", o => o.QuotationNumber),
        new("promisedDate", "Promised delivery", o => o.PromisedDate, ExportFormat.Date),
        new("grandTotal", "Total", o => o.GrandTotal, ExportFormat.Money),
        new("advanceRequired", "Advance required", o => o.AdvanceRequired, ExportFormat.Money),
        new("status", "Status", o => statusName(o.Status)),
    ];
}

/// <summary>A line or charge copied from the quotation, with names. <see cref="Amount"/> = taxable + GST. Sizes: the product size's, in whole mm (a new job card copies them).</summary>
public sealed record SalesOrderLineDto(
    bool IsCharge,
    string? ProductCode,
    string? VariantLabel,
    string Description,
    string? Finish,
    string? Colour,
    string? Unit,
    string? HsnCode,
    decimal Quantity,
    decimal Rate,
    decimal DiscountPercent,
    decimal GstPercent,
    decimal Taxable,
    decimal Gst,
    decimal Amount,
    int? LengthMm,
    int? WidthMm,
    int? HeightMm);

public sealed record SalesOrderTotalsDto(
    bool IsInterState,
    decimal Gross,
    decimal Discount,
    decimal Taxable,
    decimal Cgst,
    decimal Sgst,
    decimal Igst,
    decimal RoundOff,
    decimal GrandTotal,
    string AmountInWords);

/// <summary>The approved design revision of the quotation, for the Design tab (null when none is approved).</summary>
public sealed record SalesOrderDesignDto(string Revision, DateOnly? ApprovedOn, string? ApprovedBy);

/// <summary>The 3D design revision the order's quotation was counted from: what the customer approved (task F.47).</summary>
public sealed record SalesOrderShopDesignDto(long Id, string Number, string Revision);

/// <summary>
/// How far the order is, for its next-step line (task G.1; the front end's orderActions.ts picks the step). <see cref="JobsLeft"/>:
/// job cards not packed yet, <see cref="JobId"/> when it is just one. <see cref="ChallanId"/>: made but not dispatched.
/// <see cref="RefundDue"/>: money of a cancelled order still to give back.
/// </summary>
public sealed record SalesOrderProgressDto(
    int Jobs,
    int JobsLeft,
    long? JobId,
    long? ChallanId,
    long? InstallationId,
    bool InstallationDone,
    bool LeftToBill,
    decimal RefundDue);

/// <summary>
/// An order as its page shows it, with what the person may do next. <see cref="CanEdit"/>: the promised date and the installation
/// tick (until Closed or Cancelled); <see cref="CanEditAll"/>: also the salesperson and notes (before production starts). <see cref="AdvanceReceived"/> is all money received for
/// the order, also on its invoices, not credit notes (task F.46); <see cref="AdvanceRequired"/> comes from the Settings advance rule on the day the order was made.
/// <see cref="LeftToReceive"/> also takes off what was paid or credited on the order's invoices.
/// </summary>
public sealed record SalesOrderDto(
    long Id,
    string Number,
    DateOnly OrderDate,
    DateOnly PromisedDate,
    bool IsLate,
    bool InstallationRequired,
    long CustomerId,
    string CustomerName,
    string? CustomerCode,
    string? ContactName,
    string? Mobile,
    string? Gstin,
    long? ShowroomId,
    string? Showroom,
    long QuotationId,
    string QuotationNumber,
    int QuotationVersion,
    string PlaceOfSupply,
    string SellerStateCode,
    long AssignedToId,
    string? AssignedTo,
    string? Notes,
    string Status,
    string? CancelReason,
    IReadOnlyList<SalesOrderLineDto> Lines,
    IReadOnlyList<SalesOrderLineDto> Charges,
    SalesOrderTotalsDto Totals,
    decimal AdvanceRequired,
    decimal AdvanceReceived,
    SalesOrderDesignDto? ApprovedDesign,
    DateTime CreatedAtUtc,
    string? CreatedBy,
    bool CanEdit,
    bool CanHold,
    bool CanResume,
    bool CanCancel,
    int Version,
    [property: Mostrar.Application.Authorization.CostField] decimal MaterialCost = 0m,
    bool CanInvoice = false,
    decimal LeftToReceive = 0m,
    SalesOrderShopDesignDto? ShopDesign = null,
    bool CanEditAll = false,
    SalesOrderProgressDto Progress = null!);

/// <summary>
/// Customer said yes, or Convert to order. <see cref="Version"/> is the quotation's, so a quotation changed meanwhile is not converted blind.
/// </summary>
public sealed record ConvertToOrderRequest(DateOnly PromisedDate, bool InstallationRequired, string? Notes, int? Version);

/// <summary>The header of an order. Once production has started only the date and the tick may differ (task G.1). <see cref="AssignedToId"/> is read only for people who see only their own orders.</summary>
public sealed record SaveSalesOrderRequest(DateOnly PromisedDate, bool InstallationRequired, long? AssignedToId, string? Notes, int? Version);

/// <summary>
/// Hold, resume, cancel. <see cref="Reason"/> is needed to cancel; so is <see cref="ReceiptsOutcome"/> ("Refund" or "Credit")
/// when the order has receipts that still count (task 2.1).
/// </summary>
public sealed record SalesOrderActionRequest(string? Reason, int? Version, string? ReceiptsOutcome = null);

/// <summary><see cref="Doers"/>: next step → who may do it, for "Waiting for Accounts" (task G.1). No entry: nobody can (the module is off).</summary>
public sealed record SalesOrderOptionsDto(IReadOnlyList<OptionDto> People, IReadOnlyList<StatusOptionDto> Statuses, bool CanAssign, IReadOnlyDictionary<string, string> Doers);

public interface ISalesOrderService
{
    Task<PagedResult<SalesOrderListItemDto>> ListAsync(PageRequest request, SalesOrderListFilter filter, CancellationToken cancellationToken);

    Task<ExportFile> ExportAsync(PageRequest request, SalesOrderListFilter filter, string? columns, CancellationToken cancellationToken);

    Task<SalesOrderOptionsDto> OptionsAsync(CancellationToken cancellationToken);

    Task<SalesOrderDto> GetAsync(long id, CancellationToken cancellationToken);

    /// <summary>
    /// Makes an order from a quotation (a lead's quotation needs the lead to be a customer by now): copies the lines, gives the
    /// number, works out the advance and marks the quotation Converted, all in one transaction. One that is not Approved yet (Draft,
    /// Sent, or sent and expired) is recorded as sent and approved in the same save (task G.3; needs Quotations Edit). A repeat
    /// returns the order already made.
    /// </summary>
    Task<SalesOrderDto> ConvertAsync(long quotationId, ConvertToOrderRequest request, CancellationToken cancellationToken);

    Task<SalesOrderDto> UpdateAsync(long id, SaveSalesOrderRequest request, CancellationToken cancellationToken);

    Task<SalesOrderDto> HoldAsync(long id, SalesOrderActionRequest request, CancellationToken cancellationToken);

    Task<SalesOrderDto> ResumeAsync(long id, SalesOrderActionRequest request, CancellationToken cancellationToken);

    Task<SalesOrderDto> CancelAsync(long id, SalesOrderActionRequest request, CancellationToken cancellationToken);
}

public sealed class ConvertToOrderRequestValidator : AbstractValidator<ConvertToOrderRequest>
{
    public ConvertToOrderRequestValidator()
    {
        RuleFor(x => x.PromisedDate).NotEqual(default(DateOnly)).WithMessage("Enter the promised delivery date.");
        RuleFor(x => x.Notes).MaximumLength(SalesOrder.NotesMaxLength).WithMessage($"Keep it under {SalesOrder.NotesMaxLength} characters.");
        RuleFor(x => x.Version).NotNull().WithMessage("The version of the quotation you viewed is missing. Reload and try again.");
    }
}

public sealed class SaveSalesOrderRequestValidator : AbstractValidator<SaveSalesOrderRequest>
{
    public SaveSalesOrderRequestValidator()
    {
        RuleFor(x => x.PromisedDate).NotEqual(default(DateOnly)).WithMessage("Enter the promised delivery date.");
        RuleFor(x => x.Notes).MaximumLength(SalesOrder.NotesMaxLength).WithMessage($"Keep it under {SalesOrder.NotesMaxLength} characters.");
        RuleFor(x => x.Version).NotNull().WithMessage("The version of the record you edited is missing. Reload and try again.");
    }
}

public sealed class SalesOrderActionRequestValidator : AbstractValidator<SalesOrderActionRequest>
{
    public SalesOrderActionRequestValidator()
    {
        RuleFor(x => x.Reason).MaximumLength(SalesOrder.ReasonMaxLength).WithMessage($"Keep it under {SalesOrder.ReasonMaxLength} characters.");
        RuleFor(x => x.Version).NotNull().WithMessage("The version of the record you edited is missing. Reload and try again.");
    }
}
