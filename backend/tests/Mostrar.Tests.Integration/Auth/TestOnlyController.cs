using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Mostrar.Api.Auth;
using Mostrar.Application;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Authorization;
using Mostrar.Domain.Identity;

namespace Mostrar.Tests.Integration.Auth;

/// <summary>
/// Test-only endpoints. "signed-in" has no auth attributes, so it gets the app's default rule: signed in, with the
/// first-login password change done. The others are protected like real business endpoints will be (task 0.6).
/// </summary>
[ApiController]
[Route("api/test-only")]
[System.Diagnostics.CodeAnalysis.SuppressMessage("Performance", "CA1822", Justification = "MVC actions must be instance methods.")]
public sealed class TestOnlyController(ICurrentUser currentUser) : ControllerBase
{
    [HttpGet("signed-in")]
    public object SignedIn() => new { currentUser.UserId, currentUser.CompanyId, currentUser.BranchId, currentUser.IsSuperAdmin };

    [HttpPost("leads")]
    [HasPermission(Permissions.Leads, PermissionActions.Create)]
    public IActionResult CreateLead() => Ok();

    [HttpGet("system")]
    [Authorize(Policy = AuthPolicies.SuperAdmin)]
    public IActionResult System() => Ok();

    /// <summary>An unexpected error, for System → Errors (task 0.12).</summary>
    [HttpGet("boom")]
    public IActionResult Boom([FromQuery] string marker) => throw new InvalidOperationException($"Test failure {marker}");

    [HttpGet("product")]
    [HasPermission(Permissions.Products, PermissionActions.View)]
    public ProductPrice Product() => new("Velvet bust", 2450m, 1200m);
}

public sealed record ProductPrice(string Name, decimal SellingPrice, [property: CostField] decimal CostPrice);
