using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Notifications;
using Mostrar.Application.Sales;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Infrastructure.Jobs;

/// <summary>
/// The company a background job works for in its own scope. While it is set, <see cref="ICurrentUser"/> is a user-less
/// identity of that company, so the company filter, audit stamps (by "System") and data defaults work as in a request.
/// </summary>
public sealed class JobCompany
{
    public long? CompanyId { get; set; }

    public ICurrentUser? AsUser() => CompanyId is { } id ? new JobCurrentUser(id) : null;

    private sealed record JobCurrentUser(long Id) : ICurrentUser
    {
        public long? UserId => null;

        public long? CompanyId => Id;

        public long? BranchId => null;

        public bool IsSuperAdmin => false;
    }
}

/// <summary>
/// Hourly work for every company (task 1.8: quotations past Valid till become Expired). Off when <c>Jobs:Enabled</c> is
/// false (the integration tests run the work directly). Does nothing until the first-time setup has chosen a database.
/// </summary>
internal sealed partial class HourlyJobs(IServiceScopeFactory scopes, IDatabaseConfig database, IConfiguration configuration, ILogger<HourlyJobs> logger)
    : BackgroundService
{
    private static readonly TimeSpan Every = TimeSpan.FromHours(1);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!configuration.GetValue("Jobs:Enabled", true))
        {
            return;
        }

        using var timer = new PeriodicTimer(Every);
        do
        {
            try
            {
                if (database.Current is not null)
                {
                    await RunAsync(stoppingToken).ConfigureAwait(false);
                }
            }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                LogFailed(logger, e);
            }
        }
        while (await timer.WaitForNextTickAsync(stoppingToken).ConfigureAwait(false));
    }

    private async Task RunAsync(CancellationToken cancellationToken)
    {
        List<long> companies;
        await using (var scope = scopes.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            companies = await db.Companies.AsNoTracking().Select(c => c.Id).ToListAsync(cancellationToken).ConfigureAwait(false);
        }

        foreach (var companyId in companies)
        {
            await using var scope = scopes.CreateAsyncScope();
            scope.ServiceProvider.GetRequiredService<JobCompany>().CompanyId = companyId;
            var expired = await scope.ServiceProvider.GetRequiredService<IQuotationService>().ExpireDueAsync(cancellationToken).ConfigureAwait(false);
            if (expired > 0)
            {
                LogExpired(logger, expired, companyId);
            }

            // After the expiry, so a quotation that just expired no longer counts as "expiring".
            await scope.ServiceProvider.GetRequiredService<IAlertService>().RefreshAsync(cancellationToken).ConfigureAwait(false);
        }
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "{Count} quotation(s) of company {CompanyId} expired")]
    private static partial void LogExpired(ILogger logger, int count, long companyId);

    [LoggerMessage(Level = LogLevel.Error, Message = "Hourly jobs failed; they run again in an hour")]
    private static partial void LogFailed(ILogger logger, Exception exception);
}
