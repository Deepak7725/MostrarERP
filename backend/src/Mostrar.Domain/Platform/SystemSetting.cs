namespace Mostrar.Domain.Platform;

/// <summary>
/// One system-wide value stored by key (for example the setup lock or the installed version).
/// Not company data: no CompanyId, no soft delete. Business entities get the shared base entity in task 0.3.
/// </summary>
public class SystemSetting
{
    public const int KeyMaxLength = 100;
    public const int ValueMaxLength = 4000;

    public long Id { get; private set; }

    public string Key { get; private set; } = string.Empty;

    public string? Value { get; private set; }

    /// <summary>Always UTC.</summary>
    public DateTime UpdatedAtUtc { get; private set; }

    private SystemSetting()
    {
    }

    public SystemSetting(string key, string? value, DateTime updatedAtUtc)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(key);
        if (key.Length > KeyMaxLength)
        {
            throw new ArgumentException($"Key is longer than {KeyMaxLength} characters.", nameof(key));
        }

        Key = key;
        SetValue(value, updatedAtUtc);
    }

    public void SetValue(string? value, DateTime updatedAtUtc)
    {
        if (value is { Length: > ValueMaxLength })
        {
            throw new ArgumentException($"Value is longer than {ValueMaxLength} characters.", nameof(value));
        }

        if (updatedAtUtc.Kind != DateTimeKind.Utc)
        {
            throw new ArgumentException("Dates are stored in UTC only.", nameof(updatedAtUtc));
        }

        Value = value;
        UpdatedAtUtc = updatedAtUtc;
    }
}
