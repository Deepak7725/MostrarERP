using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Mostrar.Application.Setup;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Masters;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Setup;
using Npgsql;

namespace Mostrar.Tests.Integration.Setup;

/// <summary>
/// Task 0.4 "Done when": the wizard's API sets up SQL Server, and separately PostgreSQL, on a fresh install;
/// afterwards the setup API returns Not found; a wrong setup key is refused.
/// Each run uses a brand-new database name and its own App_Data folder, then removes both.
/// </summary>
public class SetupTests
{
    [Fact]
    public async Task Fresh_install_requires_setup()
    {
        using var api = new TestApiFactory();
        using var client = api.CreateClient();

        var status = await client.GetFromJsonAsync<SetupStatus>(new Uri("/api/setup/status", UriKind.Relative));

        Assert.True(status!.SetupRequired);
    }

    [Fact]
    public async Task Wrong_setup_key_is_refused()
    {
        using var api = new TestApiFactory();
        using var client = api.CreateClient();
        var request = Request(DatabaseProvider.SqlServer, NewDatabaseName()) with { SetupKey = "WRONG-KEY0-WRONG-KEY0" };

        using var complete = await client.PostAsJsonAsync(new Uri("/api/setup/complete", UriKind.Relative), request);
        using var test = await client.PostAsJsonAsync(
            new Uri("/api/setup/test-connection", UriKind.Relative),
            new TestConnectionRequest("WRONG-KEY0-WRONG-KEY0", request.Database));

        Assert.Equal(HttpStatusCode.Forbidden, complete.StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, test.StatusCode);

        using var wrong = await client.PostAsJsonAsync(new Uri("/api/setup/verify-key", UriKind.Relative), new VerifyKeyRequest("WRONG-KEY0-WRONG-KEY0"));
        Assert.Equal(HttpStatusCode.Forbidden, wrong.StatusCode);

        // The right key passes, ignoring case and spaces.
        using var right = await client.PostAsJsonAsync(new Uri("/api/setup/verify-key", UriKind.Relative), new VerifyKeyRequest(" test-key1 test-key2 test-key3 "));
        Assert.Equal(HttpStatusCode.NoContent, right.StatusCode);
    }

    [Fact]
    public async Task Bad_input_comes_back_as_field_errors()
    {
        using var api = new TestApiFactory();
        using var client = api.CreateClient();
        var good = Request(DatabaseProvider.SqlServer, NewDatabaseName());
        var bad = good with
        {
            Company = good.Company with { Gstin = "33ABCDE1234F1Z0" },
            Owner = good.Owner with { Password = "short", Mobile = "12345" },
        };

        using var response = await client.PostAsJsonAsync(new Uri("/api/setup/complete", UriKind.Relative), bad);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ValidationProblemDetails>();
        Assert.Contains("company.gstin", problem!.Errors.Keys);
        Assert.Contains("owner.password", problem.Errors.Keys);
        Assert.Contains("owner.mobile", problem.Errors.Keys);
    }

    [Theory]
    [MemberData(nameof(Database.BothDatabases.Providers), MemberType = typeof(Database.BothDatabases))]
    public async Task Setup_creates_everything_then_locks(DatabaseProvider provider)
    {
        using var api = new TestApiFactory();
        using var client = api.CreateClient();
        var request = Request(provider, NewDatabaseName());
        var settings = DatabaseServerProbe.ToSettings(request.Database);

        try
        {
            // Test connection: the server answers, the database does not exist yet.
            using var test = await client.PostAsJsonAsync(new Uri("/api/setup/test-connection", UriKind.Relative), new TestConnectionRequest(request.SetupKey, request.Database));
            var tested = await test.Content.ReadFromJsonAsync<TestConnectionResult>();
            Assert.True(tested!.Connected, tested.Message);
            Assert.False(tested.DatabaseExists);

            using var complete = await client.PostAsJsonAsync(new Uri("/api/setup/complete", UriKind.Relative), request);
            Assert.Equal(HttpStatusCode.NoContent, complete.StatusCode);

            // Locked: every setup endpoint is gone, and the database is ready.
            Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(new Uri("/api/setup/status", UriKind.Relative))).StatusCode);
            using var again = await client.PostAsJsonAsync(new Uri("/api/setup/complete", UriKind.Relative), request);
            Assert.Equal(HttpStatusCode.NotFound, again.StatusCode);

            // Even an empty or broken body gets 404, not a validation error: the lock is checked first.
            foreach (var path in new[] { "complete", "test-connection", "verify-key" })
            {
                using var empty = await client.PostAsync(new Uri($"/api/setup/{path}", UriKind.Relative), JsonContent.Create(new { }));
                Assert.Equal(HttpStatusCode.NotFound, empty.StatusCode);
            }
            Assert.Equal("Healthy", await client.GetStringAsync(new Uri("/health/ready", UriKind.Relative)));

            // Saved config is encrypted; the setup key file is gone.
            var saved = await File.ReadAllTextAsync(Path.Combine(api.DataPath, "setup.json"));
            Assert.DoesNotContain(request.Database.Database.ToLowerInvariant(), saved.ToLowerInvariant(), StringComparison.Ordinal);
            Assert.False(File.Exists(Path.Combine(api.DataPath, "setup-key.txt")));

