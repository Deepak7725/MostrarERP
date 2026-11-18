using Mostrar.Domain.Common;

namespace Mostrar.Domain.Identity;

/// <summary>
/// A person who signs in. Super Admins (our team) belong to no company; client users belong to one.
/// Created by first-time setup (task 0.4); sign-in in 0.5; the user screens arrive in 0.8.
/// People sign in with their email or their mobile number (decided 18 Nov 2026), so both are unique.
/// </summary>
public class User : AuditableEntity
{
    public const int FullNameMaxLength = 150;
    public const int EmailMaxLength = 200;
    public const int MobileMaxLength = 20;

    public string FullName { get; private set; } = string.Empty;

    /// <summary>Sign-in name. Stored trimmed and lower-case, unique across the install.</summary>
    public string Email { get; private set; } = string.Empty;

    /// <summary>Stored as 10 digits ("9847012345"), unique across the install, so it can be used to sign in.</summary>
    public string? Mobile { get; private set; }

    /// <summary>Only the hash is stored, never the password.</summary>
    [NotAudited]
    public string PasswordHash { get; private set; } = string.Empty;

    /// <summary>Our development team: hidden from client screens and not changeable by client users.</summary>
    public bool IsSuperAdmin { get; private set; }

    /// <summary>Null for Super Admins.</summary>
    public long? CompanyId { get; private set; }

    public long? DefaultBranchId { get; private set; }

    /// <summary>New users must change their password at first sign-in (spec §2.3).</summary>
    public bool MustChangePassword { get; private set; }

    public bool IsActive { get; private set; } = true;

    public ICollection<UserRole> Roles { get; private set; } = [];

    // Sign-in state (spec §2.3: lock for 15 minutes after 5 wrong passwords; "last login" shown read-only).
    // Only the sign-in service writes these, with single-statement database updates, so signing in does not
    // bump Version, change "updated by" or fill the audit log. Sign-in events go to the server log instead.

    /// <summary>Wrong passwords in a row since the last good sign-in or the last lock.</summary>
    [NotAudited]
    public int FailedSignInCount { get; private set; }

    /// <summary>Set when the account is locked; sign-in is refused until this time passes.</summary>
    [NotAudited]
    public DateTime? LockedUntilUtc { get; private set; }

    [NotAudited]
    public DateTime? LastSignInAtUtc { get; private set; }

    private User()
    {
    }

    public static User SuperAdmin(string fullName, string email, string passwordHash) =>
        new() { FullName = CleanName(fullName), Email = NormalizeEmail(email), PasswordHash = passwordHash, IsSuperAdmin = true };

    public static User ForCompany(long companyId, long? defaultBranchId, string fullName, string email, string? mobile, string passwordHash, bool mustChangePassword) =>
        new()
        {
            CompanyId = companyId,
            DefaultBranchId = defaultBranchId,
            FullName = CleanName(fullName),
            Email = NormalizeEmail(email),
            Mobile = string.IsNullOrWhiteSpace(mobile) ? null : NormalizeMobile(mobile),
            PasswordHash = passwordHash,
            MustChangePassword = mustChangePassword,
        };

    public void AddRole(long roleId) => Roles.Add(new UserRole(roleId));

    /// <summary>The user chose a new password (the caller makes the hash). Clears "must change at first sign-in".</summary>
    public void ChangePassword(string newPasswordHash)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(newPasswordHash);
        PasswordHash = newPasswordHash;
        MustChangePassword = false;
    }

    public bool IsLockedAt(DateTime utcNow) => LockedUntilUtc is { } until && until > utcNow;

    /// <summary>
    /// Indian mobile as 10 digits: spaces and dashes removed, and a leading +91, 91 or 0 dropped,
    /// so "+91 98470 12345", "098470-12345" and "9847012345" are the same login.
    /// Returns null when the text is not a 10-digit mobile number starting 6–9.
    /// </summary>
    public static string? TryNormalizeMobile(string? text)
    {
        if (string.IsNullOrWhiteSpace(text))
        {
            return null;
        }

        var trimmed = text.Trim();
        if (trimmed.Any(c => !char.IsAsciiDigit(c) && c is not (' ' or '-' or '+')))
        {
            return null;
        }

        var digits = new string([.. trimmed.Where(char.IsAsciiDigit)]);
        if (digits.Length == 12 && digits.StartsWith("91", StringComparison.Ordinal))
        {
            digits = digits[2..];
        }
        else if (digits.Length == 11 && digits[0] == '0')
        {
            digits = digits[1..];
        }

        return digits.Length == 10 && digits[0] is >= '6' and <= '9' ? digits : null;
    }

    public static string NormalizeMobile(string mobile) =>
        TryNormalizeMobile(mobile) ?? throw new ArgumentException("Not a 10-digit Indian mobile number.", nameof(mobile));

    /// <summary>Lower-case and trimmed, so "Owner@Mostrar.com " and "owner@mostrar.com" are the same login.</summary>
    public static string NormalizeEmail(string email)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(email);
        var normalized = email.Trim().ToLowerInvariant();
        return normalized.Length > EmailMaxLength ? throw new ArgumentException("Email is too long.", nameof(email)) : normalized;
    }

    private static string CleanName(string name)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(name);
        name = name.Trim();
        return name.Length > FullNameMaxLength ? throw new ArgumentException("Name is too long.", nameof(name)) : name;
    }
}

/// <summary>Which roles a user has (one or more, spec §2.3).</summary>
public class UserRole
{
    public long UserId { get; private set; }

    public long RoleId { get; private set; }

    private UserRole()
    {
    }

    public UserRole(long roleId) => RoleId = roleId;
}

/// <summary>
/// A named set of permissions for one company (spec §2.4). Setup creates Owner, Salesperson and Accounts;
/// the permission grid, data scope and limits arrive in task 0.6.
/// </summary>
public class Role : CompanyEntity
{
    public const int NameMaxLength = 100;
    public const int DescriptionMaxLength = 500;

    public const string Owner = "Owner";
    public const string Salesperson = "Salesperson";
    public const string Accounts = "Accounts";

    public string Name { get; private set; } = string.Empty;

    public string? Description { get; private set; }

    /// <summary>Created by setup. System roles can be edited but not deleted.</summary>
    public bool IsSystem { get; private set; }

    private Role()
    {
    }

    public Role(long companyId, string name, string? description, bool isSystem)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(name);
        CompanyId = companyId;
        Name = name.Trim();
        Description = description;
        IsSystem = isSystem;
    }
}
