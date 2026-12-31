using FluentValidation;
using Mostrar.Application.Paging;

namespace Mostrar.Application.SystemAdmin;

// System screens for our team (Super Admin only, spec §1, task 0.12). These are the only screens allowed to read
// across companies (CLAUDE.md "Global query filters").

/// <summary>A company for the System pickers.</summary>
public sealed record CompanyOptionDto(long Id, string Name, bool IsActive);

/// <summary>A person who can appear in the audit log (client users and Super Admins).</summary>
public sealed record UserOptionDto(long Id, string Name, long? CompanyId, bool IsSuperAdmin);

/// <summary>A kind of audited record, for example "Branch" in module "Company & branches".</summary>
public sealed record RecordTypeDto(string Key, string Name, string Module);

public sealed record AuditOptionsDto(
    IReadOnlyList<CompanyOptionDto> Companies,
    IReadOnlyList<UserOptionDto> Users,
    IReadOnlyList<string> Modules,
    IReadOnlyList<RecordTypeDto> RecordTypes);

/// <summary>Audit log filters. Dates are IST calendar days, both ends included.</summary>
public sealed record AuditListFilter
{
    public long? CompanyId { get; init; }

    public long? UserId { get; init; }

    public string? Module { get; init; }

    public string? RecordType { get; init; }

    public string? RecordId { get; init; }

    /// <summary>"Created", "Updated" or "Deleted".</summary>
    public string? Action { get; init; }

    public DateOnly? From { get; init; }

    public DateOnly? To { get; init; }
}

/// <summary>One audit row in the list. Fields: the changed field names, for a quick look.</summary>
public sealed record AuditRowDto(
    long Id,
    DateTime OccurredAtUtc,
    long? UserId,
    string UserName,
    long? CompanyId,
    string? CompanyName,
    string Module,
    string RecordType,
    string RecordTypeName,
    string RecordId,
    string Action,
    IReadOnlyList<string> Fields);

/// <summary>Columns of the audit log export; keys match the list's columns on screen.</summary>
public static class AuditExport
{
    public static IReadOnlyList<Exporting.ExportColumn<AuditRowDto>> Columns { get; } =
    [
        new("occurredAt", "When", a => a.OccurredAtUtc, Exporting.ExportFormat.DateTime),
        new("user", "Person", a => a.UserName),
        new("company", "Company", a => a.CompanyName),
        new("module", "Module", a => a.Module),
        new("recordType", "Record", a => a.RecordTypeName),
        new("recordId", "Record no.", a => a.RecordId),
        new("action", "Action", a => a.Action == "Updated" ? "Edited" : a.Action),
        new("fields", "Fields", a => string.Join(", ", a.Fields)),
    ];
}

/// <summary>One changed field. Old is null for a new record; values are shown as text.</summary>
public sealed record AuditChangeDto(string Field, string Label, string? Old, string? New);

public sealed record AuditDetailDto(AuditRowDto Row, IReadOnlyList<AuditChangeDto> Changes);

public interface IAuditLogService
{
    Task<AuditOptionsDto> OptionsAsync(CancellationToken cancellationToken);

    Task<PagedResult<AuditRowDto>> ListAsync(PageRequest request, AuditListFilter filter, CancellationToken cancellationToken);

    /// <summary>Excel file of the same list (all matching rows, the columns named in <paramref name="columns"/>).</summary>
    Task<Exporting.ExportFile> ExportAsync(PageRequest request, AuditListFilter filter, string? columns, CancellationToken cancellationToken);

    Task<AuditDetailDto> GetAsync(long id, CancellationToken cancellationToken);
}

/// <summary>Error log filters. Dates are IST calendar days, both ends included.</summary>
public sealed record ErrorListFilter
{
    public DateOnly? From { get; init; }

    public DateOnly? To { get; init; }
}

public sealed record ErrorRowDto(
    long Id,
    DateTime OccurredAtUtc,
    long? UserId,
    string? UserName,
    long? CompanyId,
    string? CompanyName,
    string Method,
    string Path,
    int StatusCode,
    string ErrorType,
    string Message,
    string TraceId);

public sealed record ErrorDetailDto(ErrorRowDto Row, string Details);

public interface IErrorLogService
{
    Task<PagedResult<ErrorRowDto>> ListAsync(PageRequest request, ErrorListFilter filter, CancellationToken cancellationToken);

    Task<ErrorDetailDto> GetAsync(long id, CancellationToken cancellationToken);
}

/// <summary>What the API knows about an unexpected error.</summary>
public sealed record ErrorReport(long? UserId, long? CompanyId, string Method, string Path, int StatusCode, Exception Exception, string TraceId);

/// <summary>Saves unexpected server errors for System → Errors. Never throws: a failure is only logged.</summary>
public interface IErrorRecorder
{
    Task RecordAsync(ErrorReport report, CancellationToken cancellationToken);
}

