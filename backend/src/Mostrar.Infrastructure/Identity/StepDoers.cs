using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Authorization;
using Mostrar.Domain.Identity;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Infrastructure.Identity;

/// <summary>
/// Whose name stands after "Waiting for" on a next-step line (task G.1): the roles that hold the right and have an active person,
/// else the full-access role ("the Owner"). A step whose module is off has no entry: nobody can do it.
/// </summary>
internal static class StepDoers
{
    public static async Task<IReadOnlyDictionary<string, string>> NamesAsync(
        AppDbContext db, EffectivePermissions me, IReadOnlyDictionary<string, (string Screen, PermissionActions Action)> steps, CancellationToken cancellationToken)
    {
        var roles = await db.Roles.AsNoTracking()
            .Where(r => db.UserRoles.Any(ur => ur.RoleId == r.Id && db.Users.Any(u => u.Id == ur.UserId && u.IsActive)))
            .OrderBy(r => r.Name).Select(r => new { r.Id, r.Name, r.IsFullAccess }).ToListAsync(cancellationToken).ConfigureAwait(false);
        var screens = steps.Values.Select(s => s.Screen).Distinct().ToList();
        var grants = await db.RolePermissions.AsNoTracking().Where(p => screens.Contains(p.ScreenKey))
            .Select(p => new { p.RoleId, p.ScreenKey, p.Actions }).ToListAsync(cancellationToken).ConfigureAwait(false);

        var names = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var (step, (screen, action)) in steps.Where(s => !me.OffScreens.Contains(s.Value.Screen)))
        {
            var holders = roles.Where(r => !r.IsFullAccess && grants.Any(g => g.RoleId == r.Id && g.ScreenKey == screen && (g.Actions & action) == action))
                .Select(r => r.Name).ToList();
            names[step] = string.Join(" or ", holders.Count > 0 ? holders : roles.Where(r => r.IsFullAccess).Select(r => $"the {r.Name}"));
        }

        return names;
    }
}
