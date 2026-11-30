using System.Globalization;
using System.Text;

namespace Mostrar.Application.Files;

/// <summary>
/// Keeps uploaded files and the saved copies of documents on the server disk (brief §7.5; decided 30 Nov 2026: no cloud).
/// Keys are readable paths such as "products/RD-101/front-view-3f2a1b9c4d2e.jpg" (task 5.6, see <see cref="FileKeys"/>).
/// Files are never served directly: callers check rights first and stream them through the API.
/// </summary>
public interface IFileStore
{
    /// <summary>Saves the stream as "folder/name-&lt;12 hex&gt;.ext" and returns that key.</summary>
    Task<string> SaveAsync(Stream content, string folder, string name, string extension, CancellationToken cancellationToken);

    /// <summary>Writes the stream at a fixed key, replacing any file already there (document copies, the one-time move).</summary>
    Task WriteAsync(string key, Stream content, CancellationToken cancellationToken);

    /// <summary>Opens a saved file. Throws <see cref="Errors.NotFoundException"/> when it is missing.</summary>
    Stream OpenRead(string key);

    /// <summary>Removes a saved file (a failed save, or the old copy after the one-time move).</summary>
    void Delete(string key);
}

/// <summary>Builds readable file-store keys: folder names and file names with only letters, digits, dot, dash and underscore.</summary>
public static class FileKeys
{
    public const int MaxSegment = 40;

    /// <summary>"QT/0002 v2" → "QT-0002-v2"; empty text → "file".</summary>
    public static string Segment(string? text)
    {
        var sb = new StringBuilder();
        foreach (var c in (text ?? string.Empty).Trim())
        {
            var keep = char.IsAsciiLetterOrDigit(c) || c is '.' or '_' or '-';
            if (keep)
            {
                sb.Append(c);
            }
            else if (sb.Length > 0 && sb[^1] != '-')
            {
                sb.Append('-');
            }
        }

        var clean = sb.ToString().Trim('-', '.', '_');
        if (clean.Length > MaxSegment)
        {
            clean = clean[..MaxSegment].TrimEnd('-', '.', '_');
        }

        return clean.Length == 0 ? "file" : clean;
    }

    /// <summary>Joins cleaned parts into a folder: ("site-designs", "SD/0002", "Rev-C") → "site-designs/SD-0002/Rev-C".</summary>
    public static string Folder(params string?[] parts) => string.Join('/', parts.Select(Segment));

    /// <summary>"folder/name-unique.ext" (extension lower-case, name cleaned).</summary>
    public static string Key(string folder, string name, string unique, string extension) =>
        $"{folder}/{Segment(name)}-{unique}{extension.ToLowerInvariant()}";

    /// <summary>The Indian financial year of a date: 30-Nov-2026 → "2026-27", 15-Mar-2027 → "2026-27".</summary>
    public static string FinancialYear(DateOnly date)
    {
        var start = date.Month >= 4 ? date.Year : date.Year - 1;
        return string.Create(CultureInfo.InvariantCulture, $"{start}-{(start + 1) % 100:00}");
    }
}
