using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Mostrar.Application.Errors;
using Mostrar.Application.Files;
using Mostrar.Domain.Records;
using Mostrar.Infrastructure.Files;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Tests.Integration.Auth;
using Mostrar.Tests.Integration.Database;

namespace Mostrar.Tests.Integration.Records;

/// <summary>
/// Task 5.6 "Done when": files saved before readable folders ("2026/11/&lt;random&gt;.pdf") move into their folder once, their
/// database link follows them, and a file missing on disk is left alone. Runs on both databases.
/// </summary>
[Collection(DatabasesGroup.Name)]
public class FileLayoutUpgradeTests(DatabasesFixture databases)
{
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Old_files_move_into_readable_folders_once(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        var store = new MemoryFileStore();
        var oldKey = $"2026/11/{Guid.NewGuid():N}.pdf";
        var lostKey = $"2026/11/{Guid.NewGuid():N}.png";
        store.Files[oldKey] = [1, 2, 3];
        var recordId = Random.Shared.NextInt64(1_000_000, 9_000_000);

        long movedId, lostId;
        await using (var db = await databases.CreateContextAsync(provider, new TestUser(company.Owner.Id, company.CompanyId)))
        {
            var moved = new Attachment("lead", recordId, "Site photo 1.pdf", "application/pdf", 3, oldKey);
            var lost = new Attachment("lead", recordId, "gone.png", "image/png", 3, lostKey);
            db.Attachments.AddRange(moved, lost);
            await db.SaveChangesAsync();
            (movedId, lostId) = (moved.Id, lost.Id);
        }

        // Like the API start: nobody signed in, every company.
        await using (var db = await databases.CreateContextAsync(provider))
        {
            await FileLayoutUpgrade.RunAsync(db, store, NullLogger.Instance, CancellationToken.None);
            Assert.Equal(0, await FileLayoutUpgrade.RunAsync(db, store, NullLogger.Instance, CancellationToken.None));
        }

        await using var check = await databases.CreateContextAsync(provider);
        var keys = await check.Attachments.IgnoreQueryFilters().Where(a => a.Id == movedId || a.Id == lostId).ToDictionaryAsync(a => a.Id, a => a.StorageKey);
        Assert.Equal($"attachments/lead/lead-{recordId}/Site-photo-1-{oldKey[8..20]}.pdf", keys[movedId]);
        Assert.Equal(new byte[] { 1, 2, 3 }, store.Files[keys[movedId]]);
        Assert.False(store.Files.ContainsKey(oldKey));
        Assert.Equal(lostKey, keys[lostId]);
    }

    private sealed class MemoryFileStore : IFileStore
    {
        public Dictionary<string, byte[]> Files { get; } = [];

        public Task<string> SaveAsync(Stream content, string folder, string name, string extension, CancellationToken cancellationToken) =>
            throw new NotSupportedException();

        public async Task WriteAsync(string key, Stream content, CancellationToken cancellationToken)
        {
            using var copy = new MemoryStream();
            await content.CopyToAsync(copy, cancellationToken);
            Files[key] = copy.ToArray();
        }

        public Stream OpenRead(string key) =>
            Files.TryGetValue(key, out var bytes) ? new MemoryStream(bytes) : throw new NotFoundException("missing");

        public void Delete(string key) => Files.Remove(key);
    }
}
