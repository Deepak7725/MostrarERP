using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Net.Http.Headers;
using Mostrar.Application.Design;
using Mostrar.Domain.Sales;

namespace Mostrar.Api.Controllers;

/// <summary>
/// The customer's design links (task D.9): no sign-in, the quotation's long random key is the only check, and they follow
/// that quotation's link (open until the end of Valid till, "replaced" once revised). The 3D page reads the design here,
/// then only the backdrop pictures and prop models that design uses. Rules: see <see cref="ISharedDesigns"/>.
/// </summary>
[ApiController]
[Route(DesignLinks.PublicPath + "{token}")]
[AllowAnonymous]
[EnableRateLimiting(RateLimits.PublicDesign)]
public sealed class PublicDesignsController(ISharedDesigns shared) : ControllerBase
{
    /// <summary>What the 3D page draws; 404 / 410 with the message to show when the link is not (or no longer) open.</summary>
    [HttpGet]
    [ProducesResponseType<SharedDesignDto>(StatusCodes.Status200OK)]
    public async Task<ActionResult<SharedDesignDto>> View(string token, CancellationToken cancellationToken)
    {
        KeepPrivate();
        var result = await shared.ViewAsync(token, cancellationToken);
        if (result?.Value is { } design)
        {
            return design;
        }

        var (status, message) = Closed(result?.State);
        return Problem(detail: message, statusCode: status, title: result?.CompanyName);
    }

    /// <summary>The customer's design sheet PDF, or a short page saying why not.</summary>
    [HttpGet("sheet")]
    public async Task<IActionResult> Sheet(string token, CancellationToken cancellationToken)
    {
        KeepPrivate();
        var result = await shared.DesignSheetAsync(token, cancellationToken);
        if (result?.Value is { } file)
        {
            Response.Headers.ContentDisposition = new ContentDispositionHeaderValue("inline") { FileNameStar = file.FileName }.ToString();
            return File(file.Content, ShopDesignSheetFile.ContentType);
        }

        var (status, message) = Closed(result?.State);
        return PublicQuotationsController.Notice(status, result?.CompanyName ?? "Shop design", message);
    }

    [HttpGet("backdrops/{id:long}/image")]
    public async Task<IActionResult> BackdropImage(string token, long id, CancellationToken cancellationToken) =>
        Send(await shared.BackdropImageAsync(token, id, cancellationToken));

    [HttpGet("props/{id:long}/model")]
    public async Task<IActionResult> Model(string token, long id, CancellationToken cancellationToken) =>
        Send(await shared.ModelAsync(token, id, cancellationToken));

    private IActionResult Send(DesignFileContent? file)
    {
        Response.Headers["Referrer-Policy"] = "no-referrer";
        if (file is null)
        {
            return NotFound();
        }

        Response.Headers.XContentTypeOptions = "nosniff";
        Response.Headers.CacheControl = "private, no-cache"; // ask each time; an unchanged file answers 304 (task H.6)
        return File(file.Content, file.ContentType, lastModified: null, new Microsoft.Net.Http.Headers.EntityTagHeaderValue($"\"{file.ETag}\""), enableRangeProcessing: true);
    }

    /// <summary>The key is in the address: keep it out of caches, search engines and the next site's Referer.</summary>
    private void KeepPrivate()
    {
        Response.Headers.CacheControl = "no-store";
        Response.Headers["X-Robots-Tag"] = "noindex, nofollow";
        Response.Headers["Referrer-Policy"] = "no-referrer";
    }

    private static (int Status, string Message) Closed(QuotationLinkState? state) => state switch
    {
        QuotationLinkState.Replaced => (StatusCodes.Status410Gone, "This design has been replaced by a newer version. Please ask us for the latest one."),
        QuotationLinkState.Expired => (StatusCodes.Status410Gone, "This design link has expired. Please ask us for a new one."),
        _ => (StatusCodes.Status404NotFound, "This design link is not valid. Please check the link or ask us to send it again."),
    };
}
