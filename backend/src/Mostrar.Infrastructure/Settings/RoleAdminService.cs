using Microsoft.EntityFrameworkCore;
using Mostrar.Application;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Authorization;
using Mostrar.Application.Errors;
using Mostrar.Application.Settings;
using Mostrar.Domain.Identity;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Infrastructure.Settings;

/// <summary>
/// Settings → Roles &amp; permissions (task 0.8, spec §2.4). Rules decided 18 Nov 2026: the Owner role is fixed;
/// Salesperson and Accounts keep their names and are never deleted; other roles are deleted only when no user has
/// them; a non-Owner cannot edit a role they hold or add rights they don't have. Copy and compare are done on the
/// screen from <see cref="GetAsync"/>.
/// </summary>
internal sealed class RoleAdminService(AppDbContext db, ICurrentUser currentUser, ICurrentPermissions permissions) : IRoleAdminService
{
    public IReadOnlyList<PermissionScreenDto> Screens() =>
        [.. Permissions.Screens.Select(s => new PermissionScreenDto(s.Key, s.Group, s.Label, RoleRights.Names(s.Actions), s.Scoped))];

    public async Task<IReadOnlyList<RoleListItemDto>> ListAsync(CancellationToken cancellationToken) =>
        await db.Roles.AsNoTracking()
            .OrderByDescending(r => r.IsFullAccess).ThenByDescending(r => r.IsSystem).ThenBy(r => r.Name)
            .Select(r => new RoleListItemDto(
                r.Id, r.Name, r.Description, r.IsSystem, r.IsFullAccess,
                db.Users.Count(u => u.IsActive && u.Roles.Any(x => x.RoleId == r.Id))))
            .ToListAsync(cancellationToken).ConfigureAwait(false);

