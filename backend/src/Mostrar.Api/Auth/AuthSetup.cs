using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Mostrar.Api.Controllers;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Auth;

namespace Mostrar.Api.Auth;

public static class AuthPolicies
{
    /// <summary>
    /// Signed in, even if the password must still be changed. Only for "who am I", changing the password and signing out.
    /// Every other endpoint uses the default policy, which also requires the first-login password change to be done.
    /// </summary>
    public const string SignedIn = "SignedIn";

    /// <summary>Our team only (System screens, task 0.12). Client users get 403.</summary>
    public const string SuperAdmin = "SuperAdmin";

    /// <summary>The website's Enquiry form, signed in with the enquiry key (task 1.5). Accepted only where an endpoint asks for it.</summary>
    public const string WebsiteKey = "WebsiteKey";
}

public static class AuthSetup
{
    /// <summary>
    /// Sign-in for the API (task 0.5): JWT access token read from the HttpOnly cookie, the signed-in user, and
    /// "signed in" required on every endpoint unless it says [AllowAnonymous] (setup, sign-in, health).
    /// Call before AddPersistence, so the real signed-in user replaces the "nobody" placeholder.
    /// </summary>
    public static IServiceCollection AddMostrarAuth(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddOptions<AuthOptions>().Bind(configuration.GetSection(AuthOptions.Section));
        services.AddHttpContextAccessor();
        services.AddScoped<HttpCurrentUser>();

        // A background job's scope works for one company (Infrastructure/Jobs); everything else is the signed-in person.
        services.AddScoped<ICurrentUser>(sp =>
            sp.GetRequiredService<Infrastructure.Jobs.JobCompany>().AsUser() ?? sp.GetRequiredService<HttpCurrentUser>());
        services.AddSingleton<SigningKeyStore>();
        services.AddSingleton<IAccessTokenIssuer, AccessTokenIssuer>();

        services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
            .AddScheme<Microsoft.AspNetCore.Authentication.AuthenticationSchemeOptions, WebsiteKeyHandler>(WebsiteKeyHandler.SchemeName, null)
            .AddJwtBearer(options =>
        {
            options.MapInboundClaims = false;
            options.Events = new JwtBearerEvents
            {
                // The token comes from our cookie, never from an Authorization header.
                OnMessageReceived = context =>
                {
                    context.Token = context.Request.Cookies[AuthCookies.Access];
                    return Task.CompletedTask;
                },
            };
        });
        services.AddOptions<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme)
            .Configure<SigningKeyStore>((options, keys) => options.TokenValidationParameters = keys.ValidationParameters());

        var signedIn = new AuthorizationPolicyBuilder(JwtBearerDefaults.AuthenticationScheme).RequireAuthenticatedUser().Build();
        var ready = new AuthorizationPolicyBuilder(JwtBearerDefaults.AuthenticationScheme)
            .RequireAuthenticatedUser()
            .RequireAssertion(context => !context.User.HasClaim(c => c.Type == AuthClaims.MustChangePassword))
            .Build();
        var superAdmin = new AuthorizationPolicyBuilder(ready).RequireClaim(AuthClaims.SuperAdmin, "1").Build();
        services.AddAuthorizationBuilder()
            .AddPolicy(AuthPolicies.SignedIn, signedIn)
            .AddPolicy(AuthPolicies.SuperAdmin, superAdmin)
            .AddPolicy(AuthPolicies.WebsiteKey, new AuthorizationPolicyBuilder(WebsiteKeyHandler.SchemeName)
                .RequireAuthenticatedUser().RequireClaim(AuthClaims.CompanyId).Build())
            .SetDefaultPolicy(ready)
            .SetFallbackPolicy(ready);

        // Permissions (task 0.6): [HasPermission(screen, action)] on endpoints, and cost fields hidden without See cost.
        services.AddScoped<IAuthorizationHandler, HasPermissionHandler>();
        services.AddScoped<CostVisibilityFilter>();

        return services;
    }

    /// <summary>Sign-in and password change: 10 tries a minute per address (Auth:SignInPerMinute), on top of the account lock.</summary>
    public static void AddSignInLimit(this Microsoft.AspNetCore.RateLimiting.RateLimiterOptions options, IConfiguration configuration)
    {
        ArgumentNullException.ThrowIfNull(options);
        var perMinute = configuration.GetValue("Auth:SignInPerMinute", 10);
        options.AddPolicy(RateLimits.SignIn, context => RateLimitPartition.GetFixedWindowLimiter(
            context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            _ => new FixedWindowRateLimiterOptions { PermitLimit = perMinute, Window = TimeSpan.FromMinutes(1) }));
    }

    /// <summary>Website enquiries (task 1.5): 10 an hour per address (Website:EnquiriesPerHour). The form is public, so this keeps floods out.</summary>
    public static void AddWebsiteEnquiryLimit(this Microsoft.AspNetCore.RateLimiting.RateLimiterOptions options, IConfiguration configuration)
    {
        ArgumentNullException.ThrowIfNull(options);
        var perHour = configuration.GetValue("Website:EnquiriesPerHour", 10);
        options.AddPolicy(RateLimits.WebsiteEnquiry, context => RateLimitPartition.GetFixedWindowLimiter(
            context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            _ => new FixedWindowRateLimiterOptions { PermitLimit = perHour, Window = TimeSpan.FromHours(1) }));
    }
}
