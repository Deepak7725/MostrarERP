using FluentValidation;
using Microsoft.AspNetCore.Mvc;
using Mostrar.Api.Auth;
using Mostrar.Application;
using Mostrar.Application.Crm;
using Mostrar.Application.Dispatch;
using Mostrar.Application.Paging;
using Mostrar.Application.Validation;
using Mostrar.Domain.Identity;

namespace Mostrar.Api.Controllers;

/// <summary>Delivery challans (task 5.1, spec §9). Data scope and the Ready / Dispatched / Delivered rules are applied by the service.</summary>
[ApiController]
[Route("api/challans")]
public sealed class ChallansController(IChallanService challans) : ControllerBase
{
    /// <param name="status">A status key ("Ready", "Dispatched", "Delivered"), or blank/"all".</param>
    [HttpGet]
    [HasPermission(Permissions.Dispatch, PermissionActions.View)]
    public Task<PagedResult<ChallanListItemDto>> List([FromQuery] PageRequest request, [FromQuery] string? status, [FromQuery] long? orderId, CancellationToken cancellationToken) =>
        challans.ListAsync(request, new ChallanListFilter(status, orderId), cancellationToken);

    [HttpGet("export")]
    [HasPermission(Permissions.Dispatch, PermissionActions.Export)]
    public async Task<FileContentResult> Export([FromQuery] PageRequest request, [FromQuery] string? status, [FromQuery] long? orderId, [FromQuery] string? columns,
        CancellationToken cancellationToken)
    {
        var file = await challans.ExportAsync(request, new ChallanListFilter(status, orderId), columns, cancellationToken);
        return File(file.Content, Application.Exporting.ExportFile.ContentType, file.FileName);
    }

    [HttpGet("statuses")]
    [HasPermission(Permissions.Dispatch, PermissionActions.View)]
    public Task<IReadOnlyList<StatusOptionDto>> Statuses(CancellationToken cancellationToken) => challans.StatusesAsync(cancellationToken);

    /// <summary>The order's Dispatch tab and the challan form: packed job cards, showrooms, and what can be made.</summary>
    [HttpGet("order/{orderId:long}")]
    [HasPermission(Permissions.Dispatch, PermissionActions.View)]
    public Task<DispatchOptionsDto> Options(long orderId, [FromQuery] long? challanId, CancellationToken cancellationToken) =>
        challans.OptionsAsync(orderId, challanId, cancellationToken);

    [HttpGet("{id:long}")]
    [HasPermission(Permissions.Dispatch, PermissionActions.View)]
    public Task<ChallanDto> Get(long id, CancellationToken cancellationToken) => challans.GetAsync(id, cancellationToken);

    [HttpGet("{id:long}/pdf")]
    [HasPermission(Permissions.Dispatch, PermissionActions.Print)]
    public async Task<FileContentResult> Pdf(long id, CancellationToken cancellationToken)
    {
        var file = await challans.PdfAsync(id, cancellationToken);
        return File(file.Content, ChallanFile.ContentType, file.FileName);
    }

    [HttpPost]
    [HasPermission(Permissions.Dispatch, PermissionActions.Create)]
    public async Task<ChallanDto> Create(SaveChallanRequest request, [FromServices] IValidator<SaveChallanRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await challans.CreateAsync(request, cancellationToken);
    }

    /// <summary>Ready: everything; Dispatched: only the transport details.</summary>
    [HttpPut("{id:long}")]
    [HasPermission(Permissions.Dispatch, PermissionActions.Edit)]
    public async Task<ChallanDto> Update(long id, SaveChallanRequest request, [FromServices] IValidator<SaveChallanRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await challans.UpdateAsync(id, request, cancellationToken);
    }

    /// <summary>Ready → Dispatched: its job cards become Done and the order follows.</summary>
    [HttpPost("{id:long}/dispatch")]
    [HasPermission(Permissions.Dispatch, PermissionActions.Edit)]
    public Task<ChallanDto> Dispatch(long id, ChallanActionRequest request, CancellationToken cancellationToken) => challans.DispatchAsync(id, request, cancellationToken);

