using Microsoft.Extensions.Configuration;

namespace Mostrar.Infrastructure.Persistence;

/// <summary>
/// Where the database choice comes from. Today: normal .NET configuration (appsettings, user secrets, environment).
/// Task 0.4 replaces it with the encrypted config saved by the first-time setup wizard.
/// </summary>
public interface IDatabaseConfig
{
    /// <summary>The configured database, or null when setup has not been done yet.</summary>
    DatabaseSettings? Current { get; }
}

/// <summary>
/// Reads <c>Database:Provider</c> ("SqlServer" or "PostgreSql") and <c>Database:ConnectionString</c>.
/// Both empty means "not configured"; one without the other is a configuration error.
/// </summary>
public sealed class ConfigurationDatabaseConfig(IConfiguration configuration) : IDatabaseConfig
{
    public DatabaseSettings? Current
    {
        get
        {
            var section = configuration.GetSection("Database");
            var provider = section["Provider"];
            var connectionString = section["ConnectionString"];

            if (string.IsNullOrWhiteSpace(provider) && string.IsNullOrWhiteSpace(connectionString))
            {
                return null;
            }

            if (!Enum.TryParse<DatabaseProvider>(provider, ignoreCase: true, out var parsed) || !Enum.IsDefined(parsed))
            {
                throw new InvalidOperationException("Database:Provider must be \"SqlServer\" or \"PostgreSql\".");
            }

            if (string.IsNullOrWhiteSpace(connectionString))
            {
                throw new InvalidOperationException("Database:ConnectionString is empty.");
            }

            return new DatabaseSettings(parsed, connectionString);
        }
    }
}
