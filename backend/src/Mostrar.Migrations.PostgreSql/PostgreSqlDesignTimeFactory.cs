using Microsoft.EntityFrameworkCore.Design;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Migrations.PostgreSql;

/// <summary>
/// Used only by the dotnet-ef tool to build PostgreSQL migrations. Adding a migration does not connect to a database,
/// so no password is needed; "database update" needs MOSTRAR_DESIGN_POSTGRESQL set to a full connection string.
/// </summary>
public sealed class PostgreSqlDesignTimeFactory : IDesignTimeDbContextFactory<AppDbContext>
{
    public AppDbContext CreateDbContext(string[] args)
    {
        var connection = Environment.GetEnvironmentVariable("MOSTRAR_DESIGN_POSTGRESQL")
            ?? "Host=localhost;Port=5432;Database=mostrar_erp_dev;Username=postgres";
        return new AppDbContext(DbContextOptionsConfigurator.Build(new DatabaseSettings(DatabaseProvider.PostgreSql, connection)));
    }
}
