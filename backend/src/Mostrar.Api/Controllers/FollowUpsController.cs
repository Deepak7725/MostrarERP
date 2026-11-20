using FluentValidation;
using Microsoft.AspNetCore.Mvc;
using Mostrar.Api.Auth;
using Mostrar.Application;
using Mostrar.Application.Crm;
using Mostrar.Application.Validation;
using Mostrar.Domain.Identity;

namespace Mostrar.Api.Controllers;

/// <summary>My follow-ups (task 1.3, spec §3): the lead's next follow-up date, on the "Follow-ups" permission row.</summary>
[ApiController]
[Route("api/follow-ups")]
public sealed class FollowUpsController(ILeadService leads) : ControllerBase
{
    /// <summary>Open leads due up to 7 days ahead (overdue included), oldest date first.</summary>
    [HttpGet]
    [HasPermission(Permissions.FollowUps, PermissionActions.View)]
    public Task<FollowUpsDto> List([FromQuery] long? assignedToId, CancellationToken cancellationToken) =>
        leads.FollowUpsAsync(assignedToId, cancellationToken);

    [HttpGet("options")]
    [HasPermission(Permissions.FollowUps, PermissionActions.View)]
    public Task<FollowUpOptionsDto> Options(CancellationToken cancellationToken) => leads.FollowUpOptionsAsync(cancellationToken);

    /// <summary>The follow-up on this lead is done: log it, change the status if asked, set the next date.</summary>
    [HttpPost("{id:long}/done")]
    [HasPermission(Permissions.FollowUps, PermissionActions.Edit)]
    public async Task<IActionResult> Done(long id, FollowUpDoneRequest request, [FromServices] IValidator<FollowUpDoneRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        await leads.FollowUpDoneAsync(id, request, cancellationToken);
        return NoContent();
    }
}
