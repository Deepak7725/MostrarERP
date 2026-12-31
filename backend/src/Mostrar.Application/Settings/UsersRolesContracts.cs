using FluentValidation;
using Mostrar.Application.Paging;
using Mostrar.Application.Validation;
using Mostrar.Domain.Identity;

namespace Mostrar.Application.Settings;

// Settings → Users and Settings → Roles & permissions (task 0.8, spec §2.3–2.4).

/// <summary>One row of the Users list.</summary>
public sealed record UserListItemDto(
    long Id,
    string FullName,
    string Email,
    string? Mobile,
    IReadOnlyList<string> Roles,
    string? DefaultBranch,
    bool IsActive,
    bool IsLocked,
    DateTime? LastSignInAtUtc);

/// <summary>Columns of the Users export; keys match the list's columns on screen.</summary>
public static class UserExport
{
    public static IReadOnlyList<Exporting.ExportColumn<UserListItemDto>> Columns { get; } =
    [
        new("fullName", "Name", u => u.FullName),
        new("email", "Email", u => u.Email),
        new("mobile", "Mobile", u => u.Mobile),
        new("roles", "Roles", u => string.Join(", ", u.Roles)),
        new("defaultBranch", "Branch", u => u.DefaultBranch),
        new("status", "Status", u => u.IsActive ? (u.IsLocked ? "Locked" : "Active") : "Switched off"),
        new("lastSignInAtUtc", "Last sign-in", u => u.LastSignInAtUtc, Exporting.ExportFormat.DateTime),
    ];
}

/// <summary>A user as the form edits it.</summary>
/// <param name="CannotEditReason">Why the signed-in person may not change this user or reset their password; null = they may.</param>
public sealed record UserDto(
    long Id,
    string FullName,
    string Email,
    string? Mobile,
    IReadOnlyList<long> RoleIds,
    long? DefaultBranchId,
    IReadOnlyList<long> AllowedBranchIds,
    bool IsActive,
    bool IsLocked,
    bool MustChangePassword,
    DateTime? LastSignInAtUtc,
    int Version,
    string? CannotEditReason);

/// <summary>Add or edit a user. <see cref="Password"/> is the temporary password, used only when adding.</summary>
public sealed record SaveUserRequest(
    string FullName,
    string Email,
    string Mobile,
    IReadOnlyList<long> RoleIds,
    long DefaultBranchId,
    IReadOnlyList<long>? AllowedBranchIds,
    bool IsActive,
    string? Password,
    int? Version);

/// <summary>The Owner types a temporary password; the user changes it at the next sign-in (decided 18 Nov 2026).</summary>
public sealed record ResetPasswordRequest(string Password);

/// <summary>Users list filters besides search (decided 18 Nov 2026: role, branch, show switched-off).</summary>
public sealed record UserListFilter(long? RoleId, long? BranchId, bool IncludeInactive);

/// <summary>Choices for the user form and the list filters (so managing users does not need the Branches screen right).</summary>
/// <param name="ActiveUsers">Users who count towards the limit: active ones (task K.7).</param>
/// <param name="MaxActiveUsers">The company's user limit, read only here; null = no limit.</param>
public sealed record UserFormOptionsDto(IReadOnlyList<RoleOptionDto> Roles, IReadOnlyList<BranchOptionDto> Branches, int ActiveUsers, int? MaxActiveUsers);

public sealed record RoleOptionDto(long Id, string Name, bool IsFullAccess);

public sealed record BranchOptionDto(long Id, string Name, string Code, bool IsActive);

/// <summary>One row of the role list.</summary>
public sealed record RoleListItemDto(long Id, string Name, string? Description, bool IsSystem, bool IsFullAccess, int UserCount);

/// <summary>One grid row: what the role may do on one screen. Actions are lower-case names ("view", "create"…); scope is "Own", "Branch" or "All".</summary>
public sealed record RoleGrantDto(string ScreenKey, IReadOnlyList<string> Actions, string Scope);

/// <summary>A role with its whole grid. <see cref="CanEdit"/> says whether the signed-in user may change it.</summary>
public sealed record RoleDto(
    long Id,
    string Name,
    string? Description,
    bool IsSystem,
    bool IsFullAccess,
    bool CanSeeCost,
    decimal? MaxDiscountPercent,
    decimal? PoApprovalLimit,
    IReadOnlyList<RoleGrantDto> Grants,
    bool CanEdit,
    string? CannotEditReason,
    int Version);

