using Microsoft.AspNetCore.Mvc;
using Mostrar.Application.Notifications;

namespace Mostrar.Api.Controllers;

/// <summary>The bell in the top bar (task 1.11). Every signed-in person sees only their own alerts, so there is no permission row.</summary>
[ApiController]
[Route("api/alerts")]
public sealed class AlertsController(IAlertService alerts) : ControllerBase
{
    [HttpGet]
    public Task<MyAlertsDto> Mine(CancellationToken cancellationToken) => alerts.MineAsync(cancellationToken);

    [HttpPost("{id:long}/read")]
    public async Task<IActionResult> Read(long id, CancellationToken cancellationToken)
    {
        await alerts.MarkReadAsync(id, cancellationToken);
        return NoContent();
    }

    [HttpPost("read-all")]
    public async Task<IActionResult> ReadAll(CancellationToken cancellationToken)
    {
        await alerts.MarkAllReadAsync(cancellationToken);
        return NoContent();
    }
}
