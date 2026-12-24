using System.Collections.Concurrent;
using System.Net;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Mostrar.Application.Abstractions;
using Mostrar.Infrastructure.Persistence;
using Npgsql;

namespace Mostrar.Tests.Integration.Database;

/// <summary>
/// Gives each test run one fresh, throwaway database per provider (SQL Server and PostgreSQL), migrated to the latest
/// migration, and drops them at the end. Shared by every test in the "Databases" collection.
///
/// Where the servers are (TestDatabases section; user secrets of this project or environment variables
/// such as TestDatabases__PostgreSqlPassword):
///   TestDatabases:SqlServer          default "Server=localhost;Integrated Security=true;TrustServerCertificate=true"
///   TestDatabases:PostgreSql         default "Host=localhost;Port=5432;Username=postgres"
///   TestDatabases:PostgreSqlPassword added to the PostgreSQL connection when set
/// Later, a Testcontainers-based source can replace these (for CI) without changing any test.
/// </summary>
public sealed class DatabasesFixture : IAsyncLifetime
{
    private readonly IConfiguration _config = new ConfigurationBuilder()
        .AddUserSecrets(typeof(DatabasesFixture).Assembly, optional: true)
        .AddEnvironmentVariables()
        .Build();

    private readonly string _runId = Guid.NewGuid().ToString("N")[..8];
    private readonly ConcurrentDictionary<DatabaseProvider, Lazy<Task<DatabaseSettings>>> _databases = new();

    /// <summary>Settings for this run's database on the given provider (created and migrated on first use).</summary>
    public Task<DatabaseSettings> GetAsync(DatabaseProvider provider) =>
        _databases.GetOrAdd(provider, p => new Lazy<Task<DatabaseSettings>>(() => CreateAsync(p))).Value;

    /// <summary>
    /// A new DbContext on this run's database for the provider, acting as <paramref name="user"/>
    /// (default: the system user, which sees no company data). Dispose it after use.
    /// </summary>
    public async Task<AppDbContext> CreateContextAsync(DatabaseProvider provider, ICurrentUser? user = null, IClock? clock = null) =>
        new(DbContextOptionsConfigurator.Build(await GetAsync(provider).ConfigureAwait(false)), user, clock);

    /// <summary>
    /// Runs two saves at the same moment: rows both write near the end are held until each save has gone as far as it can, so
    /// without a lock both have already passed their checks. Answers with 200 first when only one of them succeeded.
    /// </summary>
    public async Task<HttpStatusCode[]> AtOnceAsync(DatabaseProvider provider, Func<AppDbContext, Task> hold, params Func<Task<HttpResponseMessage>>[] saves)
    {
        await using var db = await CreateContextAsync(provider);
        await using var tx = await db.Database.BeginTransactionAsync();
        await hold(db);
        var running = saves.Select(save => Task.Run(save)).ToList();
        await Task.Delay(TimeSpan.FromSeconds(2));
        await tx.CommitAsync();
        var responses = await Task.WhenAll(running);
        return [.. responses.Select(r => r.StatusCode).Order()];
    }

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync()
    {
        foreach (var (_, lazy) in _databases)
        {
            if (!lazy.IsValueCreated || !lazy.Value.IsCompletedSuccessfully)
            {
                continue;
            }

            await using var db = new AppDbContext(DbContextOptionsConfigurator.Build(lazy.Value.Result));
            await db.Database.EnsureDeletedAsync().ConfigureAwait(false);
        }
    }

    private async Task<DatabaseSettings> CreateAsync(DatabaseProvider provider)
    {
        var settings = new DatabaseSettings(provider, BuildConnectionString(provider));
        try
        {
            await using var db = new AppDbContext(DbContextOptionsConfigurator.Build(settings));

            // Creating a database can be slow on a cold server (seen once: over 30s on SQL Server just after a restart).
            db.Database.SetCommandTimeout(TimeSpan.FromMinutes(2));
            await db.Database.MigrateAsync().ConfigureAwait(false);
            return settings;
        }
        catch (Exception ex) when (ex is SqlException or NpgsqlException or InvalidOperationException)
        {
            throw new InvalidOperationException(
                $"Could not create the {provider} test database. Check that the server is running and the TestDatabases settings " +
                "(see DatabasesFixture) are right. For PostgreSQL, store the password once with: " +
                "dotnet user-secrets set \"TestDatabases:PostgreSqlPassword\" \"<password>\" --project tests/Mostrar.Tests.Integration",
                ex);
        }
    }

    private string BuildConnectionString(DatabaseProvider provider)
    {
        var databaseName = $"mostrar_test_{_runId}";
        switch (provider)
        {
            case DatabaseProvider.SqlServer:
                return new SqlConnectionStringBuilder(
                    _config["TestDatabases:SqlServer"] ?? "Server=localhost;Integrated Security=true;TrustServerCertificate=true")
                {
                    InitialCatalog = databaseName,
                }.ConnectionString;

            case DatabaseProvider.PostgreSql:
                var builder = new NpgsqlConnectionStringBuilder(
                    _config["TestDatabases:PostgreSql"] ?? "Host=localhost;Port=5432;Username=postgres")
                {
                    Database = databaseName,
                };
                var password = _config["TestDatabases:PostgreSqlPassword"];
                if (!string.IsNullOrEmpty(password))
                {
                    builder.Password = password;
                }

                return builder.ConnectionString;

            default:
                throw new ArgumentOutOfRangeException(nameof(provider), provider, null);
        }
    }
}

/// <summary>Tests that need a real database join this collection and take <see cref="DatabasesFixture"/>.</summary>
[CollectionDefinition(Name)]
public sealed class DatabasesGroup : ICollectionFixture<DatabasesFixture>
{
    public const string Name = "Databases";
}

/// <summary>Use with [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))] to run a test on each database.</summary>
public static class BothDatabases
{
    public static TheoryData<DatabaseProvider> Providers => new() { DatabaseProvider.SqlServer, DatabaseProvider.PostgreSql };
}
