using System.Text.RegularExpressions;
using Mostrar.Application.Errors;
using Mostrar.Application.Files;

namespace Mostrar.Infrastructure.Files;

/// <summary>
/// Keeps files on the server disk under <c>App_Data/files</c> (or <c>Files:Path</c>), in readable folders (task 5.6):
/// products/…, library/…, site-designs/…, installations/…, attachments/…, documents/…. Back the folder up with App_Data and
/// the database. Keys are checked so a stored key can never leave the root.
/// </summary>
internal sealed partial class DiskFileStore(string root) : IFileStore
{
    public async Task<string> SaveAsync(Stream content, string folder, string name, string extension, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(content);
        if (!ExtensionPattern().IsMatch(extension))
        {
            throw new ArgumentException("Use an extension such as \".pdf\".", nameof(extension));
        }

        var key = FileKeys.Key(folder, name, Guid.NewGuid().ToString("N")[..12], extension);
        await WriteAsync(key, content, cancellationToken).ConfigureAwait(false);
        return key;
    }

    public async Task WriteAsync(string key, Stream content, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(content);
        var path = PathOf(key);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);

        // Write to a temporary name first, so a half-written file never sits under the real key.
        var temp = $"{path}.{Guid.NewGuid():N}.part";
        try
        {
            var file = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None, 81920, useAsync: true);
            await using (file.ConfigureAwait(false))
            {
                await content.CopyToAsync(file, cancellationToken).ConfigureAwait(false);
            }

            File.Move(temp, path, overwrite: true);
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
        if (key.Length > 255 || !KeyPattern().IsMatch(key))
        {
            throw new ArgumentException("Not a file store key.", nameof(key));
        }

        return Path.Combine(root, key.Replace('/', Path.DirectorySeparatorChar));
    }

    [GeneratedRegex(@"^\.[a-z0-9]{1,8}$", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex ExtensionPattern();

    // Every folder and the file name start with a letter or digit, so ".." or an absolute path can never get through.
    [GeneratedRegex(@"^([A-Za-z0-9][A-Za-z0-9._-]*/)+[A-Za-z0-9][A-Za-z0-9._-]*\.[a-z0-9]{1,8}$", RegexOptions.CultureInvariant)]
    private static partial Regex KeyPattern();
}
