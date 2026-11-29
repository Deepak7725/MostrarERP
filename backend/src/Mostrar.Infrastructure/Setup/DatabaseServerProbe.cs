using System.Data.Common;
using Microsoft.Data.SqlClient;
using Mostrar.Application.Setup;
using Mostrar.Infrastructure.Persistence;
using Npgsql;

namespace Mostrar.Infrastructure.Setup;

/// <summary>
/// Setup-only, provider-specific helpers: build a connection string from the wizard's fields, and check the server
/// before anything is created. This is infrastructure plumbing; business code never talks to the database this way.
/// </summary>
public static class DatabaseServerProbe
{
    private const int TimeoutSeconds = 10;

    public static DatabaseSettings ToSettings(DatabaseConnectionInput input)
    {
        ArgumentNullException.ThrowIfNull(input);
        return input.Provider == "SqlServer"
            ? new DatabaseSettings(DatabaseProvider.SqlServer, SqlServer(input, input.Database))
            : new DatabaseSettings(DatabaseProvider.PostgreSql, PostgreSql(input, input.Database));
    }

    /// <summary>Connects to the server (not the target database) and reports whether the target database exists.</summary>
    public static async Task<(bool Connected, bool DatabaseExists, string Message)> CheckServerAsync(DatabaseConnectionInput input, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(input);
        var isSqlServer = input.Provider == "SqlServer";
        try
        {
            await using DbConnection connection = isSqlServer
                ? new SqlConnection(SqlServer(input, "master"))
                : new NpgsqlConnection(PostgreSql(input, "postgres"));
            await connection.OpenAsync(cancellationToken).ConfigureAwait(false);

            await using var command = connection.CreateCommand();
            command.CommandText = isSqlServer
                ? "SELECT CASE WHEN DB_ID(@name) IS NULL THEN 0 ELSE 1 END"
                : "SELECT COUNT(*) FROM pg_database WHERE datname = @name";
            var parameter = command.CreateParameter();
            parameter.ParameterName = "name";
            parameter.Value = isSqlServer ? input.Database : input.Database.ToLowerInvariant();
            command.Parameters.Add(parameter);
            var exists = Convert.ToInt64(await command.ExecuteScalarAsync(cancellationToken).ConfigureAwait(false), System.Globalization.CultureInfo.InvariantCulture) > 0;

            return (true, exists, exists ? "Connected. The database exists." : "Connected. The database will be created.");
        }
        catch (Exception ex) when (ex is DbException or InvalidOperationException or ArgumentException or TimeoutException)
        {
            // The server's own message (wrong password, host not found…), without the connection string.
            return (false, false, $"Could not connect: {ex.Message}");
        }
    }

    private static string SqlServer(DatabaseConnectionInput input, string database)
    {
        var builder = new SqlConnectionStringBuilder
        {
            DataSource = input.Port is { } port ? $"{input.Server},{port}" : input.Server,
            InitialCatalog = database,
            ConnectTimeout = TimeoutSeconds,
            TrustServerCertificate = input.TrustServerCertificate,
            Encrypt = SqlConnectionEncryptOption.Mandatory,
        };
        if (input.WindowsAuthentication)
        {
            builder.IntegratedSecurity = true;
        }
        else
        {
            builder.UserID = input.Username;
            builder.Password = input.Password;
        }

        return builder.ConnectionString;
    }

    private static string PostgreSql(DatabaseConnectionInput input, string database) =>
        new NpgsqlConnectionStringBuilder
        {
            Host = input.Server,
            Port = input.Port ?? 5432,
            Database = database.ToLowerInvariant(),
            Username = input.Username,
            Password = input.Password,
            Timeout = TimeoutSeconds,
            // Prefer suits local servers without SSL; cloud servers (Neon) refuse it and need Require.
            SslMode = input.RequireSsl ? SslMode.Require : SslMode.Prefer,
        }.ConnectionString;
}
