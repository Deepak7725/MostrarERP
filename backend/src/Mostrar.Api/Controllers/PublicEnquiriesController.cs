using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Cors;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Mostrar.Api.Auth;
using Mostrar.Application.Validation;
using Mostrar.Application.Website;

namespace Mostrar.Api.Controllers;

/// <summary>
/// The website's Enquiry form posts here (task 1.5, spec §3 rules): no sign-in, the enquiry key in the X-Api-Key header,
/// 10 posts an hour per address. A good post answers 204 and saves a Website lead (or a note on the open lead with that mobile).
/// </summary>
[ApiController]
[Route("api/public/enquiries")]
[Authorize(Policy = AuthPolicies.WebsiteKey)]
[EnableCors(CorsPolicy)]
[EnableRateLimiting(RateLimits.WebsiteEnquiry)]
public sealed class PublicEnquiriesController(IWebsiteEnquiryService enquiries) : ControllerBase
{
    public const string CorsPolicy = "website-enquiry";

    [HttpPost]
    public async Task<IActionResult> Post(WebsiteEnquiryRequest request, [FromServices] IValidator<WebsiteEnquiryRequest> validator, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);

        // The hidden trap box is filled only by spam bots: answer as if saved, so they learn nothing.
        if (!string.IsNullOrEmpty(request.Website))
        {
            return NoContent();
        }

        await validator.ValidateOrThrowAsync(request, cancellationToken);
        await enquiries.ReceiveAsync(request, cancellationToken);
        return NoContent();
    }
}
