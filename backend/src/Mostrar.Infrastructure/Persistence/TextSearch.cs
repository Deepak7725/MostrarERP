using System.Linq.Expressions;
using System.Reflection;
using Mostrar.Application.Search;

namespace Mostrar.Infrastructure.Persistence;

/// <summary>
/// Case-insensitive search that behaves the same on both databases: LOWER(field) LIKE '%term%'.
/// (SQL Server's default collation ignores case, PostgreSQL's does not; lowering both sides makes them equal.)
/// The term is sent as a parameter, and EF escapes % and _ in it.
/// </summary>
public sealed class TextSearch : ITextSearch
{
    private static readonly MethodInfo ToLowerMethod = typeof(string).GetMethod(nameof(string.ToLower), Type.EmptyTypes)!;
    private static readonly MethodInfo ContainsMethod = typeof(string).GetMethod(nameof(string.Contains), [typeof(string)])!;

    public IQueryable<T> Apply<T>(IQueryable<T> query, string? term, params Expression<Func<T, string?>>[] fields)
    {
        ArgumentNullException.ThrowIfNull(query);
        ArgumentNullException.ThrowIfNull(fields);
        if (string.IsNullOrWhiteSpace(term) || fields.Length == 0)
        {
            return query;
        }

        var lowered = term.Trim().ToLowerInvariant();
        Expression<Func<string>> holder = () => lowered; // a closure, so EF sends it as a parameter
        var parameter = Expression.Parameter(typeof(T), "x");

        Expression? body = null;
        foreach (var field in fields)
        {
            var value = new ReplaceParameter(field.Parameters[0], parameter).Visit(field.Body);
            var match = Expression.AndAlso(
                Expression.NotEqual(value, Expression.Constant(null, typeof(string))),
                Expression.Call(Expression.Call(value, ToLowerMethod), ContainsMethod, holder.Body));
            body = body is null ? match : Expression.OrElse(body, match);
        }

        return query.Where(Expression.Lambda<Func<T, bool>>(body!, parameter));
    }

    private sealed class ReplaceParameter(ParameterExpression from, ParameterExpression to) : ExpressionVisitor
    {
        protected override Expression VisitParameter(ParameterExpression node) => node == from ? to : base.VisitParameter(node);
    }
}
