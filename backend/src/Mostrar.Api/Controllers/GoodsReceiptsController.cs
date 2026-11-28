using FluentValidation;
using Microsoft.AspNetCore.Mvc;
using Mostrar.Api.Auth;
using Mostrar.Application;
using Mostrar.Application.Paging;
using Mostrar.Application.Purchase;
using Mostrar.Application.Validation;
using Mostrar.Domain.Identity;

namespace Mostrar.Api.Controllers;

/// <summary>Goods receipts (task 3.3, spec §8). Data scope and the Draft / Posted rules are applied by the service.</summary>
[ApiController]
[Route("api/goods-receipts")]
public sealed class GoodsReceiptsController(IGoodsReceiptService receipts) : ControllerBase
{
    /// <param name="status">Draft or Posted, or blank for all.</param>
    [HttpGet]
    [HasPermission(Permissions.GoodsReceipts, PermissionActions.View)]
    public Task<PagedResult<GoodsReceiptListItemDto>> List([FromQuery] PageRequest request, [FromQuery] string? status, [FromQuery] long? supplierId, [FromQuery] long? purchaseOrderId, CancellationToken cancellationToken) =>
        receipts.ListAsync(request, new GoodsReceiptListFilter(status, supplierId, purchaseOrderId), cancellationToken);

    [HttpGet("export")]
    [HasPermission(Permissions.GoodsReceipts, PermissionActions.Export)]
    public async Task<FileContentResult> Export([FromQuery] PageRequest request, [FromQuery] string? status, [FromQuery] long? supplierId, [FromQuery] long? purchaseOrderId, [FromQuery] string? columns, CancellationToken cancellationToken)
    {
        var file = await receipts.ExportAsync(request, new GoodsReceiptListFilter(status, supplierId, purchaseOrderId), columns, cancellationToken);
        return File(file.Content, Application.Exporting.ExportFile.ContentType, file.FileName);
    }

    [HttpGet("options")]
    [HasPermission(Permissions.GoodsReceipts, PermissionActions.View)]
    public Task<GoodsReceiptOptionsDto> Options(CancellationToken cancellationToken) => receipts.OptionsAsync(cancellationToken);

    /// <summary>The open lines of a purchase order, to start a receipt from.</summary>
    [HttpGet("order/{purchaseOrderId:long}")]
    [HasPermission(Permissions.GoodsReceipts, PermissionActions.Create)]
    public Task<GoodsReceiptOrderDto> OrderBalance(long purchaseOrderId, CancellationToken cancellationToken) => receipts.OrderBalanceAsync(purchaseOrderId, cancellationToken);

    [HttpGet("{id:long}")]
    [HasPermission(Permissions.GoodsReceipts, PermissionActions.View)]
    public Task<GoodsReceiptDto> Get(long id, CancellationToken cancellationToken) => receipts.GetAsync(id, cancellationToken);

    [HttpPost]
    [HasPermission(Permissions.GoodsReceipts, PermissionActions.Create)]
    public async Task<GoodsReceiptDto> Create(SaveGoodsReceiptRequest request, [FromServices] IValidator<SaveGoodsReceiptRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await receipts.CreateAsync(request, cancellationToken);
    }

    [HttpPut("{id:long}")]
    [HasPermission(Permissions.GoodsReceipts, PermissionActions.Edit)]
    public async Task<GoodsReceiptDto> Update(long id, SaveGoodsReceiptRequest request, [FromServices] IValidator<SaveGoodsReceiptRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await receipts.UpdateAsync(id, request, cancellationToken);
    }

    /// <summary>Draft → Posted: stock goes up by the accepted quantities.</summary>
    [HttpPost("{id:long}/post")]
    [HasPermission(Permissions.GoodsReceipts, PermissionActions.Edit)]
    public Task<GoodsReceiptDto> Post(long id, GoodsReceiptActionRequest request, CancellationToken cancellationToken) => receipts.PostAsync(id, request, cancellationToken);

    [HttpDelete("{id:long}")]
    [HasPermission(Permissions.GoodsReceipts, PermissionActions.Delete)]
    public async Task<IActionResult> Delete(long id, CancellationToken cancellationToken)
    {
        await receipts.DeleteAsync(id, cancellationToken);
        return NoContent();
    }
}
