using Mostrar.Application.Exporting;

namespace Mostrar.Application.Reports;

/// <summary>One report in the list. Only reports the person may open are listed (task 5.2, spec §11).</summary>
public sealed record ReportInfoDto(string Key, string Area, string Name, string Description, bool UsesDates, bool UsesMaterial);

/// <summary>A column of a report. Format: text, number, money, date, month or percent.</summary>
public sealed record ReportColumnDto(string Key, string Header, string Format, bool Total);

/// <summary>From/To are inclusive IST dates (default: this month up to today); MaterialId only narrows the stock ledger.</summary>
public sealed record ReportQuery(DateOnly? From, DateOnly? To, long? MaterialId);

/// <summary>A report as rows of values in column order; Totals (when the report has any) is one row in the same order.</summary>
public sealed record ReportResultDto(
    ReportInfoDto Info,
    DateOnly? From,
    DateOnly? To,
    IReadOnlyList<ReportColumnDto> Columns,
    IReadOnlyList<IReadOnlyList<object?>> Rows,
    IReadOnlyList<object?>? Totals);

public interface IReportService
{
    Task<IReadOnlyList<ReportInfoDto>> ListAsync(CancellationToken cancellationToken);

    Task<ReportResultDto> RunAsync(string key, ReportQuery query, CancellationToken cancellationToken);

    Task<ExportFile> ExportAsync(string key, ReportQuery query, CancellationToken cancellationToken);
}
