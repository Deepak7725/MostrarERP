using Mostrar.Domain.Identity;

namespace Mostrar.Application.Authorization;

/// <summary>What one role allows on one screen.</summary>
public sealed record ScreenGrant(PermissionActions Actions, DataScope Scope);

/// <summary>One of the user's roles, as loaded from the database.</summary>
public sealed record RoleGrants(
    bool IsFullAccess,
    bool CanSeeCost,
    decimal? MaxDiscountPercent,
    decimal? PoApprovalLimit,
    IReadOnlyDictionary<string, ScreenGrant> Screens);

/// <summary>
/// Everything the signed-in user may do, combined from all their roles (task 0.6). Two roles: the most generous
/// wins (decided 18 Nov 2026): actions are added up, the widest scope wins (All > Branch > Own), See cost if any
/// role has it, and the highest limits (no limit beats any number).
/// </summary>
public sealed class EffectivePermissions
{
    /// <summary>Nobody signed in, or a user with no roles: no access anywhere.</summary>
    public static EffectivePermissions None { get; } = new(null, false, false, new Dictionary<string, ScreenGrant>(), false, 0m, 0m, []);

    private EffectivePermissions(
        long? userId,
        bool isSuperAdmin,
        bool isFullAccess,
        IReadOnlyDictionary<string, ScreenGrant> screens,
        bool canSeeCost,
        decimal? maxDiscountPercent,
        decimal? poApprovalLimit,
        IReadOnlyList<long> branchIds)
    {
        UserId = userId;
        IsSuperAdmin = isSuperAdmin;
        IsFullAccess = isFullAccess;
        Screens = screens;
        CanSeeCost = canSeeCost;
        MaxDiscountPercent = maxDiscountPercent;
        PoApprovalLimit = poApprovalLimit;
        BranchIds = branchIds;
    }

    public long? UserId { get; }

    /// <summary>Our team. Has no business permissions; sees System pages only (decided 18 Nov 2026).</summary>
    public bool IsSuperAdmin { get; }

    /// <summary>At least one role is full access (the Owner): every action on every screen, scope All, no limits.</summary>
    public bool IsFullAccess { get; }

    /// <summary>Screens with at least one action. Full access is not listed here; use <see cref="Can"/>.</summary>
    public IReadOnlyDictionary<string, ScreenGrant> Screens { get; }

    public bool CanSeeCost { get; }

    /// <summary>Null = no limit.</summary>
    public decimal? MaxDiscountPercent { get; }

    /// <summary>Null = no limit.</summary>
    public decimal? PoApprovalLimit { get; }

    /// <summary>The user's default branch plus their allowed branches, for "Branch" scope.</summary>
    public IReadOnlyList<long> BranchIds { get; }

    /// <summary>
    /// Screens of modules the Super Admin switched off for the company (task 0.12). Nobody may use them, the Owner
    /// included, whatever the roles say.
    /// </summary>
    public IReadOnlySet<string> OffScreens { get; private init; } = new HashSet<string>(StringComparer.Ordinal);

    /// <summary>The same permissions with the given screens switched off.</summary>
    public EffectivePermissions WithOffScreens(IReadOnlySet<string> offScreens)
    {
        ArgumentNullException.ThrowIfNull(offScreens);
        return new(UserId, IsSuperAdmin, IsFullAccess, Screens, CanSeeCost, MaxDiscountPercent, PoApprovalLimit, BranchIds) { OffScreens = offScreens };
    }

    public static EffectivePermissions SuperAdmin(long userId) =>
        new(userId, true, false, new Dictionary<string, ScreenGrant>(), false, 0m, 0m, []);

    /// <summary>Combines the user's roles: the most generous wins.</summary>
    public static EffectivePermissions Combine(long userId, IReadOnlyCollection<RoleGrants> roles, IReadOnlyList<long> branchIds)
    {
        ArgumentNullException.ThrowIfNull(roles);
        if (roles.Count == 0)
        {
            return new(userId, false, false, new Dictionary<string, ScreenGrant>(), false, 0m, 0m, branchIds);
        }

        if (roles.Any(r => r.IsFullAccess))
        {
            return new(userId, false, true, new Dictionary<string, ScreenGrant>(), true, null, null, branchIds);
        }

        var screens = new Dictionary<string, ScreenGrant>(StringComparer.Ordinal);
        foreach (var (key, grant) in roles.SelectMany(r => r.Screens).Where(s => s.Value.Actions != PermissionActions.None))
        {
            screens[key] = screens.TryGetValue(key, out var before)
                ? new ScreenGrant(before.Actions | grant.Actions, (DataScope)Math.Max((int)before.Scope, (int)grant.Scope))
                : grant;
        }

        return new(
            userId,
            false,
            false,
            screens,
            roles.Any(r => r.CanSeeCost),
            HighestLimit(roles.Select(r => r.MaxDiscountPercent)),
            HighestLimit(roles.Select(r => r.PoApprovalLimit)),
            branchIds);
    }

    /// <summary>True when every action in <paramref name="action"/> is allowed on the screen.</summary>
    public bool Can(string screenKey, PermissionActions action)
    {
        if (action == PermissionActions.None || OffScreens.Contains(screenKey))
        {
            return false;
        }

        if (IsFullAccess)
        {
            return Permissions.Find(screenKey) is { } screen && (screen.Actions & action) == action;
        }

        return Screens.TryGetValue(screenKey, out var grant) && (grant.Actions & action) == action;
    }

    /// <summary>
    /// Which records of the screen the user sees. Full access: All. No access: Own, the narrowest (the endpoint's
    /// permission check refuses such users anyway).
    /// </summary>
    public DataScope ScopeFor(string screenKey) =>
        IsFullAccess ? DataScope.All
        : Screens.TryGetValue(screenKey, out var grant) ? grant.Scope
        : DataScope.Own;

    /// <summary>Every screen the user may use, with its actions and scope (full access expanded).</summary>
    public IEnumerable<(PermissionScreen Screen, PermissionActions Actions, DataScope Scope)> Grants()
    {
        foreach (var screen in Permissions.Screens.Where(s => !OffScreens.Contains(s.Key)))
        {
            if (IsFullAccess)
            {
                yield return (screen, screen.Actions, DataScope.All);
            }
            else if (Screens.TryGetValue(screen.Key, out var grant))
            {
                yield return (screen, grant.Actions & screen.Actions, screen.Scoped ? grant.Scope : DataScope.All);
            }
        }
    }

    private static decimal? HighestLimit(IEnumerable<decimal?> limits)
    {
        var list = limits.ToList();
        return list.Any(l => l is null) ? null : list.Max();
    }
}

/// <summary>The signed-in user's permissions, loaded once per request (so a change applies at their next request).</summary>
public interface ICurrentPermissions
{
    Task<EffectivePermissions> GetAsync(CancellationToken cancellationToken = default);

    /// <summary>"crm.lead.create" → the roles that may do it, for "Waiting for Accounts" on every record page (task G.6). No entry: its module is off.</summary>
    Task<IReadOnlyDictionary<string, string>> DoersAsync(CancellationToken cancellationToken = default);
}
