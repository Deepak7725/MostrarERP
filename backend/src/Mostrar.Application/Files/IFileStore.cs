namespace Mostrar.Application.Files;

/// <summary>
/// Keeps uploaded files (attachments now; photos and design files later). Files are stored on the server disk
/// (brief §8 "Files"); an S3-compatible store can replace this later without changing callers.
/// Files are never served directly: callers check rights first and stream them through the API.
/// </summary>
public interface IFileStore
{
    /// <summary>Saves the stream and returns the key to read it back (for example "2026/11/3f2a….pdf").</summary>
    Task<string> SaveAsync(Stream content, string extension, CancellationToken cancellationToken);

    /// <summary>Opens a saved file. Throws <see cref="Errors.NotFoundException"/> when it is missing.</summary>
    Stream OpenRead(string key);

    /// <summary>Removes a saved file (used only when the database save that would point at it fails).</summary>
    void Delete(string key);
}
