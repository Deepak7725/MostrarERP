using System.Globalization;
using System.Security.Claims;
using Mostrar.Application.Abstractions;

namespace Mostrar.Api.Auth;

/// <summary>
/// The signed-in person for this request, read from the access token's claims (no database call).
/// Outside a request, or before sign-in, it is "nobody": no user, no company, so no company data is visible.
/// </summary>
public sealed class HttpCurrentUser(IHttpContextAccessor accessor) : ICurrentUser
{
    private ClaimsPrincipal? Principal => accessor.HttpContext?.User is { Identity.IsAuthenticated: true } user ? user : null;

    public long? UserId => Read(AuthClaims.UserId);

    public long? CompanyId => Read(AuthClaims.CompanyId);

    public long? BranchId => Read(AuthClaims.BranchId);

    public bool IsSuperAdmin => Principal?.HasClaim(AuthClaims.SuperAdmin, "1") ?? false;

    private long? Read(string claim) =>
        Principal?.FindFirst(claim)?.Value is { } value && long.TryParse(value, NumberStyles.None, CultureInfo.InvariantCulture, out var id) ? id : null;
}
