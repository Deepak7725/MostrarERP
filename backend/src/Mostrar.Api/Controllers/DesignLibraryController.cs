using FluentValidation;
using Microsoft.AspNetCore.Mvc;
using Mostrar.Api.Auth;
using Mostrar.Application;
using Mostrar.Application.Design;
using Mostrar.Application.Errors;
using Mostrar.Application.Validation;
using Mostrar.Domain.Design;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Workflow;

namespace Mostrar.Api.Controllers;

/// <summary>
/// The Design library (task D.1, docs/06 §5): read with the libraries row's View; change with its Create / Edit / Delete.
/// Adding a backdrop needs "Site designs: add backdrops" (salespeople have it).
/// </summary>
[ApiController]
[Route("api/design")]
public sealed class DesignLibraryController(IDesignLibraryService library) : ControllerBase
{
    private const long MaxImageRequestBytes = (WorkflowSettings.MaxAttachmentMbLimit + 1) * 1024L * 1024L;
    /// <summary>Larger than the 1.5 MB model limit, so a too-big file gets the clear message instead of a bare 400.</summary>
    private const long MaxModelRequestBytes = 20L * 1024L * 1024L;

    [HttpGet("library")]
    [HasPermission(Permissions.SiteDesignLibraries, PermissionActions.View)]
    public Task<DesignLibraryDto> Get(CancellationToken cancellationToken) => library.GetAsync(cancellationToken);

    // ----- Palette colours -----

    [HttpPost("colours")]
    [HasPermission(Permissions.SiteDesignLibraries, PermissionActions.Create)]
    public async Task<PaletteColourDto> AddColour(SavePaletteColourRequest request, [FromServices] IValidator<SavePaletteColourRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await library.SaveColourAsync(null, request, cancellationToken);
    }

    [HttpPut("colours/{id:long}")]
    [HasPermission(Permissions.SiteDesignLibraries, PermissionActions.Edit)]
    public async Task<PaletteColourDto> UpdateColour(long id, SavePaletteColourRequest request, [FromServices] IValidator<SavePaletteColourRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await library.SaveColourAsync(id, request, cancellationToken);
    }

    [HttpDelete("colours/{id:long}")]
    [HasPermission(Permissions.SiteDesignLibraries, PermissionActions.Delete)]
    public async Task<IActionResult> DeleteColour(long id, CancellationToken cancellationToken)
    {
        await library.DeleteColourAsync(id, cancellationToken);
        return NoContent();
    }

    // ----- Themes -----

    [HttpPost("themes")]
    [HasPermission(Permissions.SiteDesignLibraries, PermissionActions.Create)]
    public async Task<DesignThemeDto> AddTheme(SaveDesignThemeRequest request, [FromServices] IValidator<SaveDesignThemeRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await library.SaveThemeAsync(null, request, cancellationToken);
    }

    [HttpPut("themes/{id:long}")]
    [HasPermission(Permissions.SiteDesignLibraries, PermissionActions.Edit)]
    public async Task<DesignThemeDto> UpdateTheme(long id, SaveDesignThemeRequest request, [FromServices] IValidator<SaveDesignThemeRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await library.SaveThemeAsync(id, request, cancellationToken);
    }

    [HttpDelete("themes/{id:long}")]
    [HasPermission(Permissions.SiteDesignLibraries, PermissionActions.Delete)]
    public async Task<IActionResult> DeleteTheme(long id, CancellationToken cancellationToken)
    {
        await library.DeleteThemeAsync(id, cancellationToken);
        return NoContent();
    }

    // ----- Unit types -----

    [HttpPost("unit-types")]
    [HasPermission(Permissions.SiteDesignLibraries, PermissionActions.Create)]
    public async Task<UnitTypeDto> AddUnitType(SaveUnitTypeRequest request, [FromServices] IValidator<SaveUnitTypeRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await library.SaveUnitTypeAsync(null, request, cancellationToken);
    }

    [HttpPut("unit-types/{id:long}")]
    [HasPermission(Permissions.SiteDesignLibraries, PermissionActions.Edit)]
    public async Task<UnitTypeDto> UpdateUnitType(long id, SaveUnitTypeRequest request, [FromServices] IValidator<SaveUnitTypeRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await library.SaveUnitTypeAsync(id, request, cancellationToken);
    }

    [HttpDelete("unit-types/{id:long}")]
    [HasPermission(Permissions.SiteDesignLibraries, PermissionActions.Delete)]
    public async Task<IActionResult> DeleteUnitType(long id, CancellationToken cancellationToken)
    {
        await library.DeleteUnitTypeAsync(id, cancellationToken);
        return NoContent();
    }

