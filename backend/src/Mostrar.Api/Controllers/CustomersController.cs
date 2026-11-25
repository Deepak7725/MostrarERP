using FluentValidation;
using Microsoft.AspNetCore.Mvc;
using Mostrar.Api.Auth;
using Mostrar.Application;
using Mostrar.Application.Crm;
using Mostrar.Application.Paging;
using Mostrar.Application.Validation;
using Mostrar.Domain.Identity;

namespace Mostrar.Api.Controllers;

/// <summary>Customers, their contacts and showrooms (task 1.4, spec §3). Data scope is applied by the service.</summary>
[ApiController]
[Route("api/customers")]
public sealed class CustomersController(ICustomerService customers) : ControllerBase
{
    /// <param name="showInactive">Also list switched-off customers.</param>
    [HttpGet]
    [HasPermission(Permissions.Customers, PermissionActions.View)]
    public Task<PagedResult<CustomerListItemDto>> List(
        [FromQuery] PageRequest request,
        [FromQuery] long? assignedToId,
        [FromQuery] bool showInactive,
        CancellationToken cancellationToken) =>
        customers.ListAsync(request, new CustomerListFilter(assignedToId, showInactive), cancellationToken);

    /// <summary>Excel file of the list as filtered on screen.</summary>
    [HttpGet("export")]
    [HasPermission(Permissions.Customers, PermissionActions.Export)]
    public async Task<FileContentResult> Export(
        [FromQuery] PageRequest request,
        [FromQuery] long? assignedToId,
        [FromQuery] bool showInactive,
        [FromQuery] string? columns,
        CancellationToken cancellationToken)
    {
        var file = await customers.ExportAsync(request, new CustomerListFilter(assignedToId, showInactive), columns, cancellationToken);
        return File(file.Content, Application.Exporting.ExportFile.ContentType, file.FileName);
    }

    [HttpGet("options")]
    [HasPermission(Permissions.Customers, PermissionActions.View)]
    public Task<CustomerOptionsDto> Options(CancellationToken cancellationToken) => customers.OptionsAsync(cancellationToken);

    /// <summary>Customers with a contact on this mobile or with this GSTIN, for the "link or create new" warning.</summary>
    [HttpGet("matches")]
    [HasPermission(Permissions.Customers, PermissionActions.View)]
    public Task<IReadOnlyList<CustomerMatchDto>> Matches([FromQuery] string? mobile, [FromQuery] string? gstin, [FromQuery] long? exceptId, CancellationToken cancellationToken) =>
        customers.FindMatchesAsync(mobile, gstin, exceptId, cancellationToken);

    [HttpGet("{id:long}")]
    [HasPermission(Permissions.Customers, PermissionActions.View)]
    public Task<CustomerDto> Get(long id, CancellationToken cancellationToken) => customers.GetAsync(id, cancellationToken);

    [HttpGet("{id:long}/leads")]
    [HasPermission(Permissions.Customers, PermissionActions.View)]
    public Task<IReadOnlyList<CustomerLeadDto>> Leads(long id, CancellationToken cancellationToken) => customers.LeadsAsync(id, cancellationToken);

    [HttpPost]
    [HasPermission(Permissions.Customers, PermissionActions.Create)]
    public async Task<CustomerDto> Create(NewCustomerRequest request, [FromServices] IValidator<NewCustomerRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await customers.CreateAsync(request, cancellationToken);
    }

    [HttpPut("{id:long}")]
    [HasPermission(Permissions.Customers, PermissionActions.Edit)]
    public async Task<CustomerDto> Update(long id, SaveCustomerRequest request, [FromServices] IValidator<SaveCustomerRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await customers.UpdateAsync(id, request, cancellationToken);
    }

    [HttpPost("{id:long}/contacts")]
    [HasPermission(Permissions.Customers, PermissionActions.Edit)]
    public async Task<CustomerDto> AddContact(long id, SaveContactRequest request, [FromServices] IValidator<SaveContactRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await customers.AddContactAsync(id, request, cancellationToken);
    }

    [HttpPut("{id:long}/contacts/{contactId:long}")]
    [HasPermission(Permissions.Customers, PermissionActions.Edit)]
    public async Task<CustomerDto> UpdateContact(long id, long contactId, SaveContactRequest request, [FromServices] IValidator<SaveContactRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await customers.UpdateContactAsync(id, contactId, request, cancellationToken);
    }

    [HttpDelete("{id:long}/contacts/{contactId:long}")]
    [HasPermission(Permissions.Customers, PermissionActions.Edit)]
    public Task<CustomerDto> DeleteContact(long id, long contactId, CancellationToken cancellationToken) =>
        customers.DeleteContactAsync(id, contactId, cancellationToken);

    [HttpPost("{id:long}/showrooms")]
    [HasPermission(Permissions.Customers, PermissionActions.Edit)]
    public async Task<CustomerDto> AddShowroom(long id, SaveShowroomRequest request, [FromServices] IValidator<SaveShowroomRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await customers.AddShowroomAsync(id, request, cancellationToken);
    }

    [HttpPut("{id:long}/showrooms/{showroomId:long}")]
    [HasPermission(Permissions.Customers, PermissionActions.Edit)]
    public async Task<CustomerDto> UpdateShowroom(long id, long showroomId, SaveShowroomRequest request, [FromServices] IValidator<SaveShowroomRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await customers.UpdateShowroomAsync(id, showroomId, request, cancellationToken);
    }

    [HttpDelete("{id:long}/showrooms/{showroomId:long}")]
    [HasPermission(Permissions.Customers, PermissionActions.Edit)]
    public Task<CustomerDto> DeleteShowroom(long id, long showroomId, CancellationToken cancellationToken) =>
        customers.DeleteShowroomAsync(id, showroomId, cancellationToken);
}
