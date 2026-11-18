using FluentValidation;
using Mostrar.Application.Errors;

namespace Mostrar.Application.Validation;

public static class ValidationExtensions
{
    /// <summary>
    /// Runs the validator and throws <see cref="InputValidationException"/> (400 with field errors) when anything fails.
    /// Field names are camelCase paths, like the JSON the UI sent: "owner.email", "database.server".
    /// </summary>
    public static async Task ValidateOrThrowAsync<T>(this IValidator<T> validator, T input, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(validator);
        var result = await validator.ValidateAsync(input, cancellationToken).ConfigureAwait(false);
        if (result.IsValid)
        {
            return;
        }

        var errors = result.Errors
            .GroupBy(e => CamelPath(e.PropertyName))
            .ToDictionary(g => g.Key, g => g.Select(e => e.ErrorMessage).Distinct().ToArray());
        throw new InputValidationException(errors);
    }

    private static string CamelPath(string path) =>
        string.Join('.', path.Split('.').Select(p => p.Length == 0 ? p : char.ToLowerInvariant(p[0]) + p[1..]));
}

/// <summary>Shared field rules, so every form checks the same way.</summary>
public static class Rules
{
    /// <summary>At least 8 characters with a letter and a number (decided 18 Nov 2026).</summary>
    public static IRuleBuilderOptions<T, string> StrongPassword<T>(this IRuleBuilder<T, string> rule) =>
        rule.NotEmpty().WithMessage("Enter a password.")
            .MinimumLength(8).WithMessage("Use at least 8 characters.")
            .MaximumLength(128).WithMessage("Use at most 128 characters.")
            .Must(p => p is not null && p.Any(char.IsLetter)).WithMessage("Include at least one letter.")
            .Must(p => p is not null && p.Any(char.IsDigit)).WithMessage("Include at least one number.");

    public static IRuleBuilderOptions<T, string> PersonName<T>(this IRuleBuilder<T, string> rule) =>
        rule.NotEmpty().WithMessage("Enter a name.").MaximumLength(150).WithMessage("Use at most 150 characters.");

    public static IRuleBuilderOptions<T, string> Email<T>(this IRuleBuilder<T, string> rule) =>
        rule.NotEmpty().WithMessage("Enter an email address.")
            .MaximumLength(200).WithMessage("Use at most 200 characters.")
            .EmailAddress().WithMessage("Enter a valid email address, like name@mostrarpack.com.");

    /// <summary>Indian mobile: 10 digits starting 6–9, optionally with +91.</summary>
    public static IRuleBuilderOptions<T, string> IndianMobile<T>(this IRuleBuilder<T, string> rule) =>
        rule.NotEmpty().WithMessage("Enter a mobile number.")
            .Matches(@"^(\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}$").WithMessage("Enter a 10-digit Indian mobile number, like 98470 12345.");
}
