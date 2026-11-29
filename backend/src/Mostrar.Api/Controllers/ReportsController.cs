using Microsoft.AspNetCore.Mvc;
using Mostrar.Api.Auth;
using Mostrar.Application;
using Mostrar.Application.Exporting;
using Mostrar.Application.Reports;
using Mostrar.Domain.Identity;

namespace Mostrar.Api.Controllers;

/// <summary>Reports (task 5.2, spec §11). The service lists and runs only the reports the person may open, in their data scope.</summary>
[ApiController]
[Route("api/reports")]
public sealed class ReportsController(IReportService reports) : ControllerBase
{
    [HttpGet]
    [HasPermission(Permissions.Reports, PermissionActions.View)]
    public Task<IReadOnlyList<ReportInfoDto>> List(CancellationToken cancellationToken) => reports.ListAsync(cancellationToken);

    [HttpGet("{key}")]
    [HasPermission(Permissions.Reports, PermissionActions.View)]
    public Task<ReportResultDto> Run(string key, [FromQuery] DateOnly? from, [FromQuery] DateOnly? to, [FromQuery] long? materialId, CancellationToken cancellationToken) =>
        reports.RunAsync(key, new ReportQuery(from, to, materialId), cancellationToken);

    [HttpGet("{key}/export")]
    [HasPermission(Permissions.Reports, PermissionActions.Export)]
    public async Task<IActionResult> Export(string key, [FromQuery] DateOnly? from, [FromQuery] DateOnly? to, [FromQuery] long? materialId, CancellationToken cancellationToken)
    {
        var file = await reports.ExportAsync(key, new ReportQuery(from, to, materialId), cancellationToken);
        return File(file.Content, ExportFile.ContentType, file.FileName);
    }
}
