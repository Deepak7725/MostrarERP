using FluentValidation;
using Microsoft.AspNetCore.Mvc;
using Mostrar.Api.Auth;
using Mostrar.Application;
using Mostrar.Application.Paging;
using Mostrar.Application.Sales;
using Mostrar.Application.Validation;
using Mostrar.Domain.Identity;

namespace Mostrar.Api.Controllers;

/// <summary>Credit notes against raised invoices (task 4.2, spec §10). Data scope and the rules are applied by the service.</summary>
[ApiController]
[Route("api/credit-notes")]
public sealed class CreditNotesController(ICreditNoteService notes) : ControllerBase
{
    /// <param name="status">"Issued", "Cancelled" or blank/"all".</param>
    [HttpGet]
    [HasPermission(Permissions.CreditNotes, PermissionActions.View)]
    public Task<PagedResult<CreditNoteListItemDto>> List([FromQuery] PageRequest request, [FromQuery] string? status, [FromQuery] long? customerId, [FromQuery] long? invoiceId,
        [FromQuery] DateOnly? from, [FromQuery] DateOnly? to, CancellationToken cancellationToken) =>
        notes.ListAsync(request, new CreditNoteListFilter(status, customerId, invoiceId, from, to), cancellationToken);

    [HttpGet("export")]
    [HasPermission(Permissions.CreditNotes, PermissionActions.Export)]
    public async Task<FileContentResult> Export([FromQuery] PageRequest request, [FromQuery] string? status, [FromQuery] long? customerId, [FromQuery] long? invoiceId,
        [FromQuery] DateOnly? from, [FromQuery] DateOnly? to, [FromQuery] string? columns, CancellationToken cancellationToken)
    {
        var file = await notes.ExportAsync(request, new CreditNoteListFilter(status, customerId, invoiceId, from, to), columns, cancellationToken);
        return File(file.Content, Application.Exporting.ExportFile.ContentType, file.FileName);
    }

    /// <summary>The invoice's lines with what can still be credited back.</summary>
    [HttpGet("creditable/{invoiceId:long}")]
    [HasPermission(Permissions.CreditNotes, PermissionActions.Create)]
    public Task<IReadOnlyList<CreditableLineDto>> Creditable(long invoiceId, CancellationToken cancellationToken) => notes.CreditableAsync(invoiceId, cancellationToken);

    [HttpGet("{id:long}")]
    [HasPermission(Permissions.CreditNotes, PermissionActions.View)]
    public Task<CreditNoteDto> Get(long id, CancellationToken cancellationToken) => notes.GetAsync(id, cancellationToken);

    [HttpGet("{id:long}/pdf")]
    [HasPermission(Permissions.CreditNotes, PermissionActions.Print)]
    public async Task<FileContentResult> Pdf(long id, CancellationToken cancellationToken)
    {
        var file = await notes.PdfAsync(id, cancellationToken);
        return File(file.Content, CreditNoteFile.ContentType, file.FileName);
    }

    /// <summary>Issues a credit note at once (the number is given).</summary>
    [HttpPost]
    [HasPermission(Permissions.CreditNotes, PermissionActions.Create)]
    public async Task<CreditNoteDto> Create(CreateCreditNoteRequest request, [FromServices] IValidator<CreateCreditNoteRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await notes.CreateAsync(request, cancellationToken);
    }

    /// <summary>Cancels with a reason (the Delete right on the Credit notes row).</summary>
    [HttpPost("{id:long}/cancel")]
    [HasPermission(Permissions.CreditNotes, PermissionActions.Delete)]
    public async Task<CreditNoteDto> Cancel(long id, CancelCreditNoteRequest request, [FromServices] IValidator<CancelCreditNoteRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await notes.CancelAsync(id, request, cancellationToken);
    }
}
