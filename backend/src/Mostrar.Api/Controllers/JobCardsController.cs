using FluentValidation;
using Microsoft.AspNetCore.Mvc;
using Mostrar.Api.Auth;
using Mostrar.Application;
using Mostrar.Application.Paging;
using Mostrar.Application.Production;
using Mostrar.Application.Validation;
using Mostrar.Domain.Identity;

namespace Mostrar.Api.Controllers;

/// <summary>Job cards (task 2.3, spec §7). Data scope and the rules are applied by the service.</summary>
[ApiController]
[Route("api/job-cards")]
public sealed class JobCardsController(IJobCardService cards) : ControllerBase
{
    /// <param name="status">A status key or "all" (default).</param>
    [HttpGet]
    [HasPermission(Permissions.JobCards, PermissionActions.View)]
    public Task<PagedResult<JobCardListItemDto>> List([FromQuery] PageRequest request, [FromQuery] string? status, [FromQuery] long? orderId, CancellationToken cancellationToken) =>
        cards.ListAsync(request, new JobCardListFilter(status, orderId), cancellationToken);

    [HttpGet("export")]
    [HasPermission(Permissions.JobCards, PermissionActions.Export)]
    public async Task<FileContentResult> Export(
        [FromQuery] PageRequest request, [FromQuery] string? status, [FromQuery] long? orderId, [FromQuery] string? columns, CancellationToken cancellationToken)
    {
        var file = await cards.ExportAsync(request, new JobCardListFilter(status, orderId), columns, cancellationToken);
        return File(file.Content, Application.Exporting.ExportFile.ContentType, file.FileName);
    }

    [HttpGet("options")]
    [HasPermission(Permissions.JobCards, PermissionActions.View)]
    public Task<JobCardOptionsDto> Options(CancellationToken cancellationToken) => cards.OptionsAsync(cancellationToken);

    /// <summary>What a new card on this order starts with (target date).</summary>
    [HttpGet("defaults")]
    [HasPermission(Permissions.JobCards, PermissionActions.Create)]
    public Task<JobCardDefaultsDto> Defaults([FromQuery] long orderId, CancellationToken cancellationToken) => cards.DefaultsAsync(orderId, cancellationToken);

    [HttpGet("{id:long}")]
    [HasPermission(Permissions.JobCards, PermissionActions.View)]
    public Task<JobCardDto> Get(long id, CancellationToken cancellationToken) => cards.GetAsync(id, cancellationToken);

    /// <summary>The A4 workshop copy as a PDF.</summary>
    [HttpGet("{id:long}/pdf")]
    [HasPermission(Permissions.JobCards, PermissionActions.Print)]
    public async Task<FileContentResult> Pdf(long id, CancellationToken cancellationToken)
    {
        var file = await cards.PdfAsync(id, cancellationToken);
        return File(file.Content, JobCardFile.ContentType, file.FileName);
    }

    [HttpPost]
    [HasPermission(Permissions.JobCards, PermissionActions.Create)]
    public async Task<JobCardDto> Create(CreateJobCardRequest request, [FromServices] IValidator<CreateJobCardRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await cards.CreateAsync(request, cancellationToken);
    }

    [HttpPut("{id:long}")]
    [HasPermission(Permissions.JobCards, PermissionActions.Edit)]
    public async Task<JobCardDto> Update(long id, SaveJobCardRequest request, [FromServices] IValidator<SaveJobCardRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await cards.UpdateAsync(id, request, cancellationToken);
    }

    [HttpDelete("{id:long}")]
    [HasPermission(Permissions.JobCards, PermissionActions.Delete)]
    public async Task<NoContentResult> Delete(long id, [FromQuery] int? version, CancellationToken cancellationToken)
    {
        await cards.DeleteAsync(id, version, cancellationToken);
        return NoContent();
    }
}
