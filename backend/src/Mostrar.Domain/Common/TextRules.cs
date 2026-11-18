namespace Mostrar.Domain.Common;

/// <summary>Trimming and length rules for text fields, shared by every entity.</summary>
public static class TextRules
{
    /// <summary>Trimmed; throws when blank or too long.</summary>
    public static string Required(string? value, int maxLength, string paramName)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(value, paramName);
        value = value.Trim();
        return value.Length > maxLength
            ? throw new ArgumentException($"Longer than {maxLength} characters.", paramName)
            : value;
    }

    /// <summary>Trimmed; blank becomes null; throws when too long.</summary>
    public static string? Optional(string? value, int maxLength)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }

        value = value.Trim();
        return value.Length > maxLength
            ? throw new ArgumentException($"Longer than {maxLength} characters.", nameof(value))
            : value;
    }
}
