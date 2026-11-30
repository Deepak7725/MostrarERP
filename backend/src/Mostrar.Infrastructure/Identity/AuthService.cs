using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Auth;
using Mostrar.Application.Errors;
using Mostrar.Domain.Identity;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Infrastructure.Identity;

/// <summary>
/// Sign-in, quiet renewal, sign-out and password change (task 0.5, spec §2.3).
///
/// - Sign in with email or mobile number. A wrong login and a wrong password get the same message, so nobody can
///   find out which accounts exist. 5 wrong passwords in a row lock the account for 15 minutes.
/// - The lock counters and "last sign-in" are written with single-statement updates (no audit row, no Version bump,
///   and parallel guesses cannot slip past the count).
/// - Renewal keys work once. A key that comes back after it was swapped (outside a short grace for two tabs renewing
///   together) means it was copied, so the whole session is ended.
/// </summary>
internal sealed class AuthService(
    AppDbContext db,
    IPasswordHasher hasher,
    IAccessTokenIssuer accessTokens,
    IClock clock,
    IOptions<AuthOptions> options,
    ILogger<AuthService> logger) : IAuthService
{
    public const string WrongLoginMessage = "Email, mobile number or password is wrong.";

    private static string? _dummyHash;
    private readonly AuthOptions _options = options.Value;

    public async Task<SignInResult> SignInAsync(SignInRequest request, string? device, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var now = clock.UtcNow;
        var user = await FindByLoginAsync(request.Login, cancellationToken).ConfigureAwait(false);

        if (user is null)
        {
            // Spend the same time as a real check, so the answer's speed does not reveal whether the account exists.
            hasher.Verify(_dummyHash ??= hasher.Hash("not-a-real-password-1"), request.Password);
            AuthLog.UnknownLogin(logger);
            throw new UnauthorizedException(WrongLoginMessage, "wrong-login");
        }

        if (user.IsLockedAt(now))
        {
            AuthLog.LockedAttempt(logger, user.Id);
            throw Locked();
        }

        if (!hasher.Verify(user.PasswordHash, request.Password))
        {
            await RecordFailureAsync(user.Id, now, cancellationToken).ConfigureAwait(false);
        }

        if (!user.IsActive)
        {
            AuthLog.InactiveAttempt(logger, user.Id);
            throw new UnauthorizedException("Your account is switched off. Ask your Owner to switch it on.", "inactive");
        }

        await db.Users.Where(u => u.Id == user.Id).ExecuteUpdateAsync(
            s => s.SetProperty(u => u.FailedSignInCount, 0)
                .SetProperty(u => u.LockedUntilUtc, (DateTime?)null)
                .SetProperty(u => u.LastSignInAtUtc, now),
            cancellationToken).ConfigureAwait(false);

        // Housekeeping: forget this user's sessions that have ended.
        await db.RefreshTokens.Where(t => t.UserId == user.Id && t.ExpiresAtUtc < now)
            .ExecuteDeleteAsync(cancellationToken).ConfigureAwait(false);

        var tokens = await StartSessionAsync(user, request.KeepSignedIn, device, now, cancellationToken).ConfigureAwait(false);
        AuthLog.SignedIn(logger, user.Id, request.KeepSignedIn);
        return new SignInResult(await BuildSessionUserAsync(user, cancellationToken).ConfigureAwait(false), tokens);
    }

    public async Task<IssuedTokens> RefreshAsync(string? refreshToken, CancellationToken cancellationToken)
    {
        var now = clock.UtcNow;
        var token = await FindTokenAsync(refreshToken, cancellationToken).ConfigureAwait(false);
        if (token is null || token.RevokedAtUtc is not null || token.ExpiresAtUtc <= now)
        {
            throw SessionEnded();
        }

        if (token.UsedAtUtc is { } usedAt && now - usedAt > TimeSpan.FromSeconds(_options.ReuseGraceSeconds))
        {
            // An old key came back: someone has a copy. End the session on every device that shares it.
            await RevokeSessionAsync(token.SessionId, now, cancellationToken).ConfigureAwait(false);
            AuthLog.ReusedKey(logger, token.UserId);
            throw SessionEnded();
        }

        var user = await db.Users.AsNoTracking().SingleOrDefaultAsync(u => u.Id == token.UserId, cancellationToken).ConfigureAwait(false);
        if (user is null || !user.IsActive)
        {
            await RevokeSessionAsync(token.SessionId, now, cancellationToken).ConfigureAwait(false);
            throw SessionEnded();
        }

        if (token.UsedAtUtc is null)
        {
            await db.RefreshTokens.Where(t => t.Id == token.Id && t.UsedAtUtc == null)
                .ExecuteUpdateAsync(s => s.SetProperty(t => t.UsedAtUtc, now), cancellationToken).ConfigureAwait(false);
        }

        // Same session, same end time: renewing never makes a session last longer than the sign-in allowed.
        var (raw, hash) = NewKey();
        db.RefreshTokens.Add(new RefreshToken(user.Id, token.SessionId, hash, token.IsPersistent, now, token.ExpiresAtUtc, token.Device));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);

        var (access, accessExpires) = accessTokens.Issue(Subject(user), now);
        return new IssuedTokens(access, accessExpires, raw, token.ExpiresAtUtc, token.IsPersistent);
    }

    public async Task SignOutAsync(string? refreshToken, CancellationToken cancellationToken)
    {
        var token = await FindTokenAsync(refreshToken, cancellationToken).ConfigureAwait(false);
        if (token is not null)
        {
            await RevokeSessionAsync(token.SessionId, clock.UtcNow, cancellationToken).ConfigureAwait(false);
            AuthLog.SignedOut(logger, token.UserId);
        }
    }

    public async Task<SignInResult> ChangePasswordAsync(
        long userId,
        ChangePasswordRequest request,
        string? currentRefreshToken,
        string? device,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var now = clock.UtcNow;
        var user = await db.Users.SingleOrDefaultAsync(u => u.Id == userId, cancellationToken).ConfigureAwait(false)
            ?? throw SessionEnded();

        if (!hasher.Verify(user.PasswordHash, request.CurrentPassword))
        {
            throw new InputValidationException("currentPassword", "This is not your current password.");
        }

        var current = await FindTokenAsync(currentRefreshToken, cancellationToken).ConfigureAwait(false);
        var keepSignedIn = current is { IsPersistent: true } && current.UserId == userId;

        // The new password, the end of every old session and this device's new session are saved together.
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken).ConfigureAwait(false);
        user.ChangePassword(hasher.Hash(request.NewPassword));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await db.RefreshTokens.Where(t => t.UserId == userId && t.RevokedAtUtc == null)
            .ExecuteUpdateAsync(s => s.SetProperty(t => t.RevokedAtUtc, now), cancellationToken).ConfigureAwait(false);
        var tokens = await StartSessionAsync(user, keepSignedIn, device, now, cancellationToken).ConfigureAwait(false);
        await transaction.CommitAsync(cancellationToken).ConfigureAwait(false);

        AuthLog.PasswordChanged(logger, userId);
        return new SignInResult(await BuildSessionUserAsync(user, cancellationToken).ConfigureAwait(false), tokens);
    }

    public async Task<SessionUser> GetSessionUserAsync(long userId, CancellationToken cancellationToken)
    {
        var user = await db.Users.AsNoTracking().SingleOrDefaultAsync(u => u.Id == userId && u.IsActive, cancellationToken).ConfigureAwait(false)
            ?? throw SessionEnded();
        return await BuildSessionUserAsync(user, cancellationToken).ConfigureAwait(false);
    }

    private async Task<User?> FindByLoginAsync(string login, CancellationToken cancellationToken)
    {
        login = login.Trim();
        if (login.Contains('@', StringComparison.Ordinal))
        {
            var email = login.ToLowerInvariant();
            return await db.Users.AsNoTracking().SingleOrDefaultAsync(u => u.Email == email, cancellationToken).ConfigureAwait(false);
        }

        var mobile = User.TryNormalizeMobile(login);
        return mobile is null
            ? null
            : await db.Users.AsNoTracking().SingleOrDefaultAsync(u => u.Mobile == mobile, cancellationToken).ConfigureAwait(false);
    }

    /// <summary>Counts a wrong password and locks the account at the limit. Always throws.</summary>
    private async Task RecordFailureAsync(long userId, DateTime now, CancellationToken cancellationToken)
    {
        await db.Users.Where(u => u.Id == userId)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.FailedSignInCount, u => u.FailedSignInCount + 1), cancellationToken)
            .ConfigureAwait(false);

        // Lock and start counting again from zero, so after the lock ends the user gets 5 fresh tries.
        var lockedUntil = now.AddMinutes(_options.LockoutMinutes);
        var locked = await db.Users.Where(u => u.Id == userId && u.FailedSignInCount >= _options.MaxFailedSignIns)
            .ExecuteUpdateAsync(
                s => s.SetProperty(u => u.LockedUntilUtc, (DateTime?)lockedUntil).SetProperty(u => u.FailedSignInCount, 0),
                cancellationToken)
            .ConfigureAwait(false);

        if (locked > 0)
        {
            AuthLog.AccountLocked(logger, userId, _options.LockoutMinutes);
            throw Locked();
        }

        AuthLog.WrongPassword(logger, userId);
        throw new UnauthorizedException(WrongLoginMessage, "wrong-login");
    }

    private async Task<IssuedTokens> StartSessionAsync(User user, bool keepSignedIn, string? device, DateTime now, CancellationToken cancellationToken)
    {
        var expires = keepSignedIn ? now.AddDays(_options.KeepSignedInDays) : now.AddHours(_options.SessionHours);
        var (raw, hash) = NewKey();
        db.RefreshTokens.Add(new RefreshToken(user.Id, Guid.NewGuid(), hash, keepSignedIn, now, expires, device));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);

        var (access, accessExpires) = accessTokens.Issue(Subject(user), now);
        return new IssuedTokens(access, accessExpires, raw, expires, keepSignedIn);
    }

    private async Task<RefreshToken?> FindTokenAsync(string? raw, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(raw) || raw.Length > 200)
        {
            return null;
        }

        var hash = HashKey(raw);
        return await db.RefreshTokens.AsNoTracking().SingleOrDefaultAsync(t => t.TokenHash == hash, cancellationToken).ConfigureAwait(false);
    }

    private Task<int> RevokeSessionAsync(Guid sessionId, DateTime now, CancellationToken cancellationToken) =>
        db.RefreshTokens.Where(t => t.SessionId == sessionId && t.RevokedAtUtc == null)
            .ExecuteUpdateAsync(s => s.SetProperty(t => t.RevokedAtUtc, now), cancellationToken);

    private async Task<SessionUser> BuildSessionUserAsync(User user, CancellationToken cancellationToken)
    {
        // Sign-in happens before the request has a company, so the company filter would hide the user's own
        // roles and branch. It is skipped here only, and each query is limited to the user's own company instead.
        var roles = user.CompanyId is null
            ? []
            : await db.UserRoles.Where(ur => ur.UserId == user.Id)
                .Join(db.Roles.IgnoreQueryFilters([AppDbContext.CompanyFilter]).Where(r => r.CompanyId == user.CompanyId), ur => ur.RoleId, r => r.Id, (_, r) => r.Name)
                .OrderBy(name => name)
                .ToListAsync(cancellationToken).ConfigureAwait(false);

        var companyName = user.CompanyId is null
            ? null
            : await db.Companies.Where(c => c.Id == user.CompanyId).Select(c => c.Name).SingleOrDefaultAsync(cancellationToken).ConfigureAwait(false);

        var branchName = user.DefaultBranchId is null
            ? null
            : await db.Branches.IgnoreQueryFilters([AppDbContext.CompanyFilter])
                .Where(b => b.Id == user.DefaultBranchId && b.CompanyId == user.CompanyId)
                .Select(b => b.Name).SingleOrDefaultAsync(cancellationToken).ConfigureAwait(false);

        return new SessionUser(user.Id, user.FullName, user.Email, user.Mobile, user.IsSuperAdmin, user.MustChangePassword, companyName, branchName, roles);
    }

    private static AccessTokenSubject Subject(User user) =>
        new(user.Id, user.FullName, user.CompanyId, user.DefaultBranchId, user.IsSuperAdmin, user.MustChangePassword);

    /// <summary>A new random key (256 bits, URL-safe) and its hash for storage.</summary>
    private static (string Raw, string Hash) NewKey()
    {
        var raw = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)).TrimEnd('=').Replace('+', '-').Replace('/', '_');
        return (raw, HashKey(raw));
    }

    private static string HashKey(string raw) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(raw)));

    private UnauthorizedException Locked() =>
        new($"Too many tries. Try again in {_options.LockoutMinutes} minutes.", "locked");

    private static UnauthorizedException SessionEnded() =>
        new("Your session has ended. Please sign in again.", "session-ended");
}

