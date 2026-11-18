namespace Mostrar.Application.Abstractions;

/// <summary>
/// Who is making the request. Drives the company filter, branch defaults and audit stamps.
/// Until login exists (task 0.5) this is the system placeholder: no user, no company.
/// </summary>
public interface ICurrentUser
{
    /// <summary>Null for system work (setup, background jobs, before login).</summary>
    long? UserId { get; }

    /// <summary>The company whose data this user sees. Null = sees no company data.</summary>
    long? CompanyId { get; }

    /// <summary>Default branch for new documents.</summary>
    long? BranchId { get; }

    bool IsSuperAdmin { get; }
}

/// <summary>The current time, in UTC. Replaceable in tests.</summary>
public interface IClock
{
    DateTime UtcNow { get; }
}