    // ----- Backdrops -----

    [HttpPost("backdrops")]
    [HasPermission(Permissions.SiteDesignBackdrops, PermissionActions.Create)]
    [RequestSizeLimit(MaxImageRequestBytes)]
    [RequestFormLimits(MultipartBodyLengthLimit = MaxImageRequestBytes)]
    [Consumes("multipart/form-data")]
    public async Task<BackdropDto> AddBackdrop([FromForm] SaveBackdropRequest request, IFormFile? image, [FromServices] IValidator<SaveBackdropRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        if (image is null)
        {
            throw new InputValidationException("image", "Choose a picture.");
        }

        var stream = image.OpenReadStream();
        await using (stream.ConfigureAwait(false))
        {
            return await library.AddBackdropAsync(request, image.FileName, image.Length, stream, cancellationToken);
        }
    }

    [HttpPut("backdrops/{id:long}")]
    [HasPermission(Permissions.SiteDesignLibraries, PermissionActions.Edit)]
    public async Task<BackdropDto> UpdateBackdrop(long id, SaveBackdropRequest request, [FromServices] IValidator<SaveBackdropRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await library.UpdateBackdropAsync(id, request, cancellationToken);
    }

    [HttpPut("backdrops/{id:long}/image")]
    [HasPermission(Permissions.SiteDesignLibraries, PermissionActions.Edit)]
    [RequestSizeLimit(MaxImageRequestBytes)]
    [RequestFormLimits(MultipartBodyLengthLimit = MaxImageRequestBytes)]
    [Consumes("multipart/form-data")]
    public async Task<BackdropDto> ReplaceBackdropImage(long id, IFormFile image, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(image);
        var stream = image.OpenReadStream();
        await using (stream.ConfigureAwait(false))
        {
            return await library.ReplaceBackdropImageAsync(id, image.Length, stream, cancellationToken);
        }
    }

    [HttpDelete("backdrops/{id:long}")]
    [HasPermission(Permissions.SiteDesignLibraries, PermissionActions.Delete)]
    public async Task<IActionResult> DeleteBackdrop(long id, CancellationToken cancellationToken)
    {
        await library.DeleteBackdropAsync(id, cancellationToken);
        return NoContent();
    }

    [HttpGet("backdrops/{id:long}/image")]
    [HasPermission(Permissions.SiteDesignLibraries, PermissionActions.View)]
    public async Task<IActionResult> BackdropImage(long id, CancellationToken cancellationToken) =>
        Send(await library.OpenBackdropImageAsync(id, cancellationToken));

    // ----- Props -----

    [HttpPost("props")]
    [HasPermission(Permissions.SiteDesignLibraries, PermissionActions.Create)]
    public async Task<DesignPropDto> AddProp(SaveDesignPropRequest request, [FromServices] IValidator<SaveDesignPropRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await library.SavePropAsync(null, request, cancellationToken);
    }

    [HttpPut("props/{id:long}")]
    [HasPermission(Permissions.SiteDesignLibraries, PermissionActions.Edit)]
    public async Task<DesignPropDto> UpdateProp(long id, SaveDesignPropRequest request, [FromServices] IValidator<SaveDesignPropRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await library.SavePropAsync(id, request, cancellationToken);
    }

    [HttpDelete("props/{id:long}")]
    [HasPermission(Permissions.SiteDesignLibraries, PermissionActions.Delete)]
    public async Task<IActionResult> DeleteProp(long id, CancellationToken cancellationToken)
    {
        await library.DeletePropAsync(id, cancellationToken);
        return NoContent();
    }

    [HttpPut("props/{id:long}/model")]
    [HasPermission(Permissions.SiteDesignLibraries, PermissionActions.Edit)]
    [RequestSizeLimit(MaxModelRequestBytes)]
    [RequestFormLimits(MultipartBodyLengthLimit = MaxModelRequestBytes)]
    [Consumes("multipart/form-data")]
    public async Task<DesignPropDto> UploadModel(long id, IFormFile file, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(file);
        var stream = file.OpenReadStream();
        await using (stream.ConfigureAwait(false))
        {
            return await library.UploadModelAsync(id, file.Length, stream, cancellationToken);
        }
    }

    [HttpDelete("props/{id:long}/model")]
    [HasPermission(Permissions.SiteDesignLibraries, PermissionActions.Edit)]
    public Task<DesignPropDto> RemoveModel(long id, CancellationToken cancellationToken) => library.RemoveModelAsync(id, cancellationToken);

