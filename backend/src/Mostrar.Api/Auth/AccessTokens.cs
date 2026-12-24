using System.Security.Claims;
using System.Security.Cryptography;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using Mostrar.Application.Auth;
using Mostrar.Infrastructure.Setup;

namespace Mostrar.Api.Auth;

/// <summary>Claim names inside the access token. Kept short: the token travels with every request.</summary>
public static class AuthClaims
{
    public const string UserId = "sub";
    public const string Name = "name";
    public const string CompanyId = "cid";
    public const string BranchId = "bid";
    public const string SuperAdmin = "sa";

    /// <summary>Present while the user must still choose a new password; every other API then answers 403.</summary>
    public const string MustChangePassword = "pwd";

    public const string Issuer = "mostrar-erp";
    public const string Audience = "mostrar-erp";
}

/// <summary>
/// The secret that signs access tokens. "Auth:SigningKey" (base64, at least 32 bytes) wins, for several servers
/// sharing one key. Otherwise a random key is made once and kept in App_Data/auth-signing-key.txt, encrypted with
/// Data Protection like the saved connection string. Losing it only signs everyone out, so one this computer cannot read
/// (App_Data copied from another server) is logged and made new (task F.50).
/// </summary>
public sealed partial class SigningKeyStore
{
    private const string Purpose = "Mostrar.Auth.SigningKey.v1";

    public SigningKeyStore(SetupPaths paths, IDataProtectionProvider dataProtection, IConfiguration configuration, ILogger<SigningKeyStore> logger)
    {
        ArgumentNullException.ThrowIfNull(paths);
        ArgumentNullException.ThrowIfNull(dataProtection);
        ArgumentNullException.ThrowIfNull(configuration);

        byte[] key;
        if (configuration["Auth:SigningKey"] is { Length: > 0 } configured)
        {
            key = Convert.FromBase64String(configured);
            if (key.Length < 32)
            {
                throw new InvalidOperationException("Auth:SigningKey must be at least 32 bytes (base64).");
            }
        }
        else
        {
            var protector = dataProtection.CreateProtector(Purpose);
            var file = Path.Combine(paths.DataPath, "auth-signing-key.txt");
            if (File.Exists(file) && TryRead(protector, file, logger) is { } saved)
            {
                key = saved;
            }
            else
            {
                key = RandomNumberGenerator.GetBytes(64);
                Directory.CreateDirectory(paths.DataPath);
                File.WriteAllText(file, protector.Protect(Convert.ToBase64String(key)));
            }
        }

        Key = new SymmetricSecurityKey(key) { KeyId = "mostrar-1" };
    }

    public SymmetricSecurityKey Key { get; }

    private static byte[]? TryRead(IDataProtector protector, string file, ILogger logger)
    {
        try
        {
            return Convert.FromBase64String(protector.Unprotect(File.ReadAllText(file).Trim()));
        }
        catch (Exception ex) when (ex is CryptographicException or FormatException)
        {
            KeyReplaced(logger, file, ex);
            return null;
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "The sign-in key in {File} cannot be read here (App_Data from another server?). A new one was made; saved data is not affected.")]
    private static partial void KeyReplaced(ILogger logger, string file, Exception ex);

    public TokenValidationParameters ValidationParameters() => new()
    {
        ValidIssuer = AuthClaims.Issuer,
        ValidAudience = AuthClaims.Audience,
        IssuerSigningKey = Key,
        ValidAlgorithms = [SecurityAlgorithms.HmacSha256],
        NameClaimType = AuthClaims.Name,
        ClockSkew = TimeSpan.FromSeconds(30),
    };
}

/// <summary>Makes the signed 15-minute access token (HMAC-SHA256 JWT).</summary>
public sealed class AccessTokenIssuer(SigningKeyStore keys, IOptions<AuthOptions> options) : IAccessTokenIssuer
{
    private readonly JsonWebTokenHandler _handler = new();

    public (string Token, DateTime ExpiresAtUtc) Issue(AccessTokenSubject subject, DateTime utcNow)
    {
        ArgumentNullException.ThrowIfNull(subject);
        var expires = utcNow.AddMinutes(options.Value.AccessTokenMinutes);
        var claims = new List<Claim>
        {
            new(AuthClaims.UserId, subject.UserId.ToString(System.Globalization.CultureInfo.InvariantCulture)),
            new(AuthClaims.Name, subject.FullName),
        };
        if (subject.CompanyId is { } company)
        {
            claims.Add(new(AuthClaims.CompanyId, company.ToString(System.Globalization.CultureInfo.InvariantCulture)));
        }

        if (subject.BranchId is { } branch)
        {
            claims.Add(new(AuthClaims.BranchId, branch.ToString(System.Globalization.CultureInfo.InvariantCulture)));
        }

        if (subject.IsSuperAdmin)
        {
            claims.Add(new(AuthClaims.SuperAdmin, "1"));
        }

        if (subject.MustChangePassword)
        {
            claims.Add(new(AuthClaims.MustChangePassword, "1"));
        }

        var token = _handler.CreateToken(new SecurityTokenDescriptor
        {
            Issuer = AuthClaims.Issuer,
            Audience = AuthClaims.Audience,
            Subject = new ClaimsIdentity(claims),
            IssuedAt = utcNow,
            NotBefore = utcNow,
            Expires = expires,
            SigningCredentials = new SigningCredentials(keys.Key, SecurityAlgorithms.HmacSha256),
        });
        return (token, expires);
    }
}
