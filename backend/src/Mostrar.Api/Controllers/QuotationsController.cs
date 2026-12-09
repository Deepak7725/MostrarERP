using FluentValidation;
using Microsoft.AspNetCore.Mvc;
using Mostrar.Api.Auth;
using Mostrar.Application;
using Mostrar.Application.Paging;
using Mostrar.Application.Sales;
using Mostrar.Application.Validation;
using Mostrar.Domain.Identity;

namespace Mostrar.Api.Controllers;

/// <summary>Quotations (task 1.8, spec §5). Data scope and the status rules are applied by the service.</summary>
[ApiController]
[Route("api/quotations")]
public sealed class QuotationsController(IQuotationService quotations) : ControllerBase
{
    /// <param name="status">A status key, "current" (default: all but Revised) or "all".</param>
    [HttpGet]
    [HasPermission(Permissions.Quotations, PermissionActions.View)]
    public Task<PagedResult<QuotationListItemDto>> List(
        [FromQuery] PageRequest request,
        [FromQuery] string? status,
        [FromQuery] long? assignedToId,
        [FromQuery] long? customerId,
        [FromQuery] long? leadId,
        CancellationToken cancellationToken) =>
        quotations.ListAsync(request, new QuotationListFilter(status, assignedToId, customerId, leadId), cancellationToken);

    [HttpGet("export")]
    [HasPermission(Permissions.Quotations, PermissionActions.Export)]
    public async Task<FileContentResult> Export(
        [FromQuery] PageRequest request,
        [FromQuery] string? status,
        [FromQuery] long? assignedToId,
        [FromQuery] long? customerId,
        [FromQuery] long? leadId,
        [FromQuery] string? columns,
        CancellationToken cancellationToken)
    {
        var file = await quotations.ExportAsync(request, new QuotationListFilter(status, assignedToId, customerId, leadId), columns, cancellationToken);
        return File(file.Content, Application.Exporting.ExportFile.ContentType, file.FileName);
    }

    [HttpGet("options")]
    [HasPermission(Permissions.Quotations, PermissionActions.View)]
    public Task<QuotationOptionsDto> Options(CancellationToken cancellationToken) => quotations.OptionsAsync(cancellationToken);

    /// <summary>Live totals for the editor (nothing is saved).</summary>
    [HttpPost("preview")]
    [HasPermission(Permissions.Quotations, PermissionActions.View)]
    public async Task<QuotationPreviewDto> Preview(QuotationPreviewRequest request, [FromServices] IValidator<QuotationPreviewRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await quotations.PreviewAsync(request, cancellationToken);
    }

    [HttpGet("{id:long}")]
    [HasPermission(Permissions.Quotations, PermissionActions.View)]
    public Task<QuotationDto> Get(long id, CancellationToken cancellationToken) => quotations.GetAsync(id, cancellationToken);

    /// <summary>The quotation as a PDF (a Draft carries a DRAFT mark).</summary>
    [HttpGet("{id:long}/pdf")]
    [HasPermission(Permissions.Quotations, PermissionActions.View)]
    public async Task<FileContentResult> Pdf(long id, [FromServices] IQuotationDocuments documents, CancellationToken cancellationToken)
    {
        var file = await documents.PdfAsync(id, cancellationToken);
        return File(file.Content, QuotationFile.ContentType, file.FileName);
    }

    /// <summary>The customer's link and the filled-in WhatsApp and email texts for the Send box (nothing is saved).</summary>
    [HttpGet("{id:long}/share")]
    [HasPermission(Permissions.Quotations, PermissionActions.Edit)]
    public Task<QuotationShareDto> Share(long id, [FromServices] IQuotationDocuments documents, [FromServices] IConfiguration configuration, CancellationToken cancellationToken)
    {
        var api = $"{Request.Scheme}://{Request.Host}";
        return documents.ShareAsync(id, api, Hosting.AppOrigin(configuration) ?? api, cancellationToken);
    }

    [HttpPost]
    [HasPermission(Permissions.Quotations, PermissionActions.Create)]
    public async Task<QuotationDto> Create(SaveQuotationRequest request, [FromServices] IValidator<SaveQuotationRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await quotations.CreateAsync(request, cancellationToken);
    }