            // Defaults and logins are in the database.
            await using var db = new AppDbContext(DbContextOptionsConfigurator.Build(settings));
            var company = await db.Companies.SingleAsync();
            Assert.Equal("Mostrar Pack", company.Name);
            Assert.Equal("33ABCDE1234F1Z7", company.Gstin);

            var all = db.Roles.IgnoreQueryFilters([AppDbContext.CompanyFilter]);
            Assert.Equal([Role.Accounts, Role.Owner, Role.Salesperson], await all.Select(r => r.Name).OrderBy(n => n).ToListAsync());

            var rates = await db.TaxRates.IgnoreQueryFilters([AppDbContext.CompanyFilter]).OrderBy(r => r.SortOrder).ToListAsync();
            Assert.Equal([0m, 5m, 18m, 40m], rates.Where(r => r.IsActive).Select(r => r.RatePercent));
            Assert.Equal([12m, 28m], rates.Where(r => !r.IsActive).Select(r => r.RatePercent));

            Assert.Equal(6, await db.MasterItems.IgnoreQueryFilters([AppDbContext.CompanyFilter]).CountAsync(m => m.List == MasterList.Unit));
            Assert.Equal(7, await db.ProductionStages.IgnoreQueryFilters([AppDbContext.CompanyFilter]).CountAsync());

            var users = await db.Users.Include(u => u.Roles).OrderBy(u => u.Id).ToListAsync();
            Assert.Equal(2, users.Count);
            Assert.True(users[0].IsSuperAdmin);
            Assert.Null(users[0].CompanyId);
            Assert.Equal("owner@mostrarpack.com", users[1].Email);
            Assert.True(users[1].MustChangePassword);
            Assert.Single(users[1].Roles);
            Assert.DoesNotContain("Owner#2026", users[1].PasswordHash, StringComparison.Ordinal);
            Assert.True(new Infrastructure.Identity.PasswordHasher().Verify(users[1].PasswordHash, "Owner#2026"));
        }
        finally
        {
            await using var cleanup = new AppDbContext(DbContextOptionsConfigurator.Build(settings));
            await cleanup.Database.EnsureDeletedAsync();
        }
    }

    [Theory]
    [MemberData(nameof(Database.BothDatabases.Providers), MemberType = typeof(Database.BothDatabases))]
    public async Task Database_with_users_is_refused(DatabaseProvider provider)
    {
        var request = Request(provider, NewDatabaseName());
        var settings = DatabaseServerProbe.ToSettings(request.Database);
        try
        {
            using (var first = new TestApiFactory())
            using (var client = first.CreateClient())
            {
                using var done = await client.PostAsJsonAsync(new Uri("/api/setup/complete", UriKind.Relative), request);
                Assert.Equal(HttpStatusCode.NoContent, done.StatusCode);
            }

            // A second, fresh install pointed at the same database must not overwrite it.
            using var second = new TestApiFactory();
            using var client2 = second.CreateClient();
            using var test = await client2.PostAsJsonAsync(new Uri("/api/setup/test-connection", UriKind.Relative), new TestConnectionRequest(request.SetupKey, request.Database));
            Assert.True((await test.Content.ReadFromJsonAsync<TestConnectionResult>())!.DatabaseHasUsers);

            using var complete = await client2.PostAsJsonAsync(new Uri("/api/setup/complete", UriKind.Relative), request);
            Assert.Equal(HttpStatusCode.Conflict, complete.StatusCode);
        }
        finally
        {
            await using var cleanup = new AppDbContext(DbContextOptionsConfigurator.Build(settings));
            await cleanup.Database.EnsureDeletedAsync();
        }
    }

    private static CompleteSetupRequest Request(DatabaseProvider provider, string database) => new(
        TestApiFactory.SetupKeyValue,
        TestServers.Input(provider, database),
        new SuperAdminInput("Dev Team", "superadmin@example.com", "Super#2026"),
        new CompanyInput("Mostrar Pack", "33", "33ABCDE1234F1Z7"),
        new OwnerInput("Mostrar Owner", "Owner@MostrarPack.com", "98470 12345", "Owner#2026"));

    private static string NewDatabaseName() => $"mostrar_setup_{Guid.NewGuid().ToString("N")[..8]}";
}

/// <summary>The wizard's database fields for the local test servers (same TestDatabases settings as DatabasesFixture).</summary>
internal static class TestServers
{
    private static readonly IConfiguration Config = new ConfigurationBuilder()
        .AddUserSecrets(typeof(TestServers).Assembly, optional: true)
        .AddEnvironmentVariables()
        .Build();

    public static DatabaseConnectionInput Input(DatabaseProvider provider, string database)
    {
        if (provider == DatabaseProvider.SqlServer)
        {
            var sql = new SqlConnectionStringBuilder(Config["TestDatabases:SqlServer"] ?? "Server=localhost;Integrated Security=true;TrustServerCertificate=true");
            return new DatabaseConnectionInput("SqlServer", sql.DataSource, null, database, sql.IntegratedSecurity,
                sql.IntegratedSecurity ? null : sql.UserID, sql.IntegratedSecurity ? null : sql.Password, sql.TrustServerCertificate);
        }

        var pg = new NpgsqlConnectionStringBuilder(Config["TestDatabases:PostgreSql"] ?? "Host=localhost;Port=5432;Username=postgres");
        return new DatabaseConnectionInput("PostgreSql", pg.Host!, pg.Port, database, false, pg.Username,
            Config["TestDatabases:PostgreSqlPassword"] ?? pg.Password, false);
    }
}
