using System.Linq.Expressions;

namespace Mostrar.Application.Search;

/// <summary>
/// Case-insensitive "contains" search over one or more text fields, the same on SQL Server and PostgreSQL
/// (CLAUDE.md database rule 8). Always search through this; never write LIKE/ILIKE yourself.
/// </summary>
public interface ITextSearch
{
    /// <summary>Rows where any of the fields contains <paramref name="term"/>, ignoring case. Blank term = no filter.</summary>
    IQueryable<T> Apply<T>(IQueryable<T> query, string? term, params Expression<Func<T, string?>>[] fields);
}
