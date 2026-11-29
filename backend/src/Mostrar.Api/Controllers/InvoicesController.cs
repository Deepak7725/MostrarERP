using FluentValidation;
using Microsoft.AspNetCore.Mvc;
using Mostrar.Api.Auth;
using Mostrar.Application;
using Mostrar.Application.Errors;
using Mostrar.Application.Paging;
using Mostrar.Application.Sales;
using Mostrar.Application.Validation;
using Mostrar.Domain.Identity;

namespace Mostrar.Api.Controllers;

/// <summary>Invoices (task 4.1, spec §10). Data scope and the Draft / Raised / Cancelled rules are applied by the service.</summary>
[ApiController]
[Route("api/invoices")]
public sealed class InvoicesController(IInvoiceService invoices) : ControllerBase
{
    /// <param name="status">A status key ("Draft", "Raised", "PartPaid", "Paid", "Cancelled"), or blank/"all".</param>
    [HttpGet]
    [HasPermission(Permissions.Invoices, PermissionActions.View)]
    public Task<PagedResult<InvoiceListItemDto>> List([FromQuery] PageRequest request, [FromQuery] string? status, [FromQuery] long? customerId, [FromQuery] long? orderId,
        [FromQuery] DateOnly? from, [FromQuery] DateOnly? to, CancellationToken cancellationToken) =>
        invoices.ListAsync(request, new InvoiceListFilter(status, customerId, orderId, from, to), cancellationToken);

    [HttpGet("export")]
    [HasPermission(Permissions.Invoices, PermissionActions.Export)]
    public async Task<FileContentResult> Export([FromQuery] PageRequest request, [FromQuery] string? status, [FromQuery] long? customerId, [FromQuery] long? orderId,
        [FromQuery] DateOnly? from, [FromQuery] DateOnly? to, [FromQuery] string? columns, CancellationToken cancellationToken)
    {
        var file = await invoices.ExportAsync(request, new InvoiceListFilter(status, customerId, orderId, from, to), columns, cancellationToken);
        return File(file.Content, Application.Exporting.ExportFile.ContentType, file.FileName);
    }

    [HttpGet("statuses")]
    [HasPermission(Permissions.Invoices, PermissionActions.View)]
    public Task<IReadOnlyList<Application.Crm.StatusOptionDto>> Statuses(CancellationToken cancellationToken) => invoices.StatusesAsync(cancellationToken);

    [HttpGet("{id:long}")]
    [HasPermission(Permissions.Invoices, PermissionActions.View)]
    public Task<InvoiceDto> Get(long id, CancellationToken cancellationToken) => invoices.GetAsync(id, cancellationToken);

    /// <param name="copy">original (default), duplicate or triplicate.</param>
    [HttpGet("{id:long}/pdf")]
    [HasPermission(Permissions.Invoices, PermissionActions.Print)]
    public async Task<FileContentResult> Pdf(long id, [FromQuery] string? copy, CancellationToken cancellationToken)
    {
        var which = string.IsNullOrEmpty(copy) ? InvoiceCopy.Original
            : Enum.TryParse<InvoiceCopy>(copy, ignoreCase: true, out var c) && Enum.IsDefined(c) ? c
            : throw new InputValidationException("copy", "Choose original, duplicate or triplicate.");
        var file = await invoices.PdfAsync(id, which, cancellationToken);
        return File(file.Content, InvoiceFile.ContentType, file.FileName);
    }

    /// <summary>A Draft from an order, with everything still left to bill.</summary>
    [HttpPost]
    [HasPermission(Permissions.Invoices, PermissionActions.Create)]
    public Task<InvoiceDto> Create(CreateInvoiceRequest request, CancellationToken cancellationToken) => invoices.CreateAsync(request, cancellationToken);

    [HttpPut("{id:long}")]
    [HasPermission(Permissions.Invoices, PermissionActions.Edit)]
    public async Task<InvoiceDto> Update(long id, SaveInvoiceRequest request, [FromServices] IValidator<SaveInvoiceRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await invoices.UpdateAsync(id, request, cancellationToken);
    }

    /// <summary>Draft → Raised: the number is given and the order's advance is adjusted.</summary>
    [HttpPost("{id:long}/raise")]
    [HasPermission(Permissions.Invoices, PermissionActions.Edit)]
    public Task<InvoiceDto> Raise(long id, InvoiceActionRequest request, CancellationToken cancellationToken) => invoices.RaiseAsync(id, request, cancellationToken);

    [HttpPost("{id:long}/cancel")]
    [HasPermission(Permissions.Invoices, PermissionActions.Delete)]
    public async Task<InvoiceDto> Cancel(long id, CancelInvoiceRequest request, [FromServices] IValidator<CancelInvoiceRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await invoices.CancelAsync(id, request, cancellationToken);
    }

    /// <summary>Task 4.2: sets the customer's credit against the invoice (receiving money, so the Create right on Receipts).</summary>
    [HttpPost("{id:long}/use-credit")]
    [HasPermission(Permissions.Receipts, PermissionActions.Create)]
    public async Task<InvoiceDto> UseCredit(long id, UseCreditRequest request, [FromServices] IValidator<UseCreditRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await invoices.UseCreditAsync(id, request, cancellationToken);
    }

    [HttpDelete("{id:long}")]
    [HasPermission(Permissions.Invoices, PermissionActions.Delete)]
    public async Task<IActionResult> Delete(long id, CancellationToken cancellationToken)
    {
        await invoices.DeleteAsync(id, cancellationToken);
        return NoContent();
    }
}
