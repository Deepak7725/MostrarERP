using FluentValidation;
using Microsoft.AspNetCore.Mvc;
using Mostrar.Api.Auth;
using Mostrar.Application;
using Mostrar.Application.Catalogue;
using Mostrar.Application.Paging;
using Mostrar.Application.Validation;
using Mostrar.Domain.Identity;

namespace Mostrar.Api.Controllers;

/// <summary>Products and their sizes, photos and bulk price update (task 1.6, spec §4). Cost prices are hidden by [CostField].</summary>
[ApiController]
[Route("api/products")]
public sealed class ProductsController(IProductService products) : ControllerBase
{
    /// <param name="showInactive">Also list switched-off products.</param>
    [HttpGet]
    [HasPermission(Permissions.Products, PermissionActions.View)]
    public Task<PagedResult<ProductListItemDto>> List(
        [FromQuery] PageRequest request,
        [FromQuery] long? categoryId,
        [FromQuery] long? modelId,
        [FromQuery] bool showInactive,
        CancellationToken cancellationToken) =>
        products.ListAsync(request, new ProductListFilter(categoryId, modelId, showInactive), cancellationToken);

    /// <summary>Excel file of the list as filtered on screen (no cost columns).</summary>
    [HttpGet("export")]
    [HasPermission(Permissions.Products, PermissionActions.Export)]
    public async Task<FileContentResult> Export(
        [FromQuery] PageRequest request,
        [FromQuery] long? categoryId,
        [FromQuery] long? modelId,
        [FromQuery] bool showInactive,
        [FromQuery] string? columns,
        CancellationToken cancellationToken)
    {
        var file = await products.ExportAsync(request, new ProductListFilter(categoryId, modelId, showInactive), columns, cancellationToken);
        return File(file.Content, Application.Exporting.ExportFile.ContentType, file.FileName);
    }

    [HttpGet("options")]
    [HasPermission(Permissions.Products, PermissionActions.View)]
    public Task<ProductOptionsDto> Options(CancellationToken cancellationToken) => products.OptionsAsync(cancellationToken);

    [HttpGet("{id:long}")]
    [HasPermission(Permissions.Products, PermissionActions.View)]
    public Task<ProductDto> Get(long id, CancellationToken cancellationToken) => products.GetAsync(id, cancellationToken);

    [HttpPost]
    [HasPermission(Permissions.Products, PermissionActions.Create)]
    public async Task<ProductDto> Create(SaveProductRequest request, [FromServices] IValidator<SaveProductRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await products.CreateAsync(request, cancellationToken);
    }

    [HttpPut("{id:long}")]
    [HasPermission(Permissions.Products, PermissionActions.Edit)]
    public async Task<ProductDto> Update(long id, SaveProductRequest request, [FromServices] IValidator<SaveProductRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await products.UpdateAsync(id, request, cancellationToken);
    }

    [HttpPut("{id:long}/main-photo")]
    [HasPermission(Permissions.Products, PermissionActions.Edit)]
    public Task<ProductDto> SetMainPhoto(long id, SetMainPhotoRequest request, CancellationToken cancellationToken) =>
        products.SetMainPhotoAsync(id, request.AttachmentId, cancellationToken);

    /// <summary>Shows what a % change would do; saves nothing.</summary>
    [HttpPost("price-update/preview")]
    [HasPermission(Permissions.Products, PermissionActions.Edit)]
    public async Task<PriceUpdatePreviewDto> PreviewPriceUpdate(PriceUpdateRequest request, [FromServices] IValidator<PriceUpdateRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await products.PreviewPriceUpdateAsync(request, cancellationToken);
    }

    [HttpPost("price-update")]
    [HasPermission(Permissions.Products, PermissionActions.Edit)]
    public async Task<PriceUpdateResultDto> ApplyPriceUpdate(ApplyPriceUpdateRequest request, [FromServices] IValidator<ApplyPriceUpdateRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await products.ApplyPriceUpdateAsync(request, cancellationToken);
    }
}
