using Mostrar.Domain.Identity;

namespace Mostrar.Application.Authorization;

/// <summary>
/// What the signed-in user may do, for the front end's menu, buttons and "no access" page (GET /api/auth/permissions).
/// Full access is expanded, so the screens never need to know about roles. OffScreens: screens of switched-off
/// modules (task 0.12), so the page can say "switched off" instead of "no access".
/// </summary>
public sealed record PermissionsView(
    bool IsSuperAdmin,
    bool IsFullAccess,
    bool CanSeeCost,
    decimal? MaxDiscountPercent,
    decimal? PoApprovalLimit,
    IReadOnlyDictionary<string, ScreenAccessView> Screens,
    IReadOnlyList<string> OffScreens)
{
    public static PermissionsView From(EffectivePermissions permissions)
    {
        ArgumentNullException.ThrowIfNull(permissions);
        var screens = permissions.Grants()
            .Where(g => g.Actions != PermissionActions.None)
            .ToDictionary(
                g => g.Screen.Key,
                g => new ScreenAccessView(
                    [.. Enum.GetValues<PermissionActions>().Where(a => a != PermissionActions.None && g.Actions.HasFlag(a)).Select(a => a.ToString().ToLowerInvariant())],
                    g.Scope.ToString()),
                StringComparer.Ordinal);

        return new PermissionsView(
            permissions.IsSuperAdmin,
            permissions.IsFullAccess,
            permissions.CanSeeCost,
            permissions.MaxDiscountPercent,
            permissions.PoApprovalLimit,
            screens,
            [.. permissions.OffScreens.Order(StringComparer.Ordinal)]);
    }
}

/// <summary>Actions as lower-case words ("view", "create"…); scope "Own", "Branch" or "All".</summary>
public sealed record ScreenAccessView(IReadOnlyList<string> Actions, string Scope);
