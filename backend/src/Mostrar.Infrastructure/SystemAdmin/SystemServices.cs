using System.Diagnostics;
using System.Linq.Expressions;
using System.Reflection;
using System.Runtime.InteropServices;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Mostrar.Application;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Errors;
using Mostrar.Application.Exporting;
using Mostrar.Application.Paging;
using Mostrar.Application.Search;
using Mostrar.Application.SystemAdmin;
using Mostrar.Domain.Organisation;
using Mostrar.Domain.Platform;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Infrastructure.SystemAdmin;

/// <summary>Names of users and companies for System lists, read across companies (Super Admin screens only).</summary>
internal static class SystemNames
{
    /// <param name="companyId">When set, only people of this company are named.</param>
    public static async Task<Dictionary<long, string>> UsersAsync(AppDbContext db, IEnumerable<long?> ids, CancellationToken cancellationToken, long? companyId = null)
    {
        var wanted = ids.OfType<long>().Distinct().ToList();
        if (wanted.Count == 0)
        {
            return [];
        }

        // Switched-off and deleted people still show by name in old rows.
        return await db.Users.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking()
            .Where(u => wanted.Contains(u.Id) && (companyId == null || u.CompanyId == companyId))
            .ToDictionaryAsync(u => u.Id, u => u.FullName, cancellationToken).ConfigureAwait(false);
    }

    public static async Task<Dictionary<long, string>> CompaniesAsync(AppDbContext db, IEnumerable<long?> ids, CancellationToken cancellationToken)
    {
        var wanted = ids.OfType<long>().Distinct().ToList();
        if (wanted.Count == 0)
        {
            return [];
        }

        return await db.Companies.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking()
            .Where(c => wanted.Contains(c.Id))
            .ToDictionaryAsync(c => c.Id, c => c.Name, cancellationToken).ConfigureAwait(false);
    }

    public static async Task<IReadOnlyList<CompanyOptionDto>> CompanyOptionsAsync(AppDbContext db, CancellationToken cancellationToken) =>
        await db.Companies.AsNoTracking().OrderBy(c => c.Name).ThenBy(c => c.Id)
            .Select(c => new CompanyOptionDto(c.Id, c.Name, c.IsActive))
            .ToListAsync(cancellationToken).ConfigureAwait(false);
}

/// <summary>
/// Audit log: System → Audit log for the Super Admin (task 0.12, every company) and Settings → Audit log for client
/// users (task 5.8, only their own company; our team's changes show as "Support team").
/// </summary>
internal sealed class AuditLogService(AppDbContext db, ITextSearch search, IExcelExporter exporter, ICurrentUser currentUser) : IAuditLogService
{
    public const string SupportTeam = "Support team";

    /// <summary>The company a client user is held to; null for the Super Admin (reads across companies).</summary>
    private long? OwnCompany => currentUser.IsSuperAdmin ? null : currentUser.CompanyId ?? 0;

    private static readonly Dictionary<string, Expression<Func<AuditLog, object?>>> Sortable = new(StringComparer.OrdinalIgnoreCase)
    {
        ["occurredAt"] = a => a.OccurredAtUtc,
        ["recordType"] = a => a.EntityType,
        ["action"] = a => a.Action,
    };

    public async Task<AuditOptionsDto> OptionsAsync(CancellationToken cancellationToken)
    {
        if (OwnCompany is { } own)
        {
            var people = await db.Users.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking()
                .Where(u => u.CompanyId == own).OrderBy(u => u.FullName)
                .Select(u => new UserOptionDto(u.Id, u.FullName, u.CompanyId, false))
                .ToListAsync(cancellationToken).ConfigureAwait(false);
            return new AuditOptionsDto([], people, AuditRecordTypes.Modules, AuditRecordTypes.All);
        }

        var companies = await SystemNames.CompanyOptionsAsync(db, cancellationToken).ConfigureAwait(false);
        var users = await db.Users.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking()
            .OrderBy(u => u.IsSuperAdmin).ThenBy(u => u.FullName)
            .Select(u => new UserOptionDto(u.Id, u.FullName, u.CompanyId, u.IsSuperAdmin))
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        return new AuditOptionsDto(companies, users, AuditRecordTypes.Modules, AuditRecordTypes.All);
    }

