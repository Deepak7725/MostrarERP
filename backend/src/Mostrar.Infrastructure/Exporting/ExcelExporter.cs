using System.Globalization;
using ClosedXML.Excel;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Exporting;

namespace Mostrar.Infrastructure.Exporting;

/// <summary>Writes a list to one .xlsx sheet with ClosedXML: bold header row, frozen, with filter buttons.</summary>
internal sealed class ExcelExporter(IClock clock) : IExcelExporter
{
    private static readonly TimeSpan Ist = new(5, 30, 0);
    private const int SizedRows = 300; // column widths are measured on the first rows only (fast on big lists)
    private const double MaxWidth = 60;

    public ExportFile Build<T>(string title, IReadOnlyList<ExportColumn<T>> columns, IReadOnlyList<T> rows)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(title);
        ArgumentNullException.ThrowIfNull(columns);
        ArgumentNullException.ThrowIfNull(rows);

        using var workbook = new XLWorkbook();
        var sheet = workbook.Worksheets.Add(SheetName(title));

        for (var c = 0; c < columns.Count; c++)
        {
            sheet.Cell(1, c + 1).Value = columns[c].Header;
        }

        for (var r = 0; r < rows.Count; r++)
        {
            for (var c = 0; c < columns.Count; c++)
            {
                Write(sheet.Cell(r + 2, c + 1), columns[c].Format, columns[c].Value(rows[r]));
            }
        }

        var header = sheet.Row(1);
        header.Style.Font.Bold = true;
        header.Style.Fill.BackgroundColor = XLColor.FromArgb(0xEE, 0xEA, 0xE0);
        sheet.SheetView.FreezeRows(1);
        if (columns.Count > 0)
        {
            sheet.Range(1, 1, Math.Max(1, rows.Count + 1), columns.Count).SetAutoFilter();
            sheet.Columns(1, columns.Count).AdjustToContents(1, Math.Min(rows.Count + 1, SizedRows));
            foreach (var column in sheet.Columns(1, columns.Count))
            {
                column.Width = Math.Min(column.Width + 2, MaxWidth);
            }
        }

        using var stream = new MemoryStream();
        workbook.SaveAs(stream);
        var today = DateOnly.FromDateTime(clock.UtcNow + Ist).ToString("dd-MMM-yyyy", CultureInfo.InvariantCulture);
        return new ExportFile($"{title} {today}.xlsx", stream.ToArray());
    }

    private static void Write(IXLCell cell, ExportFormat format, object? value)
    {
        if (value is null)
        {
            return;
        }

        switch (format)
        {
            case ExportFormat.DateTime when value is DateTime utc:
                cell.Value = DateTime.SpecifyKind(utc, DateTimeKind.Unspecified) + Ist;
                cell.Style.DateFormat.Format = "dd-mmm-yyyy hh:mm";
                break;
            case ExportFormat.Date when value is DateOnly day:
                cell.Value = day.ToDateTime(TimeOnly.MinValue);
                cell.Style.DateFormat.Format = "dd-mmm-yyyy";
                break;
            case ExportFormat.Money:
                cell.Value = Convert.ToDecimal(value, CultureInfo.InvariantCulture);
                cell.Style.NumberFormat.Format = "#,##0.00";
                break;
            case ExportFormat.Number:
                cell.Value = Convert.ToDecimal(value, CultureInfo.InvariantCulture);
                break;
            case ExportFormat.YesNo when value is bool flag:
                cell.Value = flag ? "Yes" : "No";
                break;
            default:
                // Always text: a value such as "=SUM(…)" or "0012" stays exactly as typed (no formulas, no lost zeros).
                cell.Value = Convert.ToString(value, CultureInfo.InvariantCulture);
                cell.Style.NumberFormat.Format = "@";
                break;
        }
    }

    /// <summary>Excel sheet names: at most 31 characters, none of : \ / ? * [ ].</summary>
    private static string SheetName(string title)
    {
        var name = new string([.. title.Where(c => c is not (':' or '\\' or '/' or '?' or '*' or '[' or ']'))]).Trim();
        return name.Length == 0 ? "Sheet1" : name.Length > 31 ? name[..31] : name;
    }
}
