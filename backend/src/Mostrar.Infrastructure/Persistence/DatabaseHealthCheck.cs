using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Diagnostics.HealthChecks;

namespace Mostrar.Infrastructure.Persistence;

/// <summary>Readiness check: is a database configured, and can the API reach it?</summary>
public sealed class DatabaseHealthCheck(IDatabaseConfig config, IServiceScopeFactory scopes) : IHealthCheck
{
    public async Task<HealthCheckResult> CheckHealthAsync(HealthCheckContext context, CancellationToken cancellationToken = default)
    {
        var settings = config.Current;
        if (settings is null)
        {
            return HealthCheckResult.Degraded("No database configured yet (first-time setup not done).");
        }

        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.Database.CanConnectAsync(cancellationToken).ConfigureAwait(false)
            ? HealthCheckResult.Healthy($"Connected to {settings.Provider}.")
            : HealthCheckResult.Unhealthy($"Cannot connect to {settings.Provider}.");
    }
}
