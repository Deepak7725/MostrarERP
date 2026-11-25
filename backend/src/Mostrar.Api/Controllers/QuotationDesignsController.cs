using FluentValidation;
using Microsoft.AspNetCore.Mvc;
using Mostrar.Api.Auth;
using Mostrar.Application;
using Mostrar.Application.Sales;
using Mostrar.Application.Validation;
using Mostrar.Domain.Identity;

namespace Mostrar.Api.Controllers;

/// <summary>
/// Design revisions of a quotation (task 1.10, spec §5). The id in the route is any version of the quotation; the revisions
/// belong to its number. View right of Quotations to read, Edit right to change (the service applies data scope).
/// </summary>
[ApiController]
[Route("api/quotations/{quotationId:long}/designs")]
public sealed class QuotationDesignsController(IQuotationDesignService designs) : ControllerBase
{
    [HttpGet]
    [HasPermission(Permissions.Quotations, PermissionActions.View)]
    public Task<QuotationDesignListDto> List(long quotationId, CancellationToken cancellationToken) =>
        designs.ListAsync(quotationId, cancellationToken);

    /// <summary>Adds the next revision letter (A, B, C…).</summary>
    [HttpPost]
    [HasPermission(Permissions.Quotations, PermissionActions.Edit)]
    public Task<QuotationDesignDto> Add(long quotationId, CancellationToken cancellationToken) =>
        designs.AddAsync(quotationId, cancellationToken);

    [HttpPut("{designId:long}")]
    [HasPermission(Permissions.Quotations, PermissionActions.Edit)]
    public async Task<QuotationDesignDto> Update(long quotationId, long designId, SaveQuotationDesignRequest request, [FromServices] IValidator<SaveQuotationDesignRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await designs.UpdateAsync(quotationId, designId, request, cancellationToken);
    }

    [HttpPost("{designId:long}/send")]
    [HasPermission(Permissions.Quotations, PermissionActions.Edit)]
    public Task<QuotationDesignDto> Send(long quotationId, long designId, QuotationDesignActionRequest request, [FromServices] IValidator<QuotationDesignActionRequest> validator, CancellationToken cancellationToken) =>
        Act(request, validator, () => designs.SendAsync(quotationId, designId, request, cancellationToken), cancellationToken);

    [HttpPost("{designId:long}/ask-changes")]
    [HasPermission(Permissions.Quotations, PermissionActions.Edit)]
    public Task<QuotationDesignDto> AskChanges(long quotationId, long designId, QuotationDesignActionRequest request, [FromServices] IValidator<QuotationDesignActionRequest> validator, CancellationToken cancellationToken) =>
        Act(request, validator, () => designs.AskChangesAsync(quotationId, designId, request, cancellationToken), cancellationToken);

    [HttpPost("{designId:long}/approve")]
    [HasPermission(Permissions.Quotations, PermissionActions.Edit)]
    public Task<QuotationDesignDto> Approve(long quotationId, long designId, QuotationDesignActionRequest request, [FromServices] IValidator<QuotationDesignActionRequest> validator, CancellationToken cancellationToken) =>
        Act(request, validator, () => designs.ApproveAsync(quotationId, designId, request, cancellationToken), cancellationToken);

    [HttpPost("{designId:long}/unapprove")]
    [HasPermission(Permissions.Quotations, PermissionActions.Edit)]
    public Task<QuotationDesignDto> Unapprove(long quotationId, long designId, QuotationDesignActionRequest request, [FromServices] IValidator<QuotationDesignActionRequest> validator, CancellationToken cancellationToken) =>
        Act(request, validator, () => designs.UnapproveAsync(quotationId, designId, request, cancellationToken), cancellationToken);

    [HttpDelete("{designId:long}")]
    [HasPermission(Permissions.Quotations, PermissionActions.Edit)]
    public async Task<IActionResult> Delete(long quotationId, long designId, CancellationToken cancellationToken)
    {
        await designs.DeleteAsync(quotationId, designId, cancellationToken);
        return NoContent();
    }

    private static async Task<QuotationDesignDto> Act(QuotationDesignActionRequest request, IValidator<QuotationDesignActionRequest> validator, Func<Task<QuotationDesignDto>> run, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await run();
    }
}
