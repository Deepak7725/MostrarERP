using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Notifications;
using Mostrar.Application.Errors;
using Mostrar.Domain.Common;
using Mostrar.Domain.Crm;
using Mostrar.Domain.Inventory;
using Mostrar.Domain.Production;
using Mostrar.Domain.Sales;
using Mostrar.Domain.Workflow;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Infrastructure.Notifications;

/// <summary>
/// The bell (task 1.11). Alerts are built once an hour from the rules in Settings → Notifications: one alert per person and
/// record, reworded when the days change, cleared when the cause is gone. Only the alerts whose module exists are built
/// (follow-up due, quote expiring, design waiting); the later modules add theirs to <see cref="WantedAsync"/>.
/// </summary>
internal sealed class AlertService(AppDbContext db, ICurrentUser user, IClock clock) : IAlertService
{
    private const int ListMax = 50;

    private static readonly AlertKind[] Built = [AlertKind.FollowUpDue, AlertKind.QuoteExpiring, AlertKind.DesignWaiting, AlertKind.JobLate, AlertKind.DeliveryAtRisk, AlertKind.LowStock, AlertKind.PaymentOverdue];

    /// <summary>Orders whose goods are still being made (Ready means every job is packed; hold and cancel are not chased).</summary>
    private static readonly SalesOrderStatus[] InMaking = [SalesOrderStatus.Confirmed, SalesOrderStatus.InProduction];

    private sealed record Wanted(long UserId, AlertKind Kind, string RecordType, long RecordId, string Text, string Path);

    public async Task<MyAlertsDto> MineAsync(CancellationToken cancellationToken)
    {
        var me = user.UserId ?? throw new NotFoundException("Sign in first.");
        var open = db.Alerts.Where(a => a.UserId == me && a.ClearedAtUtc == null);
        var unread = await open.CountAsync(a => a.ReadAtUtc == null, cancellationToken).ConfigureAwait(false);
        var rows = await open.OrderByDescending(a => a.CreatedAtUtc).ThenByDescending(a => a.Id).Take(ListMax).AsNoTracking().ToListAsync(cancellationToken).ConfigureAwait(false);
        return new MyAlertsDto(unread, rows.ConvertAll(a => new AlertDto(a.Id, a.Kind.ToString(), a.Text, a.Path, a.CreatedAtUtc, a.ReadAtUtc is not null)));
    }