    public async Task<PagedResult<AuditRowDto>> ListAsync(PageRequest request, AuditListFilter filter, CancellationToken cancellationToken)
    {
        var page = await Filtered(request, filter).ToPagedResultAsync(request, cancellationToken).ConfigureAwait(false);
        var rows = await ToRowsAsync(page.Items, cancellationToken).ConfigureAwait(false);
        return new PagedResult<AuditRowDto>(rows, page.Total, page.Page, page.PageSize);
    }

    public async Task<ExportFile> ExportAsync(PageRequest request, AuditListFilter filter, string? columns, CancellationToken cancellationToken)
    {
        var picked = ExportRules.Pick(AuditExport.Columns, columns);
        var entries = await Filtered(request, filter).ToExportRowsAsync(cancellationToken).ConfigureAwait(false);
        var rows = await ToRowsAsync(entries, cancellationToken).ConfigureAwait(false);
        return exporter.Build("Audit log", picked, rows);
    }

    /// <summary>The filtered, searched and sorted audit rows, shared by the list and its export.</summary>
    private IQueryable<AuditLog> Filtered(PageRequest request, AuditListFilter filter)
    {
        ArgumentNullException.ThrowIfNull(request);
        ArgumentNullException.ThrowIfNull(filter);

        // AuditLog is not company-owned (it also holds Super Admin changes), so no company filter applies here.
        var query = db.AuditLogs.AsNoTracking();
        if (OwnCompany is { } own)
        {
            query = query.Where(a => a.CompanyId == own);
        }
        else if (filter.CompanyId is { } companyId)
        {
            query = query.Where(a => a.CompanyId == companyId);
        }

        if (filter.UserId is { } userId)
        {
            query = query.Where(a => a.UserId == userId);
        }

        if (!string.IsNullOrWhiteSpace(filter.Module))
        {
            if (string.Equals(filter.Module, AuditRecordTypes.Other, StringComparison.OrdinalIgnoreCase))
            {
                var known = AuditRecordTypes.KnownTypes;
                query = query.Where(a => !known.Contains(a.EntityType));
            }
            else
            {
                var types = AuditRecordTypes.TypesOf(filter.Module);
                query = query.Where(a => types.Contains(a.EntityType));
            }
        }

        if (!string.IsNullOrWhiteSpace(filter.RecordType))
        {
            query = query.Where(a => a.EntityType == filter.RecordType);
        }

        if (!string.IsNullOrWhiteSpace(filter.RecordId))
        {
            var recordId = filter.RecordId.Trim();
            query = query.Where(a => a.EntityId == recordId);
        }

        if (filter.Action is { Length: > 0 } && Enum.TryParse<AuditAction>(filter.Action, ignoreCase: true, out var action))
        {
            query = query.Where(a => a.Action == action);
        }

        if (filter.From is { } from)
        {
            var start = IstDays.StartUtc(from);
            query = query.Where(a => a.OccurredAtUtc >= start);
        }

        if (filter.To is { } to)
        {
            var end = IstDays.EndUtc(to);
            query = query.Where(a => a.OccurredAtUtc < end);
        }

        // Search looks inside the old and new values. Newest first; the id keeps rows of one save in order.
        query = search.Apply(query, request.Search, a => a.Changes).ApplySort(request.Sort, Sortable, "-occurredAt");
        return ((IOrderedQueryable<AuditLog>)query).ThenByDescending(a => a.Id);
    }