    [HttpPost("{id:long}/deliver")]
    [HasPermission(Permissions.Dispatch, PermissionActions.Edit)]
    public async Task<ChallanDto> Deliver(long id, DeliverChallanRequest request, [FromServices] IValidator<DeliverChallanRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await challans.DeliverAsync(id, request, cancellationToken);
    }

    /// <summary>The Dispatch WhatsApp message (Settings → Templates) for the customer; noted in Activity.</summary>
    [HttpPost("{id:long}/message")]
    [HasPermission(Permissions.Dispatch, PermissionActions.Edit)]
    public Task<DispatchMessageDto> Message(long id, CancellationToken cancellationToken) => challans.MessageAsync(id, cancellationToken);

    [HttpDelete("{id:long}")]
    [HasPermission(Permissions.Dispatch, PermissionActions.Delete)]
    public async Task<IActionResult> Delete(long id, CancellationToken cancellationToken)
    {
        await challans.DeleteAsync(id, cancellationToken);
        return NoContent();
    }
}

/// <summary>Installation visits (task 5.1, spec §9). Photos are the record's attachments (api/records/installation/{id}/attachments).</summary>
[ApiController]
[Route("api/installations")]
public sealed class InstallationsController(IInstallationService installations) : ControllerBase
{
    /// <param name="status">A status key ("Planned", "Done"), or blank/"all".</param>
    [HttpGet]
    [HasPermission(Permissions.Dispatch, PermissionActions.View)]
    public Task<PagedResult<InstallationListItemDto>> List([FromQuery] PageRequest request, [FromQuery] string? status, [FromQuery] long? orderId, CancellationToken cancellationToken) =>
        installations.ListAsync(request, new InstallationListFilter(status, orderId), cancellationToken);

    [HttpGet("export")]
    [HasPermission(Permissions.Dispatch, PermissionActions.Export)]
    public async Task<FileContentResult> Export([FromQuery] PageRequest request, [FromQuery] string? status, [FromQuery] long? orderId, [FromQuery] string? columns,
        CancellationToken cancellationToken)
    {
        var file = await installations.ExportAsync(request, new InstallationListFilter(status, orderId), columns, cancellationToken);
        return File(file.Content, Application.Exporting.ExportFile.ContentType, file.FileName);
    }

    [HttpGet("statuses")]
    [HasPermission(Permissions.Dispatch, PermissionActions.View)]
    public Task<IReadOnlyList<StatusOptionDto>> Statuses(CancellationToken cancellationToken) => installations.StatusesAsync(cancellationToken);

    [HttpGet("{id:long}")]
    [HasPermission(Permissions.Dispatch, PermissionActions.View)]
    public Task<InstallationDto> Get(long id, CancellationToken cancellationToken) => installations.GetAsync(id, cancellationToken);

    [HttpPost]
    [HasPermission(Permissions.Dispatch, PermissionActions.Create)]
    public async Task<InstallationDto> Create(SaveInstallationRequest request, [FromServices] IValidator<SaveInstallationRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await installations.CreateAsync(request, cancellationToken);
    }

    [HttpPut("{id:long}")]
    [HasPermission(Permissions.Dispatch, PermissionActions.Edit)]
    public async Task<InstallationDto> Update(long id, SaveInstallationRequest request, [FromServices] IValidator<SaveInstallationRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await installations.UpdateAsync(id, request, cancellationToken);
    }

    /// <summary>Planned → Done (needs a photo); the order follows (Installed, then Closed when paid).</summary>
    [HttpPost("{id:long}/done")]
    [HasPermission(Permissions.Dispatch, PermissionActions.Edit)]
    public async Task<InstallationDto> Done(long id, InstallationDoneRequest request, [FromServices] IValidator<InstallationDoneRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await installations.MarkDoneAsync(id, request, cancellationToken);
    }

    [HttpDelete("{id:long}")]
    [HasPermission(Permissions.Dispatch, PermissionActions.Delete)]
    public async Task<IActionResult> Delete(long id, CancellationToken cancellationToken)
    {
        await installations.DeleteAsync(id, cancellationToken);
        return NoContent();
    }
}
