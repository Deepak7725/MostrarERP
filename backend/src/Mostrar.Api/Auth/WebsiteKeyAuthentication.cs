using System.Globalization;
using System.Security.Claims;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Options;
using Mostrar.Application.Website;

namespace Mostrar.Api.Auth;

/// <summary>
/// The website's Enquiry form (task 1.5) signs in with the enquiry key from Settings → Website, sent in the X-Api-Key header.
/// The key gives a "company only" identity: no person, so only the enquiry endpoint (which asks for this scheme) accepts it.
/// </summary>
public sealed class WebsiteKeyHandler(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    public const string SchemeName = "WebsiteKey";
    public const string Header = "X-Api-Key";

    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        if (Request.Headers[Header].ToString() is not { Length: > 0 } key)
        {
            return AuthenticateResult.NoResult();
        }

        var companyId = await Context.RequestServices.GetRequiredService<IWebsiteEnquiryService>().FindCompanyAsync(key, Context.RequestAborted);
        if (companyId is null)
        {
            return AuthenticateResult.Fail("Unknown website key.");
        }

        var identity = new ClaimsIdentity([new Claim(AuthClaims.CompanyId, companyId.Value.ToString(CultureInfo.InvariantCulture))], SchemeName);
        return AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), SchemeName));
    }
}
