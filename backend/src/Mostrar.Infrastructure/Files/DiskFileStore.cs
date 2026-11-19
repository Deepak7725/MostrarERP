using System.Text.RegularExpressions;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Errors;
using Mostrar.Application.Files;

namespace Mostrar.Infrastructure.Files;

/// <summary>
/// Keeps files on the server disk under <c>App_Data/files</c> (or <c>Files:Path</c>), in year/month folders with random
/// names. Back the folder up with App_Data and the database. Keys are checked so a stored key can never leave the root.
/// </summary>
internal sealed partial class DiskFileStore(string root, IClock clock) : IFileStore
{
    public async Task<string> SaveAsync(Stream content, string extension, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(content);
        if (!ExtensionPattern().IsMatch(extension))
        {
            throw new ArgumentException("Use an extension such as \".pdf\".", nameof(extension));
        }

        var now = clock.UtcNow;
        var key = $"{now:yyyy}/{now:MM}/{Guid.NewGuid():N}{extension.ToLowerInvariant()}";
        var path = PathOf(key);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);

        // Write to a temporary name first, so a half-written file never sits under the real key.
        var temp = path + ".part";
        try
        {
            var file = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None, 81920, useAsync: true);
            await using (file.ConfigureAwait(false))
            {
                await content.CopyToAsync(file, cancellationToken).ConfigureAwait(false);
            }

            File.Move(temp, path);
            return key;
        }
        catch
        {
            File.Delete(temp);
            throw;
        }
    }

    public Stream OpenRead(string key)
    {
        var path = PathOf(key);
        return File.Exists(path)
            ? new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read, 81920, useAsync: true)
            : throw new NotFoundException("The file is missing on the server. Ask your administrator to restore it from the backup.");
    }

    public void Delete(string key) => File.Delete(PathOf(key));

    private string PathOf(string key)
    {
        if (!KeyPattern().IsMatch(key))
        {
            throw new ArgumentException("Not a file store key.", nameof(key));
        }

        return Path.Combine(root, key.Replace('/', Path.DirectorySeparatorChar));
    }

    [GeneratedRegex(@"^\.[a-z0-9]{1,8}$", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex ExtensionPattern();

    [GeneratedRegex(@"^\d{4}/\d{2}/[0-9a-f]{32}\.[a-z0-9]{1,8}$", RegexOptions.CultureInvariant)]
    private static partial Regex KeyPattern();
}
