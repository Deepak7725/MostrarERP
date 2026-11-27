using System.Net;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Net.Http.Headers;
using Mostrar.Application.Sales;
using Mostrar.Domain.Sales;

namespace Mostrar.Api.Controllers;

/// <summary>
/// The customer's quotation link (task 1.9): no sign-in, the long random key is the only check. Shows the PDF until the
/// end of Valid till; after that, or once revised, a short page says so. Unknown keys and unsent quotations get 404.
/// </summary>
[ApiController]
[Route(QuotationLinks.PublicPath + "{token}")]
[AllowAnonymous]
[EnableRateLimiting(RateLimits.PublicQuotation)]
public sealed class PublicQuotationsController(IQuotationDocuments documents) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Get(string token, CancellationToken cancellationToken)
    {
        // The key is in the address: keep it out of caches, search engines and the next site's Referer.
        Response.Headers.CacheControl = "no-store";
        Response.Headers["X-Robots-Tag"] = "noindex, nofollow";
        Response.Headers["Referrer-Policy"] = "no-referrer";

        var result = await documents.PublicPdfAsync(token, cancellationToken);
        if (result?.File is { } file)
        {
            Response.Headers.ContentDisposition = new ContentDispositionHeaderValue("inline") { FileNameStar = file.FileName }.ToString();
            return File(file.Content, QuotationFile.ContentType);
        }

        var (status, message) = result?.State switch
        {
            QuotationLinkState.Replaced => (StatusCodes.Status410Gone, "This quotation has been replaced by a newer version. Please ask us for the latest one."),
            QuotationLinkState.Expired => (StatusCodes.Status410Gone, "This quotation link has expired. Please ask us for a new quotation."),
            _ => (StatusCodes.Status404NotFound, "This quotation link is not valid. Please check the link or ask us to send it again."),
        };
        return Notice(status, result?.CompanyName, message);
    }

    internal static ContentResult Notice(int status, string? companyName, string message)
    {
        var title = WebUtility.HtmlEncode(companyName ?? "Quotation");
        var html = $$"""
            <!doctype html>
            <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
            <meta name="robots" content="noindex"><title>{{title}}</title>
            <style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f7f4ee;color:#1a2130;font:16px/1.5 system-ui,sans-serif}
            main{max-width:28rem;margin:1rem;padding:2rem;background:#fff;border:1px solid #e3ddd2;border-radius:8px;text-align:center}
            h1{font:400 1.4rem Georgia,serif;margin:0 0 .75rem}p{margin:0;color:#525a68}</style></head>
            <body><main><h1>{{title}}</h1><p>{{WebUtility.HtmlEncode(message)}}</p></main></body></html>
            """;
        return new ContentResult { StatusCode = status, ContentType = "text/html; charset=utf-8", Content = html };
    }
}
