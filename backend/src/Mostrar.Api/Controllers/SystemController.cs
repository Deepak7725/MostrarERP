using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Mostrar.Api.Auth;
using Mostrar.Application.Paging;
using Mostrar.Application.SystemAdmin;
using Mostrar.Application.Validation;

namespace Mostrar.Api.Controllers;

/// <summary>
/// System pages for our team (spec §1, task 0.12): audit log, error log, feature switches, user limit and system info.
/// Super Admin only; these are the only endpoints that read across companies.
/// </summary>
[ApiController]
[Route("api/system")]
[Authorize(Policy = AuthPolicies.SuperAdmin)]
public sealed class SystemController(
    IAuditLogService audit,
    IErrorLogService errors,
    IModuleSwitchService modules,
    IUserLimitService userLimits,
    ISystemInfoService info) : ControllerBase
{
    [HttpGet("companies")]
    public Task<IReadOnlyList<CompanyOptionDto>> Companies(CancellationToken cancellationToken) => modules.CompaniesAsync(cancellationToken);

    [HttpGet("audit/options")]
    public Task<AuditOptionsDto> AuditOptions(CancellationToken cancellationToken) => audit.OptionsAsync(cancellationToken);

    [HttpGet("audit")]
    public async Task<PagedResult<AuditRowDto>> Audit([FromQuery] PageRequest request, [FromQuery] AuditListFilter filter, [FromServices] IValidator<AuditListFilter> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(filter, cancellationToken);
        return await audit.ListAsync(request, filter, cancellationToken);
    }

    /// <summary>Excel file of the audit log as filtered on screen (task 1.1).</summary>
    [HttpGet("audit/export")]
    public async Task<FileContentResult> AuditExport([FromQuery] PageRequest request, [FromQuery] AuditListFilter filter, [FromQuery] string? columns, [FromServices] IValidator<AuditListFilter> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(filter, cancellationToken);
        var file = await audit.ExportAsync(request, filter, columns, cancellationToken);
        return File(file.Content, Application.Exporting.ExportFile.ContentType, file.FileName);
    }

    [HttpGet("audit/{id:long}")]
    public Task<AuditDetailDto> AuditEntry(long id, CancellationToken cancellationToken) => audit.GetAsync(id, cancellationToken);

    [HttpGet("errors")]
    public async Task<PagedResult<ErrorRowDto>> Errors([FromQuery] PageRequest request, [FromQuery] ErrorListFilter filter, [FromServices] IValidator<ErrorListFilter> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(filter, cancellationToken);
        return await errors.ListAsync(request, filter, cancellationToken);
    }

    [HttpGet("errors/{id:long}")]
    public Task<ErrorDetailDto> Error(long id, CancellationToken cancellationToken) => errors.GetAsync(id, cancellationToken);

    [HttpGet("modules")]
    public Task<IReadOnlyList<ModuleSwitchDto>> Modules([FromQuery] long? companyId, CancellationToken cancellationToken) =>
        modules.ListAsync(companyId, cancellationToken);

    [HttpPut("modules/{key}")]
    public async Task<ModuleSwitchDto> SetModule(string key, [FromQuery] long? companyId, SetModuleSwitchRequest request, [FromServices] IValidator<SetModuleSwitchRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await modules.SetAsync(companyId, key, request.IsOn, cancellationToken);
    }

    /// <summary>Every company's user limit (task K.7).</summary>
    [HttpGet("user-limits")]
    public Task<IReadOnlyList<UserLimitDto>> UserLimits(CancellationToken cancellationToken) => userLimits.ListAsync(cancellationToken);

    [HttpPut("user-limits/{companyId:long}")]
    public async Task<UserLimitDto> SetUserLimit(long companyId, SetUserLimitRequest request, [FromServices] IValidator<SetUserLimitRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await userLimits.SetAsync(companyId, request, cancellationToken);
    }

    [HttpGet("info")]
    public Task<SystemInfoDto> Info(CancellationToken cancellationToken) => info.GetAsync(cancellationToken);
}
