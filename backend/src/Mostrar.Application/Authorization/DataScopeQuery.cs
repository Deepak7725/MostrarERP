using System.Linq.Expressions;
using Mostrar.Domain.Common;
using Mostrar.Domain.Identity;

namespace Mostrar.Application.Authorization;

/// <summary>
/// The one shared helper that applies data scope to a list query (CLAUDE.md "Data scope", spec §0):
/// - Own: records the user created, or that are assigned to them (records implementing <see cref="IAssignable"/>);
/// - Branch: records of the user's default branch and their allowed branches;
/// - All: no filter.
/// Use it in every list and lookup of a scoped screen: <c>query.WithinScope(permissions, Permissions.Leads)</c>.
/// </summary>
public static class DataScopeQuery
{
    public static IQueryable<T> WithinScope<T>(this IQueryable<T> query, EffectivePermissions permissions, string screenKey)
        where T : class, IAuditable, IBranchOwned
    {
        ArgumentNullException.ThrowIfNull(permissions);
        return query.WithinScope(permissions.ScopeFor(screenKey), permissions.UserId, permissions.BranchIds);
    }

    public static IQueryable<T> WithinScope<T>(this IQueryable<T> query, DataScope scope, long? userId, IReadOnlyCollection<long> branchIds)
        where T : class, IAuditable, IBranchOwned
    {
        ArgumentNullException.ThrowIfNull(query);
        ArgumentNullException.ThrowIfNull(branchIds);
        if (scope == DataScope.All)
        {
            return query;
        }

        var row = Expression.Parameter(typeof(T), "row");
        Expression condition;
        if (scope == DataScope.Branch)
        {
            // branchIds.Contains(row.BranchId)
            var ids = branchIds.Select(id => (long?)id).ToList();
            condition = Expression.Call(
                Expression.Constant(ids),
                typeof(List<long?>).GetMethod(nameof(List<long?>.Contains))!,
                Expression.Property(row, nameof(IBranchOwned.BranchId)));
        }
        else
        {
            // row.CreatedById == userId || row.AssignedToId == userId   (no user: nothing)
            var user = Expression.Constant(userId ?? -1, typeof(long?));
            condition = Expression.Equal(Expression.Property(row, nameof(IAuditable.CreatedById)), user);
            if (typeof(IAssignable).IsAssignableFrom(typeof(T)))
            {
                condition = Expression.OrElse(condition, Expression.Equal(Expression.Property(row, nameof(IAssignable.AssignedToId)), user));
            }
        }

        return query.Where(Expression.Lambda<Func<T, bool>>(condition, row));
    }
}
