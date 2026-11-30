using Mostrar.Domain.Common;

namespace Mostrar.Domain.Records;

// Attachments and the Activity timeline that every main record has (spec §0 "Detail pages", task 1.1).
// Both point at their record by a type key ("lead", "quotation"…) and the record's id, so one table serves every module.

/// <summary>Shared limits for the record type key.</summary>
public static class RecordKeys
{
    public const int TypeMaxLength = 40;
}

/// <summary>
/// A file attached to a record. The bytes live in the file store (server disk); this row holds the name shown, the
/// checked file type and where the file is kept. Removing an attachment only hides the row; the file stays on disk.
/// </summary>
public class Attachment : CompanyEntity
{
    public const int FileNameMaxLength = 200;
    public const int ContentTypeMaxLength = 100;
    public const int StorageKeyMaxLength = 260; // readable folder paths (task 5.6)

    public string RecordType { get; private set; } = string.Empty;

    public long RecordId { get; private set; }

    /// <summary>The name the file had when uploaded (folders and odd characters removed).</summary>
    public string FileName { get; private set; } = string.Empty;

    /// <summary>Found from the file's first bytes, never trusted from the browser.</summary>
    public string ContentType { get; private set; } = string.Empty;

    public long SizeBytes { get; private set; }

    /// <summary>Where the file store keeps the bytes (for example "2026/11/3f2a….pdf").</summary>
    public string StorageKey { get; private set; } = string.Empty;

    private Attachment()
    {
    }

    public Attachment(string recordType, long recordId, string fileName, string contentType, long sizeBytes, string storageKey)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(recordId);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(sizeBytes);
        RecordType = TextRules.Required(recordType, RecordKeys.TypeMaxLength, nameof(recordType));
        RecordId = recordId;
        FileName = TextRules.Required(fileName, FileNameMaxLength, nameof(fileName));
        ContentType = TextRules.Required(contentType, ContentTypeMaxLength, nameof(contentType));
        SizeBytes = sizeBytes;
        StorageKey = TextRules.Required(storageKey, StorageKeyMaxLength, nameof(storageKey));
    }
}

/// <summary>
/// What an Activity line is. Notes, calls, visits and WhatsApp messages are typed by people (Visit and WhatsApp added
/// in task 1.3, 20 Nov 2026); the others are written by the app.
/// </summary>
public enum ActivityKind
{
    Note = 1,
    Call = 2,
    Visit = 3,
    WhatsApp = 4,
    StatusChange = 10,
    FileAdded = 11,
    FileRemoved = 12,
}

/// <summary>
/// One line of a record's Activity timeline. Fixed once saved (decided 19 Nov 2026): a mistake is corrected with a
/// new note, so there are no edit or delete methods.
/// </summary>
public class ActivityEntry : CompanyEntity
{
    public const int TextMaxLength = 2000;

    public string RecordType { get; private set; } = string.Empty;

    public long RecordId { get; private set; }

    public ActivityKind Kind { get; private set; }

    public string Text { get; private set; } = string.Empty;

    private ActivityEntry()
    {
    }

    public ActivityEntry(string recordType, long recordId, ActivityKind kind, string text)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(recordId);
        if (!Enum.IsDefined(kind))
        {
            throw new ArgumentException("Unknown activity kind.", nameof(kind));
        }

        RecordType = TextRules.Required(recordType, RecordKeys.TypeMaxLength, nameof(recordType));
        RecordId = recordId;
        Kind = kind;
        Text = TextRules.Required(text, TextMaxLength, nameof(text));
    }

    /// <summary>Notes, calls, visits and WhatsApp messages are typed by people; the other kinds are only written by the app.</summary>
    public static bool IsTyped(ActivityKind kind) => kind is ActivityKind.Note or ActivityKind.Call or ActivityKind.Visit or ActivityKind.WhatsApp;
}
