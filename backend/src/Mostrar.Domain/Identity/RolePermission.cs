using Mostrar.Domain.Common;

namespace Mostrar.Domain.Identity;

/// <summary>The columns of the permission grid (spec §2.4). Stored as one number per row, so a row can hold several.</summary>
[Flags]
public enum PermissionActions
{
    None = 0,
    View = 1,
    Create = 2,
    Edit = 4,
    Delete = 8,
    Approve = 16,
    Export = 32,
    Print = 64,
}

/// <summary>Which records of a screen a role sees (spec §0 "Data scope"). Higher is wider.</summary>
public enum DataScope
{
    /// <summary>Records the user created or that are assigned to them.</summary>
    Own = 1,

    /// <summary>Records of the user's default branch and their allowed branches.</summary>
    Branch = 2,

    All = 3,
}

/// <summary>
/// One row of a role's permission grid: what the role may do on one screen, and which records it sees there
/// (task 0.6, decided 18 Nov 2026: one row per screen, scope per row). A screen with no row means no access.
/// Removing access sets the actions to None; rows are not deleted, so the audit log shows every change.
/// </summary>
[System.Diagnostics.CodeAnalysis.SuppressMessage("Naming", "CA1711", Justification = "A row of the role's permission grid; not a .NET security permission.")]
public class RolePermission : CompanyEntity
{
    public const int ScreenKeyMaxLength = 60;

    public long RoleId { get; private set; }

    /// <summary>The screen's key from the permission list (Application/Permissions.cs), for example "crm.lead".</summary>
    public string ScreenKey { get; private set; } = string.Empty;

    public PermissionActions Actions { get; private set; }

    /// <summary>Only used by screens whose records have an owner and a branch; All otherwise.</summary>
    public DataScope Scope { get; private set; } = DataScope.All;

    private RolePermission()
    {
    }

    public RolePermission(long companyId, long roleId, string screenKey, PermissionActions actions, DataScope scope)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(screenKey);
        CompanyId = companyId;
        RoleId = roleId;
        ScreenKey = screenKey;
        Actions = actions;
        Scope = scope;
    }

    public void Change(PermissionActions actions, DataScope scope)
    {
        Actions = actions;
        Scope = scope;
    }
}

/// <summary>Branches a user may work in besides their default branch (spec §2.3 "allowed branches"). Edited in task 0.8.</summary>
public class UserBranch
{
    public long UserId { get; private set; }

    public long BranchId { get; private set; }

    private UserBranch()
    {
    }

    public UserBranch(long branchId) => BranchId = branchId;
}