    public async Task MarkReadAsync(long id, CancellationToken cancellationToken)
    {
        var me = user.UserId ?? throw new NotFoundException("Sign in first.");
        var alert = await db.Alerts.FirstOrDefaultAsync(a => a.Id == id && a.UserId == me, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("Alert not found.");
        alert.MarkRead(clock.UtcNow);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
    }

    public async Task MarkAllReadAsync(CancellationToken cancellationToken)
    {
        var me = user.UserId ?? throw new NotFoundException("Sign in first.");
        var now = clock.UtcNow;
        await db.Alerts.Where(a => a.UserId == me && a.ClearedAtUtc == null && a.ReadAtUtc == null)
            .ExecuteUpdateAsync(s => s.SetProperty(a => a.ReadAtUtc, now), cancellationToken).ConfigureAwait(false);
    }

    public async Task<int> RefreshAsync(CancellationToken cancellationToken)
    {
        var companyId = user.CompanyId ?? throw new InvalidOperationException("Alerts are built for one company.");
        var now = clock.UtcNow;
        await Settings.WorkflowDefaults.EnsureAsync(db, cancellationToken, companyId).ConfigureAwait(false); // older databases may have no rules yet
        var wanted = await WantedAsync(IndiaTime.DateOf(now), cancellationToken).ConfigureAwait(false);
        var byKey = wanted.ToDictionary(w => (w.UserId, w.Kind, w.RecordType, w.RecordId));

        var existing = await db.Alerts.Where(a => Built.Contains(a.Kind)).ToListAsync(cancellationToken).ConfigureAwait(false);
        foreach (var alert in existing)
        {
            if (byKey.Remove((alert.UserId, alert.Kind, alert.RecordType, alert.RecordId), out var w))
            {
                alert.Refresh(w.Text, w.Path, now);
            }
            else
            {
                alert.Clear(now);
            }
        }

        // Whatever is left in byKey is new.
        db.Alerts.AddRange(byKey.Values.Select(w => new Alert(companyId, w.UserId, w.Kind, w.RecordType, w.RecordId, w.Text, w.Path, now)));
        db.Alerts.RemoveRange(existing.Where(a => a.ClearedAtUtc < now - Alert.ClearedKeptFor));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return wanted.Count;
    }

    /// <summary>Everything that should be in somebody's bell right now.</summary>
    private async Task<List<Wanted>> WantedAsync(DateOnly today, CancellationToken cancellationToken)
    {
        var rules = await db.AlertRules.Include(r => r.Recipients).Where(r => r.IsOn && Built.Contains(r.Kind)).AsNoTracking()
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var result = new List<Wanted>();
        foreach (var rule in rules)
        {
            var raised = rule.Kind switch
            {
                AlertKind.FollowUpDue => await FollowUpsAsync(today, cancellationToken).ConfigureAwait(false),
                AlertKind.QuoteExpiring => await QuotesAsync(today, rule.Days ?? 0, cancellationToken).ConfigureAwait(false),
                AlertKind.JobLate => await LateJobsAsync(cancellationToken).ConfigureAwait(false),
                AlertKind.DeliveryAtRisk => await AtRiskOrdersAsync(today, rule.Days ?? 0, cancellationToken).ConfigureAwait(false),
                AlertKind.LowStock => await LowStockAsync(cancellationToken).ConfigureAwait(false),
                AlertKind.PaymentOverdue => await OverdueInvoicesAsync(today, rule.Days ?? 0, cancellationToken).ConfigureAwait(false),
                _ => await DesignsAsync(today, rule.Days ?? 0, cancellationToken).ConfigureAwait(false),
            };
            if (raised.Count == 0)
            {
                continue;
            }

            var others = await OtherPeopleAsync(rule, cancellationToken).ConfigureAwait(false);
            foreach (var (recordType, recordId, responsible, text, path) in raised)
            {
                var people = new HashSet<long>(others);
                if (rule.NotifyResponsible && responsible is { } r)
                {
                    people.Add(r);
                }

                result.AddRange(people.Select(p => new Wanted(p, rule.Kind, recordType, recordId, text, path)));
            }
        }

        // A switched-off person gets nothing.
        var active = await db.Users.Where(u => u.IsActive).Select(u => u.Id).ToListAsync(cancellationToken).ConfigureAwait(false);
        return result.Where(w => active.Contains(w.UserId)).ToList();
    }

    /// <summary>The roles and named users chosen on the rule (the person responsible is added per record).</summary>
    private async Task<List<long>> OtherPeopleAsync(AlertRule rule, CancellationToken cancellationToken)
    {
        var users = rule.Recipients.Where(r => r.UserId is not null).Select(r => r.UserId!.Value).ToList();
        var roles = rule.Recipients.Where(r => r.RoleId is not null).Select(r => r.RoleId!.Value).ToList();
        if (roles.Count > 0)
        {
            users.AddRange(await db.UserRoles.Where(ur => roles.Contains(ur.RoleId)).Select(ur => ur.UserId).ToListAsync(cancellationToken).ConfigureAwait(false));
        }

        return users.Distinct().ToList();
    }

    private async Task<List<(string Type, long Id, long? Responsible, string Text, string Path)>> FollowUpsAsync(DateOnly today, CancellationToken cancellationToken)
    {
        var leads = await db.Leads.AsNoTracking()
            .Where(l => l.Status != LeadStatus.Won && l.Status != LeadStatus.Lost && l.NextFollowUpDate != null && l.NextFollowUpDate <= today)
            .Select(l => new { l.Id, l.AssignedToId, l.BusinessName, Due = l.NextFollowUpDate!.Value })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        return leads.ConvertAll(l =>
        {
            var late = today.DayNumber - l.Due.DayNumber;
            var when = late == 0 ? "follow-up is today" : $"follow-up {Days(late)} late";
            return ("lead", l.Id, l.AssignedToId, $"{l.BusinessName}: {when}", $"/leads/{l.Id}");
        });
    }

    private async Task<List<(string Type, long Id, long? Responsible, string Text, string Path)>> QuotesAsync(DateOnly today, int days, CancellationToken cancellationToken)
    {
        var last = today.AddDays(days);
        var quotes = await db.Quotations.AsNoTracking()
            .Where(q => (q.Status == QuotationStatus.Draft || q.Status == QuotationStatus.PendingApproval || q.Status == QuotationStatus.Sent)
                && q.ValidTill >= today && q.ValidTill <= last)
            .Select(q => new { q.Id, q.AssignedToId, q.Number, q.VersionNumber, q.ValidTill })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        return quotes.ConvertAll(q =>
        {
            var left = q.ValidTill.DayNumber - today.DayNumber;
            var when = left == 0 ? "valid till today" : $"valid for {Days(left)} more";
            return ("quotation", q.Id, q.AssignedToId, $"{Label(q.Number, q.VersionNumber)}: {when} ({q.ValidTill.ToString("dd-MMM-yyyy", CultureInfo.InvariantCulture)})", $"/quotations/{q.Id}");
        });
    }

    private async Task<List<(string Type, long Id, long? Responsible, string Text, string Path)>> DesignsAsync(DateOnly today, int days, CancellationToken cancellationToken)
    {
        var designs = await db.QuotationDesigns.AsNoTracking()
            .Where(d => d.Status == DesignStatus.SentForApproval && d.SentOn != null)
            .Select(d => new { d.Id, d.QuotationNumber, d.Revision, SentOn = d.SentOn!.Value })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        designs = designs.Where(d => today.DayNumber - d.SentOn.DayNumber >= days).ToList();
        if (designs.Count == 0)
        {
            return [];
        }

        // Revisions belong to the quotation number: the person responsible and the page are those of its newest version.
        var numbers = designs.Select(d => d.QuotationNumber).Distinct().ToList();
        var quotes = (await db.Quotations.AsNoTracking().Where(q => numbers.Contains(q.Number))
                .Select(q => new { q.Id, q.Number, q.VersionNumber, q.AssignedToId }).ToListAsync(cancellationToken).ConfigureAwait(false))
            .GroupBy(q => q.Number).ToDictionary(g => g.Key, g => g.OrderByDescending(q => q.VersionNumber).First());
        return designs.Where(d => quotes.ContainsKey(d.QuotationNumber)).Select(d =>
        {
            var q = quotes[d.QuotationNumber];
            return ("design", d.Id, q.AssignedToId,
                $"{d.QuotationNumber} Rev {d.Revision}: no answer for {Days(today.DayNumber - d.SentOn.DayNumber)}", $"/quotations/{q.Id}");
        }).ToList();
    }

    /// <summary>Jobs that show the Late badge on the board (same <see cref="JobCard.IsLate"/> rule).</summary>
    private async Task<List<(string Type, long Id, long? Responsible, string Text, string Path)>> LateJobsAsync(CancellationToken cancellationToken)
    {
        var now = clock.UtcNow;
        var jobs = await db.JobCards.AsNoTracking()
            .Where(j => (j.Status == JobCardStatus.Open || j.Status == JobCardStatus.InProduction || j.Status == JobCardStatus.QC || j.Status == JobCardStatus.Rework)
                && db.SalesOrders.Any(o => o.Id == j.SalesOrderId && InMaking.Contains(o.Status)))
            .Select(j => new { j.Id, j.AssignedToId, j.Number, j.Title, j.Status, j.TargetDate })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        if (jobs.Count == 0)
        {
            return [];
        }

        var ids = jobs.Select(j => j.Id).ToList();
        var stages = (await db.JobCardStages.AsNoTracking().Where(s => ids.Contains(s.JobCardId)).ToListAsync(cancellationToken).ConfigureAwait(false))
            .GroupBy(s => s.JobCardId).ToDictionary(g => g.Key, g => (IReadOnlyList<JobCardStage>)[.. g.OrderBy(s => s.SortOrder).ThenBy(s => s.Id)]);
        return jobs.Where(j => stages.TryGetValue(j.Id, out var own) && JobCard.IsLate(j.Status, own, j.TargetDate, now))
            .Select(j => ("job-card", j.Id, j.AssignedToId, $"{j.Number} {j.Title}: running late", $"/job-cards/{j.Id}")).ToList();
    }

    /// <summary>Orders whose promised date is within <paramref name="days"/> (or past) while a job card is not yet packed.</summary>
    private async Task<List<(string Type, long Id, long? Responsible, string Text, string Path)>> AtRiskOrdersAsync(DateOnly today, int days, CancellationToken cancellationToken)
    {
        var last = today.AddDays(days);
        var orders = await db.SalesOrders.AsNoTracking()
            .Where(o => InMaking.Contains(o.Status) && o.PromisedDate <= last
                && db.JobCards.Any(j => j.SalesOrderId == o.Id && j.Status != JobCardStatus.Packed && j.Status != JobCardStatus.Done && j.Status != JobCardStatus.Cancelled))
            .Select(o => new { o.Id, o.AssignedToId, o.Number, o.PromisedDate })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        return orders.ConvertAll(o =>
        {
            var left = o.PromisedDate.DayNumber - today.DayNumber;
            var when = left switch { 0 => "promised today", < 0 => $"promised date passed {Days(-left)} ago", _ => $"promised in {Days(left)}" };
            return ("order", o.Id, o.AssignedToId, $"{o.Number}: {when}, work still to do", $"/orders/{o.Id}");
        });
    }

    /// <summary>Task 3.4: an active material at or below its minimum (same rule as the Low badge); clears once it is above, or when Inventory &amp; purchase is switched off (task G.7).</summary>
    private async Task<List<(string Type, long Id, long? Responsible, string Text, string Path)>> LowStockAsync(CancellationToken cancellationToken)
    {
        if (await db.ModuleSwitches.AnyAsync(m => m.ModuleKey == Modules.Inventory && !m.IsOn, cancellationToken).ConfigureAwait(false))
        {
            return [];
        }

        var rows = await db.Materials.AsNoTracking().Where(m => m.IsActive && m.MinimumStock != null && m.StockOnHand <= m.MinimumStock)
            .Select(m => new { m.Id, m.Code, m.Name }).ToListAsync(cancellationToken).ConfigureAwait(false);
        return rows.ConvertAll(m => (Material.RecordKey, m.Id, (long?)null, $"{m.Code} {m.Name}: stock at or below the minimum", $"/materials/{m.Id}"));
    }

    /// <summary>Task 4.2: a raised invoice with money still owed, <paramref name="days"/> or more past its due date; clears once paid. It goes to the customer's salesperson (task J.2).</summary>
    private async Task<List<(string Type, long Id, long? Responsible, string Text, string Path)>> OverdueInvoicesAsync(DateOnly today, int days, CancellationToken cancellationToken)
    {
        var last = today.AddDays(-days);
        var rows = await db.Invoices.AsNoTracking()
            .Where(i => (i.Status == InvoiceStatus.Raised || i.Status == InvoiceStatus.PartPaid) && i.DueDate <= last
                && i.GrandTotal - i.AdvanceAdjusted - i.AmountPaid - i.Credited > 0)
            .Select(i => new
            {
                i.Id,
                i.CustomerId,
                i.AssignedToId,
                i.Number,
                i.DueDate,
                Balance = i.GrandTotal - i.AdvanceAdjusted - i.AmountPaid - i.Credited,
                Customer = db.Customers.Where(c => c.Id == i.CustomerId).Select(c => c.BusinessName).FirstOrDefault(),
                Salesperson = db.Customers.Where(c => c.Id == i.CustomerId).Select(c => c.AssignedToId).FirstOrDefault() ?? i.AssignedToId,
            })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        // Someone else's invoice may be closed to the customer's new salesperson, so then it opens the customer, where the money is.
        return rows.ConvertAll(i => (Invoice.RecordKey, i.Id, i.Salesperson,
            $"{i.Number} {i.Customer}: ₹{i.Balance.ToString("N2", CultureInfo.InvariantCulture)} overdue by {Days(today.DayNumber - i.DueDate.DayNumber)}",
            i.Salesperson == i.AssignedToId ? $"/invoices/{i.Id}" : $"/customers/{i.CustomerId}"));
    }

    private static string Days(int n) => n == 1 ? "1 day" : $"{n} days";

    private static string Label(string number, int version) => version > 1 ? $"{number} v{version}" : number;
}
