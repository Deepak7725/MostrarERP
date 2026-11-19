using FluentValidation;
using Microsoft.AspNetCore.Mvc;
using Mostrar.Api.Auth;
using Mostrar.Application;
using Mostrar.Application.Paging;
using Mostrar.Application.Settings;
using Mostrar.Application.Validation;
using Mostrar.Domain.Identity;

namespace Mostrar.Api.Controllers;

/// <summary>Settings → Users (task 0.8, spec §2.3). All under the "Users, roles and permissions" screen.</summary>
[ApiController]
[Route("api/settings/users")]
public sealed class UsersController(IUserAdminService users) : ControllerBase
{
    [HttpGet]
    [HasPermission(Permissions.SettingsUsers, PermissionActions.View)]
    public Task<PagedResult<UserListItemDto>> List(
        [FromQuery] PageRequest request,
        [FromQuery] long? roleId,
        [FromQuery] long? branchId,
        [FromQuery] bool includeInactive,
        CancellationToken cancellationToken) =>
        users.ListAsync(request, new UserListFilter(roleId, branchId, includeInactive), cancellationToken);

    /// <summary>Excel file of the list as filtered on screen (task 1.1).</summary>
    [HttpGet("export")]
    [HasPermission(Permissions.SettingsUsers, PermissionActions.Export)]
    public async Task<FileContentResult> Export(
        [FromQuery] PageRequest request,
        [FromQuery] long? roleId,
        [FromQuery] long? branchId,
        [FromQuery] bool includeInactive,
        [FromQuery] string? columns,
        CancellationToken cancellationToken)
    {
        var file = await users.ExportAsync(request, new UserListFilter(roleId, branchId, includeInactive), columns, cancellationToken);
        return File(file.Content, Application.Exporting.ExportFile.ContentType, file.FileName);
    }

    [HttpGet("options")]
    [HasPermission(Permissions.SettingsUsers, PermissionActions.View)]
    public Task<UserFormOptionsDto> Options(CancellationToken cancellationToken) => users.OptionsAsync(cancellationToken);

    [HttpGet("{id:long}")]
    [HasPermission(Permissions.SettingsUsers, PermissionActions.View)]
    public Task<UserDto> Get(long id, CancellationToken cancellationToken) => users.GetAsync(id, cancellationToken);

    [HttpPost]
    [HasPermission(Permissions.SettingsUsers, PermissionActions.Create)]
    public async Task<UserDto> Create(SaveUserRequest request, [FromServices] IValidator<SaveUserRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await users.CreateAsync(request, cancellationToken);
    }

    [HttpPut("{id:long}")]
    [HasPermission(Permissions.SettingsUsers, PermissionActions.Edit)]
    public async Task<UserDto> Update(long id, SaveUserRequest request, [FromServices] IValidator<SaveUserRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request with { Password = null }, cancellationToken);
        return await users.UpdateAsync(id, request, cancellationToken);
    }

    [HttpPost("{id:long}/reset-password")]
    [HasPermission(Permissions.SettingsUsers, PermissionActions.Edit)]
    public async Task<IActionResult> ResetPassword(long id, ResetPasswordRequest request, [FromServices] IValidator<ResetPasswordRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        await users.ResetPasswordAsync(id, request, cancellationToken);
        return NoContent();
    }
}

/// <summary>Settings → Roles &amp; permissions (task 0.8, spec §2.4).</summary>
[ApiController]
[Route("api/settings/roles")]
public sealed class RolesController(IRoleAdminService roles) : ControllerBase
{
    /// <summary>The rows of the permission grid: every screen with the actions it offers.</summary>
    [HttpGet("screens")]
    [HasPermission(Permissions.SettingsUsers, PermissionActions.View)]
    public IReadOnlyList<PermissionScreenDto> Screens() => roles.Screens();

    [HttpGet]
    [HasPermission(Permissions.SettingsUsers, PermissionActions.View)]
    public Task<IReadOnlyList<RoleListItemDto>> List(CancellationToken cancellationToken) => roles.ListAsync(cancellationToken);

    [HttpGet("{id:long}")]
    [HasPermission(Permissions.SettingsUsers, PermissionActions.View)]
    public Task<RoleDto> Get(long id, CancellationToken cancellationToken) => roles.GetAsync(id, cancellationToken);

    [HttpPost]
    [HasPermission(Permissions.SettingsUsers, PermissionActions.Create)]
    public async Task<RoleDto> Create(SaveRoleRequest request, [FromServices] IValidator<SaveRoleRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await roles.CreateAsync(request, cancellationToken);
    }

    [HttpPut("{id:long}")]
    [HasPermission(Permissions.SettingsUsers, PermissionActions.Edit)]
    public async Task<RoleDto> Update(long id, SaveRoleRequest request, [FromServices] IValidator<SaveRoleRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await roles.UpdateAsync(id, request, cancellationToken);
    }

    [HttpDelete("{id:long}")]
    [HasPermission(Permissions.SettingsUsers, PermissionActions.Delete)]
    public async Task<IActionResult> Delete(long id, CancellationToken cancellationToken)
    {
        await roles.DeleteAsync(id, cancellationToken);
        return NoContent();
    }
}