    public async Task<AuditDetailDto> GetAsync(long id, CancellationToken cancellationToken)
    {
        var own = OwnCompany;
        var entry = await db.AuditLogs.AsNoTracking().SingleOrDefaultAsync(a => a.Id == id && (own == null || a.CompanyId == own), cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("This audit entry was not found.");
        var row = (await ToRowsAsync([entry], cancellationToken).ConfigureAwait(false))[0];
        return new AuditDetailDto(row, AuditRecordTypes.ParseChanges(entry.Changes));
    }

    private async Task<IReadOnlyList<AuditRowDto>> ToRowsAsync(IReadOnlyList<AuditLog> entries, CancellationToken cancellationToken)
    {
        var own = OwnCompany;
        var users = await SystemNames.UsersAsync(db, entries.Select(e => e.UserId), cancellationToken, own).ConfigureAwait(false);
        var companies = own is null
            ? await SystemNames.CompaniesAsync(db, entries.Select(e => e.CompanyId), cancellationToken).ConfigureAwait(false)
            : [];
        var unknown = own is null ? null : SupportTeam; // a client user sees our team's changes without a name
        return [.. entries.Select(e => new AuditRowDto(
            e.Id,
            e.OccurredAtUtc,
            e.UserId,
            e.UserId is { } u ? users.GetValueOrDefault(u, unknown ?? $"User #{u}") : "System",
            e.CompanyId,
            e.CompanyId is { } c ? companies.GetValueOrDefault(c) : null,
            AuditRecordTypes.ModuleOf(e.EntityType),
            e.EntityType,
            AuditRecordTypes.NameOf(e.EntityType),
            e.EntityId,
            e.Action.ToString(),
            e.Action == AuditAction.Updated ? AuditRecordTypes.FieldNames(e.Changes) : []))];
    }
}

/// <summary>System → Errors (task 0.12): unexpected server errors saved by <see cref="ErrorRecorder"/>.</summary>
internal sealed class ErrorLogService(AppDbContext db, ITextSearch search) : IErrorLogService
{
    private static readonly Dictionary<string, Expression<Func<ErrorLogEntry, object?>>> Sortable = new(StringComparer.OrdinalIgnoreCase)
    {
        ["occurredAt"] = e => e.OccurredAtUtc,
        ["path"] = e => e.Path,
        ["errorType"] = e => e.ErrorType,
    };

    public async Task<PagedResult<ErrorRowDto>> ListAsync(PageRequest request, ErrorListFilter filter, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        ArgumentNullException.ThrowIfNull(filter);
        var query = db.ErrorLogs.AsNoTracking();
        if (filter.From is { } from)
        {
            var start = IstDays.StartUtc(from);
            query = query.Where(e => e.OccurredAtUtc >= start);
        }

        if (filter.To is { } to)
        {
            var end = IstDays.EndUtc(to);
            query = query.Where(e => e.OccurredAtUtc < end);
        }

        query = search.Apply(query, request.Search, e => e.Message, e => e.Path, e => e.ErrorType, e => e.TraceId)
            .ApplySort(request.Sort, Sortable, "-occurredAt");
        query = ((IOrderedQueryable<ErrorLogEntry>)query).ThenByDescending(e => e.Id);

        var page = await query.ToPagedResultAsync(request, cancellationToken).ConfigureAwait(false);
        var rows = await ToRowsAsync(page.Items, cancellationToken).ConfigureAwait(false);
        return new PagedResult<ErrorRowDto>(rows, page.Total, page.Page, page.PageSize);
    }

    public async Task<ErrorDetailDto> GetAsync(long id, CancellationToken cancellationToken)
    {
        var entry = await db.ErrorLogs.AsNoTracking().SingleOrDefaultAsync(e => e.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("This error was not found. Errors are kept for 30 days.");
        var row = (await ToRowsAsync([entry], cancellationToken).ConfigureAwait(false))[0];
        return new ErrorDetailDto(row, entry.Details);
    }

    private async Task<IReadOnlyList<ErrorRowDto>> ToRowsAsync(IReadOnlyList<ErrorLogEntry> entries, CancellationToken cancellationToken)
    {
        var users = await SystemNames.UsersAsync(db, entries.Select(e => e.UserId), cancellationToken).ConfigureAwait(false);
        var companies = await SystemNames.CompaniesAsync(db, entries.Select(e => e.CompanyId), cancellationToken).ConfigureAwait(false);
        return [.. entries.Select(e => new ErrorRowDto(
            e.Id,
            e.OccurredAtUtc,
            e.UserId,
            e.UserId is { } u ? users.GetValueOrDefault(u, $"User #{u}") : null,
            e.CompanyId,
            e.CompanyId is { } c ? companies.GetValueOrDefault(c) : null,
            e.Method,
            e.Path,
            e.StatusCode,
            e.ErrorType,
            e.Message,
            e.TraceId))];
    }
}

/// <summary>
/// Saves an unexpected error in its own scope and DbContext, so a broken request's context or transaction cannot
/// stop it. Removes rows older than 30 days at the same time. Never throws.
/// </summary>
internal sealed partial class ErrorRecorder(IServiceScopeFactory scopes, IClock clock, ILogger<ErrorRecorder> logger) : IErrorRecorder
{
    public async Task RecordAsync(ErrorReport report, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(report);
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            if (scope.ServiceProvider.GetRequiredService<IDatabaseConfig>().Current is null)
            {
                return; // No database yet (before setup): the log file still has the error.
            }

            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var now = clock.UtcNow;
            db.ErrorLogs.Add(new ErrorLogEntry(
                now,
                report.UserId,
                report.CompanyId,
                report.Method,
                report.Path,
                report.StatusCode,
                report.Exception.GetType().FullName ?? report.Exception.GetType().Name,
                report.Exception.Message,
                report.Exception.ToString(),
                report.TraceId));
            await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);

