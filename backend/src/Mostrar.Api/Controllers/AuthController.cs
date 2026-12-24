using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Mostrar.Api.Auth;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Auth;
using Mostrar.Application.Authorization;
using Mostrar.Application.Errors;
using Mostrar.Application.Validation;

namespace Mostrar.Api.Controllers;

/// <summary>
/// Sign-in and session (task 0.5). Tokens travel only in HttpOnly cookies; response bodies carry the user's
/// name and roles, never a token.
/// </summary>
[ApiController]
[Route("api/auth")]
public sealed class AuthController(IAuthService auth, ICurrentUser currentUser) : ControllerBase
{
    /// <summary>200 with the user, plus the two cookies. 401 "wrong-login", "locked" or "inactive" when refused.</summary>
    [HttpPost("sign-in")]
    [AllowAnonymous]
    [EnableRateLimiting(RateLimits.SignIn)]
    public async Task<ActionResult<SessionUser>> SignIn(
        SignInRequest request,
        [FromServices] IValidator<SignInRequest> validator,
        CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        var result = await auth.SignInAsync(request, Device(), cancellationToken);
        AuthCookies.Write(Response, result.Tokens);
        return result.User;
    }

    /// <summary>Swaps the renewal cookie for fresh cookies (204). 401 "session-ended" clears both cookies.</summary>
    [HttpPost("refresh")]
    [AllowAnonymous]
    public async Task<IActionResult> Refresh(CancellationToken cancellationToken)
    {
        try
        {
            AuthCookies.Write(Response, await auth.RefreshAsync(Request.Cookies[AuthCookies.Refresh], cancellationToken));
            return NoContent();
        }
        catch (UnauthorizedException e)
        {
            // Answered here rather than by the error handler, which would also drop the cookie-clearing headers.
            AuthCookies.Clear(Response);
            var problem = ProblemDetailsFactory.CreateProblemDetails(HttpContext, StatusCodes.Status401Unauthorized, "Not signed in", detail: e.Message);
            problem.Extensions["code"] = e.Code;
            return new ObjectResult(problem) { StatusCode = StatusCodes.Status401Unauthorized };
        }
    }

    /// <summary>Ends this device's session and clears the cookies (204). Works even when already signed out.</summary>
    [HttpPost("sign-out")]
    [AllowAnonymous]
    public async Task<IActionResult> SignOut(CancellationToken cancellationToken)
    {
        await auth.SignOutAsync(Request.Cookies[AuthCookies.Refresh], cancellationToken);
        AuthCookies.Clear(Response);
        return NoContent();
    }

    /// <summary>Who is signed in (the app calls this when it starts). 401 when nobody is.</summary>
    [HttpGet("me")]
    [Authorize(Policy = AuthPolicies.SignedIn)]
    public Task<SessionUser> Me(CancellationToken cancellationToken) =>
        auth.GetSessionUserAsync(currentUser.UserId!.Value, cancellationToken);

    /// <summary>
    /// What the signed-in user may do (task 0.6): screens with their actions and data scope, See cost and limits.
    /// The front end builds the menu and hides buttons from it; the API checks again on every call.
    /// </summary>
    [HttpGet("permissions")]
    public async Task<PermissionsView> MyPermissions([FromServices] ICurrentPermissions permissions, CancellationToken cancellationToken) =>
        PermissionsView.From(await permissions.GetAsync(cancellationToken));

    /// <summary>Who may do each step, by right ("billing.receipt.create" → "Accounts"): the names after "Waiting for" (task G.6).</summary>
    [HttpGet("doers")]
    public Task<IReadOnlyDictionary<string, string>> Doers([FromServices] ICurrentPermissions permissions, CancellationToken cancellationToken) =>
        permissions.DoersAsync(cancellationToken);

    /// <summary>
    /// The signed-in user chooses a new password (required at first sign-in). Signs out their other devices and
    /// returns the user with fresh cookies for this one.
    /// </summary>
    [HttpPost("change-password")]
    [Authorize(Policy = AuthPolicies.SignedIn)]
    [EnableRateLimiting(RateLimits.SignIn)]
    public async Task<ActionResult<SessionUser>> ChangePassword(
        ChangePasswordRequest request,
        [FromServices] IValidator<ChangePasswordRequest> validator,
        CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        var result = await auth.ChangePasswordAsync(currentUser.UserId!.Value, request, Request.Cookies[AuthCookies.Refresh], Device(), cancellationToken);
        AuthCookies.Write(Response, result.Tokens);
        return result.User;
    }

    private string? Device() => Request.Headers.UserAgent.ToString() is { Length: > 0 } agent ? agent : null;
}