    [HttpGet("props/{id:long}/model")]
    [HasPermission(Permissions.SiteDesignLibraries, PermissionActions.View)]
    public async Task<IActionResult> Model(long id, CancellationToken cancellationToken) =>
        Send(await library.OpenModelAsync(id, cancellationToken));

    // ----- Walk mode (task D.6) -----

    [HttpPut("walk")]
    [HasPermission(Permissions.SiteDesignLibraries, PermissionActions.Edit)]
    public async Task<WalkSettingsDto> SaveWalk(WalkSettingsDto request, [FromServices] IValidator<WalkSettingsDto> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await library.SaveWalkAsync(request, cancellationToken);
    }

    // ----- Extra charges -----

    [HttpPost("charges")]
    [HasPermission(Permissions.SiteDesignLibraries, PermissionActions.Create)]
    public async Task<ExtraChargeDto> AddCharge(SaveExtraChargeRequest request, [FromServices] IValidator<SaveExtraChargeRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await library.SaveChargeAsync(null, request, cancellationToken);
    }

    [HttpPut("charges/{id:long}")]
    [HasPermission(Permissions.SiteDesignLibraries, PermissionActions.Edit)]
    public async Task<ExtraChargeDto> UpdateCharge(long id, SaveExtraChargeRequest request, [FromServices] IValidator<SaveExtraChargeRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await library.SaveChargeAsync(id, request, cancellationToken);
    }

    [HttpDelete("charges/{id:long}")]
    [HasPermission(Permissions.SiteDesignLibraries, PermissionActions.Delete)]
    public async Task<IActionResult> DeleteCharge(long id, CancellationToken cancellationToken)
    {
        await library.DeleteChargeAsync(id, cancellationToken);
        return NoContent();
    }

    // ----- Base types (task E.8b) -----

    [HttpPost("base-types")]
    [HasPermission(Permissions.SiteDesignLibraries, PermissionActions.Create)]
    public async Task<BaseTypeDto> AddBaseType(SaveBaseTypeRequest request, [FromServices] IValidator<SaveBaseTypeRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await library.SaveBaseTypeAsync(null, request, cancellationToken);
    }

    [HttpPut("base-types/{id:long}")]
    [HasPermission(Permissions.SiteDesignLibraries, PermissionActions.Edit)]
    public async Task<BaseTypeDto> UpdateBaseType(long id, SaveBaseTypeRequest request, [FromServices] IValidator<SaveBaseTypeRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await library.SaveBaseTypeAsync(id, request, cancellationToken);
    }

    [HttpDelete("base-types/{id:long}")]
    [HasPermission(Permissions.SiteDesignLibraries, PermissionActions.Delete)]
    public async Task<IActionResult> DeleteBaseType(long id, CancellationToken cancellationToken)
    {
        await library.DeleteBaseTypeAsync(id, cancellationToken);
        return NoContent();
    }

    // ----- Tray types (task E.9) -----

    [HttpPost("tray-types")]
    [HasPermission(Permissions.SiteDesignLibraries, PermissionActions.Create)]
    public async Task<TrayTypeDto> AddTrayType(SaveTrayTypeRequest request, [FromServices] IValidator<SaveTrayTypeRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await library.SaveTrayTypeAsync(null, request, cancellationToken);
    }

    [HttpPut("tray-types/{id:long}")]
    [HasPermission(Permissions.SiteDesignLibraries, PermissionActions.Edit)]
    public async Task<TrayTypeDto> UpdateTrayType(long id, SaveTrayTypeRequest request, [FromServices] IValidator<SaveTrayTypeRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await library.SaveTrayTypeAsync(id, request, cancellationToken);
    }

    [HttpDelete("tray-types/{id:long}")]
    [HasPermission(Permissions.SiteDesignLibraries, PermissionActions.Delete)]
    public async Task<IActionResult> DeleteTrayType(long id, CancellationToken cancellationToken)
    {
        await library.DeleteTrayTypeAsync(id, cancellationToken);
        return NoContent();
    }

    /// <summary>Pictures and models are private to signed-in users; the browser keeps them but asks each time, so the right is checked and an unchanged file is not sent again.</summary>
    private FileStreamResult Send(DesignFileContent file)
    {
        Response.Headers.XContentTypeOptions = "nosniff";
        Response.Headers.CacheControl = "private, no-cache"; // ask each time; an unchanged file answers 304 (task H.6)
        return File(file.Content, file.ContentType, lastModified: null, new Microsoft.Net.Http.Headers.EntityTagHeaderValue($"\"{file.ETag}\""), enableRangeProcessing: true);
    }
}
