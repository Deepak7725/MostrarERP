using FluentValidation;
using Mostrar.Application.Validation;
using Mostrar.Domain.Tax;

namespace Mostrar.Application.Setup;

// First-time setup (task 0.4, brief §7.4, spec §1). Used only until setup is finished; then the setup API disappears.

/// <summary>Where the database is. Provider is "SqlServer" or "PostgreSql". RequireSsl: PostgreSQL only, for cloud servers such as Neon.</summary>
public sealed record DatabaseConnectionInput(
    string Provider,
    string Server,
    int? Port,
    string Database,
    bool WindowsAuthentication,
    string? Username,
    string? Password,
    bool TrustServerCertificate,
    bool RequireSsl = false);

public sealed record TestConnectionRequest(string SetupKey, DatabaseConnectionInput Database);

public sealed record TestConnectionResult(bool Connected, bool DatabaseExists, bool DatabaseHasUsers, string Message);

public sealed record SuperAdminInput(string FullName, string Email, string Password);

public sealed record CompanyInput(string Name, string StateCode, string? Gstin);

public sealed record OwnerInput(string FullName, string Email, string Mobile, string Password);

public sealed record CompleteSetupRequest(
    string SetupKey,
    DatabaseConnectionInput Database,
    SuperAdminInput SuperAdmin,
    CompanyInput Company,
    OwnerInput Owner);

public sealed record SetupStatus(bool SetupRequired);

public sealed record VerifyKeyRequest(string SetupKey);

public interface ISetupService
{
    /// <summary>True once setup has finished (or a database is configured some other way): setup is locked for good.</summary>
    bool IsLocked { get; }

    /// <summary>Throws ForbiddenException (403) when the key is wrong.</summary>
    void VerifyKey(string setupKey);

    /// <summary>Checks the key, then whether the server answers and whether the database exists and already has users.</summary>
    Task<TestConnectionResult> TestConnectionAsync(TestConnectionRequest request, CancellationToken cancellationToken);

    /// <summary>Checks the key, creates the tables, loads defaults, creates the logins, saves the encrypted config and locks setup.</summary>
    Task CompleteAsync(CompleteSetupRequest request, CancellationToken cancellationToken);
}

public sealed class DatabaseConnectionInputValidator : AbstractValidator<DatabaseConnectionInput>
{
    public DatabaseConnectionInputValidator()
    {
        RuleFor(x => x.Provider).Must(p => p is "SqlServer" or "PostgreSql").WithMessage("Choose SQL Server or PostgreSQL.");
        RuleFor(x => x.Server).NotEmpty().WithMessage("Enter the server name or address.").MaximumLength(200);
        RuleFor(x => x.Port).InclusiveBetween(1, 65535).When(x => x.Port is not null).WithMessage("Port is a number from 1 to 65535.");
        RuleFor(x => x.Database).NotEmpty().WithMessage("Enter a database name.")
            .Matches("^[A-Za-z][A-Za-z0-9_]{0,62}$").WithMessage("Use letters, numbers and _ only, starting with a letter (for example mostrar_erp).");
        RuleFor(x => x.WindowsAuthentication).Equal(false).When(x => x.Provider == "PostgreSql").WithMessage("PostgreSQL needs a user name and password.");
        RuleFor(x => x.Username).NotEmpty().When(x => !x.WindowsAuthentication).WithMessage("Enter the database user name.");
        RuleFor(x => x.Password).NotEmpty().When(x => !x.WindowsAuthentication).WithMessage("Enter the database password.");
    }
}

public sealed class TestConnectionRequestValidator : AbstractValidator<TestConnectionRequest>
{
    public TestConnectionRequestValidator()
    {
        RuleFor(x => x.SetupKey).NotEmpty().WithMessage("Enter the setup key from the server log.");
        RuleFor(x => x.Database).NotNull().SetValidator(new DatabaseConnectionInputValidator());
    }
}

public sealed class CompleteSetupRequestValidator : AbstractValidator<CompleteSetupRequest>
{
    public CompleteSetupRequestValidator()
    {
        RuleFor(x => x.SetupKey).NotEmpty().WithMessage("Enter the setup key from the server log.");
        RuleFor(x => x.Database).NotNull().SetValidator(new DatabaseConnectionInputValidator());

        RuleFor(x => x.SuperAdmin).NotNull();
        RuleFor(x => x.SuperAdmin.FullName).PersonName().When(x => x.SuperAdmin is not null);
        RuleFor(x => x.SuperAdmin.Email).Email().When(x => x.SuperAdmin is not null);
        RuleFor(x => x.SuperAdmin.Password).StrongPassword().When(x => x.SuperAdmin is not null);

        RuleFor(x => x.Company).NotNull();
        RuleFor(x => x.Company.Name).NotEmpty().WithMessage("Enter the company name.").MaximumLength(200).When(x => x.Company is not null);
        RuleFor(x => x.Company.StateCode).Must(IndianStates.IsValidCode).WithMessage("Choose the company's state.").When(x => x.Company is not null);
        RuleFor(x => x.Company.Gstin)
            .Must(g => Gstin.IsValid(g!.Trim().ToUpperInvariant())).WithMessage("This GSTIN is not valid. Check the 15 characters.")
            .Must((x, g) => g!.Trim().StartsWith(x.Company.StateCode, StringComparison.Ordinal))
            .WithMessage("The GSTIN's first two digits must match the state you chose.")
            .When(x => x.Company is not null && !string.IsNullOrWhiteSpace(x.Company.Gstin));

        RuleFor(x => x.Owner).NotNull();
        RuleFor(x => x.Owner.FullName).PersonName().When(x => x.Owner is not null);
        RuleFor(x => x.Owner.Email).Email()
            .Must((x, email) => !string.Equals(email?.Trim(), x.SuperAdmin?.Email?.Trim(), StringComparison.OrdinalIgnoreCase))
            .WithMessage("Use a different email from the Super Admin's.")
            .When(x => x.Owner is not null);
        RuleFor(x => x.Owner.Mobile).IndianMobile().When(x => x.Owner is not null);
        RuleFor(x => x.Owner.Password).StrongPassword().When(x => x.Owner is not null);
    }
}