            var cutoff = now - ErrorLogEntry.KeptFor;
            await db.ErrorLogs.Where(e => e.OccurredAtUtc < cutoff).ExecuteDeleteAsync(cancellationToken).ConfigureAwait(false);
        }
#pragma warning disable CA1031 // Saving the error must never cause a second error; the log file keeps it anyway.
        catch (Exception ex)
#pragma warning restore CA1031
        {
            LogNotSaved(logger, ex);
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Could not save an error to the error log table.")]
    private static partial void LogNotSaved(ILogger logger, Exception exception);
}

/// <summary>System → Feature switches (task 0.12). Rows are written for the chosen company, not the Super Admin's.</summary>
internal sealed class ModuleSwitchService(AppDbContext db) : IModuleSwitchService
{
    public Task<IReadOnlyList<CompanyOptionDto>> CompaniesAsync(CancellationToken cancellationToken) =>
        SystemNames.CompanyOptionsAsync(db, cancellationToken);

    public async Task<IReadOnlyList<ModuleSwitchDto>> ListAsync(long? companyId, CancellationToken cancellationToken)
    {
        var company = await ResolveCompanyAsync(companyId, cancellationToken).ConfigureAwait(false);
        var rows = await RowsAsync(company, cancellationToken).ConfigureAwait(false);
        var names = await SystemNames.UsersAsync(db, rows.Select(r => r.UpdatedById), cancellationToken).ConfigureAwait(false);
        return [.. Modules.All.Select(m => ToDto(m, rows.FirstOrDefault(r => r.ModuleKey == m.Key), names))];
    }

    public async Task<ModuleSwitchDto> SetAsync(long? companyId, string moduleKey, bool isOn, CancellationToken cancellationToken)
    {
        var module = Modules.Find(moduleKey) ?? throw new NotFoundException("There is no such module.");
        var company = await ResolveCompanyAsync(companyId, cancellationToken).ConfigureAwait(false);
        var row = (await RowsAsync(company, cancellationToken, tracked: true).ConfigureAwait(false)).FirstOrDefault(r => r.ModuleKey == module.Key);
        if (row is null)
        {
            row = new ModuleSwitch(company, module.Key, isOn);
            db.ModuleSwitches.Add(row);
        }
        else
        {
            row.Set(isOn);
        }

        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        var names = await SystemNames.UsersAsync(db, [row.UpdatedById], cancellationToken).ConfigureAwait(false);
        return ToDto(module, row, names);
    }

    private async Task<long> ResolveCompanyAsync(long? companyId, CancellationToken cancellationToken)
    {
        var query = db.Companies.AsNoTracking();
        var id = companyId is { } wanted
            ? await query.Where(c => c.Id == wanted).Select(c => (long?)c.Id).SingleOrDefaultAsync(cancellationToken).ConfigureAwait(false)
            : await query.OrderBy(c => c.Id).Select(c => (long?)c.Id).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        return id ?? throw new NotFoundException("This company was not found.");
    }

    // The one place outside a company's own session that reads its switches: only the company filter is skipped.
    private Task<List<ModuleSwitch>> RowsAsync(long companyId, CancellationToken cancellationToken, bool tracked = false)
    {
        var query = db.ModuleSwitches.IgnoreQueryFilters([AppDbContext.CompanyFilter]).Where(m => m.CompanyId == companyId);
        return (tracked ? query : query.AsNoTracking()).ToListAsync(cancellationToken);
    }

