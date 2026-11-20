using FluentValidation;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Records;

namespace Mostrar.Application.Records;

/// <summary>
/// A kind of record that has Attachments and an Activity timeline (spec §0 "Detail pages"). Each module registers one
/// (for example Leads in task 1.2: key "lead", screen <see cref="Permissions.Leads"/>).
/// </summary>
public interface IRecordType
{
    /// <summary>Short lower-case key used in URLs and stored on attachments ("lead", "quotation"…).</summary>
    string Key { get; }

    /// <summary>The permission screen that decides who may see (View) and change (Edit) these records.</summary>
    string ScreenKey { get; }

    /// <summary>True when the record exists and the current user may see it (company and data scope applied).</summary>
    Task<bool> IsVisibleAsync(long id, CancellationToken cancellationToken);
}

/// <summary>A record the current user has been allowed to use, with what they may do on its screen.</summary>
public sealed record RecordTarget(string Type, long Id, string ScreenKey, bool CanEdit);

/// <summary>Finds a record type and checks the current user's right on it. One place for every record-level check.</summary>
public interface IRecordAccess
{
    /// <summary>404 for an unknown type or a record the user cannot see; 403 without the right.</summary>
    Task<RecordTarget> RequireAsync(string type, long id, PermissionActions action, CancellationToken cancellationToken);
}

public sealed record AttachmentDto(
    long Id,
    string FileName,
    string ContentType,
    long SizeBytes,
    DateTime UploadedAtUtc,
    string UploadedBy,
    bool CanDelete);

/// <summary>What the attachments panel needs: the files plus the rules to show before uploading.</summary>
public sealed record AttachmentListDto(IReadOnlyList<AttachmentDto> Items, bool CanUpload, int MaxSizeMb, IReadOnlyList<string> AllowedTypes);

/// <summary>A file read back for download.</summary>
public sealed record AttachmentContent(string FileName, string ContentType, Stream Content);

public interface IAttachmentService
{
    Task<AttachmentListDto> ListAsync(string type, long id, CancellationToken cancellationToken);

    /// <summary>Checks rights, size and the real file type, stores the file and writes a "File added" activity line.</summary>
    Task<AttachmentDto> UploadAsync(string type, long id, string fileName, long length, Stream content, CancellationToken cancellationToken);

    Task<AttachmentContent> OpenAsync(long attachmentId, CancellationToken cancellationToken);

    /// <summary>Uploader or anyone with Edit on the record (decided 19 Nov 2026). Hides the row; the file stays on disk.</summary>
    Task DeleteAsync(long attachmentId, CancellationToken cancellationToken);
}

/// <summary>The file types allowed on records: images and PDF (decided 19 Nov 2026).</summary>
public static class AttachmentTypes
{
    public const string Jpeg = "image/jpeg";
    public const string Png = "image/png";
    public const string WebP = "image/webp";
    public const string Pdf = "application/pdf";

    /// <summary>Shown to people and used by the browser's file picker.</summary>
    public static IReadOnlyList<string> Extensions { get; } = [".jpg", ".jpeg", ".png", ".webp", ".pdf"];

    /// <summary>Bytes needed to recognise every allowed type.</summary>
    public const int SniffLength = 12;

    /// <summary>Finds the type from the file's first bytes. Null = not an allowed type, whatever its name says.</summary>
    public static string? Detect(ReadOnlySpan<byte> head)
    {
        if (head.Length >= 3 && head[0] == 0xFF && head[1] == 0xD8 && head[2] == 0xFF)
        {
            return Jpeg;
        }

        if (head.Length >= 8 && head[..8].SequenceEqual(new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A }))
        {
            return Png;
        }

        if (head.Length >= 12 && head[..4].SequenceEqual("RIFF"u8) && head[8..12].SequenceEqual("WEBP"u8))
        {
            return WebP;
        }

        return head.Length >= 5 && head[..5].SequenceEqual("%PDF-"u8) ? Pdf : null;
    }

    /// <summary>The extension the stored file gets for a detected type.</summary>
    public static string ExtensionFor(string contentType) => contentType switch
    {
        Jpeg => ".jpg",
        Png => ".png",
        WebP => ".webp",
        _ => ".pdf",
    };

    /// <summary>Keeps only the file's own name, without folders or characters that break downloads.</summary>
    public static string CleanName(string? fileName)
    {
        var name = Path.GetFileName((fileName ?? string.Empty).Replace('\\', '/').Split('/')[^1]);
        name = new string([.. name.Where(c => !char.IsControl(c) && c is not ('"' or '<' or '>' or '|' or ':' or '*' or '?'))]).Trim();
        if (name.Length == 0)
        {
            name = "file";
        }

        return name.Length <= Attachment.FileNameMaxLength ? name : name[^Attachment.FileNameMaxLength..];
    }
}

public sealed record ActivityEntryDto(long Id, string Kind, string Text, DateTime AtUtc, string By);

public sealed record ActivityPageDto(IReadOnlyList<ActivityEntryDto> Items, int Total, bool CanAdd);

/// <summary>A line typed by a person. Kind is "Call", "Visit", "WhatsApp" or "Note".</summary>
public sealed record AddActivityRequest(string Kind, string Text);

public interface IActivityService
{
    /// <summary>Newest first, <paramref name="take"/> lines (the panel's "Show more" asks for more).</summary>
    Task<ActivityPageDto> ListAsync(string type, long id, int take, CancellationToken cancellationToken);

    /// <summary>Needs Edit on the record. The note is fixed once saved.</summary>
    Task<ActivityEntryDto> AddAsync(string type, long id, AddActivityRequest request, CancellationToken cancellationToken);
}

/// <summary>
/// For modules: adds an app-written Activity line (for example a status change "Draft → Sent") to the current
/// DbContext without saving, so it is saved in the same transaction as the change it describes.
/// </summary>
public interface IActivityRecorder
{
    void Add(string type, long id, ActivityKind kind, string text);
}

public sealed class AddActivityRequestValidator : AbstractValidator<AddActivityRequest>
{
    public AddActivityRequestValidator()
    {
        RuleFor(x => x.Kind)
            .Must(k => Enum.TryParse<ActivityKind>(k, ignoreCase: true, out var kind) && ActivityEntry.IsTyped(kind))
            .WithMessage("Choose call, visit, WhatsApp or note.");
        RuleFor(x => x.Text).NotEmpty().WithMessage("Write the note.")
            .MaximumLength(ActivityEntry.TextMaxLength).WithMessage($"Keep it under {ActivityEntry.TextMaxLength} characters.");
    }
}
