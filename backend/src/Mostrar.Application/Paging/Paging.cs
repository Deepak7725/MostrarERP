using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Errors;

namespace Mostrar.Application.Paging;

/// <summary>
/// The standard list request (CLAUDE.md "Lists"): page, pageSize, sort, search, filters.
/// Sort is a comma list of keys, "-" for descending: "name" or "-createdAt,name".
/// </summary>
public sealed record PageRequest
{
    public const int DefaultPageSize = 25;
    public const int MaxPageSize = 200;

    public int Page { get; init; } = 1;

    public int PageSize { get; init; } = DefaultPageSize;

    public string? Sort { get; init; }

    public string? Search { get; init; }

    /// <summary>Screen-specific filters (for example status=Sent). Each list service decides which keys it accepts.</summary>
    public IReadOnlyDictionary<string, string>? Filters { get; init; }

    /// <summary>Page at least 1; page size between 1 and 200.</summary>
    public PageRequest Normalized() => this with
    {
        Page = Math.Max(1, Page),
        PageSize = Math.Clamp(PageSize, 1, MaxPageSize),
    };
}

/// <summary>The standard list response: one page of items and the total count.</summary>
public sealed record PagedResult<T>(IReadOnlyList<T> Items, int Total, int Page, int PageSize)
{
    public int PageCount => Total == 0 ? 1 : (int)Math.Ceiling(Total / (double)PageSize);
}

public static class PagingExtensions
{
    /// <summary>
    /// Sorts by the request's sort keys, allowing only the keys in <paramref name="sortable"/> (anything else is a 400).
    /// Falls back to <paramref name="defaultSort"/> when the request has none.
    /// </summary>
    public static IQueryable<T> ApplySort<T>(
        this IQueryable<T> query,
        string? sort,
        IReadOnlyDictionary<string, Expression<Func<T, object?>>> sortable,
        string defaultSort)
    {
        ArgumentNullException.ThrowIfNull(sortable);
        var keys = (string.IsNullOrWhiteSpace(sort) ? defaultSort : sort)
            .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

        IOrderedQueryable<T>? ordered = null;
        foreach (var raw in keys)
        {
            var descending = raw.StartsWith('-');
            var key = descending ? raw[1..] : raw;
            var match = sortable.FirstOrDefault(s => string.Equals(s.Key, key, StringComparison.OrdinalIgnoreCase));
            if (match.Value is null)
            {
                throw new InputValidationException("sort", $"Cannot sort by \"{key}\".");
            }

            ordered = ordered is null
                ? descending ? query.OrderByDescending(match.Value) : query.OrderBy(match.Value)
                : descending ? ordered.ThenByDescending(match.Value) : ordered.ThenBy(match.Value);
        }

        return ordered ?? query;
    }

    /// <summary>Counts, then fetches one page. The query must already be sorted (paging without order is random).</summary>
    public static async Task<PagedResult<T>> ToPagedResultAsync<T>(this IQueryable<T> query, PageRequest request, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(request);
        var r = request.Normalized();
        var total = await query.CountAsync(cancellationToken).ConfigureAwait(false);
        var items = await query.Skip((r.Page - 1) * r.PageSize).Take(r.PageSize).ToListAsync(cancellationToken).ConfigureAwait(false);
        return new PagedResult<T>(items, total, r.Page, r.PageSize);
    }
}
