using Microsoft.AspNetCore.Mvc;
using Mostrar.Api.Auth;
using Mostrar.Application;
using Mostrar.Application.Sales;
using Mostrar.Domain.Identity;

namespace Mostrar.Api.Controllers;

/// <summary>Export for Tally (task 4.5, spec §10): needs the Export right on Invoices.</summary>
[ApiController]
[Route("api/tally")]
public sealed class TallyController(ITallyExportService tally) : ControllerBase
{
    [HttpGet("export")]
    [HasPermission(Permissions.Invoices, PermissionActions.Export)]
    public async Task<FileContentResult> Export([FromQuery] TallyExportRequest request, CancellationToken cancellationToken)
    {
        var file = await tally.ExportAsync(request, cancellationToken);
        return File(file.Content, TallyFile.ContentType, file.FileName);
    }
}
