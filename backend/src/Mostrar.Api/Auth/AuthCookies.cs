using Mostrar.Application.Auth;

namespace Mostrar.Api.Auth;

/// <summary>
/// The two sign-in cookies. HttpOnly (page scripts cannot read them) and SameSite=Strict (other sites cannot make the
/// browser send them), which works because the API and the app share one address, or with split hosting two addresses
/// under one parent domain (same site; CLAUDE.md "Deployment shape"). Host-only: they belong to the API's address.
/// Secure whenever the request came over HTTPS (production must use HTTPS).
///
/// - Access cookie: the 15-minute token, sent with every API call.
/// - Renewal cookie: sent only to /api/auth, where it is swapped for new tokens.
/// "Keep me signed in" makes both outlive the browser window; otherwise they end when the browser closes.
/// </summary>
public static class AuthCookies
{
    public const string Access = "mostrar_at";
    public const string Refresh = "mostrar_rt";
    public const string RefreshPath = "/api/auth";

    public static void Write(HttpResponse response, IssuedTokens tokens)
    {
        ArgumentNullException.ThrowIfNull(response);
        ArgumentNullException.ThrowIfNull(tokens);
        var secure = response.HttpContext.Request.IsHttps;
        response.Cookies.Append(Access, tokens.AccessToken, Options("/", secure, tokens.IsPersistent ? tokens.AccessExpiresAtUtc : null));
        response.Cookies.Append(Refresh, tokens.RefreshToken, Options(RefreshPath, secure, tokens.IsPersistent ? tokens.RefreshExpiresAtUtc : null));
    }

    public static void Clear(HttpResponse response)
    {
        ArgumentNullException.ThrowIfNull(response);
        var secure = response.HttpContext.Request.IsHttps;
        response.Cookies.Delete(Access, Options("/", secure, null));
        response.Cookies.Delete(Refresh, Options(RefreshPath, secure, null));
    }

    private static CookieOptions Options(string path, bool secure, DateTime? expiresUtc) => new()
    {
        HttpOnly = true,
        Secure = secure,
        SameSite = SameSiteMode.Strict,
        Path = path,
        IsEssential = true,
        Expires = expiresUtc is { } e ? new DateTimeOffset(e, TimeSpan.Zero) : null,
    };
}
