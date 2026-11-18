using Microsoft.EntityFrameworkCore.Design;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Migrations.SqlServer;

/// <summary>
/// Used only by the dotnet-ef tool to build SQL Server migrations. Adding a migration does not connect to a database;
/// "database update" uses MOSTRAR_DESIGN_SQLSERVER if set, otherwise the local default instance.
/// </summary>
public sealed class SqlServerDesignTimeFactory : IDesignTimeDbContextFactory<AppDbContext>
{
    public AppDbContext CreateDbContext(string[] args)
    {
        var connection = Environment.GetEnvironmentVariable("MOSTRAR_DESIGN_SQLSERVER")
            ?? "Server=localhost;Database=MostrarErp_Dev;Integrated Security=true;TrustServerCertificate=true";
        return new AppDbContext(DbContextOptionsConfigurator.Build(new DatabaseSettings(DatabaseProvider.SqlServer, connection)));
    }
}
