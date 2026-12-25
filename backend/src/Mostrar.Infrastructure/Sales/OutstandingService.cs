using System.Globalization;
using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Authorization;
using Mostrar.Application.Errors;
using Mostrar.Application.Exporting;
using Mostrar.Application.Paging;
using Mostrar.Application.Records;
using Mostrar.Application.Sales;
using Mostrar.Application.Search;
using Mostrar.Domain.Common;
using Mostrar.Domain.Crm;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Records;
using Mostrar.Domain.Sales;
using Mostrar.Domain.Workflow;
using Mostrar.Infrastructure.Documents;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Infrastructure.Sales;

/// <summary>Outstanding by customer with ageing, the customer's account and the WhatsApp payment reminder (task 4.2, spec §10).</summary>
internal sealed class OutstandingService(
    AppDbContext db,
    ICurrentPermissions permissions,
    IActivityRecorder activity,
    IClock clock,
    ITextSearch search,
    IExcelExporter exporter) : IOutstandingService
{
    private static readonly Dictionary<string, Expression<Func<OutstandingRowDto, object?>>> Sortable = new(StringComparer.OrdinalIgnoreCase)
    {
        ["customerName"] = r => r.CustomerName,
        ["oldestDue"] = r => r.OldestDue,
        ["notDue"] = r => r.NotDue,
        ["days1To30"] = r => r.Days1To30,
        ["days31To60"] = r => r.Days31To60,
        ["days61To90"] = r => r.Days61To90,
        ["over90"] = r => r.Over90,
        ["total"] = r => r.Total,
        ["credit"] = r => r.Credit,
    };

    private sealed record Open(long Id, string Number, long CustomerId, DateOnly InvoiceDate, DateOnly DueDate, decimal GrandTotal, decimal Balance);

    public async Task<OutstandingPageDto> ListAsync(PageRequest request, OutstandingFilter filter, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var rows = await RowsAsync(request, filter, cancellationToken).ConfigureAwait(false);
        var r = request.Normalized();
        var totals = new OutstandingTotalsDto(rows.Sum(x => x.NotDue), rows.Sum(x => x.Days1To30), rows.Sum(x => x.Days31To60), rows.Sum(x => x.Days61To90),
            rows.Sum(x => x.Over90), rows.Sum(x => x.Total), rows.Sum(x => x.Credit));
        return new OutstandingPageDto([.. rows.Skip((r.Page - 1) * r.PageSize).Take(r.PageSize)], rows.Count, r.Page, r.PageSize, totals);
    }

    public async Task<ExportFile> ExportAsync(PageRequest request, OutstandingFilter filter, string? columns, CancellationToken cancellationToken)
    {
        var rows = await RowsAsync(request, filter, cancellationToken).ConfigureAwait(false);
        return exporter.Build("Outstanding", ExportRules.Pick(OutstandingExport.Columns, columns), rows);
    }

    /// <summary>
    /// Every customer who owes money or has free credit, grouped and sorted in memory.
    /// shortcut: loads all open invoices of the scope at once (a few hundred at Mostrar's size); move the grouping into SQL if it ever runs into thousands.
    /// </summary>
    private async Task<List<OutstandingRowDto>> RowsAsync(PageRequest request, OutstandingFilter filter, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(filter);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var query = OpenInvoices(db, me);
        if (filter.SalespersonId is { } salesperson)
        {
            // The customer's salesperson, as the list shows it: a handed-over customer's old invoices are the new person's to chase (task J.2).
            var theirs = db.Customers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).Where(c => c.AssignedToId == salesperson).Select(c => c.Id);
            query = query.Where(i => theirs.Contains(i.CustomerId));
        }

        // Task F.50, as on the account: customers in my scope, or with an invoice in it.
        var mine = db.Customers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).WithinScope(me, Permissions.Outstanding).Select(c => c.Id);
        var billed = db.Invoices.WithinScope(me, Permissions.Outstanding).Select(i => i.CustomerId);
        var withCredit = db.Customers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(c => mine.Contains(c.Id) || billed.Contains(c.Id));
        if (filter.SalespersonId is { } person)
        {
            withCredit = withCredit.Where(c => c.AssignedToId == person);
        }

        if (!string.IsNullOrWhiteSpace(request.Search))
        {
            var matching = search.Apply(db.Customers.AsNoTracking(), request.Search, c => c.BusinessName, c => c.Code).Select(c => c.Id);
            query = query.Where(i => matching.Contains(i.CustomerId));
            withCredit = withCredit.Where(c => matching.Contains(c.Id));
        }

        var open = await Project(query).ToListAsync(cancellationToken).ConfigureAwait(false);
        var credit = await CustomerCredit.SourcesAsync(db, null, cancellationToken).ConfigureAwait(false);
        var creditIds = credit.Keys.ToList();
        var ids = await withCredit.Where(c => creditIds.Contains(c.Id)).Select(c => c.Id).ToListAsync(cancellationToken).ConfigureAwait(false);
        ids = [.. ids.Union(open.Select(o => o.CustomerId))];
        var customers = await db.Customers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(c => ids.Contains(c.Id))
            .Select(c => new { c.Id, c.BusinessName, Salesperson = db.Users.Where(u => u.Id == c.AssignedToId).Select(u => u.FullName).FirstOrDefault() })
            .ToDictionaryAsync(c => c.Id, cancellationToken).ConfigureAwait(false);
        var today = Today();
        var owed = open.ToLookup(o => o.CustomerId);
        var rows = ids.Select(id =>
        {
            var g = owed[id].ToList();
            decimal In(AgeBucket bucket) => g.Where(o => Ageing.Of(o.DueDate, today) == bucket).Sum(o => o.Balance);
            var c = customers[id];
            return new OutstandingRowDto(id, c.BusinessName, c.Salesperson, g.Count, g.Count == 0 ? null : g.Min(o => o.DueDate),
                In(AgeBucket.NotDue), In(AgeBucket.Days1To30), In(AgeBucket.Days31To60), In(AgeBucket.Days61To90), In(AgeBucket.Over90),
                g.Sum(o => o.Balance), credit.GetValueOrDefault(id)?.Sum(s => s.Free) ?? 0m);
        });
        if (filter.OverdueOnly)
        {
            rows = rows.Where(r => r.Total > r.NotDue);
        }

        return [.. rows.OrderBy(r => r.CustomerId).AsQueryable().ApplySort(request.Sort, Sortable, "-total")];
    }

    public async Task<CustomerAccountDto> AccountAsync(long customerId, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        // Task F.50: only a customer in my scope, or one with an invoice in it (as in the list); else 404, like one that does not exist.
        var mine = db.Customers.WithinScope(me, Permissions.Outstanding).Select(c => c.Id);
        var billed = db.Invoices.WithinScope(me, Permissions.Outstanding).Select(i => i.CustomerId);
        var name = await db.Customers.AsNoTracking().Where(c => c.Id == customerId && (mine.Contains(c.Id) || billed.Contains(c.Id))).Select(c => c.BusinessName).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That customer was not found.");
        var open = await Project(OpenInvoices(db, me).Where(i => i.CustomerId == customerId)).ToListAsync(cancellationToken).ConfigureAwait(false);
        var openable = me.Can(Permissions.Invoices, PermissionActions.View)
            ? await db.Invoices.WithinScope(me, Permissions.Invoices).Where(i => i.CustomerId == customerId).Select(i => i.Id).ToListAsync(cancellationToken).ConfigureAwait(false)
            : [];
        var today = Today();
        var invoices = open.OrderBy(o => o.DueDate).ThenBy(o => o.Id)
            .Select(o => new OpenInvoiceDto(o.Id, o.Number, o.InvoiceDate, o.DueDate, o.GrandTotal, o.Balance, Math.Max(0, today.DayNumber - o.DueDate.DayNumber), openable.Contains(o.Id)))
            .ToList();
        var credit = await CustomerCredit.TotalAsync(db, customerId, cancellationToken).ConfigureAwait(false);
        return new CustomerAccountDto(customerId, name, invoices.Sum(i => i.Balance), invoices.Where(i => i.DaysOverdue > 0).Sum(i => i.Balance), credit, invoices);
    }

    public async Task<PaymentReminderDto> ReminderAsync(long customerId, CancellationToken cancellationToken)
    {
        var account = await AccountAsync(customerId, cancellationToken).ConfigureAwait(false);
        if (account.OpenInvoices.Count == 0)
        {
            throw new BusinessRuleException("Nothing is owed by this customer.");
        }

        // The overdue invoices; when nothing is overdue yet, all open ones.
        var chase = account.OpenInvoices.Where(i => i.DaysOverdue > 0).ToList() is { Count: > 0 } late ? late : [.. account.OpenInvoices];
        var amount = chase.Sum(i => i.Balance);
        var mobile = await db.CustomerContacts.AsNoTracking().Where(c => c.CustomerId == customerId)
            .OrderByDescending(c => c.IsPrimary).ThenBy(c => c.Id).Select(c => c.Mobile).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        var companyName = await db.Companies.AsNoTracking().Where(c => c.Id == db.CurrentCompanyId).Select(c => c.Name).FirstAsync(cancellationToken).ConfigureAwait(false);
        var template = await db.MessageTemplates.AsNoTracking().FirstOrDefaultAsync(t => t.Kind == MessageKind.PaymentReminder, cancellationToken).ConfigureAwait(false);
        var values = new Dictionary<string, string>(StringComparer.Ordinal)
        {
            ["{CustomerName}"] = account.CustomerName,
            ["{DocNo}"] = string.Join(", ", chase.Select(i => i.Number)),
            ["{Amount}"] = "₹" + Pdf.Money(amount),
            ["{DueDate}"] = Pdf.Date(chase.Min(i => i.DueDate)),
            ["{Link}"] = string.Empty, // invoices have no public link yet
            ["{CompanyName}"] = companyName,
        };
        var text = values.Aggregate(template?.WhatsAppText ?? MessageTexts.Starting(MessageKind.PaymentReminder).WhatsApp,
            (t, v) => t.Replace(v.Key, v.Value, StringComparison.Ordinal));

        activity.Add(Customer.RecordKey, customerId, ActivityKind.WhatsApp,
            $"Payment reminder for ₹{amount.ToString("N2", CultureInfo.InvariantCulture)} ({values["{DocNo}"]}) opened in WhatsApp.");
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return new PaymentReminderDto(mobile, text);
    }

    /// <summary>
    /// Raised / Part paid invoices with a balance, within the Outstanding data scope: the invoice is in it, or its customer is, so whoever
    /// takes over a customer sees what is still owed on the old person's invoices (task J.2). Shared with the dashboard's overdue count.
    /// </summary>
    internal static IQueryable<Invoice> OpenInvoices(AppDbContext db, EffectivePermissions me)
    {
        var billed = db.Invoices.WithinScope(me, Permissions.Outstanding).Select(i => i.Id);
        var mine = LookedAfter(db, me, Permissions.Outstanding);
        return db.Invoices.AsNoTracking()
            .Where(i => (billed.Contains(i.Id) || mine.Contains(i.CustomerId))
                && (i.Status == InvoiceStatus.Raised || i.Status == InvoiceStatus.PartPaid || i.Status == InvoiceStatus.Paid)
                && i.GrandTotal - i.AdvanceAdjusted - i.AmountPaid - i.Credited > 0);
    }

    /// <summary>
    /// The customers in the person's scope; with scope Own only those they look after now, not those they once added, so the old
    /// salesperson does not follow the new one's sales (task J.2).
    /// </summary>
    internal static IQueryable<long> LookedAfter(AppDbContext db, EffectivePermissions me, string screen)
    {
        var customers = db.Customers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        return (me.ScopeFor(screen) == DataScope.Own ? customers.Where(c => c.AssignedToId == me.UserId) : customers.WithinScope(me, screen)).Select(c => c.Id);
    }

    private static IQueryable<Open> Project(IQueryable<Invoice> query) =>
        query.Select(i => new Open(i.Id, i.Number ?? string.Empty, i.CustomerId, i.InvoiceDate, i.DueDate, i.GrandTotal, i.GrandTotal - i.AdvanceAdjusted - i.AmountPaid - i.Credited));

    private DateOnly Today() => IndiaTime.DateOf(clock.UtcNow);
}
