using FluentValidation;
using Microsoft.AspNetCore.Mvc;
using Mostrar.Api.Auth;
using Mostrar.Application;
using Mostrar.Application.Design;
using Mostrar.Application.Paging;
using Mostrar.Application.Validation;
using Mostrar.Domain.Identity;

namespace Mostrar.Api.Controllers;

/// <summary>Shop designs: walls, openings and revisions (task D.2, docs/06 §3–4). Data scope is applied by the service.</summary>
[ApiController]
[Route("api/site-designs")]
public sealed class ShopDesignsController(IShopDesignService designs) : ControllerBase
{
    private const long MaxImageRequestBytes = (Domain.Workflow.WorkflowSettings.MaxAttachmentMbLimit + 1) * 1024L * 1024L;

    /// <param name="status">A status key, "current" (default: all but Superseded) or "all".</param>
    /// <param name="kind">"counters", "shops" or "all" (default; task K.2); "shared" = ready-made counters without a customer (task K.4).</param>
    [HttpGet]
    [HasPermission(Permissions.SiteDesigns, PermissionActions.View)]
    public Task<PagedResult<ShopDesignListItemDto>> List(
        [FromQuery] PageRequest request,
        [FromQuery] string? status,
        [FromQuery] long? assignedToId,
        [FromQuery] long? customerId,
        [FromQuery] long? leadId,
        [FromQuery] string? kind,
        CancellationToken cancellationToken) =>
        designs.ListAsync(request, new ShopDesignListFilter(status, assignedToId, customerId, leadId, kind), cancellationToken);

    [HttpGet("export")]
    [HasPermission(Permissions.SiteDesigns, PermissionActions.Export)]
    public async Task<FileContentResult> Export(
        [FromQuery] PageRequest request,
        [FromQuery] string? status,
        [FromQuery] long? assignedToId,
        [FromQuery] long? customerId,
        [FromQuery] long? leadId,
        [FromQuery] string? kind,
        [FromQuery] string? columns,
        CancellationToken cancellationToken)
    {
        var file = await designs.ExportAsync(request, new ShopDesignListFilter(status, assignedToId, customerId, leadId, kind), columns, cancellationToken);
        return File(file.Content, Application.Exporting.ExportFile.ContentType, file.FileName);
    }

    [HttpGet("options")]
    [HasPermission(Permissions.SiteDesigns, PermissionActions.View)]
    public Task<ShopDesignOptionsDto> Options(CancellationToken cancellationToken) => designs.OptionsAsync(cancellationToken);

    [HttpGet("{id:long}")]
    [HasPermission(Permissions.SiteDesigns, PermissionActions.View)]
    public Task<ShopDesignDto> Get(long id, CancellationToken cancellationToken) => designs.GetAsync(id, cancellationToken);

    [HttpPost]
    [HasPermission(Permissions.SiteDesigns, PermissionActions.Create)]
    public async Task<ShopDesignDto> Create(SaveShopDesignRequest request, [FromServices] IValidator<SaveShopDesignRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await designs.CreateAsync(request, cancellationToken);
    }

    [HttpPut("{id:long}")]
    [HasPermission(Permissions.SiteDesigns, PermissionActions.Edit)]
    public async Task<ShopDesignDto> Update(long id, SaveShopDesignRequest request, [FromServices] IValidator<SaveShopDesignRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await designs.UpdateAsync(id, request, cancellationToken);
    }

    /// <summary>Task K.4: this counter as a new one for a customer, a lead or the shared list; the original does not change.</summary>
    [HttpPost("{id:long}/copy")]
    [HasPermission(Permissions.SiteDesigns, PermissionActions.Create)]
    public async Task<ShopDesignDto> Copy(long id, CopyCounterRequest request, [FromServices] IValidator<CopyCounterRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await designs.CopyCounterAsync(id, request, cancellationToken);
    }

    /// <summary>Task K.6: a new shop from copies of counters.</summary>
    [HttpPost("join")]
    [HasPermission(Permissions.SiteDesigns, PermissionActions.Create)]
    public async Task<ShopDesignDto> JoinToNewShop(JoinCountersRequest request, [FromServices] IValidator<JoinCountersRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await designs.JoinAsync(null, request, cancellationToken);
    }

