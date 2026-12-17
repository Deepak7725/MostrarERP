using Microsoft.EntityFrameworkCore;

namespace Mostrar.Infrastructure.Persistence;

/// <summary>
/// The ONE place that knows which EF provider to use (CLAUDE.md database rule 1 and 2).
/// The API, the design-time factories and the integration tests all go through here.
/// </summary>
public static class DbContextOptionsConfigurator
{
    public const string SqlServerMigrationsAssembly = "Mostrar.Migrations.SqlServer";
    public const string PostgreSqlMigrationsAssembly = "Mostrar.Migrations.PostgreSql";

    public static DbContextOptionsBuilder Configure(DbContextOptionsBuilder builder, DatabaseSettings settings)
    {
        ArgumentNullException.ThrowIfNull(builder);
        ArgumentNullException.ThrowIfNull(settings);

        // No automatic retry strategy: the save pipeline wraps each save and its audit rows in one transaction,
        // which EF's retrying execution strategies do not allow. Failed requests are retried by the caller instead.
        builder.AddInterceptors(SoftDeleteGuard.Instance);
        return settings.Provider switch
        {
            DatabaseProvider.SqlServer => builder.UseSqlServer(
                settings.ConnectionString,
                sql => sql.MigrationsAssembly(SqlServerMigrationsAssembly)),
            DatabaseProvider.PostgreSql => builder.UseNpgsql(
                settings.ConnectionString,
                pg => pg.MigrationsAssembly(PostgreSqlMigrationsAssembly)),
            _ => throw new ArgumentOutOfRangeException(nameof(settings), settings.Provider, "Unknown database provider."),
        };
    }

    public static DbContextOptions<AppDbContext> Build(DatabaseSettings settings)
    {
        var builder = new DbContextOptionsBuilder<AppDbContext>();
        Configure(builder, settings);
        return builder.Options;
    }
}
