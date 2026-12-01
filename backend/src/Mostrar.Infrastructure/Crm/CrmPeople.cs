using Microsoft.EntityFrameworkCore;
using Mostrar.Application;
using Mostrar.Application.Crm;
using Mostrar.Domain.Identity;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Infrastructure.Crm;

/// <summary>
/// The people a lead or customer can be assigned to: active users whose role is full access or may edit leads, so Accounts
/// staff are not offered as salespeople (live walk-through, 1 Dec 2026). Roles are data, so this reads the role grids.
/// </summary>
internal static class CrmPeople
{
    public static Task<List<OptionDto>> HandlersAsync(AppDbContext db, CancellationToken cancellationToken)
    {
        var roleIds = db.Roles.Where(r => r.IsFullAccess
                || db.RolePermissions.Any(p => p.RoleId == r.Id && p.ScreenKey == Permissions.Leads && (p.Actions & PermissionActions.Edit) == PermissionActions.Edit))
            .Select(r => r.Id);
        return db.Users.AsNoTracking()
            .Where(u => u.CompanyId == db.CurrentCompanyId && !u.IsSuperAdmin && u.IsActive
                && db.UserRoles.Any(ur => ur.UserId == u.Id && roleIds.Contains(ur.RoleId)))
            .OrderBy(u => u.FullName)
            .Select(u => new OptionDto(u.Id, u.FullName))
            .ToListAsync(cancellationToken);
    }
}
