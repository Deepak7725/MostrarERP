using FluentValidation;
using Mostrar.Application.Validation;

namespace Mostrar.Application.Auth;

// Sign-in and session (task 0.5). The browser never sees the tokens: the API puts them in HttpOnly cookies.

/// <summary><paramref name="Login"/> is an email address or a mobile number (decided 18 Nov 2026).</summary>
public sealed record SignInRequest(string Login, string Password, bool KeepSignedIn);

public sealed record ChangePasswordRequest(string CurrentPassword, string NewPassword);

/// <summary>The signed-in person, for the top bar and the app's start-up check.</summary>
public sealed record SessionUser(
    long Id,
    string FullName,
    string Email,
    string? Mobile,
    bool IsSuperAdmin,
    bool MustChangePassword,
    string? CompanyName,
    string? BranchName,
    IReadOnlyList<string> Roles);

/// <summary>What the API puts in the two cookies. Never returned in a response body.</summary>
public sealed record IssuedTokens(
    string AccessToken,
    DateTime AccessExpiresAtUtc,
    string RefreshToken,
    DateTime RefreshExpiresAtUtc,
    bool IsPersistent);

public sealed record SignInResult(SessionUser User, IssuedTokens Tokens);

/// <summary>Sign-in, session renewal, sign-out and password change.</summary>
public interface IAuthService
{
    /// <summary>Checks the login and password, applying the lock rule. Throws UnauthorizedException (401) when refused.</summary>
    Task<SignInResult> SignInAsync(SignInRequest request, string? device, CancellationToken cancellationToken);

    /// <summary>Swaps a renewal key for a new one plus a fresh access token. Throws UnauthorizedException when the session is over.</summary>
    Task<IssuedTokens> RefreshAsync(string? refreshToken, CancellationToken cancellationToken);

    /// <summary>Ends this device's session. Never fails (signing out twice is fine).</summary>
    Task SignOutAsync(string? refreshToken, CancellationToken cancellationToken);

    /// <summary>
    /// The signed-in user picks a new password. Ends their sessions on every other device and starts a fresh one here
    /// (keeping this device's "keep me signed in" choice).
    /// </summary>
    Task<SignInResult> ChangePasswordAsync(long userId, ChangePasswordRequest request, string? currentRefreshToken, string? device, CancellationToken cancellationToken);

    Task<SessionUser> GetSessionUserAsync(long userId, CancellationToken cancellationToken);
}

/// <summary>Who an access token is for. The token carries only these ids; everything else is looked up.</summary>
public sealed record AccessTokenSubject(long UserId, string FullName, long? CompanyId, long? BranchId, bool IsSuperAdmin, bool MustChangePassword);

/// <summary>Makes the short-lived signed access token (a JWT). Lives in the API, next to the code that checks it.</summary>
public interface IAccessTokenIssuer
{
    (string Token, DateTime ExpiresAtUtc) Issue(AccessTokenSubject subject, DateTime utcNow);
}

/// <summary>
/// Session and lock rules ("Auth" config section). Defaults are the decided values (18 Nov 2026);
/// they can move to Settings later.
/// </summary>
public sealed class AuthOptions
{
    public const string Section = "Auth";

    /// <summary>The access token's life. The app renews it quietly in the background.</summary>
    public int AccessTokenMinutes { get; set; } = 15;

    /// <summary>"Keep me signed in" ticked: sign in again after this many days.</summary>
    public int KeepSignedInDays { get; set; } = 30;

    /// <summary>Not ticked: the cookies end when the browser closes, and the session ends after this many hours anyway.</summary>
    public int SessionHours { get; set; } = 12;

    /// <summary>Spec §2.3: lock after 5 wrong passwords in a row…</summary>
    public int MaxFailedSignIns { get; set; } = 5;

    /// <summary>…for 15 minutes.</summary>
    public int LockoutMinutes { get; set; } = 15;

    /// <summary>
    /// Two browser tabs may renew at the same moment with the same key. A key used again within this many seconds
    /// is treated as that race, not as a copied key.
    /// </summary>
    public int ReuseGraceSeconds { get; set; } = 30;
}

public sealed class SignInRequestValidator : AbstractValidator<SignInRequest>
{
    public SignInRequestValidator()
    {
        RuleFor(x => x.Login).NotEmpty().WithMessage("Enter your email or mobile number.")
            .MaximumLength(200).WithMessage("Use at most 200 characters.");
        RuleFor(x => x.Password).NotEmpty().WithMessage("Enter your password.")
            .MaximumLength(128).WithMessage("Use at most 128 characters.");
    }
}

public sealed class ChangePasswordRequestValidator : AbstractValidator<ChangePasswordRequest>
{
    public ChangePasswordRequestValidator()
    {
        RuleFor(x => x.CurrentPassword).NotEmpty().WithMessage("Enter your current password.");
        RuleFor(x => x.NewPassword).StrongPassword()
            .NotEqual(x => x.CurrentPassword).WithMessage("Choose a password different from the current one.");
    }
}
