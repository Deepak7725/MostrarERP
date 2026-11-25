using FluentValidation;
using Microsoft.AspNetCore.Mvc;
using Mostrar.Api.Auth;
using Mostrar.Application;
using Mostrar.Application.Crm;
using Mostrar.Application.Paging;
using Mostrar.Application.Validation;
using Mostrar.Domain.Identity;

namespace Mostrar.Api.Controllers;

/// <summary>Leads (task 1.2, spec §3). Data scope is applied by the service.</summary>
[ApiController]
[Route("api/leads")]
public sealed class LeadsController(ILeadService leads) : ControllerBase
{
    /// <param name="status">A status key, "open" (default) or "all".</param>
    [HttpGet]
    [HasPermission(Permissions.Leads, PermissionActions.View)]
    public Task<PagedResult<LeadListItemDto>> List(
        [FromQuery] PageRequest request,
        [FromQuery] string? status,
        [FromQuery] long? sourceId,
        [FromQuery] long? assignedToId,
        CancellationToken cancellationToken) =>
        leads.ListAsync(request, new LeadListFilter(status, sourceId, assignedToId), cancellationToken);

    /// <summary>Excel file of the list as filtered on screen.</summary>
    [HttpGet("export")]
    [HasPermission(Permissions.Leads, PermissionActions.Export)]
    public async Task<FileContentResult> Export(
        [FromQuery] PageRequest request,
        [FromQuery] string? status,
        [FromQuery] long? sourceId,
        [FromQuery] long? assignedToId,
        [FromQuery] string? columns,
        CancellationToken cancellationToken)
    {
        var file = await leads.ExportAsync(request, new LeadListFilter(status, sourceId, assignedToId), columns, cancellationToken);
        return File(file.Content, Application.Exporting.ExportFile.ContentType, file.FileName);
    }

    [HttpGet("options")]
    [HasPermission(Permissions.Leads, PermissionActions.View)]
    public Task<LeadOptionsDto> Options(CancellationToken cancellationToken) => leads.OptionsAsync(cancellationToken);

    /// <summary>Other leads with this mobile number, for the duplicate warning on the form.</summary>
    [HttpGet("by-mobile")]
    [HasPermission(Permissions.Leads, PermissionActions.View)]
    public Task<IReadOnlyList<DuplicateLeadDto>> ByMobile([FromQuery] string? mobile, [FromQuery] long? exceptId, CancellationToken cancellationToken) =>
        leads.FindByMobileAsync(mobile, exceptId, cancellationToken);

    [HttpGet("{id:long}")]
    [HasPermission(Permissions.Leads, PermissionActions.View)]
    public Task<LeadDto> Get(long id, CancellationToken cancellationToken) => leads.GetAsync(id, cancellationToken);

    [HttpPost]
    [HasPermission(Permissions.Leads, PermissionActions.Create)]
    public async Task<LeadDto> Create(SaveLeadRequest request, [FromServices] IValidator<SaveLeadRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await leads.CreateAsync(request, cancellationToken);
    }

    [HttpPut("{id:long}")]
    [HasPermission(Permissions.Leads, PermissionActions.Edit)]
    public async Task<LeadDto> Update(long id, SaveLeadRequest request, [FromServices] IValidator<SaveLeadRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await leads.UpdateAsync(id, request, cancellationToken);
    }

    [HttpPost("{id:long}/status")]
    [HasPermission(Permissions.Leads, PermissionActions.Edit)]
    public async Task<LeadDto> ChangeStatus(long id, ChangeLeadStatusRequest request, [FromServices] IValidator<ChangeLeadStatusRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await leads.ChangeStatusAsync(id, request, cancellationToken);
    }

    /// <summary>Converts the lead to a new or an existing customer and marks it Won (task 1.4).</summary>
    [HttpPost("{id:long}/convert")]
    [HasPermission(Permissions.Leads, PermissionActions.Edit)]
    [HasPermission(Permissions.Customers, PermissionActions.Create)]
    public async Task<ConvertLeadResultDto> Convert(
        long id,
        ConvertLeadRequest request,
        [FromServices] IValidator<ConvertLeadRequest> validator,
        [FromServices] ICustomerService customers,
        CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await customers.ConvertLeadAsync(id, request, cancellationToken);
    }

    [HttpDelete("{id:long}")]
    [HasPermission(Permissions.Leads, PermissionActions.Delete)]
    public async Task<IActionResult> Delete(long id, CancellationToken cancellationToken)
    {
        await leads.DeleteAsync(id, cancellationToken);
        return NoContent();
    }
}
