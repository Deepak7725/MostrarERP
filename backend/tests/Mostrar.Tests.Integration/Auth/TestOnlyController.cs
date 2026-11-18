using Microsoft.AspNetCore.Mvc;
using Mostrar.Application.Abstractions;

namespace Mostrar.Tests.Integration.Auth;

/// <summary>
/// A test-only business endpoint with no auth attributes, so it gets the app's default rule: signed in, with the
/// first-login password change done. It echoes who the API thinks is calling.
/// </summary>
[ApiController]
[Route("api/test-only")]
public sealed class TestOnlyController(ICurrentUser currentUser) : ControllerBase
{
    [HttpGet("signed-in")]
    public object SignedIn() => new { currentUser.UserId, currentUser.CompanyId, currentUser.BranchId, currentUser.IsSuperAdmin };
}
