using FluentValidation;
using Microsoft.AspNetCore.Mvc;
using Mostrar.Api.Auth;
using Mostrar.Application;
using Mostrar.Application.Paging;
using Mostrar.Application.Purchase;
using Mostrar.Application.Sales;
using Mostrar.Application.Validation;
using Mostrar.Domain.Identity;

namespace Mostrar.Api.Controllers;

// Payables and expenses (task 4.3, spec §10). Data scope and the rules are applied by the services.

/// <param name="status">Open, PartPaid, Paid or Cancelled; "unpaid" = Open and Part paid; blank for all.</param>
[ApiController]
[Route("api/supplier-bills")]
public sealed class SupplierBillsController(ISupplierBillService bills) : ControllerBase
{
    [HttpGet]
    [HasPermission(Permissions.SupplierBills, PermissionActions.View)]
    public Task<PagedResult<SupplierBillListItemDto>> List([FromQuery] PageRequest request, [FromQuery] string? status, [FromQuery] long? supplierId, [FromQuery] DateOnly? from, [FromQuery] DateOnly? to,
        CancellationToken cancellationToken) =>
        bills.ListAsync(request, new SupplierBillListFilter(status, supplierId, from, to), cancellationToken);

    [HttpGet("export")]
    [HasPermission(Permissions.SupplierBills, PermissionActions.Export)]
    public async Task<FileContentResult> Export([FromQuery] PageRequest request, [FromQuery] string? status, [FromQuery] long? supplierId, [FromQuery] DateOnly? from, [FromQuery] DateOnly? to,
        [FromQuery] string? columns, CancellationToken cancellationToken)
    {
        var file = await bills.ExportAsync(request, new SupplierBillListFilter(status, supplierId, from, to), columns, cancellationToken);
        return File(file.Content, Application.Exporting.ExportFile.ContentType, file.FileName);
    }

    [HttpGet("options")]
    [HasPermission(Permissions.SupplierBills, PermissionActions.View)]
    public Task<SupplierBillOptionsDto> Options(CancellationToken cancellationToken) => bills.OptionsAsync(cancellationToken);

    /// <summary>The lines a bill made from this posted goods receipt starts with.</summary>
    [HttpGet("from-receipt/{goodsReceiptId:long}")]
    [HasPermission(Permissions.SupplierBills, PermissionActions.Create)]
    public Task<BillFromReceiptDto> FromReceipt(long goodsReceiptId, CancellationToken cancellationToken) => bills.FromReceiptAsync(goodsReceiptId, cancellationToken);

    [HttpGet("{id:long}")]
    [HasPermission(Permissions.SupplierBills, PermissionActions.View)]
    public Task<SupplierBillDto> Get(long id, CancellationToken cancellationToken) => bills.GetAsync(id, cancellationToken);

    [HttpPost]
    [HasPermission(Permissions.SupplierBills, PermissionActions.Create)]
    public async Task<SupplierBillDto> Create(SaveSupplierBillRequest request, [FromServices] IValidator<SaveSupplierBillRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await bills.CreateAsync(request, cancellationToken);
    }

    [HttpPut("{id:long}")]
    [HasPermission(Permissions.SupplierBills, PermissionActions.Edit)]
    public async Task<SupplierBillDto> Update(long id, SaveSupplierBillRequest request, [FromServices] IValidator<SaveSupplierBillRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await bills.UpdateAsync(id, request, cancellationToken);
    }

    /// <summary>Cancels a bill with nothing paid on it (the Delete right).</summary>
    [HttpPost("{id:long}/cancel")]
    [HasPermission(Permissions.SupplierBills, PermissionActions.Delete)]
    public async Task<SupplierBillDto> Cancel(long id, CancelSupplierBillRequest request, [FromServices] IValidator<CancelSupplierBillRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await bills.CancelAsync(id, request, cancellationToken);
    }
}

[ApiController]
[Route("api/supplier-payments")]
public sealed class SupplierPaymentsController(ISupplierPaymentService payments) : ControllerBase
{
    /// <param name="status">Paid or Cancelled, or blank for all.</param>
    [HttpGet]
    [HasPermission(Permissions.SupplierPayments, PermissionActions.View)]
    public Task<PagedResult<SupplierPaymentListItemDto>> List([FromQuery] PageRequest request, [FromQuery] string? status, [FromQuery] long? supplierId, [FromQuery] DateOnly? from, [FromQuery] DateOnly? to,
        CancellationToken cancellationToken) =>
        payments.ListAsync(request, new SupplierPaymentListFilter(status, supplierId, from, to), cancellationToken);

    [HttpGet("export")]
    [HasPermission(Permissions.SupplierPayments, PermissionActions.Export)]
    public async Task<FileContentResult> Export([FromQuery] PageRequest request, [FromQuery] string? status, [FromQuery] long? supplierId, [FromQuery] DateOnly? from, [FromQuery] DateOnly? to,
        [FromQuery] string? columns, CancellationToken cancellationToken)
    {
        var file = await payments.ExportAsync(request, new SupplierPaymentListFilter(status, supplierId, from, to), columns, cancellationToken);
        return File(file.Content, Application.Exporting.ExportFile.ContentType, file.FileName);
    }