internal static partial class AuthLog
{
    [LoggerMessage(Level = LogLevel.Information, Message = "User {UserId} signed in (keep signed in: {KeepSignedIn})")]
    public static partial void SignedIn(ILogger logger, long userId, bool keepSignedIn);

    [LoggerMessage(Level = LogLevel.Information, Message = "User {UserId} signed out")]
    public static partial void SignedOut(ILogger logger, long userId);

    [LoggerMessage(Level = LogLevel.Information, Message = "User {UserId} changed their password; their other sessions were ended")]
    public static partial void PasswordChanged(ILogger logger, long userId);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Sign-in refused: unknown email or mobile number")]
    public static partial void UnknownLogin(ILogger logger);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Sign-in refused for user {UserId}: wrong password")]
    public static partial void WrongPassword(ILogger logger, long userId);

    [LoggerMessage(Level = LogLevel.Warning, Message = "User {UserId} locked for {Minutes} minutes after too many wrong passwords")]
    public static partial void AccountLocked(ILogger logger, long userId, int minutes);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Sign-in refused for user {UserId}: account is locked")]
    public static partial void LockedAttempt(ILogger logger, long userId);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Sign-in refused for user {UserId}: account is switched off")]
    public static partial void InactiveAttempt(ILogger logger, long userId);

    [LoggerMessage(Level = LogLevel.Warning, Message = "A used sign-in key for user {UserId} came back; that session was ended on every device")]
    public static partial void ReusedKey(ILogger logger, long userId);
}
