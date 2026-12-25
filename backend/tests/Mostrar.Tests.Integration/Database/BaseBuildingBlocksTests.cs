using System.Linq.Expressions;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Paging;
using Mostrar.Domain.Organisation;
using Mostrar.Domain.Platform;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Tests.Integration.Database;

/// <summary>
/// Task 0.3 "Done when", on both databases: soft-deleted rows are hidden, other companies' rows are hidden,
/// the audit log records old and new values, and search is case-insensitive. Plus Version conflicts and paging.
/// Every test makes its own companies and unique names, so tests never see each other's rows.
/// </summary>
[Collection(DatabasesGroup.Name)]
public class BaseBuildingBlocksTests(DatabasesFixture databases)
{
    private static readonly TextSearch Search = new();

    [Theory]
    [MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Other_companies_rows_are_hidden(DatabaseProvider provider)
    {
        var (companyA, companyB) = await CreateTwoCompaniesAsync(provider);
        var tag = NewTag();
        await AddBranchesAsync(provider, (companyA, $"Coimbatore {tag}"), (companyB, $"Chennai {tag}"));

        await using var asA = await databases.CreateContextAsync(provider, new TestUser(1, companyA));
        var seenByA = await asA.Branches.Where(b => b.Name.EndsWith(tag)).Select(b => b.Name).ToListAsync();
        Assert.Equal([$"Coimbatore {tag}"], seenByA);

        await using var asSystem = await databases.CreateContextAsync(provider);
        Assert.Empty(await asSystem.Branches.Where(b => b.Name.EndsWith(tag)).ToListAsync());

        // Super Admin screens can lift the company filter on purpose.
        var all = await asSystem.Branches.IgnoreQueryFilters([AppDbContext.CompanyFilter]).Where(b => b.Name.EndsWith(tag)).CountAsync();
        Assert.Equal(2, all);
    }

    [Theory]
    [MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task New_record_takes_the_users_company(DatabaseProvider provider)
    {
        var (companyA, _) = await CreateTwoCompaniesAsync(provider);

        await using var db = await databases.CreateContextAsync(provider, new TestUser(1, companyA));
        var branch = new Branch(0, $"Madukkarai {NewTag()}", NewCode());
        db.Branches.Add(branch);
        await db.SaveChangesAsync();

        Assert.Equal(companyA, branch.CompanyId);
    }

    [Theory]
    [MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Soft_deleted_rows_are_hidden_but_kept(DatabaseProvider provider)
    {
        var (companyA, _) = await CreateTwoCompaniesAsync(provider);
        var user = new TestUser(42, companyA);
        var clock = new TestClock(new DateTime(2026, 11, 18, 10, 0, 0, DateTimeKind.Utc));
        var id = (await AddBranchesAsync(provider, (companyA, $"Thrissur {NewTag()}")))[0];

        await using (var db = await databases.CreateContextAsync(provider, user, clock))
        {
            db.Branches.Remove(await db.Branches.SingleAsync(b => b.Id == id));
            await db.SaveChangesAsync();
        }

        await using (var db = await databases.CreateContextAsync(provider, user))
        {
            Assert.Null(await db.Branches.SingleOrDefaultAsync(b => b.Id == id));

            var kept = await db.Branches.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).SingleAsync(b => b.Id == id);
            Assert.True(kept.IsDeleted);
            Assert.Equal(clock.UtcNow, kept.DeletedAtUtc);
            Assert.Equal(42, kept.DeletedById);
        }
    }

    [Theory]
    [MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Audit_log_records_old_and_new_values(DatabaseProvider provider)
    {
        var (companyA, _) = await CreateTwoCompaniesAsync(provider);
        var user = new TestUser(7, companyA);
        var clock = new TestClock(new DateTime(2026, 11, 18, 9, 0, 0, DateTimeKind.Utc));
        var tag = NewTag();
        long id;

        await using (var db = await databases.CreateContextAsync(provider, user, clock))
        {
            var branch = new Branch(0, $"Calicut {tag}", NewCode());
            db.Branches.Add(branch);
            await db.SaveChangesAsync();
            id = branch.Id;

            Assert.Equal(DateTimeKind.Utc, branch.CreatedAtUtc.Kind);
            Assert.Equal(1, branch.Version);

            clock.UtcNow = clock.UtcNow.AddMinutes(5);
            branch.Rename($"Kozhikode {tag}");
            await db.SaveChangesAsync();
            Assert.Equal(2, branch.Version);

            db.Branches.Remove(branch);
            await db.SaveChangesAsync();
        }

        await using (var db = await databases.CreateContextAsync(provider, user))
        {
            var reloaded = await db.Branches.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).SingleAsync(b => b.Id == id);
            Assert.Equal(DateTimeKind.Utc, reloaded.UpdatedAtUtc.Kind);
            Assert.Equal(7, reloaded.CreatedById);

            var entityId = id.ToString(System.Globalization.CultureInfo.InvariantCulture);
            var logs = await db.AuditLogs.Where(a => a.EntityType == nameof(Branch) && a.EntityId == entityId).OrderBy(a => a.Id).ToListAsync();

            Assert.Equal([AuditAction.Created, AuditAction.Updated, AuditAction.Deleted], logs.Select(l => l.Action));
            Assert.All(logs, l => Assert.Equal(7, l.UserId));
            Assert.All(logs, l => Assert.Equal(companyA, l.CompanyId));

            using var created = JsonDocument.Parse(logs[0].Changes);
            Assert.Equal($"Calicut {tag}", created.RootElement.GetProperty("Name").GetProperty("new").GetString());

            using var updated = JsonDocument.Parse(logs[1].Changes);
            var name = updated.RootElement.GetProperty("Name");
            Assert.Equal($"Calicut {tag}", name.GetProperty("old").GetString());
            Assert.Equal($"Kozhikode {tag}", name.GetProperty("new").GetString());
            Assert.False(updated.RootElement.TryGetProperty("Version", out _)); // stamps are not logged

            using var deleted = JsonDocument.Parse(logs[2].Changes);
            Assert.True(deleted.RootElement.GetProperty("IsDeleted").GetProperty("new").GetBoolean());
        }
    }

    [Theory]
    [MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Search_ignores_case(DatabaseProvider provider)
    {
        var (companyA, _) = await CreateTwoCompaniesAsync(provider);
        var tag = NewTag();
        await AddBranchesAsync(provider, (companyA, $"Coimbatore Studio {tag}"), (companyA, $"Chennai Store {tag}"));

        await using var db = await databases.CreateContextAsync(provider, new TestUser(1, companyA));
        Task<List<string>> Find(string term) =>
            Search.Apply(db.Branches.Where(b => b.Name.EndsWith(tag)), term, b => b.Name).Select(b => b.Name).ToListAsync();

        Assert.Equal([$"Coimbatore Studio {tag}"], await Find("coimbatore studio"));
        Assert.Equal([$"Coimbatore Studio {tag}"], await Find("STUDIO"));
        Assert.Equal(2, (await Find("c")).Count);
        Assert.Empty(await Find("%")); // wildcards are matched literally, not as "anything"
        Assert.Equal(2, (await Find("   ")).Count); // blank search = no filter
    }

    [Theory]
    [MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Second_save_of_a_stale_copy_is_refused(DatabaseProvider provider)
    {
        var (companyA, _) = await CreateTwoCompaniesAsync(provider);
        var user = new TestUser(1, companyA);
        var id = (await AddBranchesAsync(provider, (companyA, $"Palakkad {NewTag()}")))[0];

        await using var first = await databases.CreateContextAsync(provider, user);
        await using var second = await databases.CreateContextAsync(provider, user);
        var copyA = await first.Branches.SingleAsync(b => b.Id == id);
        var copyB = await second.Branches.SingleAsync(b => b.Id == id);

        copyA.Rename($"Palakkad A {NewTag()}");
        await first.SaveChangesAsync();

        copyB.Rename($"Palakkad B {NewTag()}");
        await Assert.ThrowsAsync<DbUpdateConcurrencyException>(() => second.SaveChangesAsync());
    }

    [Theory]
    [MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Paging_and_sorting_happen_on_the_server(DatabaseProvider provider)
    {
        var (companyA, _) = await CreateTwoCompaniesAsync(provider);
        var tag = NewTag();
        await AddBranchesAsync(provider, Enumerable.Range(1, 12).Select(i => (companyA, $"Branch {i:00} {tag}")).ToArray());

        await using var db = await databases.CreateContextAsync(provider, new TestUser(1, companyA));
        var sortable = new Dictionary<string, Expression<Func<Branch, object?>>> { ["name"] = b => b.Name, ["code"] = b => b.Code };

        var page = await Search.Apply(db.Branches, tag, b => b.Name)
            .ApplySort("-name", sortable, defaultSort: "name")
            .Select(b => b.Name)
            .ToPagedResultAsync(new PageRequest { Page = 2, PageSize = 5 });

        Assert.Equal(12, page.Total);
        Assert.Equal(Enumerable.Range(3, 5).Reverse().Select(i => $"Branch {i:00} {tag}"), page.Items);

        Assert.Throws<Mostrar.Application.Errors.InputValidationException>(() => db.Branches.ApplySort("secret", sortable, "name"));
    }

    /// <summary>Task H.1: rows that sort equal keep one order (by Id), so paging shows every row exactly once; a list sorted by Id itself still works.</summary>
    [Theory]
    [MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Pages_of_equal_rows_never_repeat_or_miss_one(DatabaseProvider provider)
    {
        var (companyA, _) = await CreateTwoCompaniesAsync(provider);
        var tag = NewTag();
        await AddBranchesAsync(provider, Enumerable.Range(1, 12).Select(i => (companyA, $"Same {i:00} {tag}")).ToArray());

        await using var db = await databases.CreateContextAsync(provider, new TestUser(1, companyA));
        var sortable = new Dictionary<string, Expression<Func<Branch, object?>>> { ["active"] = b => b.IsActive, ["number"] = b => b.Id };
        async Task<List<long>> AllAsync(string sort)
        {
            var ids = new List<long>();
            for (var page = 1; page <= 4; page++)
            {
                var query = Search.Apply(db.Branches, tag, b => b.Name).ApplySort(sort, sortable, "active");
                Assert.Contains("Id", query.ToQueryString()[query.ToQueryString().IndexOf("ORDER BY", StringComparison.Ordinal)..], StringComparison.Ordinal);
                ids.AddRange((await query.Select(b => new { b.Id }).ToPagedResultAsync(new PageRequest { Page = page, PageSize = 3 })).Items.Select(b => b.Id));
            }

            return ids;
        }

        var up = await AllAsync("active");
        Assert.Equal(12, up.Count);
        Assert.Equal(up.Order(), up);
        Assert.Equal(up.OrderDescending(), await AllAsync("-active")); // newest first when the sort goes down
        Assert.Equal(up, await AllAsync("number"));
        Assert.Equal(up.OrderDescending(), await AllAsync("-number,active"));
    }

    private async Task<(long A, long B)> CreateTwoCompaniesAsync(DatabaseProvider provider)
    {
        await using var db = await databases.CreateContextAsync(provider);
        var a = new Company($"Mostrar Pack {NewTag()}", "33");
        var b = new Company($"Regalo Pack {NewTag()}", "32");
        db.Companies.AddRange(a, b);
        await db.SaveChangesAsync();
        return (a.Id, b.Id);
    }

    private async Task<List<long>> AddBranchesAsync(DatabaseProvider provider, params (long CompanyId, string Name)[] branches)
    {
        await using var db = await databases.CreateContextAsync(provider);
        var entities = branches.Select(b => new Branch(b.CompanyId, b.Name, NewCode())).ToList();
        db.Branches.AddRange(entities);
        await db.SaveChangesAsync();
        return entities.Select(e => e.Id).ToList();
    }

    private static string NewTag() => Guid.NewGuid().ToString("N")[..10];

    private static string NewCode() => Guid.NewGuid().ToString("N")[..12];
}