    [HttpGet("options")]
    [HasPermission(Permissions.SupplierPayments, PermissionActions.View)]
    public Task<ReceiptOptionsDto> Options(CancellationToken cancellationToken) => payments.OptionsAsync(cancellationToken);

    [HttpGet("{id:long}")]
    [HasPermission(Permissions.SupplierPayments, PermissionActions.View)]
    public Task<SupplierPaymentDto> Get(long id, CancellationToken cancellationToken) => payments.GetAsync(id, cancellationToken);

    [HttpPost]
    [HasPermission(Permissions.SupplierPayments, PermissionActions.Create)]
    public async Task<SupplierPaymentDto> Pay(PaySupplierRequest request, [FromServices] IValidator<PaySupplierRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await payments.PayAsync(request, cancellationToken);
    }

    /// <summary>Cancels a wrong payment (the Delete right on the Supplier payments row, the Owner's).</summary>
    [HttpPost("{id:long}/cancel")]
    [HasPermission(Permissions.SupplierPayments, PermissionActions.Delete)]
    public async Task<SupplierPaymentDto> Cancel(long id, CancelSupplierPaymentRequest request, [FromServices] IValidator<CancelSupplierPaymentRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await payments.CancelAsync(id, request, cancellationToken);
    }
}

[ApiController]
[Route("api/payables")]
public sealed class PayablesController(IPayablesService payables) : ControllerBase
{
    [HttpGet]
    [HasPermission(Permissions.Payables, PermissionActions.View)]
    public Task<PayablesPageDto> List([FromQuery] PageRequest request, [FromQuery] bool overdueOnly, CancellationToken cancellationToken) =>
        payables.ListAsync(request, new PayablesFilter(overdueOnly), cancellationToken);

    [HttpGet("export")]
    [HasPermission(Permissions.Payables, PermissionActions.Export)]
    public async Task<FileContentResult> Export([FromQuery] PageRequest request, [FromQuery] bool overdueOnly, [FromQuery] string? columns, CancellationToken cancellationToken)
    {
        var file = await payables.ExportAsync(request, new PayablesFilter(overdueOnly), columns, cancellationToken);
        return File(file.Content, Application.Exporting.ExportFile.ContentType, file.FileName);
    }

    /// <summary>What Mostrar owes the supplier (open bills, oldest due first).</summary>
    [HttpGet("suppliers/{supplierId:long}")]
    [HasPermission(Permissions.Payables, PermissionActions.View)]
    public Task<SupplierAccountDto> Account(long supplierId, CancellationToken cancellationToken) => payables.AccountAsync(supplierId, cancellationToken);
}

[ApiController]
[Route("api/expenses")]
public sealed class ExpensesController(IExpenseService expenses) : ControllerBase
{
    [HttpGet]
    [HasPermission(Permissions.Expenses, PermissionActions.View)]
    public Task<PagedResult<ExpenseListItemDto>> List([FromQuery] PageRequest request, [FromQuery] long? headId, [FromQuery] DateOnly? from, [FromQuery] DateOnly? to, CancellationToken cancellationToken) =>
        expenses.ListAsync(request, new ExpenseListFilter(headId, from, to), cancellationToken);

    [HttpGet("export")]
    [HasPermission(Permissions.Expenses, PermissionActions.Export)]
    public async Task<FileContentResult> Export([FromQuery] PageRequest request, [FromQuery] long? headId, [FromQuery] DateOnly? from, [FromQuery] DateOnly? to, [FromQuery] string? columns,
        CancellationToken cancellationToken)
    {
        var file = await expenses.ExportAsync(request, new ExpenseListFilter(headId, from, to), columns, cancellationToken);
        return File(file.Content, Application.Exporting.ExportFile.ContentType, file.FileName);
    }

    [HttpGet("options")]
    [HasPermission(Permissions.Expenses, PermissionActions.View)]
    public Task<ExpenseOptionsDto> Options(CancellationToken cancellationToken) => expenses.OptionsAsync(cancellationToken);

    [HttpGet("{id:long}")]
    [HasPermission(Permissions.Expenses, PermissionActions.View)]
    public Task<ExpenseDto> Get(long id, CancellationToken cancellationToken) => expenses.GetAsync(id, cancellationToken);

    [HttpPost]
    [HasPermission(Permissions.Expenses, PermissionActions.Create)]
    public async Task<ExpenseDto> Create(SaveExpenseRequest request, [FromServices] IValidator<SaveExpenseRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await expenses.CreateAsync(request, cancellationToken);
    }

    [HttpPut("{id:long}")]
    [HasPermission(Permissions.Expenses, PermissionActions.Edit)]
    public async Task<ExpenseDto> Update(long id, SaveExpenseRequest request, [FromServices] IValidator<SaveExpenseRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await expenses.UpdateAsync(id, request, cancellationToken);
    }

    [HttpDelete("{id:long}")]
    [HasPermission(Permissions.Expenses, PermissionActions.Delete)]
    public async Task<IActionResult> Delete(long id, CancellationToken cancellationToken)
    {
        await expenses.DeleteAsync(id, cancellationToken);
        return NoContent();
    }
}
