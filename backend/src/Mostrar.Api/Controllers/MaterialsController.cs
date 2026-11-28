using FluentValidation;
using Microsoft.AspNetCore.Mvc;
using Mostrar.Api.Auth;
using Mostrar.Application;
using Mostrar.Application.Inventory;
using Mostrar.Application.Paging;
using Mostrar.Application.Validation;
using Mostrar.Domain.Identity;

namespace Mostrar.Api.Controllers;

/// <summary>Materials, opening stock and the stock ledger (task 3.1, spec §8). Cost figures are hidden by [CostField].</summary>
[ApiController]
[Route("api/materials")]
public sealed class MaterialsController(IMaterialService materials) : ControllerBase
{
    /// <param name="lowStock">Only materials at or below their minimum stock.</param>
    /// <param name="showInactive">Also list switched-off materials.</param>
    [HttpGet]
    [HasPermission(Permissions.Materials, PermissionActions.View)]
    public Task<PagedResult<MaterialListItemDto>> List(
        [FromQuery] PageRequest request,
        [FromQuery] long? categoryId,
        [FromQuery] bool lowStock,
        [FromQuery] bool showInactive,
        CancellationToken cancellationToken) =>
        materials.ListAsync(request, new MaterialListFilter(categoryId, lowStock, showInactive), cancellationToken);

    /// <summary>Excel file of the list as filtered on screen (cost columns only for people with See cost).</summary>
    [HttpGet("export")]
    [HasPermission(Permissions.Materials, PermissionActions.Export)]
    public async Task<FileContentResult> Export(
        [FromQuery] PageRequest request,
        [FromQuery] long? categoryId,
        [FromQuery] bool lowStock,
        [FromQuery] bool showInactive,
        [FromQuery] string? columns,
        CancellationToken cancellationToken)
    {
        var file = await materials.ExportAsync(request, new MaterialListFilter(categoryId, lowStock, showInactive), columns, cancellationToken);
        return File(file.Content, Application.Exporting.ExportFile.ContentType, file.FileName);
    }

    [HttpGet("options")]
    [HasPermission(Permissions.Materials, PermissionActions.View)]
    public Task<MaterialOptionsDto> Options(CancellationToken cancellationToken) => materials.OptionsAsync(cancellationToken);

    [HttpGet("{id:long}")]
    [HasPermission(Permissions.Materials, PermissionActions.View)]
    public Task<MaterialDto> Get(long id, CancellationToken cancellationToken) => materials.GetAsync(id, cancellationToken);

    /// <summary>The stock ledger, newest line first, with the balance after each line.</summary>
    [HttpGet("{id:long}/ledger")]
    [HasPermission(Permissions.Materials, PermissionActions.View)]
    public Task<PagedResult<StockLedgerLineDto>> Ledger(long id, [FromQuery] PageRequest request, CancellationToken cancellationToken) =>
        materials.LedgerAsync(id, request, cancellationToken);

    [HttpPost]
    [HasPermission(Permissions.Materials, PermissionActions.Create)]
    public async Task<MaterialDto> Create(SaveMaterialRequest request, [FromServices] IValidator<SaveMaterialRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await materials.CreateAsync(request, cancellationToken);
    }

    [HttpPut("{id:long}")]
    [HasPermission(Permissions.Materials, PermissionActions.Edit)]
    public async Task<MaterialDto> Update(long id, SaveMaterialRequest request, [FromServices] IValidator<SaveMaterialRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await materials.UpdateAsync(id, request, cancellationToken);
    }

    /// <summary>Stock adjustment (task 3.4): Owner only, a reason is required. Quantity above 0 adds, below 0 removes.</summary>
    [HttpPost("{id:long}/adjust")]
    [HasPermission(Permissions.Materials, PermissionActions.Edit)]
    public async Task<NoContentResult> Adjust(
        long id,
        StockAdjustmentRequest request,
        [FromServices] IStockMoveService moves,
        [FromServices] IValidator<StockAdjustmentRequest> validator,
        CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        await moves.AdjustAsync(id, request, cancellationToken);
        return NoContent();
    }
}
