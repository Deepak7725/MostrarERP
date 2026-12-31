using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Authorization;
using Mostrar.Application.Errors;
using Mostrar.Application.Exporting;
using Mostrar.Application.Paging;
using Mostrar.Application.Search;
using Mostrar.Application.Settings;
using Mostrar.Domain.Identity;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Infrastructure.Settings;

/// <summary>
/// Settings → Users (task 0.8, spec §2.3). Rules decided 18 Nov 2026: users are switched off, never deleted;
/// switching off or resetting the password signs the user out everywhere; nobody switches themselves off;
/// there is always an active Owner; only Owners give or take the Owner role or change an Owner;
/// a non-Owner cannot change their own roles or give a role with rights they don't have, nor (task F.50) change or reset
/// anyone whose rights go beyond theirs. A user is added active or switched on only within the company's user limit (task K.7).
/// </summary>
internal sealed class UserAdminService(
    AppDbContext db,
    ICurrentUser currentUser,
    ICurrentPermissions permissions,
    IPasswordHasher hasher,
    IClock clock,
    ITextSearch search,
    IExcelExporter exporter) : IUserAdminService
{
    private static readonly Dictionary<string, Expression<Func<User, object?>>> Sortable = new(StringComparer.OrdinalIgnoreCase)
    {
        ["fullName"] = u => u.FullName,
        ["email"] = u => u.Email,
        ["mobile"] = u => u.Mobile,
        ["isActive"] = u => u.IsActive,
        ["lastSignInAtUtc"] = u => u.LastSignInAtUtc,
    };

    /// <summary>Users are not company-filtered by EF (Super Admins have no company), so every query starts here.</summary>
    private IQueryable<User> CompanyUsers => db.Users.Where(u => u.CompanyId == currentUser.CompanyId && !u.IsSuperAdmin);

    public async Task<PagedResult<UserListItemDto>> ListAsync(PageRequest request, UserListFilter filter, CancellationToken cancellationToken) =>
        await Rows(request, filter).ToPagedResultAsync(request, cancellationToken).ConfigureAwait(false);

    public async Task<ExportFile> ExportAsync(PageRequest request, UserListFilter filter, string? columns, CancellationToken cancellationToken)
    {
        var picked = ExportRules.Pick(UserExport.Columns, columns);
        var rows = await Rows(request, filter).ToExportRowsAsync(cancellationToken).ConfigureAwait(false);
        return exporter.Build("Users", picked, rows);
    }

    /// <summary>The filtered, searched and sorted list, shared by the list page and its export.</summary>
    private IQueryable<UserListItemDto> Rows(PageRequest request, UserListFilter filter)
    {
        ArgumentNullException.ThrowIfNull(request);
        ArgumentNullException.ThrowIfNull(filter);
        var now = clock.UtcNow;
        var query = CompanyUsers.AsNoTracking();
        if (!filter.IncludeInactive)
        {
            query = query.Where(u => u.IsActive);
        }

        if (filter.RoleId is { } roleId)
        {
            query = query.Where(u => u.Roles.Any(r => r.RoleId == roleId));
        }

        if (filter.BranchId is { } branchId)
        {
            query = query.Where(u => u.DefaultBranchId == branchId || u.AllowedBranches.Any(b => b.BranchId == branchId));
        }

        query = search.Apply(query, request.Search, u => u.FullName, u => u.Email, u => u.Mobile)
            .ApplySort(request.Sort, Sortable, "fullName");

        return query.Select(u => new UserListItemDto(
                u.Id,
                u.FullName,
                u.Email,
                u.Mobile,
                db.Roles.Where(r => u.Roles.Select(x => x.RoleId).Contains(r.Id)).OrderBy(r => r.Name).Select(r => r.Name).ToList(),
                db.Branches.Where(b => b.Id == u.DefaultBranchId).Select(b => b.Name).FirstOrDefault(),
                u.IsActive,
                u.LockedUntilUtc != null && u.LockedUntilUtc > now,
                u.LastSignInAtUtc));
    }

    public async Task<UserDto> GetAsync(long id, CancellationToken cancellationToken)
    {
        var user = await CompanyUsers.AsNoTracking().Include(u => u.Roles).Include(u => u.AllowedBranches)
            .SingleOrDefaultAsync(u => u.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That user was not found.");
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        return ToDto(user, await CannotEditReasonAsync(me, user, cancellationToken).ConfigureAwait(false));
    }

    public async Task<UserFormOptionsDto> OptionsAsync(CancellationToken cancellationToken)
    {
        var roles = await db.Roles.AsNoTracking()
            .OrderByDescending(r => r.IsFullAccess).ThenByDescending(r => r.IsSystem).ThenBy(r => r.Name)
            .Select(r => new RoleOptionDto(r.Id, r.Name, r.IsFullAccess)).ToListAsync(cancellationToken).ConfigureAwait(false);
        var branches = await db.Branches.AsNoTracking().OrderBy(b => b.Name)
            .Select(b => new BranchOptionDto(b.Id, b.Name, b.Code, b.IsActive)).ToListAsync(cancellationToken).ConfigureAwait(false);
        var active = await CompanyUsers.CountAsync(u => u.IsActive, cancellationToken).ConfigureAwait(false);
        return new UserFormOptionsDto(roles, branches, active, await MaxActiveUsersAsync(cancellationToken).ConfigureAwait(false));
    }

    public async Task<UserDto> CreateAsync(SaveUserRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        if (string.IsNullOrEmpty(request.Password))
        {
            throw new InputValidationException("password", "Enter a temporary password.");
        }

        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var roles = await LoadRolesAsync(request.RoleIds, cancellationToken).ConfigureAwait(false);
        await CheckBranchesAsync(request, cancellationToken).ConfigureAwait(false);
        await EnsureUniqueAsync(request, null, cancellationToken).ConfigureAwait(false);
        await CheckRightsGivenAsync(me, roles, BranchIds(request), cancellationToken).ConfigureAwait(false);

        var user = DomainRules.Apply(() =>
        {
            var u = User.ForCompany(currentUser.CompanyId!.Value, request.DefaultBranchId, request.FullName, request.Email, request.Mobile,
                hasher.Hash(request.Password), mustChangePassword: true);
            u.SetRoles(request.RoleIds);
            u.SetAllowedBranches(request.AllowedBranchIds ?? []);
            u.SetActive(request.IsActive);
            return u;
        });
        db.Users.Add(user);
        await SaveAsync(countsAsNew: user.IsActive, cancellationToken).ConfigureAwait(false);
        return await GetAsync(user.Id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<UserDto> UpdateAsync(long id, SaveUserRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var user = await CompanyUsers.Include(u => u.Roles).Include(u => u.AllowedBranches)
            .SingleOrDefaultAsync(u => u.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That user was not found.");
        Concurrency.Expect(db, user, request.Version);

        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        await EnsureMayManageAsync(me, user, cancellationToken).ConfigureAwait(false);
        var isSelf = user.Id == currentUser.UserId;
        var oldRoleIds = user.Roles.Select(r => r.RoleId).ToHashSet();
        var newRoleIds = request.RoleIds.ToHashSet();
        var roles = await LoadRolesAsync(request.RoleIds, cancellationToken).ConfigureAwait(false);
        var fullAccessIds = await db.Roles.Where(r => r.IsFullAccess).Select(r => r.Id).ToListAsync(cancellationToken).ConfigureAwait(false);
        var wasOwner = oldRoleIds.Overlaps(fullAccessIds);
        var willBeOwner = newRoleIds.Overlaps(fullAccessIds);

        if (isSelf && !request.IsActive)
        {
            throw new BusinessRuleException("You can't switch yourself off.");
        }

        if (!me.IsFullAccess && isSelf && !oldRoleIds.SetEquals(newRoleIds))
        {
            throw new BusinessRuleException("You can't change your own roles. Ask your Owner.");
        }

        if (user.IsActive && wasOwner && !(request.IsActive && willBeOwner)
            && !await CompanyUsers.AnyAsync(u => u.Id != id && u.IsActive && u.Roles.Any(r => fullAccessIds.Contains(r.RoleId)), cancellationToken).ConfigureAwait(false))
        {
            throw new BusinessRuleException("This is the only active Owner. Make someone else an Owner first.");
        }

        await CheckBranchesAsync(request, cancellationToken).ConfigureAwait(false);
        await EnsureUniqueAsync(request, id, cancellationToken).ConfigureAwait(false);
        await CheckRightsGivenAsync(me, roles, BranchIds(request), cancellationToken).ConfigureAwait(false);

        var switchingOff = user.IsActive && !request.IsActive;
        var switchingOn = !user.IsActive && request.IsActive;
        DomainRules.Apply(() =>
        {
            user.Update(request.FullName, request.Email, request.Mobile, request.DefaultBranchId);
            user.SetRoles(request.RoleIds);
            user.SetAllowedBranches(request.AllowedBranchIds ?? []);
            user.SetActive(request.IsActive);
        });

        // Role and branch rows are not audited records themselves; marking the Version changed keeps "updated by"
        // and the Version check when only they changed (without rewriting the sign-in columns).
        db.Entry(user).Property(u => u.Version).IsModified = true;
        await SaveAsync(countsAsNew: switchingOn, cancellationToken).ConfigureAwait(false);
        if (switchingOff)
        {
            await SignOutEverywhereAsync(id, cancellationToken).ConfigureAwait(false);
        }

        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task ResetPasswordAsync(long id, ResetPasswordRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var user = await CompanyUsers.Include(u => u.Roles).Include(u => u.AllowedBranches).SingleOrDefaultAsync(u => u.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That user was not found.");
        if (user.Id == currentUser.UserId)
        {
            throw new BusinessRuleException("You can't reset your own password here. Use Change password in your account menu.");
        }

        await EnsureMayManageAsync(await permissions.GetAsync(cancellationToken).ConfigureAwait(false), user, cancellationToken).ConfigureAwait(false);
        user.ResetPassword(hasher.Hash(request.Password));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await SignOutEverywhereAsync(id, cancellationToken).ConfigureAwait(false);
    }

    /// <summary>
    /// Saves; one more active user is counted under the company's lock, so two at the same moment cannot both take the last place (task K.7).
    /// Every other save skips the count: a company already over its limit can still edit its users.
    /// </summary>
    private async Task SaveAsync(bool countsAsNew, CancellationToken cancellationToken)
    {
        if (!countsAsNew)
        {
            await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
            return;
        }

        await using var tx = await MoneyLock.BeginForCompanyAsync(db, currentUser.CompanyId, cancellationToken).ConfigureAwait(false);
        if (await MaxActiveUsersAsync(cancellationToken).ConfigureAwait(false) is { } max)
        {
            var active = await CompanyUsers.CountAsync(u => u.IsActive, cancellationToken).ConfigureAwait(false);
            if (active > max)
            {
                throw new BusinessRuleException($"You have {active} active users and the limit is {max}. Switch off {active - max + 1} before adding one, or contact support.");
            }

            if (active == max)
            {
                throw new BusinessRuleException($"You have used {(max == 1 ? "your 1 user" : $"all {max} users")}. Switch one off, or contact support to add more.");
            }
        }

        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
    }

    private Task<int?> MaxActiveUsersAsync(CancellationToken cancellationToken) =>
        db.Companies.Where(c => c.Id == currentUser.CompanyId).Select(c => c.MaxActiveUsers).SingleOrDefaultAsync(cancellationToken);

    private Task<int> SignOutEverywhereAsync(long userId, CancellationToken cancellationToken)
    {
        var now = clock.UtcNow;
        return db.RefreshTokens.Where(t => t.UserId == userId && t.RevokedAtUtc == null)
            .ExecuteUpdateAsync(s => s.SetProperty(t => t.RevokedAtUtc, now), cancellationToken);
    }

    private async Task<List<Role>> LoadRolesAsync(IReadOnlyList<long> roleIds, CancellationToken cancellationToken)
    {
        var roles = await db.Roles.AsNoTracking().Where(r => roleIds.Contains(r.Id)).ToListAsync(cancellationToken).ConfigureAwait(false);
        return roles.Count == roleIds.Distinct().Count()
            ? roles
            : throw new InputValidationException("roleIds", "One of the chosen roles no longer exists. Reload and try again.");
    }

    /// <summary>A non-Owner may only give roles and branches whose rights they have themselves; only Owners give the Owner role.</summary>
    private async Task CheckRightsGivenAsync(EffectivePermissions me, List<Role> roles, IReadOnlyCollection<long> branchIds, CancellationToken cancellationToken)
    {
        if (!me.IsFullAccess && roles.Any(r => r.IsFullAccess))
        {
            throw new BusinessRuleException("Only an Owner can give the Owner role.");
        }

        if (await BeyondMineAsync(me, roles, branchIds, cancellationToken).ConfigureAwait(false) is { } beyond)
        {
            throw new BusinessRuleException($"You can't give the role {beyond.Role} here: it has rights you don't have ({beyond.What}).");
        }
    }

    /// <summary>The one guard before anything about an existing user changes (task F.50).</summary>
    private async Task EnsureMayManageAsync(EffectivePermissions me, User user, CancellationToken cancellationToken)
    {
        if (await CannotEditReasonAsync(me, user, cancellationToken).ConfigureAwait(false) is { } reason)
        {
            throw new BusinessRuleException(reason);
        }
    }

    /// <summary>Why I may not change this user: their rights go beyond mine, so a reset would let me sign in with more. Null = I may.</summary>
    private async Task<string?> CannotEditReasonAsync(EffectivePermissions me, User user, CancellationToken cancellationToken)
    {
        if (me.IsFullAccess || user.Id == currentUser.UserId)
        {
            return null;
        }

        var roleIds = user.Roles.Select(r => r.RoleId).ToList();
        var roles = await db.Roles.AsNoTracking().Where(r => roleIds.Contains(r.Id)).ToListAsync(cancellationToken).ConfigureAwait(false);
        if (roles.Any(r => r.IsFullAccess))
        {
            return "Only an Owner can change an Owner's details or reset an Owner's password.";
        }

        var branchIds = user.AllowedBranches.Select(b => b.BranchId).Append(user.DefaultBranchId ?? 0).Where(id => id != 0).ToList();
        return await BeyondMineAsync(me, roles, branchIds, cancellationToken).ConfigureAwait(false) is { } beyond
            ? $"{user.FullName} has rights you don't have ({beyond.What}). Ask your Owner."
            : null;
    }

    /// <summary>The first right these roles, in these branches, have beyond mine; null when none.</summary>
    private async Task<(string Role, string What)?> BeyondMineAsync(EffectivePermissions me, IReadOnlyList<Role> roles, IReadOnlyCollection<long> branchIds, CancellationToken cancellationToken)
    {
        if (me.IsFullAccess)
        {
            return null;
        }

        var otherBranches = branchIds.Except(me.BranchIds).Any();
        foreach (var role in roles)
        {
            var rights = await RoleRights.LoadAsync(db, role, cancellationToken).ConfigureAwait(false);
            if (RoleRights.Exceeds(me, RoleRights.Nothing, rights) is { } what)
            {
                return (role.Name, what);
            }

            if (otherBranches && rights.Screens.Any(s => s.Value.Scope == DataScope.Branch && me.ScopeFor(s.Key) == DataScope.Branch))
            {
                return (role.Name, "records of another branch");
            }
        }

        return null;
    }

    private static List<long> BranchIds(SaveUserRequest request) => [request.DefaultBranchId, .. request.AllowedBranchIds ?? []];

    private async Task CheckBranchesAsync(SaveUserRequest request, CancellationToken cancellationToken)
    {
        if (!await db.Branches.AnyAsync(b => b.Id == request.DefaultBranchId, cancellationToken).ConfigureAwait(false))
        {
            throw new InputValidationException("defaultBranchId", "Choose the default branch.");
        }

        var allowed = (request.AllowedBranchIds ?? []).Distinct().ToList();
        if (allowed.Count > 0 && await db.Branches.CountAsync(b => allowed.Contains(b.Id), cancellationToken).ConfigureAwait(false) != allowed.Count)
        {
            throw new InputValidationException("allowedBranchIds", "One of the chosen branches no longer exists. Reload and try again.");
        }
    }

    /// <summary>Email and mobile are sign-in names, unique across the whole install (all companies, Super Admins too).</summary>
    private async Task EnsureUniqueAsync(SaveUserRequest request, long? exceptId, CancellationToken cancellationToken)
    {
        var email = User.NormalizeEmail(request.Email);
        var everyone = db.Users.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).Where(u => u.Id != exceptId);
        if (await everyone.AnyAsync(u => u.Email == email, cancellationToken).ConfigureAwait(false))
        {
            throw new InputValidationException("email", "Another user already signs in with this email.");
        }

        var mobile = User.TryNormalizeMobile(request.Mobile);
        if (mobile is not null && await everyone.AnyAsync(u => u.Mobile == mobile, cancellationToken).ConfigureAwait(false))
        {
            throw new InputValidationException("mobile", "Another user already signs in with this mobile number.");
        }
    }

    private UserDto ToDto(User u, string? cannotEditReason) => new(
        u.Id,
        u.FullName,
        u.Email,
        u.Mobile,
        [.. u.Roles.Select(r => r.RoleId).Order()],
        u.DefaultBranchId,
        [.. u.AllowedBranches.Select(b => b.BranchId).Order()],
        u.IsActive,
        u.IsLockedAt(clock.UtcNow),
        u.MustChangePassword,
        u.LastSignInAtUtc,
        u.Version,
        cannotEditReason);
}
