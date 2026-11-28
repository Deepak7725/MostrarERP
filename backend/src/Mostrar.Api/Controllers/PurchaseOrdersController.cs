using FluentValidation;
using Microsoft.AspNetCore.Mvc;
using Mostrar.Api.Auth;
using Mostrar.Application;
using Mostrar.Application.Paging;
using Mostrar.Application.Purchase;
using Mostrar.Application.Validation;
using Mostrar.Domain.Identity;

namespace Mostrar.Api.Controllers;

/// <summary>Purchase orders (task 3.2, spec §8). Data scope and the status rules are applied by the service.</summary>
[ApiController]
[Route("api/purchase-orders")]
public sealed class PurchaseOrdersController(IPurchaseOrderService orders) : ControllerBase
{
    /// <param name="status">A status key, or blank for all.</param>
    [HttpGet]
    [HasPermission(Permissions.PurchaseOrders, PermissionActions.View)]
    public Task<PagedResult<PurchaseOrderListItemDto>> List([FromQuery] PageRequest request, [FromQuery] string? status, [FromQuery] long? supplierId, CancellationToken cancellationToken) =>
        orders.ListAsync(request, new PurchaseOrderListFilter(status, supplierId), cancellationToken);

    [HttpGet("export")]
    [HasPermission(Permissions.PurchaseOrders, PermissionActions.Export)]
    public async Task<FileContentResult> Export([FromQuery] PageRequest request, [FromQuery] string? status, [FromQuery] long? supplierId, [FromQuery] string? columns, CancellationToken cancellationToken)
    {
        var file = await orders.ExportAsync(request, new PurchaseOrderListFilter(status, supplierId), columns, cancellationToken);
        return File(file.Content, Application.Exporting.ExportFile.ContentType, file.FileName);
    }

    [HttpGet("options")]
    [HasPermission(Permissions.PurchaseOrders, PermissionActions.View)]
    public Task<PurchaseOrderOptionsDto> Options(CancellationToken cancellationToken) => orders.OptionsAsync(cancellationToken);

    /// <summary>Live totals for the editor (nothing is saved).</summary>
    [HttpPost("preview")]
    [HasPermission(Permissions.PurchaseOrders, PermissionActions.View)]
    public async Task<PurchaseOrderPreviewDto> Preview(PurchaseOrderPreviewRequest request, [FromServices] IValidator<PurchaseOrderPreviewRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await orders.PreviewAsync(request, cancellationToken);
    }

    [HttpGet("{id:long}")]
    [HasPermission(Permissions.PurchaseOrders, PermissionActions.View)]
    public Task<PurchaseOrderDto> Get(long id, CancellationToken cancellationToken) => orders.GetAsync(id, cancellationToken);

    /// <summary>The purchase order as a PDF (a Draft or Pending one carries a DRAFT mark).</summary>
    [HttpGet("{id:long}/pdf")]
    [HasPermission(Permissions.PurchaseOrders, PermissionActions.Print)]
    public async Task<FileContentResult> Pdf(long id, [FromServices] IPurchaseOrderDocuments documents, CancellationToken cancellationToken)
    {
        var file = await documents.PdfAsync(id, cancellationToken);
        return File(file.Content, PurchaseOrderFile.ContentType, file.FileName);
    }

    /// <summary>The filled-in WhatsApp and email texts for the Send box (nothing is saved).</summary>
    [HttpGet("{id:long}/share")]
    [HasPermission(Permissions.PurchaseOrders, PermissionActions.Edit)]
    public Task<PurchaseOrderShareDto> Share(long id, [FromServices] IPurchaseOrderDocuments documents, CancellationToken cancellationToken) =>
        documents.ShareAsync(id, cancellationToken);

    [HttpPost]
    [HasPermission(Permissions.PurchaseOrders, PermissionActions.Create)]
    public async Task<PurchaseOrderDto> Create(SavePurchaseOrderRequest request, [FromServices] IValidator<SavePurchaseOrderRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await orders.CreateAsync(request, cancellationToken);
    }

    [HttpPut("{id:long}")]
    [HasPermission(Permissions.PurchaseOrders, PermissionActions.Edit)]
    public async Task<PurchaseOrderDto> Update(long id, SavePurchaseOrderRequest request, [FromServices] IValidator<SavePurchaseOrderRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await orders.UpdateAsync(id, request, cancellationToken);
    }

    /// <summary>Draft → Approved, or Pending approval when the total is above the person's PO approval limit.</summary>
    [HttpPost("{id:long}/submit")]
    [HasPermission(Permissions.PurchaseOrders, PermissionActions.Edit)]
    public Task<PurchaseOrderDto> Submit(long id, PurchaseOrderActionRequest request, [FromServices] IValidator<PurchaseOrderActionRequest> validator, CancellationToken cancellationToken) =>
        Act(request, validator, () => orders.SubmitAsync(id, request, cancellationToken), cancellationToken);

    [HttpPost("{id:long}/approve")]
    [HasPermission(Permissions.PurchaseOrders, PermissionActions.Approve)]
    public Task<PurchaseOrderDto> Approve(long id, PurchaseOrderActionRequest request, [FromServices] IValidator<PurchaseOrderActionRequest> validator, CancellationToken cancellationToken) =>
        Act(request, validator, () => orders.ApproveAsync(id, request, cancellationToken), cancellationToken);

    [HttpPost("{id:long}/return")]
    [HasPermission(Permissions.PurchaseOrders, PermissionActions.Approve)]
    public Task<PurchaseOrderDto> Return(long id, PurchaseOrderActionRequest request, [FromServices] IValidator<PurchaseOrderActionRequest> validator, CancellationToken cancellationToken) =>
        Act(request, validator, () => orders.ReturnAsync(id, request, cancellationToken), cancellationToken);

    [HttpPost("{id:long}/sent")]
    [HasPermission(Permissions.PurchaseOrders, PermissionActions.Edit)]
    public Task<PurchaseOrderDto> MarkSent(long id, PurchaseOrderActionRequest request, [FromServices] IValidator<PurchaseOrderActionRequest> validator, CancellationToken cancellationToken) =>
        Act(request, validator, () => orders.MarkSentAsync(id, request, cancellationToken), cancellationToken);

    [HttpPost("{id:long}/cancel")]
    [HasPermission(Permissions.PurchaseOrders, PermissionActions.Edit)]
    public Task<PurchaseOrderDto> Cancel(long id, PurchaseOrderActionRequest request, [FromServices] IValidator<PurchaseOrderActionRequest> validator, CancellationToken cancellationToken) =>
        Act(request, validator, () => orders.CancelAsync(id, request, cancellationToken), cancellationToken);

    /// <summary>Part received / Received → Closed.</summary>
    [HttpPost("{id:long}/close")]
    [HasPermission(Permissions.PurchaseOrders, PermissionActions.Approve)]
    public Task<PurchaseOrderDto> Close(long id, PurchaseOrderActionRequest request, [FromServices] IValidator<PurchaseOrderActionRequest> validator, CancellationToken cancellationToken) =>
        Act(request, validator, () => orders.CloseAsync(id, request, cancellationToken), cancellationToken);

    [HttpDelete("{id:long}")]
    [HasPermission(Permissions.PurchaseOrders, PermissionActions.Delete)]
    public async Task<IActionResult> Delete(long id, CancellationToken cancellationToken)
    {
        await orders.DeleteAsync(id, cancellationToken);
        return NoContent();
    }

    private static async Task<PurchaseOrderDto> Act(PurchaseOrderActionRequest request, IValidator<PurchaseOrderActionRequest> validator, Func<Task<PurchaseOrderDto>> action, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await action();
    }
}
