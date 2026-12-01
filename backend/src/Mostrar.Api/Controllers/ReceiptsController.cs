using FluentValidation;
using Microsoft.AspNetCore.Mvc;
using Mostrar.Api.Auth;
using Mostrar.Application;
using Mostrar.Application.Paging;
using Mostrar.Application.Sales;
using Mostrar.Application.Validation;
using Mostrar.Domain.Identity;

namespace Mostrar.Api.Controllers;

/// <summary>Advance receipts (task 2.1) and payments (task 4.2), spec §10. Data scope and the rules are applied by the service.</summary>
[ApiController]
[Route("api/receipts")]
public sealed class ReceiptsController(IReceiptService receipts) : ControllerBase
{
    /// <param name="status">"Received", "Cancelled" or "all" (default).</param>
    [HttpGet]
    [HasPermission(Permissions.Receipts, PermissionActions.View)]
    public Task<PagedResult<ReceiptDto>> List(
        [FromQuery] PageRequest request,
        [FromQuery] long? orderId,
        [FromQuery] long? customerId,
        [FromQuery] long? modeId,
        [FromQuery] DateOnly? from,
        [FromQuery] DateOnly? to,
        [FromQuery] string? status,
        CancellationToken cancellationToken) =>
        receipts.ListAsync(request, new ReceiptListFilter(orderId, customerId, modeId, from, to, status), cancellationToken);

    [HttpGet("export")]
    [HasPermission(Permissions.Receipts, PermissionActions.Export)]
    public async Task<FileContentResult> Export(
        [FromQuery] PageRequest request,
        [FromQuery] long? orderId,
        [FromQuery] long? customerId,
        [FromQuery] long? modeId,
        [FromQuery] DateOnly? from,
        [FromQuery] DateOnly? to,
        [FromQuery] string? status,
        [FromQuery] string? columns,
        CancellationToken cancellationToken)
    {
        var file = await receipts.ExportAsync(request, new ReceiptListFilter(orderId, customerId, modeId, from, to, status), columns, cancellationToken);
        return File(file.Content, Application.Exporting.ExportFile.ContentType, file.FileName);
    }

    [HttpGet("options")]
    [HasPermission(Permissions.Receipts, PermissionActions.View)]
    public Task<ReceiptOptionsDto> Options(CancellationToken cancellationToken) => receipts.OptionsAsync(cancellationToken);

    [HttpGet("{id:long}")]
    [HasPermission(Permissions.Receipts, PermissionActions.View)]
    public Task<ReceiptDto> Get(long id, CancellationToken cancellationToken) => receipts.GetAsync(id, cancellationToken);

    /// <summary>The A5 receipt as a PDF.</summary>
    [HttpGet("{id:long}/pdf")]
    [HasPermission(Permissions.Receipts, PermissionActions.Print)]
    public async Task<FileContentResult> Pdf(long id, CancellationToken cancellationToken)
    {
        var file = await receipts.PdfAsync(id, cancellationToken);
        return File(file.Content, ReceiptFile.ContentType, file.FileName);
    }

    [HttpPost]
    [HasPermission(Permissions.Receipts, PermissionActions.Create)]
    public async Task<ReceiptDto> Create(CreateReceiptRequest request, [FromServices] IValidator<CreateReceiptRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await receipts.CreateAsync(request, cancellationToken);
    }

    /// <summary>Task 4.2: a payment from a customer, split over their open invoices; the rest is customer credit.</summary>
    [HttpPost("payments")]
    [HasPermission(Permissions.Receipts, PermissionActions.Create)]
    public async Task<ReceiptDto> ReceivePayment(ReceivePaymentRequest request, [FromServices] IValidator<ReceivePaymentRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await receipts.ReceivePaymentAsync(request, cancellationToken);
    }

    /// <summary>Cancels a wrong receipt (the Delete right on the Receipts row).</summary>
    [HttpPost("{id:long}/cancel")]
    [HasPermission(Permissions.Receipts, PermissionActions.Delete)]
    public async Task<ReceiptDto> Cancel(long id, CancelReceiptRequest request, [FromServices] IValidator<CancelReceiptRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await receipts.CancelAsync(id, request, cancellationToken);
    }

    /// <summary>Records that the money of a cancelled order was paid back (the Create right, like receiving money).</summary>
    [HttpPost("{id:long}/refunded")]
    [HasPermission(Permissions.Receipts, PermissionActions.Create)]
    public async Task<ReceiptDto> MarkRefunded(long id, MarkRefundedRequest request, [FromServices] IValidator<MarkRefundedRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await receipts.MarkRefundedAsync(id, request, cancellationToken);
    }
}
