using Microsoft.EntityFrameworkCore;
using Mostrar.Domain.Platform;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Tests.Integration.Database;

/// <summary>Task 0.2: the same AppDbContext and migrations work on SQL Server and on PostgreSQL.</summary>
[Collection(DatabasesGroup.Name)]
public class DatabasePlumbingTests(DatabasesFixture databases)
{
    [Theory]
    [MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task InitialCreate_is_applied(DatabaseProvider provider)
    {
        await using var db = await databases.CreateContextAsync(provider);

        var applied = await db.Database.GetAppliedMigrationsAsync();
        var pending = await db.Database.GetPendingMigrationsAsync();

        Assert.Contains(applied, m => m.EndsWith("_InitialCreate", StringComparison.Ordinal));
        Assert.Empty(pending);
    }

    [Theory]
    [MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task SystemSetting_round_trips(DatabaseProvider provider)
    {
        var key = $"test.roundtrip.{Guid.NewGuid():N}";
        var savedAt = new DateTime(2026, 11, 18, 9, 30, 15, DateTimeKind.Utc);

        await using (var db = await databases.CreateContextAsync(provider))
        {
            db.SystemSettings.Add(new SystemSetting(key, "Mostrar Pack · ₹1,21,422", savedAt));
            await db.SaveChangesAsync();
        }

        await using (var db = await databases.CreateContextAsync(provider))
        {
            var loaded = await db.SystemSettings.SingleAsync(s => s.Key == key);
            Assert.True(loaded.Id > 0);
            Assert.Equal("Mostrar Pack · ₹1,21,422", loaded.Value);
            Assert.Equal(savedAt, loaded.UpdatedAtUtc);
        }
    }

    [Theory]
    [MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task SystemSetting_key_is_unique(DatabaseProvider provider)
    {
        var key = $"test.unique.{Guid.NewGuid():N}";
        var now = DateTime.UtcNow;

        await using var db = await databases.CreateContextAsync(provider);
        db.SystemSettings.Add(new SystemSetting(key, "first", now));
        await db.SaveChangesAsync();

        db.SystemSettings.Add(new SystemSetting(key, "second", now));
        await Assert.ThrowsAsync<DbUpdateException>(() => db.SaveChangesAsync());
    }
}
