using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Net.Http.Headers;
using Mostrar.Api.Auth;
using Mostrar.Api.Controllers;
using Mostrar.Api.Errors;
using Mostrar.Infrastructure;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Setup;
using Serilog;

var builder = WebApplication.CreateBuilder(args);

// Logging: levels from the "Serilog" config section; console always, plus one file per day kept for 30 days
// in the API's logs folder (decided 18 Nov 2026). The test host writes no files.
builder.Services.AddSerilog((services, log) =>
{
    log.ReadFrom.Configuration(builder.Configuration)
        .ReadFrom.Services(services)
        .Enrich.FromLogContext()
        .WriteTo.Console(formatProvider: System.Globalization.CultureInfo.InvariantCulture);
    if (!builder.Environment.IsEnvironment("Testing"))
    {
        log.WriteTo.File(
            Path.Combine(builder.Environment.ContentRootPath, "logs", "mostrar-.log"),
            rollingInterval: RollingInterval.Day,
            retainedFileCountLimit: 30,
            formatProvider: System.Globalization.CultureInfo.InvariantCulture);
    }
});

// Errors: every error response is RFC 7807 ProblemDetails with a traceId to quote in support requests.
builder.Services.AddProblemDetails(options =>
    options.CustomizeProblemDetails = context => context.ProblemDetails.Extensions["traceId"] = context.HttpContext.TraceIdentifier);
builder.Services.AddExceptionHandler<AppExceptionHandler>();

// The setup API is open before anyone can sign in, so each address gets at most 20 calls a minute.
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy(RateLimits.Setup, context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 20, Window = TimeSpan.FromMinutes(1) }));
    options.AddSignInLimit(builder.Configuration);
    options.AddWebsiteEnquiryLimit(builder.Configuration);

    // The customer's quotation link (task 1.9) needs no sign-in: 60 opens an hour per address.
    options.AddPolicy(RateLimits.PublicQuotation, context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 60, Window = TimeSpan.FromHours(1) }));

    // The customer's design links (task D.9): one opening of the 3D page fetches every model and backdrop it uses.
    options.AddPolicy(RateLimits.PublicDesign, context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 600, Window = TimeSpan.FromHours(1) }));
});

// CORS for the website's Enquiry form (task 1.5): any site may post to that one endpoint, without cookies.
// The ERP's own pages need CORS only when they live on their own address (Hosting:AppUrl, split hosting).
builder.Services.AddCors(options => options.AddPolicy(PublicEnquiriesController.CorsPolicy, policy =>
    policy.AllowAnyOrigin().WithMethods("POST").WithHeaders("Content-Type", WebsiteKeyHandler.Header)));
builder.Services.AddAppCors(builder.Configuration);

// Cost fields ([CostField]) are left out of responses for users without See cost (task 0.6).
builder.Services
    .AddControllers(options => options.Filters.AddService<CostVisibilityFilter>())
    .AddJsonOptions(options => options.JsonSerializerOptions.TypeInfoResolver =
        new System.Text.Json.Serialization.Metadata.DefaultJsonTypeInfoResolver { Modifiers = { CostFields.Hide } });
builder.Services.AddOpenApi();

// Sign-in (task 0.5): cookies + JWT, and "signed in" required everywhere unless an endpoint says [AllowAnonymous].
// Registered before AddPersistence so the real signed-in user replaces the "nobody" placeholder.
builder.Services.AddMostrarAuth(builder.Configuration);

// App_Data: saved setup (encrypted), setup key and encryption keys. Never commit it; back it up with the database.
var dataPath = builder.Configuration["Setup:DataPath"] is { Length: > 0 } configuredPath
    ? configuredPath
    : Path.Combine(builder.Environment.ContentRootPath, "App_Data");
builder.Services.AddPersistence(dataPath,
    dpapiMachine: string.Equals(builder.Configuration["DataProtection:Dpapi"], "Machine", StringComparison.OrdinalIgnoreCase));
builder.Services.AddHealthChecks()
    .AddCheck<DatabaseHealthCheck>("database", tags: ["ready"]);

// Task F.50: text answers (JSON, and the screens in a combined release) travel compressed. Safe over HTTPS here: the
// cookies are SameSite=Strict, so another site cannot make requests as the user and measure the sizes, and no token is ever in a body.
builder.Services.AddResponseCompression(options => options.EnableForHttps = true);

var app = builder.Build();

// Until setup is done, print the setup key so whoever runs the server can open the wizard (brief §7.4 step 2).
if (!app.Services.GetRequiredService<SetupConfigStore>().IsLocked)
{
    SetupLog.SetupRequired(app.Logger, app.Services.GetRequiredService<SetupKey>().Value);
}

