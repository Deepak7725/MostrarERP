using FluentValidation;
using Microsoft.AspNetCore.Mvc;
using Mostrar.Api.Auth;
using Mostrar.Application;
using Mostrar.Application.Paging;
using Mostrar.Application.Sales;
using Mostrar.Application.Validation;
using Mostrar.Domain.Identity;

namespace Mostrar.Api.Controllers;

/// <summary>Sales orders (task 2.2, spec §6). Data scope and the status rules are applied by the service.</summary>
[ApiController]
[Route("api/orders")]
public sealed class SalesOrdersController(ISalesOrderService orders) : ControllerBase
{
    /// <param name="status">A status key or "all" (default).</param>
    /// <param name="due">"week" or "late".</param>
    [HttpGet]
    [HasPermission(Permissions.Orders, PermissionActions.View)]
    public Task<PagedResult<SalesOrderListItemDto>> List(
        [FromQuery] PageRequest request,
        [FromQuery] string? status,
        [FromQuery] long? assignedToId,
        [FromQuery] long? customerId,
        [FromQuery] string? due,
        CancellationToken cancellationToken) =>
        orders.ListAsync(request, new SalesOrderListFilter(status, assignedToId, customerId, due), cancellationToken);

    [HttpGet("export")]
    [HasPermission(Permissions.Orders, PermissionActions.Export)]
    public async Task<FileContentResult> Export(
        [FromQuery] PageRequest request,
        [FromQuery] string? status,
        [FromQuery] long? assignedToId,
        [FromQuery] long? customerId,
        [FromQuery] string? due,
        [FromQuery] string? columns,
        CancellationToken cancellationToken)
    {
        var file = await orders.ExportAsync(request, new SalesOrderListFilter(status, assignedToId, customerId, due), columns, cancellationToken);
        return File(file.Content, Application.Exporting.ExportFile.ContentType, file.FileName);
    }

    [HttpGet("options")]
    [HasPermission(Permissions.Orders, PermissionActions.View)]
    public Task<SalesOrderOptionsDto> Options(CancellationToken cancellationToken) => orders.OptionsAsync(cancellationToken);

    [HttpGet("{id:long}")]
    [HasPermission(Permissions.Orders, PermissionActions.View)]
    public Task<SalesOrderDto> Get(long id, CancellationToken cancellationToken) => orders.GetAsync(id, cancellationToken);

    /// <summary>Customer said yes (task G.3) or Convert to order: makes the order, or returns the one already made. The service also checks Quotations Edit when the yes is still to be recorded.</summary>
    [HttpPost("from-quotation/{quotationId:long}")]
    [HasPermission(Permissions.Orders, PermissionActions.Create)]
    public async Task<SalesOrderDto> Convert(long quotationId, ConvertToOrderRequest request, [FromServices] IValidator<ConvertToOrderRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await orders.ConvertAsync(quotationId, request, cancellationToken);
    }

    [HttpPut("{id:long}")]
    [HasPermission(Permissions.Orders, PermissionActions.Edit)]
    public async Task<SalesOrderDto> Update(long id, SaveSalesOrderRequest request, [FromServices] IValidator<SaveSalesOrderRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await orders.UpdateAsync(id, request, cancellationToken);
    }

    [HttpPost("{id:long}/hold")]
    [HasPermission(Permissions.Orders, PermissionActions.Edit)]
    public Task<SalesOrderDto> Hold(long id, SalesOrderActionRequest request, [FromServices] IValidator<SalesOrderActionRequest> validator, CancellationToken cancellationToken) =>
        Act(request, validator, () => orders.HoldAsync(id, request, cancellationToken), cancellationToken);

    [HttpPost("{id:long}/resume")]
    [HasPermission(Permissions.Orders, PermissionActions.Edit)]
    public Task<SalesOrderDto> Resume(long id, SalesOrderActionRequest request, [FromServices] IValidator<SalesOrderActionRequest> validator, CancellationToken cancellationToken) =>
        Act(request, validator, () => orders.ResumeAsync(id, request, cancellationToken), cancellationToken);

    [HttpPost("{id:long}/cancel")]
    [HasPermission(Permissions.Orders, PermissionActions.Edit)]
    public Task<SalesOrderDto> Cancel(long id, SalesOrderActionRequest request, [FromServices] IValidator<SalesOrderActionRequest> validator, CancellationToken cancellationToken) =>
        Act(request, validator, () => orders.CancelAsync(id, request, cancellationToken), cancellationToken);

    /// <summary>Task H.3: customer credit as the order's advance (the Create right on Receipts, like receiving money).</summary>
    [HttpPost("{id:long}/use-credit")]
    [HasPermission(Permissions.Receipts, PermissionActions.Create)]
    public async Task<SalesOrderDto> UseCredit(long id, OrderCreditRequest request, [FromServices] IValidator<OrderCreditRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await orders.UseCreditAsync(id, request, cancellationToken);
    }

    [HttpPost("{id:long}/take-off-credit")]
    [HasPermission(Permissions.Receipts, PermissionActions.Create)]
    public async Task<SalesOrderDto> TakeOffCredit(long id, OrderVersionRequest request, [FromServices] IValidator<OrderVersionRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await orders.TakeOffCreditAsync(id, request, cancellationToken);
    }

    /// <summary>Task H.3: what to ask before closing with what was sent. The service allows only full access (the Owner).</summary>
    [HttpGet("{id:long}/close-short")]
    [HasPermission(Permissions.Orders, PermissionActions.Edit)]
    public Task<CloseShortOptionsDto> CloseShortOptions(long id, CancellationToken cancellationToken) => orders.CloseShortOptionsAsync(id, cancellationToken);

    [HttpPost("{id:long}/close-short")]
    [HasPermission(Permissions.Orders, PermissionActions.Edit)]
    public async Task<SalesOrderDto> CloseShort(long id, CloseShortRequest request, [FromServices] IValidator<CloseShortRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await orders.CloseShortAsync(id, request, cancellationToken);
    }

    private static async Task<SalesOrderDto> Act(SalesOrderActionRequest request, IValidator<SalesOrderActionRequest> validator, Func<Task<SalesOrderDto>> action, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await action();
    }
}
