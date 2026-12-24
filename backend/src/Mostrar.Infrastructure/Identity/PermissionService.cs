using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Mostrar.Application;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Authorization;
using Mostrar.Domain.Identity;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Infrastructure.Identity;

/// <summary>
/// Loads the signed-in user's roles and their grids from the database, once per request (task 0.6).
/// Not cached across requests, so a change to a role applies at the user's next request (task 0.8 "Done when").
/// The company filter keeps the lookup inside the user's own company.
/// The database is opened only when a signed-in client user's permissions are needed: authorization handlers are
/// created for every request, including setup and health checks on an install with no database yet.
/// </summary>
internal sealed class PermissionService(IServiceProvider services, ICurrentUser currentUser) : ICurrentPermissions
{
    private EffectivePermissions? _loaded;

    public async Task<EffectivePermissions> GetAsync(CancellationToken cancellationToken = default)
    {
        return _loaded ??= await LoadAsync(cancellationToken).ConfigureAwait(false);
    }

    public async Task<IReadOnlyDictionary<string, string>> DoersAsync(CancellationToken cancellationToken = default)
    {
        var steps = Permissions.Screens
            .SelectMany(s => Enum.GetValues<PermissionActions>().Where(a => a != PermissionActions.None && s.Actions.HasFlag(a)).Select(a => (Screen: s.Key, Action: a)))
            .ToDictionary(s => Permissions.Key(s.Screen, s.Action), StringComparer.Ordinal);
        return await StepDoers.NamesAsync(services.GetRequiredService<AppDbContext>(), await GetAsync(cancellationToken).ConfigureAwait(false), steps, cancellationToken).ConfigureAwait(false);
    }

    private async Task<EffectivePermissions> LoadAsync(CancellationToken cancellationToken)
    {
        if (currentUser.UserId is not { } userId)
        {
            return EffectivePermissions.None;
        }

        if (currentUser.IsSuperAdmin)
        {
            return EffectivePermissions.SuperAdmin(userId);
        }

        if (currentUser.CompanyId is null)
        {
            return EffectivePermissions.None;
        }

        var db = services.GetRequiredService<AppDbContext>();

        // Read live, not from the token: a switched-off user loses access at their next request, and a new
        // default branch applies at once (task 0.8).
        var account = await db.Users.AsNoTracking().Where(u => u.Id == userId && u.CompanyId == currentUser.CompanyId)
            .Select(u => new { u.IsActive, u.DefaultBranchId })
            .SingleOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        if (account is not { IsActive: true })
        {
            return EffectivePermissions.None;
        }

        var roleIds = db.UserRoles.Where(ur => ur.UserId == userId).Select(ur => ur.RoleId);
        var roles = await db.Roles.AsNoTracking()
            .Where(r => roleIds.Contains(r.Id))
            .Select(r => new { r.Id, r.IsFullAccess, r.CanSeeCost, r.MaxDiscountPercent, r.PoApprovalLimit })
            .ToListAsync(cancellationToken).ConfigureAwait(false);

        var rows = await db.RolePermissions.AsNoTracking()
            .Where(p => roleIds.Contains(p.RoleId) && p.Actions != PermissionActions.None)
            .Select(p => new { p.RoleId, p.ScreenKey, p.Actions, p.Scope })
            .ToListAsync(cancellationToken).ConfigureAwait(false);

        // Rows for screens that no longer exist are ignored; a screen's unused columns are dropped.
        var grants = roles.Select(r => new RoleGrants(
            r.IsFullAccess,
            r.CanSeeCost,
            r.MaxDiscountPercent,
            r.PoApprovalLimit,
            rows.Where(p => p.RoleId == r.Id && Permissions.Find(p.ScreenKey) is not null)
                .ToDictionary(
                    p => p.ScreenKey,
                    p =>
                    {
                        var screen = Permissions.Find(p.ScreenKey)!;
                        return new ScreenGrant(p.Actions & screen.Actions, screen.Scoped ? p.Scope : DataScope.All);
                    },
                    StringComparer.Ordinal))).ToList();

        var branchIds = await db.UserBranches.Where(b => b.UserId == userId).Select(b => b.BranchId)
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        if (account.DefaultBranchId is { } defaultBranch && !branchIds.Contains(defaultBranch))
        {
            branchIds.Insert(0, defaultBranch);
        }

        // Modules the Super Admin switched off take their screens away from everyone, the Owner too (task 0.12).
        var offModules = await db.ModuleSwitches.AsNoTracking().Where(m => !m.IsOn).Select(m => m.ModuleKey)
            .ToListAsync(cancellationToken).ConfigureAwait(false);

        return EffectivePermissions.Combine(userId, grants, branchIds).WithOffScreens(Modules.ScreensOf(offModules));
    }
}

/// <summary>Creates a company's three starting roles with their grids (spec §2.4). Used by setup and by tests.</summary>
public static class RoleSeeder
{
    /// <summary>Adds Owner (full access), Salesperson and Accounts with their starting rights. Returns the roles by name.</summary>
    public static async Task<IReadOnlyDictionary<string, Role>> SeedDefaultRolesAsync(AppDbContext db, long companyId, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(db);
        var roles = new Dictionary<string, Role>(StringComparer.Ordinal)
        {
            [Role.Owner] = Role.FullAccess(companyId, Role.Owner, "Full access to the company's data and settings. Cannot be changed."),
        };

        foreach (var defaults in Permissions.DefaultRoles)
        {
            var role = new Role(companyId, defaults.Name, defaults.Description, isSystem: true);
            role.SetLimits(defaults.CanSeeCost, defaults.MaxDiscountPercent, defaults.PoApprovalLimit);
            roles[defaults.Name] = role;
        }

        db.Roles.AddRange(roles.Values);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);

        foreach (var defaults in Permissions.DefaultRoles)
        {
            var roleId = roles[defaults.Name].Id;
            db.RolePermissions.AddRange(defaults.Grants.Select(g => new RolePermission(companyId, roleId, g.ScreenKey, g.Actions, g.Scope)));
        }

        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return roles;
    }
}
