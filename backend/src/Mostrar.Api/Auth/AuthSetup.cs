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
        services.AddScoped<ICurrentUser, HttpCurrentUser>();
        services.AddSingleton<SigningKeyStore>();
        services.AddSingleton<IAccessTokenIssuer, AccessTokenIssuer>();

        services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(options =>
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
        services.AddAuthorizationBuilder()
            .AddPolicy(AuthPolicies.SignedIn, signedIn)
            .SetDefaultPolicy(ready)
            .SetFallbackPolicy(ready);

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
}
