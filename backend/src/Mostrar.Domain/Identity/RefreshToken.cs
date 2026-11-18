namespace Mostrar.Domain.Identity;

/// <summary>
/// One "stay signed in" key for one device (task 0.5). The browser holds the key in a cookie; only its SHA-256 hash
/// is stored here. Each key works once: using it gives the device a new key in the same <see cref="SessionId"/>.
/// If an already-used key comes back later, someone copied it, so the whole session is ended.
///
/// Not an audited record: keys change every 15 minutes per device and would flood the audit log.
/// Sign-in events are written to the server log instead.
/// </summary>
public class RefreshToken
{
    public const int TokenHashLength = 64;
    public const int DeviceMaxLength = 300;

    public long Id { get; private set; }

    public long UserId { get; private set; }

    /// <summary>All keys handed out since one sign-in on one device share this id.</summary>
    public Guid SessionId { get; private set; }

    /// <summary>SHA-256 of the key, as 64 lower-case hex characters.</summary>
    public string TokenHash { get; private set; } = string.Empty;

    /// <summary>"Keep me signed in" was ticked: the cookies outlive the browser window.</summary>
    public bool IsPersistent { get; private set; }

    public DateTime CreatedAtUtc { get; private set; }

    /// <summary>When the session ends and the user must sign in again (same for every key in the session).</summary>
    public DateTime ExpiresAtUtc { get; private set; }

    /// <summary>Set when this key was swapped for a new one.</summary>
    public DateTime? UsedAtUtc { get; private set; }

    /// <summary>Set by sign-out, a password change or a copied key; the key no longer works.</summary>
    public DateTime? RevokedAtUtc { get; private set; }

    /// <summary>Browser description, for a future "where am I signed in" list.</summary>
    public string? Device { get; private set; }

    private RefreshToken()
    {
    }

    public RefreshToken(long userId, Guid sessionId, string tokenHash, bool isPersistent, DateTime createdAtUtc, DateTime expiresAtUtc, string? device)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(tokenHash);
        UserId = userId;
        SessionId = sessionId;
        TokenHash = tokenHash;
        IsPersistent = isPersistent;
        CreatedAtUtc = createdAtUtc;
        ExpiresAtUtc = expiresAtUtc;
        Device = device is { Length: > DeviceMaxLength } ? device[..DeviceMaxLength] : device;
    }

    public bool IsUsable(DateTime utcNow) => UsedAtUtc is null && RevokedAtUtc is null && ExpiresAtUtc > utcNow;

    public void MarkUsed(DateTime utcNow) => UsedAtUtc = utcNow;
}