    public async Task<RoleDto> GetAsync(long id, CancellationToken cancellationToken)
    {
        var role = await db.Roles.AsNoTracking().SingleOrDefaultAsync(r => r.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That role was not found.");
        var rights = await RoleRights.LoadAsync(db, role, cancellationToken).ConfigureAwait(false);
        var reason = await CannotEditReasonAsync(role, cancellationToken).ConfigureAwait(false);

        var grants = Permissions.Screens
            .Select(s => role.IsFullAccess
                ? new RoleGrantDto(s.Key, RoleRights.Names(s.Actions), nameof(DataScope.All))
                : rights.Screens.TryGetValue(s.Key, out var g)
                    ? new RoleGrantDto(s.Key, RoleRights.Names(g.Actions), g.Scope.ToString())
                    : null)
            .OfType<RoleGrantDto>()
            .ToList();

        return new RoleDto(role.Id, role.Name, role.Description, role.IsSystem, role.IsFullAccess, role.CanSeeCost,
            role.MaxDiscountPercent, role.PoApprovalLimit, grants, reason is null, reason, role.Version);
    }

    public async Task<RoleDto> CreateAsync(SaveRoleRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        if (await CannotEditReasonAsync(null, cancellationToken).ConfigureAwait(false) is { } reason)
        {
            throw new BusinessRuleException(reason);
        }

        await EnsureNameFreeAsync(request.Name, null, cancellationToken).ConfigureAwait(false);
        var wanted = RoleRights.From(request);
        await CheckRightsAsync(RoleRights.Nothing, wanted, cancellationToken).ConfigureAwait(false);

        var companyId = currentUser.CompanyId!.Value;
        var role = DomainRules.Apply(() =>
        {
            var r = new Role(companyId, request.Name, null, isSystem: false);
            r.Describe(request.Name, request.Description);
            r.SetLimits(request.CanSeeCost, request.MaxDiscountPercent, request.PoApprovalLimit);
            return r;
        });

        // The role and its grid are saved together.
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken).ConfigureAwait(false);
        db.Roles.Add(role);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        db.RolePermissions.AddRange(wanted.Screens.Select(g => new RolePermission(companyId, role.Id, g.Key, g.Value.Actions, g.Value.Scope)));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await transaction.CommitAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(role.Id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<RoleDto> UpdateAsync(long id, SaveRoleRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var role = await db.Roles.SingleOrDefaultAsync(r => r.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That role was not found.");
        Concurrency.Expect(db, role, request.Version);
        if (await CannotEditReasonAsync(role, cancellationToken).ConfigureAwait(false) is { } reason)
        {
            throw new BusinessRuleException(reason);
        }

        if (role.IsSystem && !string.Equals(request.Name.Trim(), role.Name, StringComparison.Ordinal))
        {
            throw new InputValidationException("name", "The starting roles keep their names.");
        }

        await EnsureNameFreeAsync(request.Name, id, cancellationToken).ConfigureAwait(false);
        var before = await RoleRights.LoadAsync(db, role, cancellationToken).ConfigureAwait(false);
        var wanted = RoleRights.From(request);
        await CheckRightsAsync(before, wanted, cancellationToken).ConfigureAwait(false);

        DomainRules.Apply(() =>
        {
            role.Describe(request.Name, request.Description);
            role.SetLimits(request.CanSeeCost, request.MaxDiscountPercent, request.PoApprovalLimit);
        });

        // Rows are changed in place, never deleted, so the audit log shows every change (task 0.6).
        var rows = await db.RolePermissions.Where(p => p.RoleId == id).ToListAsync(cancellationToken).ConfigureAwait(false);
        foreach (var screen in Permissions.Screens)
        {
            var grant = wanted.Screens.GetValueOrDefault(screen.Key) ?? new ScreenGrant(PermissionActions.None, DataScope.All);
            var row = rows.FirstOrDefault(p => p.ScreenKey == screen.Key);
            if (row is null)
            {
                if (grant.Actions != PermissionActions.None)
                {
                    db.RolePermissions.Add(new RolePermission(role.CompanyId, id, screen.Key, grant.Actions, grant.Scope));
                }
            }
            else if (row.Actions != grant.Actions || (grant.Actions != PermissionActions.None && row.Scope != grant.Scope))
            {
                row.Change(grant.Actions, grant.Actions == PermissionActions.None ? row.Scope : grant.Scope);
            }
        }

        // A grid-only change still bumps the role's Version, so two people editing the same role cannot both win.
        db.Entry(role).Property(r => r.Version).IsModified = true;
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task DeleteAsync(long id, CancellationToken cancellationToken)
    {
        var role = await db.Roles.SingleOrDefaultAsync(r => r.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That role was not found.");
        if (role.IsSystem)
        {
            throw new BusinessRuleException("The starting roles can't be deleted.");
        }

        if (await CannotEditReasonAsync(role, cancellationToken).ConfigureAwait(false) is { } reason)
        {
            throw new BusinessRuleException(reason);
        }

        var holders = await db.Users.Where(u => u.CompanyId == role.CompanyId && u.Roles.Any(r => r.RoleId == id))
            .OrderBy(u => u.FullName).Select(u => u.FullName).ToListAsync(cancellationToken).ConfigureAwait(false);
        if (holders.Count > 0)
        {
            throw new BusinessRuleException($"{string.Join(", ", holders)} still {(holders.Count == 1 ? "has" : "have")} this role. Give them another role first.");
        }

        // Two saves in one transaction: a soft delete only writes the "deleted" columns, so the rename that frees
        // the name is saved first.
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken).ConfigureAwait(false);
        role.PrepareForDelete();
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        db.Roles.Remove(role);
        db.RolePermissions.RemoveRange(await db.RolePermissions.Where(p => p.RoleId == id).ToListAsync(cancellationToken).ConfigureAwait(false));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await transaction.CommitAsync(cancellationToken).ConfigureAwait(false);
    }

    /// <summary>Why the signed-in user may not change this role (null = they may). A null role means "add a new role".</summary>
    private async Task<string?> CannotEditReasonAsync(Role? role, CancellationToken cancellationToken)
    {
        if (role is { IsFullAccess: true })
        {
            return "The Owner role always has full access and can't be changed.";
        }

        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var action = role is null ? PermissionActions.Create : PermissionActions.Edit;
        if (!me.Can(Permissions.SettingsUsers, action))
        {
            return role is null ? "You can't add roles." : "You can view roles but not change them.";
        }

        if (role is not null && !me.IsFullAccess
            && await db.UserRoles.AnyAsync(ur => ur.UserId == currentUser.UserId && ur.RoleId == role.Id, cancellationToken).ConfigureAwait(false))
        {
            return "You can't change a role you have yourself. Ask your Owner.";
        }

        return null;
    }

    private async Task CheckRightsAsync(RoleRights before, RoleRights wanted, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        if (RoleRights.Exceeds(me, before, wanted) is { } what)
        {
            throw new BusinessRuleException($"You can't give rights you don't have yourself ({what}).");
        }
    }

    private async Task EnsureNameFreeAsync(string name, long? exceptId, CancellationToken cancellationToken)
    {
        var trimmed = name.Trim();
        var names = await db.Roles.Where(r => r.Id != exceptId).Select(r => r.Name).ToListAsync(cancellationToken).ConfigureAwait(false);
        if (names.Any(n => string.Equals(n, trimmed, StringComparison.OrdinalIgnoreCase)))
        {
            throw new InputValidationException("name", $"There is already a role called {trimmed}.");
        }
    }
}

/// <summary>A role's rights in one place, to compare them with the signed-in user's own (task 0.8).</summary>
internal sealed record RoleRights(
    bool IsFullAccess,
    bool CanSeeCost,
    decimal? MaxDiscountPercent,
    decimal? PoApprovalLimit,
    IReadOnlyDictionary<string, ScreenGrant> Screens)
{
    /// <summary>No rights at all, with zero limits (the "before" of a new role or a newly given role).</summary>
    public static RoleRights Nothing { get; } = new(false, false, 0m, 0m, new Dictionary<string, ScreenGrant>());

    public static IReadOnlyList<string> Names(PermissionActions actions) =>
        [.. Enum.GetValues<PermissionActions>().Where(a => a != PermissionActions.None && actions.HasFlag(a)).Select(a => a.ToString().ToLowerInvariant())];

    public static async Task<RoleRights> LoadAsync(AppDbContext db, Role role, CancellationToken cancellationToken)
    {
        var rows = await db.RolePermissions.AsNoTracking().Where(p => p.RoleId == role.Id && p.Actions != PermissionActions.None)
            .Select(p => new { p.ScreenKey, p.Actions, p.Scope }).ToListAsync(cancellationToken).ConfigureAwait(false);
        var screens = rows
            .Select(p => (Row: p, Screen: Permissions.Find(p.ScreenKey)))
            .Where(x => x.Screen is not null && (x.Row.Actions & x.Screen.Actions) != PermissionActions.None)
            .ToDictionary(
                x => x.Row.ScreenKey,
                x => new ScreenGrant(x.Row.Actions & x.Screen!.Actions, x.Screen.Scoped ? x.Row.Scope : DataScope.All),
                StringComparer.Ordinal);
        return new RoleRights(role.IsFullAccess, role.CanSeeCost, role.MaxDiscountPercent, role.PoApprovalLimit, screens);
    }

    /// <summary>The grid as sent by the screen: unknown actions for a screen are dropped, unscoped screens get All.</summary>
    public static RoleRights From(SaveRoleRequest request)
    {
        ArgumentNullException.ThrowIfNull(request);
        var screens = new Dictionary<string, ScreenGrant>(StringComparer.Ordinal);
        foreach (var grant in request.Grants)
        {
            if (Permissions.Find(grant.ScreenKey) is not { } screen)
            {
                continue;
            }

            var actions = grant.Actions
                .Select(a => Enum.TryParse<PermissionActions>(a, ignoreCase: true, out var parsed) ? parsed : PermissionActions.None)
                .Aggregate(PermissionActions.None, (all, a) => all | a) & screen.Actions;
            if (actions != PermissionActions.None)
            {
                var scope = screen.Scoped && Enum.TryParse<DataScope>(grant.Scope, ignoreCase: true, out var s) ? s : DataScope.All;
                screens[screen.Key] = new ScreenGrant(actions, scope);
            }
        }

        return new RoleRights(false, request.CanSeeCost, request.MaxDiscountPercent, request.PoApprovalLimit, screens);
    }

    /// <summary>
    /// What <paramref name="after"/> adds over <paramref name="before"/> that <paramref name="me"/> does not have,
    /// as a short phrase for the error message; null when nothing. Owners (full access) may give anything.
    /// </summary>
    public static string? Exceeds(EffectivePermissions me, RoleRights before, RoleRights after)
    {
        ArgumentNullException.ThrowIfNull(me);
        ArgumentNullException.ThrowIfNull(before);
        ArgumentNullException.ThrowIfNull(after);
        if (me.IsFullAccess)
        {
            return null;
        }

        if (after.IsFullAccess)
        {
            return "full access";
        }

        foreach (var (key, grant) in after.Screens)
        {
            var screen = Permissions.Find(key)!;
            var old = before.Screens.GetValueOrDefault(key) ?? new ScreenGrant(PermissionActions.None, DataScope.Own);
            var added = grant.Actions & ~old.Actions;
            var mine = me.Screens.GetValueOrDefault(key)?.Actions ?? PermissionActions.None; // not me.Can: a switched-off module is off for everyone, not a right I lack
            var missing = Enum.GetValues<PermissionActions>().Where(a => a != PermissionActions.None && added.HasFlag(a) && !mine.HasFlag(a)).ToList();
            if (missing.Count > 0)
            {
                return $"{screen.Label}: {string.Join(", ", missing)}";
            }

            if (screen.Scoped && grant.Scope > old.Scope && grant.Scope > me.ScopeFor(key))
            {
                return $"{screen.Label}: {grant.Scope} records";
            }
        }

        if (after.CanSeeCost && !before.CanSeeCost && !me.CanSeeCost)
        {
            return "See cost";
        }

        if (Raises(before.MaxDiscountPercent, after.MaxDiscountPercent, me.MaxDiscountPercent))
        {
            return "Max discount";
        }

        return Raises(before.PoApprovalLimit, after.PoApprovalLimit, me.PoApprovalLimit) ? "PO approval limit" : null;
    }

    /// <summary>True when a limit goes up beyond my own (null = no limit).</summary>
    private static bool Raises(decimal? before, decimal? after, decimal? mine)
    {
        var up = after is null ? before is not null : before is not null && after > before;
        var beyondMine = mine is not null && (after is null || after > mine);
        return up && beyondMine;
    }
}
