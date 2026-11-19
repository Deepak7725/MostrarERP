namespace Mostrar.Domain.Platform;

/// <summary>
/// One unexpected server error (a 500), for System → Errors (spec §1, task 0.12). Platform record: not company
/// data, not audited, not soft-deleted. Kept 30 days, like the log files (decided 19 Nov 2026).
/// </summary>
public class ErrorLogEntry
{
    public const int MethodMaxLength = 10;
    public const int PathMaxLength = 500;
    public const int ErrorTypeMaxLength = 200;
    public const int MessageMaxLength = 2000;
    public const int DetailsMaxLength = 8000;
    public const int TraceIdMaxLength = 100;

    /// <summary>How long error rows are kept.</summary>
    public static readonly TimeSpan KeptFor = TimeSpan.FromDays(30);

    public long Id { get; private set; }

    public DateTime OccurredAtUtc { get; private set; }

    public long? UserId { get; private set; }

    public long? CompanyId { get; private set; }

    public string Method { get; private set; } = string.Empty;

    /// <summary>Address with query string, for example "/api/settings/tax/hsn?page=2".</summary>
    public string Path { get; private set; } = string.Empty;

    public int StatusCode { get; private set; }

    /// <summary>For example "System.InvalidOperationException".</summary>
    public string ErrorType { get; private set; } = string.Empty;

    public string Message { get; private set; } = string.Empty;

    /// <summary>The full exception text with stack trace (cut at <see cref="DetailsMaxLength"/>).</summary>
    public string Details { get; private set; } = string.Empty;

    /// <summary>The traceId the user sees in the error message.</summary>
    public string TraceId { get; private set; } = string.Empty;

    private ErrorLogEntry()
    {
    }

    public ErrorLogEntry(
        DateTime occurredAtUtc,
        long? userId,
        long? companyId,
        string method,
        string path,
        int statusCode,
        string errorType,
        string message,
        string details,
        string traceId)
    {
        if (occurredAtUtc.Kind != DateTimeKind.Utc)
        {
            throw new ArgumentException("Dates are stored in UTC only.", nameof(occurredAtUtc));
        }

        OccurredAtUtc = occurredAtUtc;
        UserId = userId;
        CompanyId = companyId;
        Method = Cut(method, MethodMaxLength);
        Path = Cut(path, PathMaxLength);
        StatusCode = statusCode;
        ErrorType = Cut(errorType, ErrorTypeMaxLength);
        Message = Cut(message, MessageMaxLength);
        Details = Cut(details, DetailsMaxLength);
        TraceId = Cut(traceId, TraceIdMaxLength);
    }

    private static string Cut(string? value, int max) =>
        string.IsNullOrEmpty(value) ? string.Empty : value.Length <= max ? value : value[..(max - 1)] + "…";
}
