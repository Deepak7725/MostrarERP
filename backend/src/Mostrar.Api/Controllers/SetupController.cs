using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Mostrar.Application.Setup;
using Mostrar.Application.Validation;

namespace Mostrar.Api.Controllers;

/// <summary>
/// First-time setup (task 0.4). Every endpoint answers 404 once setup is complete, so the setup API simply disappears.
/// Rate-limited, because it is reachable before anyone can sign in.
/// </summary>
[ApiController]
[Route("api/setup")]
[AllowAnonymous]
[EnableRateLimiting(RateLimits.Setup)]
[TypeFilter<SetupLockedFilter>]
public sealed class SetupController(ISetupService setup) : ControllerBase
{
    /// <summary>200 { setupRequired: true } while setup is open; 404 once it is done.</summary>
    [HttpGet("status")]
    public ActionResult<SetupStatus> Status() => setup.IsLocked ? NotFound() : new SetupStatus(SetupRequired: true);

    /// <summary>204 when the key is right (403 when wrong), so the wizard can check it on its first step.</summary>
    [HttpPost("verify-key")]
    public IActionResult VerifyKey(VerifyKeyRequest request)
    {
        if (setup.IsLocked)
        {
            return NotFound();
        }

        setup.VerifyKey(request.SetupKey);
        return NoContent();
    }

    [HttpPost("test-connection")]
    public async Task<ActionResult<TestConnectionResult>> TestConnection(
        TestConnectionRequest request,
        [FromServices] IValidator<TestConnectionRequest> validator,
        CancellationToken cancellationToken)
    {
        if (setup.IsLocked)
        {
            return NotFound();
        }

        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await setup.TestConnectionAsync(request, cancellationToken);
    }

    [HttpPost("complete")]
    public async Task<IActionResult> Complete(
        CompleteSetupRequest request,
        [FromServices] IValidator<CompleteSetupRequest> validator,
        CancellationToken cancellationToken)
    {
        if (setup.IsLocked)
        {
            return NotFound();
        }

        await validator.ValidateOrThrowAsync(request, cancellationToken);
        await setup.CompleteAsync(request, cancellationToken);
        return NoContent();
    }
}

public static class RateLimits
{
    public const string Setup = "setup";

    public const string SignIn = "sign-in";

    public const string WebsiteEnquiry = "website-enquiry";

    public const string PublicQuotation = "public-quotation";

    public const string PublicDesign = "public-design";
}
