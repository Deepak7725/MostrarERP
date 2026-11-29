using Microsoft.AspNetCore.Mvc;
using Mostrar.Api.Auth;
using Mostrar.Application;
using Mostrar.Application.Paging;
using Mostrar.Application.Sales;
using Mostrar.Domain.Identity;

namespace Mostrar.Api.Controllers;

/// <summary>Outstanding by customer with ageing, a customer's account and the WhatsApp payment reminder (task 4.2, spec §10).</summary>
[ApiController]
[Route("api/outstanding")]
public sealed class OutstandingController(IOutstandingService outstanding) : ControllerBase
{
    [HttpGet]
    [HasPermission(Permissions.Outstanding, PermissionActions.View)]
    public Task<OutstandingPageDto> List([FromQuery] PageRequest request, [FromQuery] long? salespersonId, [FromQuery] bool overdueOnly, CancellationToken cancellationToken) =>
        outstanding.ListAsync(request, new OutstandingFilter(salespersonId, overdueOnly), cancellationToken);

    [HttpGet("export")]
    [HasPermission(Permissions.Outstanding, PermissionActions.Export)]
    public async Task<FileContentResult> Export([FromQuery] PageRequest request, [FromQuery] long? salespersonId, [FromQuery] bool overdueOnly, [FromQuery] string? columns,
        CancellationToken cancellationToken)
    {
        var file = await outstanding.ExportAsync(request, new OutstandingFilter(salespersonId, overdueOnly), columns, cancellationToken);
        return File(file.Content, Application.Exporting.ExportFile.ContentType, file.FileName);
    }

    /// <summary>What the customer owes (open invoices, oldest due first) and their credit.</summary>
    [HttpGet("customers/{customerId:long}")]
    [HasPermission(Permissions.Outstanding, PermissionActions.View)]
    public Task<CustomerAccountDto> Account(long customerId, CancellationToken cancellationToken) => outstanding.AccountAsync(customerId, cancellationToken);

    /// <summary>The filled-in Payment reminder text; the screen opens WhatsApp with it. Noted in the customer's Activity.</summary>
    [HttpPost("customers/{customerId:long}/reminder")]
    [HasPermission(Permissions.Outstanding, PermissionActions.View)]
    public Task<PaymentReminderDto> Reminder(long customerId, CancellationToken cancellationToken) => outstanding.ReminderAsync(customerId, cancellationToken);
}
