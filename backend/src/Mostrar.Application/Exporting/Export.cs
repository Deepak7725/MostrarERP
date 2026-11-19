using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Errors;

namespace Mostrar.Application.Exporting;

/// <summary>How a column's values are written to Excel.</summary>
public enum ExportFormat
{
    Text,
    Number,
    Money,

    /// <summary>A UTC date and time, written in IST as dd-MMM-yyyy HH:mm.</summary>
    DateTime,

    /// <summary>A pure date, written as dd-MMM-yyyy.</summary>
    Date,

    YesNo,
}

/// <summary>One column a list can export. The key matches the list's column key on screen.</summary>
public sealed record ExportColumn<T>(string Key, string Header, Func<T, object?> Value, ExportFormat Format = ExportFormat.Text);

/// <summary>A finished file for download.</summary>
public sealed record ExportFile(string FileName, byte[] Content)
{
    public const string ContentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
}

/// <summary>
/// Builds the "Export to Excel" file of a list (spec §0 "Lists"). Decided 19 Nov 2026: every row that matches the
/// current search and filters, in the current sort, with only the columns shown on screen.
/// </summary>
public interface IExcelExporter
{
    /// <param name="title">Sheet name and the start of the file name ("Users" → "Users 19-Nov-2026.xlsx").</param>
    ExportFile Build<T>(string title, IReadOnlyList<ExportColumn<T>> columns, IReadOnlyList<T> rows);
}

public static class ExportRules
{
    /// <summary>Most rows one export may hold; above this the person is asked to narrow the list.</summary>
    public const int MaxRows = 10_000;

    /// <summary>
    /// Picks the columns named in <paramref name="keys"/> (comma list, in that order). Empty = every column.
    /// An unknown key is a 400.
    /// </summary>
    public static IReadOnlyList<ExportColumn<T>> Pick<T>(IReadOnlyList<ExportColumn<T>> columns, string? keys)
    {
        ArgumentNullException.ThrowIfNull(columns);
        if (string.IsNullOrWhiteSpace(keys))
        {
            return columns;
        }

        var picked = new List<ExportColumn<T>>();
        foreach (var key in keys.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Distinct(StringComparer.OrdinalIgnoreCase))
        {
            picked.Add(columns.FirstOrDefault(c => string.Equals(c.Key, key, StringComparison.OrdinalIgnoreCase))
                ?? throw new InputValidationException("columns", $"Cannot export the column \"{key}\"."));
        }

        return picked.Count > 0 ? picked : columns;
    }

    /// <summary>Reads every row of an already filtered and sorted query, refusing more than <see cref="MaxRows"/>.</summary>
    public static async Task<IReadOnlyList<T>> ToExportRowsAsync<T>(this IQueryable<T> query, CancellationToken cancellationToken = default)
    {
        var rows = await query.Take(MaxRows + 1).ToListAsync(cancellationToken).ConfigureAwait(false);
        return rows.Count > MaxRows
            ? throw new BusinessRuleException($"This list has more than {MaxRows:N0} rows. Narrow the search or filters, then export again.")
            : rows;
    }
}
