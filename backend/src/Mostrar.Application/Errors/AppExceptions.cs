namespace Mostrar.Application.Errors;

// Thrown by services; the API turns each into an RFC 7807 ProblemDetails response (CLAUDE.md back-end conventions).

/// <summary>404: the record does not exist (or is deleted, or belongs to another company).</summary>
public sealed class NotFoundException(string message) : Exception(message);

/// <summary>409: the save clashes with the current state (for example someone else saved first).</summary>
public sealed class ConflictException(string message, string? code = null) : Exception(message)
{
    /// <summary>The record was changed after this person opened it: the screen then says to copy what was typed.</summary>
    public const string Stale = "stale";

    public string? Code { get; } = code;
}

/// <summary>422: the request is well-formed but a business rule says no (for example deleting a sent invoice).</summary>
public sealed class BusinessRuleException(string message) : Exception(message);

/// <summary>400: input errors, keyed by field name so the UI can show each one beside its field.</summary>
public sealed class InputValidationException(IReadOnlyDictionary<string, string[]> errors)
    : Exception("One or more fields are not valid.")
{
    public IReadOnlyDictionary<string, string[]> Errors { get; } = errors;

    public InputValidationException(string field, string message)
        : this(new Dictionary<string, string[]> { [field] = [message] })
    {
    }
}
