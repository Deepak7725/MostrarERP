using System.Globalization;
using ClosedXML.Excel;
using Mostrar.Application.Import;

namespace Mostrar.Infrastructure.Import;

/// <summary>One column of a template: its heading, whether it must be filled, and the help line on the Notes sheet.</summary>
internal sealed record ImportColumn(string Heading, bool Required, string Help);

/// <summary>The data rows of an uploaded workbook, read by column heading (any order, any capitals).</summary>
internal sealed class ImportSheet
{
    public const int MaxRows = 2000;
    public const string DataSheet = "Data";

    private static readonly string[] DateFormats = ["dd-MMM-yyyy", "dd-MM-yyyy", "dd/MM/yyyy", "d/M/yyyy", "yyyy-MM-dd", "d-MMM-yyyy"];

    private readonly IXLWorksheet sheet;
    private readonly Dictionary<string, int> columns = new(StringComparer.OrdinalIgnoreCase);

    private ImportSheet(IXLWorksheet sheet) => this.sheet = sheet;

    /// <summary>Row numbers (as shown in Excel) that have something in them, in order.</summary>
    public List<int> Rows { get; } = [];

    /// <summary>Opens the Data sheet (or the first sheet). A missing column or a too-big file is added to <paramref name="errors"/>.</summary>
    public static ImportSheet? Open(Stream file, IReadOnlyList<ImportColumn> template, List<ImportErrorDto> errors)
    {
        XLWorkbook workbook;
        try
        {
            workbook = new XLWorkbook(file);
        }
#pragma warning disable CA1031 // any unreadable file gets the same plain message
        catch (Exception)
#pragma warning restore CA1031
        {
            errors.Add(new(0, "File", "This is not a readable .xlsx Excel file. Use the template."));
            return null;
        }

        using (workbook)
        {
            var worksheet = workbook.Worksheets.FirstOrDefault(w => string.Equals(w.Name, DataSheet, StringComparison.OrdinalIgnoreCase))
                ?? workbook.Worksheets.FirstOrDefault();
            if (worksheet is null)
            {
                errors.Add(new(0, "File", "The file has no sheets."));
                return null;
            }

            var result = new ImportSheet(worksheet);
            var lastColumn = worksheet.Row(1).LastCellUsed()?.Address.ColumnNumber ?? 0;
            for (var c = 1; c <= lastColumn; c++)
            {
                var heading = worksheet.Cell(1, c).GetFormattedString().Trim().TrimEnd('*').Trim();
                if (heading.Length > 0)
                {
                    result.columns.TryAdd(heading, c);
                }
            }

            foreach (var column in template.Where(t => t.Required && !result.columns.ContainsKey(t.Heading)))
            {
                errors.Add(new(0, column.Heading, $"The column \"{column.Heading}\" is missing. Use the template."));
            }

            var last = worksheet.LastRowUsed()?.RowNumber() ?? 1;
            for (var r = 2; r <= last; r++)
            {
                if (!worksheet.Row(r).IsEmpty(XLCellsUsedOptions.Contents))
                {
                    result.Rows.Add(r);
                }
            }

            if (result.Rows.Count > MaxRows)
            {
                errors.Add(new(0, "File", $"The file has {result.Rows.Count} rows. Import at most {MaxRows} at a time."));
                return null;
            }

            // The workbook is disposed here, so copy what is needed: read every cell now.
            result.Snapshot();
            return result;
        }
    }

    private readonly Dictionary<(int Row, string Heading), string> text = [];
    private readonly Dictionary<(int Row, string Heading), object?> raw = [];

    private void Snapshot()
    {
        foreach (var row in Rows)
        {
            foreach (var (heading, col) in columns)
            {
                var cell = sheet.Cell(row, col);
                text[(row, heading)] = cell.GetFormattedString().Trim();
                raw[(row, heading)] = cell.DataType switch
                {
                    XLDataType.Number => cell.GetDouble(),
                    XLDataType.DateTime => cell.GetDateTime(),
                    _ => null,
                };
            }
        }
    }

    public bool Has(string heading) => columns.ContainsKey(heading);

    public string Text(int row, string heading) =>
        text.TryGetValue((row, heading), out var value) ? value : string.Empty;

    /// <summary>Null when blank; adds an error and returns null when it is not a number.</summary>
    public decimal? Number(int row, string heading, List<ImportErrorDto> errors)
    {
        var value = Text(row, heading);
        if (value.Length == 0)
        {
            return null;
        }

        if (raw.GetValueOrDefault((row, heading)) is double number)
        {
            return (decimal)number;
        }

        if (decimal.TryParse(value.Replace(",", string.Empty, StringComparison.Ordinal), NumberStyles.Number, CultureInfo.InvariantCulture, out var parsed))
        {
            return parsed;
        }

        errors.Add(new(row, heading, $"\"{value}\" is not a number."));
        return null;
    }

    /// <summary>Null when blank; adds an error and returns null when it is not a date.</summary>
    public DateOnly? Date(int row, string heading, List<ImportErrorDto> errors)
    {
        var value = Text(row, heading);
        if (value.Length == 0)
        {
            return null;
        }

        if (raw.GetValueOrDefault((row, heading)) is DateTime stamp)
        {
            return DateOnly.FromDateTime(stamp);
        }

        if (DateOnly.TryParseExact(value, DateFormats, CultureInfo.InvariantCulture, DateTimeStyles.None, out var parsed))
        {
            return parsed;
        }

        errors.Add(new(row, heading, $"\"{value}\" is not a date. Write it like 15-Nov-2026."));
        return null;
    }
}
