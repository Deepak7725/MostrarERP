using Mostrar.Application.Abstractions;

namespace Mostrar.Tests.Integration.Database;

/// <summary>A signed-in user for tests (login itself arrives in task 0.5).</summary>
public sealed record TestUser(long? UserId, long? CompanyId, long? BranchId = null, bool IsSuperAdmin = false) : ICurrentUser;

/// <summary>A clock frozen at a known time, so audit stamps can be checked exactly.</summary>
public sealed class TestClock(DateTime utcNow) : IClock
{
    public DateTime UtcNow { get; set; } = utcNow;
}
