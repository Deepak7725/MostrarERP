using Mostrar.Domain.Common;

namespace Mostrar.Domain.Workflow;

/// <summary>
/// One alert for one person, shown in the bell (task 1.11). Made and cleared by the hourly check, so it is a plain company
/// record: not audited, not soft-deleted. It clears by itself when its cause is dealt with (decided 25 Nov 2026).
/// </summary>
public class Alert : ICompanyOwned
{
    public const int RecordTypeMaxLength = 40;
    public const int TextMaxLength = 300;
    public const int PathMaxLength = 100;

    /// <summary>Cleared alerts are kept this long, then removed.</summary>
    public static readonly TimeSpan ClearedKeptFor = TimeSpan.FromDays(30);

    public long Id { get; private set; }

    public long CompanyId { get; private set; }

    public long UserId { get; private set; }

    public AlertKind Kind { get; private set; }

    /// <summary>What the alert is about, for example "lead"; with <see cref="RecordId"/> it makes one alert per person and record.</summary>
    public string RecordType { get; private set; } = string.Empty;

    public long RecordId { get; private set; }

    public string Text { get; private set; } = string.Empty;

    /// <summary>Front-end address that opens the record, for example "/leads/5".</summary>
    public string Path { get; private set; } = string.Empty;

    public DateTime CreatedAtUtc { get; private set; }

    public DateTime? ReadAtUtc { get; private set; }

    public DateTime? ClearedAtUtc { get; private set; }

    private Alert()
    {
    }

    public Alert(long companyId, long userId, AlertKind kind, string recordType, long recordId, string text, string path, DateTime now)
    {
        CompanyId = companyId;
        UserId = userId;
        Kind = kind;
        RecordType = recordType;
        RecordId = recordId;
        Text = TextRules.Required(text, TextMaxLength, nameof(text));
        Path = path;
        CreatedAtUtc = now;
    }

    /// <summary>Shows the alert again: new wording (for example one more day late) or the cause came back. Unread again.</summary>
    public void Refresh(string text, string path, DateTime now)
    {
        text = TextRules.Required(text, TextMaxLength, nameof(text));
        if (ClearedAtUtc is null && text == Text && path == Path)
        {
            return;
        }

        Text = text;
        Path = path;
        ReadAtUtc = null;
        ClearedAtUtc = null;
        CreatedAtUtc = now;
    }

    public void Clear(DateTime now) => ClearedAtUtc ??= now;

    public void MarkRead(DateTime now) => ReadAtUtc ??= now;
}
