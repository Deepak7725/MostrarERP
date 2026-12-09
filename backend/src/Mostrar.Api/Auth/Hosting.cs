namespace Mostrar.Api.Auth;

/// <summary>
/// Split hosting (CLAUDE.md "Deployment shape"): the React app may live on its own address, set in Hosting:AppUrl
/// (e.g. https://mostrar.sabareeza.com while the API is https://mostrarapi.sabareeza.com). Empty = one address for both.
/// Both addresses must share one site (same parent domain), so the SameSite=Strict sign-in cookies still travel.
/// </summary>
public static class Hosting
{
    public const string AppUrlKey = "Hosting:AppUrl";

    /// <summary>The app's origin ("https://host[:port]", no path), or null when the app is served by the API itself.</summary>
    public static string? AppOrigin(IConfiguration configuration)
    {
        ArgumentNullException.ThrowIfNull(configuration);
        var value = configuration[AppUrlKey];
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }

        if (!Uri.TryCreate(value.Trim(), UriKind.Absolute, out var uri) || (uri.Scheme != Uri.UriSchemeHttps && uri.Scheme != Uri.UriSchemeHttp))
        {
            throw new InvalidOperationException($"{AppUrlKey} must be a full http(s) address such as https://mostrar.example.com.");
        }

        return uri.GetLeftPart(UriPartial.Authority);
    }

    /// <summary>
    /// With an app address, it becomes the only origin allowed to call the API with cookies (no wildcard). The file name
    /// header is exposed so downloads keep their names. The website's enquiry endpoint keeps its own policy.
    /// </summary>
    public static void AddAppCors(this IServiceCollection services, IConfiguration configuration)
    {
        if (AppOrigin(configuration) is not { } origin)
        {
            return;
        }

        services.AddCors(options => options.AddDefaultPolicy(policy => policy
            .WithOrigins(origin)
            .AllowCredentials()
            .AllowAnyHeader()
            .AllowAnyMethod()
            .WithExposedHeaders("Content-Disposition")
            .SetPreflightMaxAge(TimeSpan.FromMinutes(10))));
    }

    /// <summary>
    /// CSRF guard: other sites under the same parent domain count as "same site", so SameSite=Strict alone would let them
    /// send the user's cookies. A change request (anything but GET/HEAD/OPTIONS) whose Origin is neither the API's own
    /// address nor the app's is refused with 403. Requests without an Origin header (not from a browser page) pass.
    /// The website's enquiry form posts from its own site, without cookies, so that endpoint is left out.
    /// </summary>
    public static IApplicationBuilder UseOriginCheck(this IApplicationBuilder app, string? appOrigin) =>
        app.Use((context, next) =>
        {
            var request = context.Request;
            var origin = request.Headers.Origin.ToString();
            if (origin.Length == 0
                || HttpMethods.IsGet(request.Method) || HttpMethods.IsHead(request.Method) || HttpMethods.IsOptions(request.Method)
                || request.Path.StartsWithSegments("/api/public/enquiries", StringComparison.OrdinalIgnoreCase)
                || IsAllowed(origin, request.Host, appOrigin))
            {
                return next(context);
            }

            context.Response.StatusCode = StatusCodes.Status403Forbidden;
            return Task.CompletedTask;
        });

    /// <summary>The API's own address is compared by host and port only (behind IIS the scheme seen here may differ).</summary>
    internal static bool IsAllowed(string origin, HostString host, string? appOrigin) =>
        string.Equals(origin, appOrigin, StringComparison.OrdinalIgnoreCase)
        || (Uri.TryCreate(origin, UriKind.Absolute, out var uri) && string.Equals(uri.Authority, host.Value, StringComparison.OrdinalIgnoreCase));
}
