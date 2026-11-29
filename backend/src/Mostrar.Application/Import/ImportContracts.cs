using Mostrar.Application.Exporting;

namespace Mostrar.Application.Import;

// Data import (task 5.3, brief §11). Decided 29 Nov 2026 (owner, all recommended): one Data import page for the Owner;
// all or nothing (one error stops the whole file); only adds, never overwrites (a code or name that exists is an error);
// .xlsx only, up to 2,000 rows. Customers, products, materials and opening stock now; open orders and opening
// outstanding wait for Mostrar's real sheets, because an order needs a quotation and an invoice needs an order.

public enum ImportKind
{
    Customers = 1,
    Products = 2,
    Materials = 3,
    OpeningStock = 4,
}

/// <summary>One problem found in the file. Row 0 means the file or a column, not a row.</summary>
public sealed record ImportErrorDto(int Row, string Column, string Message);

/// <summary>What a check or an import found. <see cref="Saved"/> is true only after an import that wrote the data.</summary>
public sealed record ImportReportDto(
    ImportKind Kind,
    int RowsRead,
    int Created,
    bool Saved,
    IReadOnlyList<string> Notes,
    IReadOnlyList<ImportErrorDto> Errors);

public interface IDataImportService
{
    /// <summary>The blank Excel template: a Data sheet with the column names and a Notes sheet that explains each column.</summary>
    ExportFile Template(ImportKind kind);

    /// <summary>Reads the file and checks every row. With <paramref name="save"/> it also saves when there are no errors; otherwise nothing is kept.</summary>
    Task<ImportReportDto> RunAsync(ImportKind kind, Stream file, bool save, CancellationToken cancellationToken);
}