    private static ModuleSwitchDto ToDto(ModuleDefinition module, ModuleSwitch? row, Dictionary<long, string> names) => new(
        module.Key,
        module.Name,
        module.Description,
        module.Screens,
        row?.IsOn ?? true,
        row?.UpdatedAtUtc,
        row?.UpdatedById is { } by ? names.GetValueOrDefault(by) : null);
}

/// <summary>System → User limit (task K.7): how many users each company may have active.</summary>
internal sealed class UserLimitService(AppDbContext db) : IUserLimitService
{
    public async Task<IReadOnlyList<UserLimitDto>> ListAsync(CancellationToken cancellationToken) =>
        await Rows(db.Companies.OrderBy(c => c.Name).ThenBy(c => c.Id)).ToListAsync(cancellationToken).ConfigureAwait(false);

    public async Task<UserLimitDto> SetAsync(long companyId, SetUserLimitRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var company = await db.Companies.SingleOrDefaultAsync(c => c.Id == companyId, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("This company was not found.");
        Settings.Concurrency.Expect(db, company, request.Version);
        company.SetMaxActiveUsers(request.MaxActiveUsers);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await Rows(db.Companies.Where(c => c.Id == companyId)).SingleAsync(cancellationToken).ConfigureAwait(false);
    }

    private IQueryable<UserLimitDto> Rows(IQueryable<Company> companies) => companies.AsNoTracking().Select(c =>
        new UserLimitDto(c.Id, c.Name, db.Users.Count(u => u.CompanyId == c.Id && u.IsActive && !u.IsSuperAdmin), c.MaxActiveUsers, c.Version));
}

/// <summary>System → Info (task 0.12): versions, database and server time.</summary>
internal sealed class SystemInfoService(AppDbContext db, IDatabaseConfig databaseConfig, IHostEnvironment environment, IClock clock) : ISystemInfoService
{
    public async Task<SystemInfoDto> GetAsync(CancellationToken cancellationToken)
    {
        var provider = databaseConfig.Current?.Provider;
        string? version = null;
        string? name = null;
        var connection = db.Database.GetDbConnection();
        await db.Database.OpenConnectionAsync(cancellationToken).ConfigureAwait(false);
        try
        {
            version = connection.ServerVersion;
            name = connection.Database;
        }
        finally
        {
            await db.Database.CloseConnectionAsync().ConfigureAwait(false);
        }

        var applied = (await db.Database.GetAppliedMigrationsAsync(cancellationToken).ConfigureAwait(false)).ToList();
        var pending = (await db.Database.GetPendingMigrationsAsync(cancellationToken).ConfigureAwait(false)).ToList();
        var companies = await db.Companies.CountAsync(cancellationToken).ConfigureAwait(false);
        var users = await db.Users.CountAsync(u => u.IsActive && !u.IsSuperAdmin, cancellationToken).ConfigureAwait(false);

        using var process = Process.GetCurrentProcess();
        return new SystemInfoDto(
            AppVersion(),
            RuntimeInformation.FrameworkDescription,
            RuntimeInformation.OSDescription,
            environment.EnvironmentName,
            provider switch
            {
                DatabaseProvider.SqlServer => "SQL Server",
                DatabaseProvider.PostgreSql => "PostgreSQL",
                _ => "Not set up",
            },
            version,
            name,
            applied.LastOrDefault(),
            applied.Count,
            pending,
            clock.UtcNow,
            process.StartTime.ToUniversalTime(),
            companies,
            users,
            await ReleaseFiles.CheckAsync(AppContext.BaseDirectory, cancellationToken).ConfigureAwait(false));
    }

    /// <summary>The API's version, with the commit cut to 7 characters ("1.0.0+3e31502").</summary>
    private static string AppVersion()
    {
        var assembly = Assembly.GetEntryAssembly() ?? typeof(SystemInfoService).Assembly;
        var informational = assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion
            ?? assembly.GetName().Version?.ToString()
            ?? "unknown";
        var plus = informational.IndexOf('+', StringComparison.Ordinal);
        return plus >= 0 && informational.Length > plus + 8 ? informational[..(plus + 8)] : informational;
    }
}