    /// <summary>Task K.6: copies of counters into this Draft shop.</summary>
    [HttpPost("{id:long}/join")]
    [HasPermission(Permissions.SiteDesigns, PermissionActions.Edit)]
    public async Task<ShopDesignDto> Join(long id, JoinCountersRequest request, [FromServices] IValidator<JoinCountersRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await designs.JoinAsync(id, request, cancellationToken);
    }

    /// <summary>Copies this revision into the next letter and returns the new one.</summary>
    [HttpPost("{id:long}/new-revision")]
    [HasPermission(Permissions.SiteDesigns, PermissionActions.Edit)]
    public async Task<ShopDesignDto> NewRevision(long id, ShopDesignActionRequest request, [FromServices] IValidator<ShopDesignActionRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await designs.NewRevisionAsync(id, request, cancellationToken);
    }

    /// <summary>The customer has seen this Draft: it becomes Shown to customer and is locked (task D.6).</summary>
    [HttpPost("{id:long}/mark-shown")]
    [HasPermission(Permissions.SiteDesigns, PermissionActions.Edit)]
    public async Task<ShopDesignDto> MarkShown(long id, ShopDesignActionRequest request, [FromServices] IValidator<ShopDesignActionRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await designs.MarkShownAsync(id, request, cancellationToken);
    }

    /// <summary>A printed sheet of this revision (task D.8): WallElevation, PropLayout or DesignSheet. No prices on any of them. <c>?unit=Mm|Cm|Inch</c> sets the unit of the sizes on the page (default mm).</summary>
    [HttpGet("{id:long}/sheets/{sheet}")]
    [HasPermission(Permissions.SiteDesigns, PermissionActions.View)]
    public async Task<FileContentResult> Sheet(long id, ShopDesignSheet sheet, [FromServices] IShopDesignSheets sheets, CancellationToken cancellationToken, [FromQuery] LengthUnit unit = LengthUnit.Mm)
    {
        var file = await sheets.PdfAsync(id, sheet, unit, cancellationToken);
        return File(file.Content, ShopDesignSheetFile.ContentType, file.FileName);
    }

    /// <summary>Task E.10: a plan picture (JPG, PNG or WebP; the screen turns a PDF page into a picture first).</summary>
    [HttpPut("{id:long}/plan-picture")]
    [HasPermission(Permissions.SiteDesigns, PermissionActions.Edit)]
    [RequestSizeLimit(MaxImageRequestBytes)]
    [RequestFormLimits(MultipartBodyLengthLimit = MaxImageRequestBytes)]
    [Consumes("multipart/form-data")]
    public async Task<ShopDesignDto> SetPlanPicture(long id, IFormFile image, [FromForm] int? version, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(image);
        var stream = image.OpenReadStream();
        await using (stream.ConfigureAwait(false))
        {
            return await designs.SetPlanPictureAsync(id, version, image.Length, stream, cancellationToken);
        }
    }

    /// <summary>Task E.10: private to signed-in people who may see the design; never on the customer's link.</summary>
    [HttpGet("{id:long}/plan-picture")]
    [HasPermission(Permissions.SiteDesigns, PermissionActions.View)]
    public async Task<IActionResult> PlanPicture(long id, CancellationToken cancellationToken)
    {
        var file = await designs.OpenPlanPictureAsync(id, cancellationToken);
        Response.Headers.XContentTypeOptions = "nosniff";
        Response.Headers.CacheControl = "private, no-cache"; // ask each time; an unchanged file answers 304 (task H.6)
        return File(file.Content, file.ContentType, lastModified: null, new Microsoft.Net.Http.Headers.EntityTagHeaderValue($"\"{file.ETag}\""), enableRangeProcessing: true);
    }

    [HttpDelete("{id:long}")]
    [HasPermission(Permissions.SiteDesigns, PermissionActions.Delete)]
    public async Task<IActionResult> Delete(long id, CancellationToken cancellationToken)
    {
        await designs.DeleteAsync(id, cancellationToken);
        return NoContent();
    }
}
