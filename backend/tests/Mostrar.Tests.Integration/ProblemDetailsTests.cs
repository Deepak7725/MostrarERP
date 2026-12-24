using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Mostrar.Application.Errors;

namespace Mostrar.Tests.Integration;

/// <summary>Test-only endpoints that throw each kind of app error.</summary>
[ApiController]
[Route("test-errors")]
[Microsoft.AspNetCore.Authorization.AllowAnonymous]
[System.Diagnostics.CodeAnalysis.SuppressMessage("Performance", "CA1822", Justification = "MVC actions must be instance methods.")]
public sealed class ThrowingController : ControllerBase
{
    [HttpGet("not-found")]
    public IActionResult NotFoundError() => throw new NotFoundException("Lead 99 was not found.");

    [HttpGet("validation")]
    public IActionResult ValidationError() => throw new InputValidationException("mobile", "Mobile number already belongs to Ruby Jewels.");

    [HttpGet("rule")]
    public IActionResult RuleError() => throw new BusinessRuleException("A sent invoice cannot be deleted. Cancel it instead.");

    [HttpGet("stale")]
    public IActionResult Stale() => throw new Microsoft.EntityFrameworkCore.DbUpdateConcurrencyException("secret internal detail");

    [HttpGet("clash")]
    public IActionResult Clash() => throw new ConflictException("This order already has an installation.");

    [HttpGet("crash")]
    public IActionResult Crash() => throw new InvalidOperationException("secret internal detail");
}

public sealed class ErrorTestApiFactory : TestApiFactory
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureTestServices(s => s.AddControllers().AddApplicationPart(typeof(ThrowingController).Assembly));
    }
}

/// <summary>Task 0.3: every error comes back as RFC 7807 ProblemDetails with a traceId.</summary>
public class ProblemDetailsTests(ErrorTestApiFactory factory) : IClassFixture<ErrorTestApiFactory>
{
    [Theory]
    [InlineData("not-found", HttpStatusCode.NotFound, "Lead 99 was not found.")]
    [InlineData("rule", HttpStatusCode.UnprocessableEntity, "A sent invoice cannot be deleted. Cancel it instead.")]
    public async Task App_errors_become_problem_details(string path, HttpStatusCode status, string detail)
    {
        using var client = factory.CreateClient();
        using var response = await client.GetAsync(new Uri($"/test-errors/{path}", UriKind.Relative));

        Assert.Equal(status, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(detail, problem.GetProperty("detail").GetString());
        Assert.False(string.IsNullOrEmpty(problem.GetProperty("traceId").GetString()));
    }

    [Theory]
    [InlineData("stale", "This record was changed by someone else after you opened it.", "stale")]
    [InlineData("clash", "This order already has an installation.", null)]
    public async Task Only_a_changed_record_is_marked_stale(string path, string detail, string? code)
    {
        using var client = factory.CreateClient();
        using var response = await client.GetAsync(new Uri($"/test-errors/{path}", UriKind.Relative));

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(detail, problem.GetProperty("detail").GetString());
        Assert.Equal(code, problem.TryGetProperty("code", out var c) ? c.GetString() : null);
    }

    [Fact]
    public async Task Field_errors_are_keyed_by_field()
    {
        using var client = factory.CreateClient();
        using var response = await client.GetAsync(new Uri("/test-errors/validation", UriKind.Relative));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ValidationProblemDetails>();
        Assert.Equal(["Mobile number already belongs to Ruby Jewels."], problem!.Errors["mobile"]);
    }

    [Fact]
    public async Task Unexpected_errors_hide_internal_details()
    {
        using var client = factory.CreateClient();
        using var response = await client.GetAsync(new Uri("/test-errors/crash", UriKind.Relative));

        Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        Assert.DoesNotContain("secret internal detail", await response.Content.ReadAsStringAsync(), StringComparison.Ordinal);
    }
}
