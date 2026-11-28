using FluentValidation;
using Microsoft.AspNetCore.Mvc;
using Mostrar.Api.Auth;
using Mostrar.Application;
using Mostrar.Application.Inventory;
using Mostrar.Application.Validation;
using Mostrar.Domain.Identity;

namespace Mostrar.Api.Controllers;

/// <summary>Material issued to and returned from a job card (task 3.4). Seen with the job card; moved with Edit on Materials.</summary>
[ApiController]
[Route("api/job-cards/{id:long}/materials")]
public sealed class JobMaterialsController(IStockMoveService moves) : ControllerBase
{
    [HttpGet]
    [HasPermission(Permissions.JobCards, PermissionActions.View)]
    public Task<JobMaterialsDto> Get(long id, CancellationToken cancellationToken) => moves.JobMaterialsAsync(id, cancellationToken);

    [HttpPost("issue")]
    [HasPermission(Permissions.Materials, PermissionActions.Edit)]
    public async Task<JobMaterialsDto> Issue(long id, JobStockMoveRequest request, [FromServices] IValidator<JobStockMoveRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await moves.IssueAsync(id, request, cancellationToken);
    }

    [HttpPost("return")]
    [HasPermission(Permissions.Materials, PermissionActions.Edit)]
    public async Task<JobMaterialsDto> Return(long id, JobStockMoveRequest request, [FromServices] IValidator<JobStockMoveRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await moves.ReturnAsync(id, request, cancellationToken);
    }
}
