using System.Linq.Expressions;
using System.Reflection;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.EntityFrameworkCore.Query;
using Mostrar.Domain.Common;

namespace Mostrar.Infrastructure.Persistence;

/// <summary>
/// EF turns a filter off for the WHOLE query when any part of it says
/// <c>IgnoreQueryFilters([AppDbContext.SoftDeleteFilter])</c>. Lists and searches do that to show the names of deleted
/// customers, leads and users, and then showed deleted documents too (live bug, 17 Dec 2026: deleted quotations in the list).
/// This puts <c>!IsDeleted</c> back on every other table of such a query, so only the table that asked sees deleted rows.
/// Queries that do not ignore the soft-delete filter, or that ignore every filter, are left as they are.
/// </summary>
public sealed class SoftDeleteGuard : IQueryExpressionInterceptor
{
    public static readonly SoftDeleteGuard Instance = new();

    private SoftDeleteGuard()
    {
    }

    public Expression QueryCompilationStarting(Expression queryExpression, QueryExpressionEventData eventData)
    {
        var finder = new IgnoreFinder();
        finder.Visit(queryExpression);
        return finder.IgnoresSoftDelete && !finder.IgnoresAll ? new Guard().Visit(queryExpression) : queryExpression;
    }

    private static bool IsIgnore(MethodCallExpression call) =>
        call.Method.DeclaringType == typeof(EntityFrameworkQueryableExtensions) && call.Method.Name == nameof(EntityFrameworkQueryableExtensions.IgnoreQueryFilters);

    private static bool IgnoresSoftDelete(MethodCallExpression call) =>
        call.Arguments.Count == 2 && call.Arguments[1] is ConstantExpression { Value: IEnumerable<string> keys } && keys.Contains(AppDbContext.SoftDeleteFilter);

    private sealed class IgnoreFinder : ExpressionVisitor
    {
        public bool IgnoresSoftDelete { get; private set; }

        public bool IgnoresAll { get; private set; }

        protected override Expression VisitMethodCall(MethodCallExpression node)
        {
            if (IsIgnore(node))
            {
                IgnoresAll |= node.Arguments.Count == 1;
                IgnoresSoftDelete |= SoftDeleteGuard.IgnoresSoftDelete(node);
            }

            return base.VisitMethodCall(node);
        }
    }

    private sealed class Guard : ExpressionVisitor
    {
        private static readonly MethodInfo Where = typeof(Queryable).GetMethods()
            .Single(m => m.Name == nameof(Queryable.Where) && m.GetParameters()[1].ParameterType.GetGenericArguments()[0].GetGenericArguments().Length == 2);

        protected override Expression VisitMethodCall(MethodCallExpression node)
        {
            // The table that asked for deleted rows keeps them: leave its source as it is.
            return IsIgnore(node) && SoftDeleteGuard.IgnoresSoftDelete(node) ? node : base.VisitMethodCall(node);
        }

        protected override Expression VisitExtension(Expression node)
        {
            if (node is not EntityQueryRootExpression root || !typeof(ISoftDeletable).IsAssignableFrom(root.ElementType))
            {
                return base.VisitExtension(node);
            }

            var row = Expression.Parameter(root.ElementType, "row");
            var notDeleted = Expression.Lambda(Expression.Not(Expression.Property(row, nameof(ISoftDeletable.IsDeleted))), row);
            return Expression.Call(Where.MakeGenericMethod(root.ElementType), root, Expression.Quote(notDeleted));
        }
    }
}