    [HttpPut("{id:long}")]
    [HasPermission(Permissions.Quotations, PermissionActions.Edit)]
    public async Task<QuotationDto> Update(long id, SaveQuotationRequest request, [FromServices] IValidator<SaveQuotationRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await quotations.UpdateAsync(id, request, cancellationToken);
    }

    /// <summary>Mark as sent, or ask for approval when a discount is above the person's limit.</summary>
    [HttpPost("{id:long}/send")]
    [HasPermission(Permissions.Quotations, PermissionActions.Edit)]
    public Task<QuotationDto> Send(long id, QuotationActionRequest request, [FromServices] IValidator<QuotationActionRequest> validator, CancellationToken cancellationToken) =>
        Act(request, validator, () => quotations.SendAsync(id, request, cancellationToken), cancellationToken);

    [HttpPost("{id:long}/approve-discount")]
    [HasPermission(Permissions.Quotations, PermissionActions.Approve)]
    public Task<QuotationDto> ApproveDiscount(long id, QuotationActionRequest request, [FromServices] IValidator<QuotationActionRequest> validator, CancellationToken cancellationToken) =>
        Act(request, validator, () => quotations.ApproveDiscountAsync(id, request, cancellationToken), cancellationToken);

    [HttpPost("{id:long}/turn-down")]
    [HasPermission(Permissions.Quotations, PermissionActions.Approve)]
    public Task<QuotationDto> TurnDown(long id, QuotationActionRequest request, [FromServices] IValidator<QuotationActionRequest> validator, CancellationToken cancellationToken) =>
        Act(request, validator, () => quotations.TurnDownAsync(id, request, cancellationToken), cancellationToken);

    [HttpPost("{id:long}/customer-approved")]
    [HasPermission(Permissions.Quotations, PermissionActions.Edit)]
    public Task<QuotationDto> CustomerApproved(long id, QuotationActionRequest request, [FromServices] IValidator<QuotationActionRequest> validator, CancellationToken cancellationToken) =>
        Act(request, validator, () => quotations.CustomerApprovedAsync(id, request, cancellationToken), cancellationToken);

    [HttpPost("{id:long}/customer-rejected")]
    [HasPermission(Permissions.Quotations, PermissionActions.Edit)]
    public Task<QuotationDto> CustomerRejected(long id, QuotationActionRequest request, [FromServices] IValidator<QuotationActionRequest> validator, CancellationToken cancellationToken) =>
        Act(request, validator, () => quotations.CustomerRejectedAsync(id, request, cancellationToken), cancellationToken);

    /// <summary>Makes the next version and returns it.</summary>
    [HttpPost("{id:long}/revise")]
    [HasPermission(Permissions.Quotations, PermissionActions.Edit)]
    public Task<QuotationDto> Revise(long id, QuotationActionRequest request, [FromServices] IValidator<QuotationActionRequest> validator, CancellationToken cancellationToken) =>
        Act(request, validator, () => quotations.ReviseAsync(id, request, cancellationToken), cancellationToken);

    /// <summary>Make quotation (task D.7): a Draft counted from the shop design revision, or the one already made from it.</summary>
    [HttpPost("from-design/{shopDesignId:long}")]
    [HasPermission(Permissions.Quotations, PermissionActions.Create)]
    public Task<QuotationDto> MakeFromDesign(long shopDesignId, CancellationToken cancellationToken) =>
        quotations.MakeFromDesignAsync(shopDesignId, cancellationToken);

    /// <summary>Update quotation: counts the design lines again from the newest revision (a sent one becomes the next version).</summary>
    [HttpPost("{id:long}/update-from-design")]
    [HasPermission(Permissions.Quotations, PermissionActions.Edit)]
    public Task<QuotationDto> UpdateFromDesign(long id, QuotationActionRequest request, [FromServices] IValidator<QuotationActionRequest> validator, CancellationToken cancellationToken) =>
        Act(request, validator, () => quotations.UpdateFromDesignAsync(id, request, cancellationToken), cancellationToken);

    [HttpDelete("{id:long}")]
    [HasPermission(Permissions.Quotations, PermissionActions.Delete)]
    public async Task<IActionResult> Delete(long id, CancellationToken cancellationToken)
    {
        await quotations.DeleteAsync(id, cancellationToken);
        return NoContent();
    }

    private static async Task<QuotationDto> Act(QuotationActionRequest request, IValidator<QuotationActionRequest> validator, Func<Task<QuotationDto>> action, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await action();
    }
}
