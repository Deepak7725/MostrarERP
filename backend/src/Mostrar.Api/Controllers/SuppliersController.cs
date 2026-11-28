using FluentValidation;
using Microsoft.AspNetCore.Mvc;
using Mostrar.Api.Auth;
using Mostrar.Application;
using Mostrar.Application.Paging;
using Mostrar.Application.Purchase;
using Mostrar.Application.Validation;
using Mostrar.Domain.Identity;

namespace Mostrar.Api.Controllers;

/// <summary>Suppliers (task 3.2, spec §8).</summary>
[ApiController]
[Route("api/suppliers")]
public sealed class SuppliersController(ISupplierService suppliers) : ControllerBase
{
    /// <param name="showInactive">Also list switched-off suppliers.</param>
    [HttpGet]
    [HasPermission(Permissions.Suppliers, PermissionActions.View)]
    public Task<PagedResult<SupplierListItemDto>> List([FromQuery] PageRequest request, [FromQuery] bool showInactive, CancellationToken cancellationToken) =>
        suppliers.ListAsync(request, new SupplierListFilter(showInactive), cancellationToken);

    [HttpGet("export")]
    [HasPermission(Permissions.Suppliers, PermissionActions.Export)]
    public async Task<FileContentResult> Export([FromQuery] PageRequest request, [FromQuery] bool showInactive, [FromQuery] string? columns, CancellationToken cancellationToken)
    {
        var file = await suppliers.ExportAsync(request, new SupplierListFilter(showInactive), columns, cancellationToken);
        return File(file.Content, Application.Exporting.ExportFile.ContentType, file.FileName);
    }

    [HttpGet("{id:long}")]
    [HasPermission(Permissions.Suppliers, PermissionActions.View)]
    public Task<SupplierDto> Get(long id, CancellationToken cancellationToken) => suppliers.GetAsync(id, cancellationToken);

    [HttpPost]
    [HasPermission(Permissions.Suppliers, PermissionActions.Create)]
    public async Task<SupplierDto> Create(SaveSupplierRequest request, [FromServices] IValidator<SaveSupplierRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await suppliers.CreateAsync(request, cancellationToken);
    }

    [HttpPut("{id:long}")]
    [HasPermission(Permissions.Suppliers, PermissionActions.Edit)]
    public async Task<SupplierDto> Update(long id, SaveSupplierRequest request, [FromServices] IValidator<SaveSupplierRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await suppliers.UpdateAsync(id, request, cancellationToken);
    }
}
