using Microsoft.AspNetCore.Mvc;
using Mostrar.Api.Auth;
using Mostrar.Application;
using Mostrar.Application.Dashboard;
using Mostrar.Domain.Identity;

namespace Mostrar.Api.Controllers;

/// <summary>The dashboard (task 4.4, spec §11): only the parts the person may see, with numbers in their data scope.</summary>
[ApiController]
[Route("api/dashboard")]
public sealed class DashboardController(IDashboardService dashboard) : ControllerBase
{
    [HttpGet]
    [HasPermission(Permissions.Dashboard, PermissionActions.View)]
    public Task<DashboardDto> Get(CancellationToken cancellationToken) => dashboard.GetAsync(cancellationToken);
}
