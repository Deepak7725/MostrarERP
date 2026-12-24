using System.Security.Cryptography;
using Mostrar.Application.SystemAdmin;

namespace Mostrar.Infrastructure.SystemAdmin;

/// <summary>
/// Compares the uploaded files with the list deploy/publish.ps1 puts beside them (task F.50): a first line "# commit",
/// then "sha256  path" per file. The live web.config, App_Data and logs are not in the list. The screens have a list of
/// their own, read by the browser (features/system/releaseFiles.ts).
/// </summary>
public static class ReleaseFiles
{
    public const string ListName = "release-files.txt";

    /// <summary>Null when the folder has no list (development, Docker, a release from before F.50).</summary>
    public static async Task<ReleaseCheckDto?> CheckAsync(string folder, CancellationToken cancellationToken)
    {
        var list = Path.Combine(folder, ListName);
        if (!File.Exists(list))
        {
            return null;
        }

        var lines = await File.ReadAllLinesAsync(list, cancellationToken).ConfigureAwait(false);
        var files = lines.Where(l => l.Length > 66 && l[0] != '#').Select(l => (Hash: l[..64], Path: l[66..].Trim())).ToList();
        List<string> missing = [];
        List<string> different = [];
        foreach (var (hash, path) in files)
        {
            var full = Path.Combine(folder, path);
            if (!File.Exists(full))
            {
                missing.Add(path);
                continue;
            }

            var stream = new FileStream(full, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
            await using (stream.ConfigureAwait(false))
            {
                var actual = Convert.ToHexString(await SHA256.HashDataAsync(stream, cancellationToken).ConfigureAwait(false));
                if (!actual.Equals(hash, StringComparison.OrdinalIgnoreCase))
                {
                    different.Add(path);
                }
            }
        }

        return new ReleaseCheckDto(lines.FirstOrDefault(l => l.StartsWith('#'))?[1..].Trim(), files.Count, missing, different);
    }
}
