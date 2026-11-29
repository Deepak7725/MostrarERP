using Microsoft.AspNetCore.Mvc;
using Mostrar.Api.Auth;
using Mostrar.Application;
using Mostrar.Application.Errors;
using Mostrar.Application.Exporting;
using Mostrar.Application.Import;
using Mostrar.Domain.Identity;

namespace Mostrar.Api.Controllers;

/// <summary>Data import from Excel (task 5.3): a template per kind, then a check run or the real import. The Owner's screen.</summary>
[ApiController]
[Route("api/import")]
public sealed class DataImportController(IDataImportService import) : ControllerBase
{
    private const long MaxBytes = 5 * 1024 * 1024;

    [HttpGet("{kind}/template")]
    [HasPermission(Permissions.DataImport, PermissionActions.Create)]
    public FileContentResult Template(ImportKind kind)
    {
        var file = import.Template(kind);
        return File(file.Content, ExportFile.ContentType, file.FileName);
    }

    /// <summary>Checks the file (<paramref name="save"/> false: nothing is kept) or imports it when it has no errors.</summary>
    [HttpPost("{kind}")]
    [HasPermission(Permissions.DataImport, PermissionActions.Create)]
    [RequestSizeLimit(MaxBytes + 64 * 1024)]
    public async Task<ImportReportDto> Run(ImportKind kind, IFormFile? file, [FromQuery] bool save, CancellationToken cancellationToken)
    {
        if (file is null || file.Length == 0)
        {
            throw new InputValidationException("file", "Choose the Excel file to import.");
        }

        if (file.Length > MaxBytes)
        {
            throw new InputValidationException("file", "The file is larger than 5 MB.");
        }

        await using var stream = file.OpenReadStream();
        return await import.RunAsync(kind, stream, save, cancellationToken);
    }
}
