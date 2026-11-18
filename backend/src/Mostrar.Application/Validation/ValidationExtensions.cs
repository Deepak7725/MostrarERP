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

    /// <summary>Optional GSTIN: 15 characters with the right check digit.</summary>
    public static IRuleBuilderOptions<T, string?> OptionalGstin<T>(this IRuleBuilder<T, string?> rule) =>
        rule.Must(g => string.IsNullOrWhiteSpace(g) || Domain.Tax.Gstin.IsValid(g.Trim().ToUpperInvariant()))
            .WithMessage("Enter a valid 15-character GSTIN, like 33ABCDE1234F1Z7.");

    public static IRuleBuilderOptions<T, string?> OptionalPan<T>(this IRuleBuilder<T, string?> rule) =>
        rule.Must(v => string.IsNullOrWhiteSpace(v) || System.Text.RegularExpressions.Regex.IsMatch(v.Trim(), "^[A-Za-z]{5}[0-9]{4}[A-Za-z]$")).WithMessage("Enter a valid 10-character PAN, like ABCDE1234F.");

    public static IRuleBuilderOptions<T, string?> OptionalPinCode<T>(this IRuleBuilder<T, string?> rule) =>
        rule.Must(v => string.IsNullOrWhiteSpace(v) || System.Text.RegularExpressions.Regex.IsMatch(v.Trim(), "^[1-9][0-9]{5}$")).WithMessage("Enter a 6-digit PIN code, like 641105.");

    /// <summary>Landline or mobile: digits, spaces, +, - and brackets, 6–20 characters.</summary>
    public static IRuleBuilderOptions<T, string?> OptionalPhone<T>(this IRuleBuilder<T, string?> rule) =>
        rule.Must(v => string.IsNullOrWhiteSpace(v) || System.Text.RegularExpressions.Regex.IsMatch(v.Trim(), @"^\+?[0-9 ()\-]{6,20}$")).WithMessage("Enter a phone number, like 0422 2345678 or 98470 12345.");

    public static IRuleBuilderOptions<T, string?> OptionalWebsite<T>(this IRuleBuilder<T, string?> rule) =>
        rule.MaximumLength(200).WithMessage("Use at most 200 characters.")
            .Must(w => string.IsNullOrWhiteSpace(w) || (Uri.TryCreate(w.Trim(), UriKind.Absolute, out var u) && (u.Scheme == Uri.UriSchemeHttps || u.Scheme == Uri.UriSchemeHttp)))
            .WithMessage("Enter the full address, like https://www.mostrarpack.com.");

    public static IRuleBuilderOptions<T, string?> OptionalEmail<T>(this IRuleBuilder<T, string?> rule) =>
        rule.MaximumLength(200).WithMessage("Use at most 200 characters.")
            .Must(v => string.IsNullOrWhiteSpace(v) || System.Text.RegularExpressions.Regex.IsMatch(v.Trim(), @"^[^@\s]+@[^@\s]+\.[^@\s]+$"))
            .WithMessage("Enter a valid email address, like name@mostrarpack.com.");

    /// <summary>Indian IFSC: 4 letters, 0, then 6 letters or digits.</summary>
    public static IRuleBuilderOptions<T, string> Ifsc<T>(this IRuleBuilder<T, string> rule) =>
        rule.NotEmpty().WithMessage("Enter the IFSC.")
            .Matches("^[A-Za-z]{4}0[A-Za-z0-9]{6}$").WithMessage("Enter a valid 11-character IFSC, like HDFC0001234.");

    public static IRuleBuilderOptions<T, string> BankAccountNumber<T>(this IRuleBuilder<T, string> rule) =>
        rule.NotEmpty().WithMessage("Enter the account number.")
            .Matches("^[0-9]{9,18}$").WithMessage("An account number has 9 to 18 digits.");

    public static IRuleBuilderOptions<T, string?> OptionalUpiId<T>(this IRuleBuilder<T, string?> rule) =>
        rule.Must(v => string.IsNullOrWhiteSpace(v) || System.Text.RegularExpressions.Regex.IsMatch(v.Trim(), @"^[A-Za-z0-9.\-_]{2,256}@[A-Za-z]{2,64}$")).WithMessage("Enter a UPI ID, like mostrarpack@hdfcbank.");

    public static IRuleBuilderOptions<T, string?> OptionalStateCode<T>(this IRuleBuilder<T, string?> rule) =>
        rule.Must(c => string.IsNullOrEmpty(c) || Domain.Tax.IndianStates.IsValidCode(c)).WithMessage("Choose a state.");

    /// <summary>Indian mobile: 10 digits starting 6–9, optionally with +91.</summary>
    public static IRuleBuilderOptions<T, string> IndianMobile<T>(this IRuleBuilder<T, string> rule) =>
        rule.NotEmpty().WithMessage("Enter a mobile number.")
            .Matches(@"^(\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}$").WithMessage("Enter a 10-digit Indian mobile number, like 98470 12345.");
}