/// <summary>Add or edit a role. Screens left out of <see cref="Grants"/> get no access.</summary>
public sealed record SaveRoleRequest(
    string Name,
    string? Description,
    bool CanSeeCost,
    decimal? MaxDiscountPercent,
    decimal? PoApprovalLimit,
    IReadOnlyList<RoleGrantDto> Grants,
    int? Version);

/// <summary>A row of the permission grid as the screen draws it: the screen's possible actions and whether it has a data scope.</summary>
public sealed record PermissionScreenDto(string Key, string Group, string Label, IReadOnlyList<string> Actions, bool Scoped);

public interface IUserAdminService
{
    Task<PagedResult<UserListItemDto>> ListAsync(PageRequest request, UserListFilter filter, CancellationToken cancellationToken);

    /// <summary>Excel file of the same list (all matching rows, the columns named in <paramref name="columns"/>).</summary>
    Task<Exporting.ExportFile> ExportAsync(PageRequest request, UserListFilter filter, string? columns, CancellationToken cancellationToken);

    Task<UserDto> GetAsync(long id, CancellationToken cancellationToken);

    Task<UserFormOptionsDto> OptionsAsync(CancellationToken cancellationToken);

    Task<UserDto> CreateAsync(SaveUserRequest request, CancellationToken cancellationToken);

    Task<UserDto> UpdateAsync(long id, SaveUserRequest request, CancellationToken cancellationToken);

    Task ResetPasswordAsync(long id, ResetPasswordRequest request, CancellationToken cancellationToken);
}

public interface IRoleAdminService
{
    IReadOnlyList<PermissionScreenDto> Screens();

    Task<IReadOnlyList<RoleListItemDto>> ListAsync(CancellationToken cancellationToken);

    Task<RoleDto> GetAsync(long id, CancellationToken cancellationToken);

    Task<RoleDto> CreateAsync(SaveRoleRequest request, CancellationToken cancellationToken);

    Task<RoleDto> UpdateAsync(long id, SaveRoleRequest request, CancellationToken cancellationToken);

    Task DeleteAsync(long id, CancellationToken cancellationToken);
}

public sealed class SaveUserRequestValidator : AbstractValidator<SaveUserRequest>
{
    public SaveUserRequestValidator()
    {
        RuleFor(x => x.FullName).PersonName();
        RuleFor(x => x.Email).Email();
        RuleFor(x => x.Mobile).NotEmpty().WithMessage("Enter the mobile number.")
            .Must(m => User.TryNormalizeMobile(m) is not null).WithMessage("Enter a 10-digit mobile number.");
        RuleFor(x => x.RoleIds).NotEmpty().WithMessage("Choose at least one role.");
        RuleFor(x => x.DefaultBranchId).GreaterThan(0).WithMessage("Choose the default branch.");
        RuleFor(x => x.Password!).StrongPassword().When(x => x.Password is not null);
    }
}

public sealed class ResetPasswordRequestValidator : AbstractValidator<ResetPasswordRequest>
{
    public ResetPasswordRequestValidator()
    {
        RuleFor(x => x.Password).StrongPassword();
    }
}

public sealed class SaveRoleRequestValidator : AbstractValidator<SaveRoleRequest>
{
    public SaveRoleRequestValidator()
    {
        RuleFor(x => x.Name).NotEmpty().WithMessage("Enter the role name.").MaximumLength(Role.NameMaxLength);
        RuleFor(x => x.Description).MaximumLength(Role.DescriptionMaxLength);
        RuleFor(x => x.MaxDiscountPercent).InclusiveBetween(0, 100).WithMessage("Enter a discount between 0 and 100%.");
        RuleFor(x => x.PoApprovalLimit).GreaterThanOrEqualTo(0).WithMessage("The limit cannot be negative.");
        RuleFor(x => x.Grants).NotNull();
        RuleForEach(x => x.Grants).Must(g => Permissions.Find(g.ScreenKey) is not null).WithMessage("Unknown screen.")
            .Must(g => Enum.TryParse<DataScope>(g.Scope, ignoreCase: true, out _)).WithMessage("Choose Own, Branch or All.");
    }
}
