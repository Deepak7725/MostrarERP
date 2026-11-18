using Mostrar.Application.Abstractions;

namespace Mostrar.Infrastructure.Identity;

/// <summary>
/// "Nobody signed in": no user, no company. Used for system work and until login exists (task 0.5),
/// which registers the real signed-in user instead. Sees no company data.
/// </summary>
public sealed class SystemCurrentUser : ICurrentUser
{
    public static readonly SystemCurrentUser Instance = new();

    public long? UserId => null;

    public long? CompanyId => null;

    public long? BranchId => null;

    public bool IsSuperAdmin => false;
}

public sealed class SystemClock : IClock
{
    public static readonly SystemClock Instance = new();

    public DateTime UtcNow => DateTime.UtcNow;
}