// Bring the configured database up to the latest migration on start: on in Development, and in Production
// (appsettings.Production.json) so an app update brings its database changes with it (task 5.4). Back up first.
if (app.Configuration.GetValue<bool>("Database:MigrateOnStartup") && app.Services.GetRequiredService<IDatabaseConfig>().Current is not null)
{
    await using var scope = app.Services.CreateAsyncScope();
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    await db.Database.MigrateAsync();

    // Task 5.6: files saved before readable folders move into them once (nothing to do on later starts).
    await Mostrar.Infrastructure.Files.FileLayoutUpgrade.RunAsync(
        db, scope.ServiceProvider.GetRequiredService<Mostrar.Application.Files.IFileStore>(), app.Logger, CancellationToken.None);
}

// Request logging goes first, so it records the final status (403, 404…) after the error handler has run.
app.UseSerilogRequestLogging();

// Expected refusals (404, 403, 400…) handled by AppExceptionHandler are not logged as crashes; real errors still are.
app.UseExceptionHandler(new ExceptionHandlerOptions
{
    SuppressDiagnosticsCallback = context => context.ExceptionHandledBy == Microsoft.AspNetCore.Diagnostics.ExceptionHandledType.ExceptionHandlerService,
});
app.UseStatusCodePages();
app.UseResponseCompression();

// Browser safety headers on every response (task 5.4). HSTS only outside Development, and only over HTTPS.
if (!app.Environment.IsDevelopment())
{
    app.UseHsts();
}

app.Use((context, next) =>
{
    var headers = context.Response.Headers;
    headers.XContentTypeOptions = "nosniff";
    headers.XFrameOptions = "SAMEORIGIN";
    headers["Referrer-Policy"] = "same-origin";
    return next(context);
});

// Combined release (CLAUDE.md "Deployment shape"): the built React app sits in wwwroot. The API-only release
// (split hosting) has no wwwroot, so these steps find nothing and other paths answer 404. Vite gives /assets files
// hashed names, so they are cached for a year; index.html is always re-checked so an update shows at once.
var spaFiles = new StaticFileOptions
{
    OnPrepareResponse = file => file.Context.Response.Headers.CacheControl =
        file.Context.Request.Path.StartsWithSegments("/assets") ? "public,max-age=31536000,immutable" : "no-cache",
};
app.UseSwaggerUI(o => { o.SwaggerEndpoint("/openapi/v1.json", "Mostrar API"); o.DocumentTitle = "Mostrar API"; }); // /swagger, before the React fallback
app.UseDefaultFiles(); // "/" itself serves index.html; the fallback route below never matches an empty path
app.UseStaticFiles(spaFiles);
// Routing after static files: otherwise the index.html fallback is chosen first and /assets files are never served.
app.UseRouting();
app.UseCors(); // before the rate limit, so a browser's pre-check (OPTIONS) doesn't use up an enquiry
if (Hosting.AppOrigin(app.Configuration) is not null)
{
    // Split hosting: a picture first loaded by a plain <img> (no CORS headers) must not be reused from the browser cache
    // by the 3D view's CORS request, or the backdrop stays blank (16 Dec 2026). One allowed origin means CORS adds no Vary.
    app.Use((context, next) =>
    {
        context.Response.Headers.Append(HeaderNames.Vary, "Origin");
        return next(context);
    });
}

app.UseOriginCheck(Hosting.AppOrigin(app.Configuration));
app.UseRateLimiter();

app.UseAuthentication();
app.UseAuthorization();

// Owner's choice (16 Dec 2026): the API description and the Swagger page are on in every environment, live too.
// They only list the endpoints; using one still needs a signed-in user with the permission.
app.MapOpenApi().AllowAnonymous();

app.MapControllers();

// Liveness: 200 "Healthy" whenever the API process is up (the front end's connection dot).
app.MapHealthChecks("/health", new HealthCheckOptions { Predicate = _ => false }).AllowAnonymous();

// Readiness: also checks the database. "Degraded" means no database is configured yet.
app.MapHealthChecks("/health/ready", new HealthCheckOptions { Predicate = check => check.Tags.Contains("ready") }).AllowAnonymous();

// Every other path is a React page, except unknown /api and /health addresses, which stay 404.
app.MapFallbackToFile("{*path:regex(^(?!api/|health).*$)}", "index.html", spaFiles).AllowAnonymous();

await app.RunAsync();

// Lets the integration tests start the API in memory (WebApplicationFactory<Program>).
public partial class Program;
