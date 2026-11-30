using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Mostrar.Application.Errors;
using Mostrar.Application.Files;
using Mostrar.Domain.Records;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Infrastructure.Files;

/// <summary>
/// One-time move (task 5.6) of files saved before readable folders, "2026/11/&lt;32 hex&gt;.jpg", into their folders. Runs on API
/// start after the migrations, for every company. Per file: copy to the new key, point the row at it, then delete the old
/// file, so a crash half-way leaves a working link and the next start simply goes on. The key change is written with
/// ExecuteUpdate (no audit row): the file is the same, only its place on disk changes. Missing files are logged and skipped.
/// </summary>
public static partial class FileLayoutUpgrade
{
    public static async Task<int> RunAsync(AppDbContext db, IFileStore files, ILogger logger, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(db);
        ArgumentNullException.ThrowIfNull(files);
        var moved = 0;

        var attachments = (await db.Attachments.IgnoreQueryFilters().AsNoTracking()
                .Select(a => new { a.Id, a.RecordType, a.RecordId, a.FileName, a.StorageKey })
                .ToListAsync(cancellationToken).ConfigureAwait(false))
            .Where(a => OldKey().IsMatch(a.StorageKey));
        foreach (var a in attachments)
        {
            var folder = await FileFolders.ForRecordAsync(db, a.RecordType, a.RecordId, cancellationToken).ConfigureAwait(false);
            var key = NewKey(a.StorageKey, folder, Path.GetFileNameWithoutExtension(a.FileName));
            if (await CopyAsync(files, a.StorageKey, key, logger, cancellationToken).ConfigureAwait(false))
            {
                await db.Attachments.IgnoreQueryFilters().Where(x => x.Id == a.Id)
                    .ExecuteUpdateAsync(s => s.SetProperty(x => x.StorageKey, key), cancellationToken).ConfigureAwait(false);
                files.Delete(a.StorageKey);
                moved++;
            }
        }

        var backdrops = (await db.Backdrops.IgnoreQueryFilters().AsNoTracking()
                .Select(b => new { b.Id, b.Name, b.ImageKey }).ToListAsync(cancellationToken).ConfigureAwait(false))
            .Where(b => OldKey().IsMatch(b.ImageKey));
        foreach (var b in backdrops)
        {
            var key = NewKey(b.ImageKey, FileFolders.Backdrops, b.Name);
            if (await CopyAsync(files, b.ImageKey, key, logger, cancellationToken).ConfigureAwait(false))
            {
                await db.Backdrops.IgnoreQueryFilters().Where(x => x.Id == b.Id)
                    .ExecuteUpdateAsync(s => s.SetProperty(x => x.ImageKey, key), cancellationToken).ConfigureAwait(false);
                files.Delete(b.ImageKey);
                moved++;
            }
        }

        var props = (await db.DesignProps.IgnoreQueryFilters().AsNoTracking().Where(p => p.ModelKey != null)
                .ToListAsync(cancellationToken).ConfigureAwait(false))
            .Where(p => OldKey().IsMatch(p.ModelKey!));
        foreach (var p in props)
        {
            var folder = await FileFolders.ForPropAsync(db, p, cancellationToken).ConfigureAwait(false);
            var key = NewKey(p.ModelKey!, folder, "model");
            if (await CopyAsync(files, p.ModelKey!, key, logger, cancellationToken).ConfigureAwait(false))
            {
                await db.DesignProps.IgnoreQueryFilters().Where(x => x.Id == p.Id)
                    .ExecuteUpdateAsync(s => s.SetProperty(x => x.ModelKey, key), cancellationToken).ConfigureAwait(false);
                files.Delete(p.ModelKey!);
                moved++;
            }
        }

        if (moved > 0)
        {
            Moved(logger, moved);
        }

        return moved;
    }

    /// <summary>The new key keeps 12 hex of the old random name, so a second run after a crash lands on the same key.</summary>
    private static string NewKey(string oldKey, string folder, string name)
    {
        var file = oldKey[(oldKey.LastIndexOf('/') + 1)..];
        return FileKeys.Key(folder, name, file[..12], Path.GetExtension(file));
    }

    private static async Task<bool> CopyAsync(IFileStore files, string from, string to, ILogger logger, CancellationToken cancellationToken)
    {
        try
        {
            var source = files.OpenRead(from);
            await using (source.ConfigureAwait(false))
            {
                await files.WriteAsync(to, source, cancellationToken).ConfigureAwait(false);
            }

            return true;
        }
        catch (NotFoundException)
        {
            Missing(logger, from);
            return false;
        }
    }

    [GeneratedRegex(@"^\d{4}/\d{2}/[0-9a-f]{32}\.[a-z0-9]{1,8}$", RegexOptions.CultureInvariant)]
    private static partial Regex OldKey();

    [LoggerMessage(Level = LogLevel.Information, Message = "Moved {Count} saved files into readable folders")]
    private static partial void Moved(ILogger logger, int count);

    [LoggerMessage(Level = LogLevel.Warning, Message = "File {Key} is missing on disk, so it was not moved; restore it from the backup")]
    private static partial void Missing(ILogger logger, string key);
}
