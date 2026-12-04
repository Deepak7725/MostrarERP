using FluentValidation;
using Microsoft.AspNetCore.Mvc;
using Mostrar.Api.Auth;
using Mostrar.Application;
using Mostrar.Application.Paging;
using Mostrar.Application.SystemAdmin;
using Mostrar.Application.Validation;
using Mostrar.Domain.Identity;

namespace Mostrar.Api.Controllers;

/// <summary>
/// Settings → Audit log (task 5.8): the Owner's copy of the audit log. The service holds a client user to their own
/// company, so the company filter is ignored here.
/// </summary>
[ApiController]
[Route("api/audit")]
public sealed class AuditLogController(IAuditLogService audit) : ControllerBase
{
    [HttpGet("options")]
    [HasPermission(Permissions.AuditLog, PermissionActions.View)]
    public Task<AuditOptionsDto> Options(CancellationToken cancellationToken) => audit.OptionsAsync(cancellationToken);

    [HttpGet]
    [HasPermission(Permissions.AuditLog, PermissionActions.View)]
    public async Task<PagedResult<AuditRowDto>> List([FromQuery] PageRequest request, [FromQuery] AuditListFilter filter, [FromServices] IValidator<AuditListFilter> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(filter, cancellationToken);
        return await audit.ListAsync(request, filter, cancellationToken);
    }

    [HttpGet("export")]
    [HasPermission(Permissions.AuditLog, PermissionActions.Export)]
    public async Task<FileContentResult> Export([FromQuery] PageRequest request, [FromQuery] AuditListFilter filter, [FromQuery] string? columns, [FromServices] IValidator<AuditListFilter> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(filter, cancellationToken);
        var file = await audit.ExportAsync(request, filter, columns, cancellationToken);
        return File(file.Content, Application.Exporting.ExportFile.ContentType, file.FileName);
    }

    [HttpGet("{id:long}")]
    [HasPermission(Permissions.AuditLog, PermissionActions.View)]
    public Task<AuditDetailDto> Entry(long id, CancellationToken cancellationToken) => audit.GetAsync(id, cancellationToken);
}