/// <summary>One optional module for a company. Changed*: the last switch change (null = never changed, so on).</summary>
public sealed record ModuleSwitchDto(
    string Key,
    string Name,
    string Description,
    IReadOnlyList<string> Screens,
    bool IsOn,
    DateTime? ChangedAtUtc,
    string? ChangedBy);

public sealed record SetModuleSwitchRequest(bool IsOn);

public interface IModuleSwitchService
{
    Task<IReadOnlyList<CompanyOptionDto>> CompaniesAsync(CancellationToken cancellationToken);

    /// <summary>The company's modules. No company given: the first company.</summary>
    Task<IReadOnlyList<ModuleSwitchDto>> ListAsync(long? companyId, CancellationToken cancellationToken);

    Task<ModuleSwitchDto> SetAsync(long? companyId, string moduleKey, bool isOn, CancellationToken cancellationToken);
}

/// <summary>One company's user limit (task K.7). ActiveUsers: its active users; Super Admins never count. MaxActiveUsers null = no limit.</summary>
public sealed record UserLimitDto(long CompanyId, string Company, int ActiveUsers, int? MaxActiveUsers, int Version);

/// <param name="MaxActiveUsers">Must be in the body: null = no limit, left out = 400.</param>
/// <param name="Version">The version the person saw.</param>
public sealed record SetUserLimitRequest([property: System.Text.Json.Serialization.JsonRequired] int? MaxActiveUsers, int? Version);

public interface IUserLimitService
{
    Task<IReadOnlyList<UserLimitDto>> ListAsync(CancellationToken cancellationToken);

    /// <summary>May go below the users already active: nobody is signed out, but none can be added.</summary>
    Task<UserLimitDto> SetAsync(long companyId, SetUserLimitRequest request, CancellationToken cancellationToken);
}

public sealed record SystemInfoDto(
    string AppVersion,
    string Runtime,
    string OperatingSystem,
    string Environment,
    string DatabaseType,
    string? DatabaseVersion,
    string? DatabaseName,
    string? LastMigration,
    int AppliedMigrations,
    IReadOnlyList<string> PendingMigrations,
    DateTime ServerTimeUtc,
    DateTime StartedAtUtc,
    int Companies,
    int ActiveUsers,
    ReleaseCheckDto? Files);

/// <summary>Task F.50: the API's own files against the release's list. Null in <see cref="SystemInfoDto"/> = no list (not made with publish.ps1).</summary>
public sealed record ReleaseCheckDto(string? Version, int Total, IReadOnlyList<string> Missing, IReadOnlyList<string> Different);

public interface ISystemInfoService
{
    Task<SystemInfoDto> GetAsync(CancellationToken cancellationToken);
}

/// <summary>India Standard Time is UTC+5:30 all year (no daylight saving). Used for "from/to" day filters.</summary>
public static class IstDays
{
    private static readonly TimeSpan Offset = new(5, 30, 0);

    /// <summary>The first UTC moment of the IST day.</summary>
    public static DateTime StartUtc(DateOnly day) => DateTime.SpecifyKind(day.ToDateTime(TimeOnly.MinValue) - Offset, DateTimeKind.Utc);

    /// <summary>The first UTC moment after the IST day.</summary>
    public static DateTime EndUtc(DateOnly day) => StartUtc(day.AddDays(1));
}

public sealed class AuditListFilterValidator : AbstractValidator<AuditListFilter>
{
    public AuditListFilterValidator()
    {
        RuleFor(x => x.To).GreaterThanOrEqualTo(x => x.From).When(x => x.From is not null && x.To is not null).WithMessage("The end date is before the start date.");
        RuleFor(x => x.RecordId).MaximumLength(Domain.Platform.AuditLog.EntityIdMaxLength);
        RuleFor(x => x.Action).Must(a => a is null || Enum.TryParse<Domain.Platform.AuditAction>(a, ignoreCase: true, out _)).WithMessage("Choose created, edited or deleted.");
    }
}

public sealed class ErrorListFilterValidator : AbstractValidator<ErrorListFilter>
{
    public ErrorListFilterValidator()
    {
        RuleFor(x => x.To).GreaterThanOrEqualTo(x => x.From).When(x => x.From is not null && x.To is not null).WithMessage("The end date is before the start date.");
    }
}

public sealed class SetUserLimitRequestValidator : AbstractValidator<SetUserLimitRequest>
{
    public SetUserLimitRequestValidator()
    {
        RuleFor(x => x.MaxActiveUsers).InclusiveBetween(Domain.Organisation.Company.MaxActiveUsersFrom, Domain.Organisation.Company.MaxActiveUsersTo)
            .WithMessage("Enter 1 to 1000, or leave empty for no limit.");
    }
}

public sealed class SetModuleSwitchRequestValidator : AbstractValidator<SetModuleSwitchRequest>
{
    public SetModuleSwitchRequestValidator()
    {
        // A yes/no value has nothing else to check; the module key is checked by the service (404 when unknown).
        RuleFor(x => x).NotNull();
    }
}
