using Microsoft.EntityFrameworkCore;
using Mostrar.Application;
using Mostrar.Application.Reports;
using Mostrar.Domain.Crm;
using Mostrar.Domain.Production;
using Mostrar.Domain.Records;
using Mostrar.Domain.Sales;
using Mostrar.Domain.Workflow;
using Mostrar.Infrastructure.Sales;
using static Mostrar.Infrastructure.Reports.ReportContext;

namespace Mostrar.Infrastructure.Reports;

/// <summary>The report list of spec §11. CRM, Sales and Production are here; Stock & purchase and Finance are in the other parts.</summary>
internal static partial class ReportDefinitions
{
    private const string Crm = "CRM", SalesArea = "Sales", Production = "Production", Stock = "Stock & purchase", Finance = "Finance", OwnerOnly = "Owner only";

    private static readonly InvoiceStatus[] Raised = [InvoiceStatus.Raised, InvoiceStatus.PartPaid, InvoiceStatus.Paid];

    private static readonly LeadStatus[] Closed = [LeadStatus.Won, LeadStatus.Lost];

    private static readonly SalesOrderStatus[] Pending =
        [SalesOrderStatus.Confirmed, SalesOrderStatus.InProduction, SalesOrderStatus.Ready, SalesOrderStatus.Dispatched, SalesOrderStatus.Installed, SalesOrderStatus.OnHold];

    public static IReadOnlyList<ReportDefinition> All { get; } =
    [
        Def("leads-by-source", Crm, "Leads by source", "Leads made in the dates, by where they came from, with how many were won, lost or are still open.", [Permissions.Leads], LeadsBySource),
        Def("lead-conversion", Crm, "Lead conversion", "Leads made each month and how many became customers.", [Permissions.Leads], LeadConversion),
        Def("lost-reasons", Crm, "Lost reasons", "Leads marked Lost in the dates, by reason.", [Permissions.Leads], LostReasons),
        Def("follow-up-compliance", Crm, "Follow-up compliance", "Per salesperson: open leads, follow-ups overdue or due today now, and calls, visits and WhatsApps logged in the dates.", [Permissions.Leads], FollowUpCompliance),
        Def("salesperson-performance", Crm, "Salesperson performance", "Per salesperson: leads, quotations, orders, sales and money collected in the dates.", [Permissions.Leads, Permissions.Quotations, Permissions.Orders, Permissions.Invoices, Permissions.Receipts], SalespersonPerformance),

        Def("quotation-register", SalesArea, "Quotation register", "Every quotation made in the dates (older versions that were revised are left out).", [Permissions.Quotations], QuotationRegister),
        Def("order-register", SalesArea, "Order register", "Every order made in the dates (cancelled orders are left out).", [Permissions.Orders], OrderRegister),
        Def("pending-orders", SalesArea, "Pending orders", "Orders still going today, with how late they are and how much is not yet billed. No dates.", [Permissions.Orders], PendingOrders, dates: false),
        Def("delivery-performance", SalesArea, "Delivery performance", "Orders dispatched in the dates: promised date against the day the last challan left.", [Permissions.Orders, Permissions.Dispatch], DeliveryPerformance),

        Def("jobs-by-stage", Production, "Job cards by stage", "Open job cards today, grouped by the stage they are in. No dates.", [Permissions.JobCards], JobsByStage, dates: false),
        Def("job-delays", Production, "Delay report", "Job cards past their target date that are not packed yet. No dates.", [Permissions.JobCards], JobDelays, dates: false),
        Def("stage-days", Production, "Average days per stage", "Stages finished in the dates: average days taken against the days planned.", [Permissions.JobCards], StageDays),

        .. StockAndFinance(),
    ];

    private static ReportDefinition Def(
        string key, string area, string name, string description, string[] needs, Func<ReportContext, Task<ReportTable>> run,
        bool dates = true, bool material = false, bool cost = false) =>
        new(new ReportInfoDto(key, area, name, description, dates, material), needs, cost, run);

    // ---- CRM ----

    private static async Task<ReportTable> LeadsBySource(ReportContext c)
    {
        var leads = await c.Scope(c.Db.Leads, Permissions.Leads).Where(l => l.CreatedAtUtc >= c.FromUtc && l.CreatedAtUtc < c.ToUtc)
            .Select(l => new { l.SourceId, l.Status }).ToListAsync(c.Ct).ConfigureAwait(false);
        var names = await c.MastersAsync(leads.Select(l => (long?)l.SourceId)).ConfigureAwait(false);
        var rows = leads.GroupBy(l => l.SourceId)
            .Select(g => new object?[] { names.Of(g.Key), g.Count(), g.Count(l => l.Status == LeadStatus.Won), g.Count(l => l.Status == LeadStatus.Lost), g.Count(l => !Closed.Contains(l.Status)) })
            .OrderByDescending(r => (int)r[1]!).ThenBy(r => (string)r[0]!, StringComparer.OrdinalIgnoreCase).ToList();
        return new([Col("source", "Source"), Col("leads", "Leads", "number", true), Col("won", "Won", "number", true), Col("lost", "Lost", "number", true), Col("open", "Still open", "number", true)], rows);
    }

    private static async Task<ReportTable> LeadConversion(ReportContext c)
    {
        var leads = await c.Scope(c.Db.Leads, Permissions.Leads).Where(l => l.CreatedAtUtc >= c.FromUtc && l.CreatedAtUtc < c.ToUtc)
            .Select(l => new { l.CreatedAtUtc, l.Status }).ToListAsync(c.Ct).ConfigureAwait(false);
        var rows = leads.GroupBy(l => { var d = Mostrar.Domain.Common.IndiaTime.DateOf(l.CreatedAtUtc); return new DateOnly(d.Year, d.Month, 1); }).OrderBy(g => g.Key)
            .Select(g => new object?[] { g.Key, g.Count(), g.Count(l => l.Status == LeadStatus.Won), g.Count(l => l.Status == LeadStatus.Lost), g.Count(l => !Closed.Contains(l.Status)), Percent(g.Count(l => l.Status == LeadStatus.Won), g.Count()) }).ToList();
        var all = rows.Sum(r => (int)r[1]!);
        var won = rows.Sum(r => (int)r[2]!);
        return new([Col("month", "Month", "month"), Col("leads", "Leads", "number"), Col("won", "Won", "number"), Col("lost", "Lost", "number"), Col("open", "Still open", "number"), Col("conversion", "Conversion %", "percent")],
            rows, [ "Total", all, won, rows.Sum(r => (int)r[3]!), rows.Sum(r => (int)r[4]!), Percent(won, all) ]);
    }

    private static decimal Percent(decimal part, decimal whole) => whole == 0m ? 0m : decimal.Round(part * 100m / whole, 1);

    private static async Task<ReportTable> LostReasons(ReportContext c)
    {
        var lost = await c.Scope(c.Db.Leads, Permissions.Leads)
            .Where(l => l.Status == LeadStatus.Lost && l.ClosedAtUtc >= c.FromUtc && l.ClosedAtUtc < c.ToUtc).Select(l => l.LostReasonId).ToListAsync(c.Ct).ConfigureAwait(false);
        var names = await c.MastersAsync(lost).ConfigureAwait(false);
        var rows = lost.GroupBy(r => r).Select(g => new object?[] { names.Of(g.Key, "No reason given"), g.Count(), Percent(g.Count(), lost.Count) })
            .OrderByDescending(r => (int)r[1]!).ToList();
        return new([Col("reason", "Reason"), Col("leads", "Leads lost", "number", true), Col("share", "Share %", "percent")], rows);
    }

    private static async Task<ReportTable> FollowUpCompliance(ReportContext c)
    {
        var open = await c.Scope(c.Db.Leads, Permissions.Leads).Where(l => l.Status != LeadStatus.Won && l.Status != LeadStatus.Lost)
            .Select(l => new { l.AssignedToId, l.NextFollowUpDate }).ToListAsync(c.Ct).ConfigureAwait(false);
        var scoped = c.Scope(c.Db.Leads, Permissions.Leads);
        var logged = await (
                from a in c.Db.ActivityEntries.AsNoTracking()
                join l in scoped on a.RecordId equals l.Id
                where a.RecordType == Lead.RecordKey && (a.Kind == ActivityKind.Call || a.Kind == ActivityKind.Visit || a.Kind == ActivityKind.WhatsApp)
                    && a.CreatedAtUtc >= c.FromUtc && a.CreatedAtUtc < c.ToUtc
                select a.CreatedById).ToListAsync(c.Ct).ConfigureAwait(false);
        var people = open.Select(l => l.AssignedToId).Concat(logged).Distinct().ToList();
        var names = await c.UsersAsync(people).ConfigureAwait(false);
        var rows = people.Select(p =>
            {
                var mine = open.Where(l => l.AssignedToId == p).ToList();
                var overdue = mine.Count(l => l.NextFollowUpDate < c.Today);
                return new object?[] { names.Of(p, "Unassigned"), mine.Count, overdue, mine.Count(l => l.NextFollowUpDate == c.Today), logged.Count(x => x == p), Percent(mine.Count - overdue, mine.Count) };
            })
            .OrderBy(r => (string)r[0]!, StringComparer.OrdinalIgnoreCase).ToList();
        return new([Col("person", "Salesperson"), Col("open", "Open leads", "number", true), Col("overdue", "Overdue now", "number", true), Col("today", "Due today", "number", true),
            Col("logged", "Calls, visits, WhatsApps logged", "number", true), Col("onTime", "Not overdue %", "percent")], rows);
    }

    private static async Task<ReportTable> SalespersonPerformance(ReportContext c)
    {
        var leads = await c.Scope(c.Db.Leads, Permissions.Leads).Where(l => l.CreatedAtUtc >= c.FromUtc && l.CreatedAtUtc < c.ToUtc)
            .Select(l => new { l.AssignedToId, l.Status }).ToListAsync(c.Ct).ConfigureAwait(false);
        var quotes = await c.Scope(c.Db.Quotations, Permissions.Quotations).Where(q => q.QuoteDate >= c.From && q.QuoteDate <= c.To && q.Status != QuotationStatus.Revised)
            .Select(q => new { q.AssignedToId, q.GrandTotal }).ToListAsync(c.Ct).ConfigureAwait(false);
        var orders = await c.Scope(c.Db.SalesOrders, Permissions.Orders).Where(o => o.OrderDate >= c.From && o.OrderDate <= c.To && o.Status != SalesOrderStatus.Cancelled)
            .Select(o => new { o.AssignedToId, o.Taxable }).ToListAsync(c.Ct).ConfigureAwait(false);
        var sales = await c.Scope(c.Db.Invoices, Permissions.Invoices).Where(i => Raised.Contains(i.Status) && i.InvoiceDate >= c.From && i.InvoiceDate <= c.To)
            .Select(i => new { i.AssignedToId, i.Taxable }).ToListAsync(c.Ct).ConfigureAwait(false);
        sales.AddRange(await c.Scope(c.Db.CreditNotes, Permissions.Invoices).Where(n => n.Status == CreditNoteStatus.Issued && n.NoteDate >= c.From && n.NoteDate <= c.To)
            .Select(n => new { n.AssignedToId, Taxable = -n.Taxable }).ToListAsync(c.Ct).ConfigureAwait(false)); // like the dashboard's sales
        var money = await c.Scope(c.Db.Receipts, Permissions.Receipts).Where(r => r.Status == ReceiptStatus.Received && r.RefundedOn == null && r.ReceiptDate >= c.From && r.ReceiptDate <= c.To)
            .Select(r => new { r.AssignedToId, r.Amount }).ToListAsync(c.Ct).ConfigureAwait(false);
        money.AddRange(await c.Scope(c.Db.CreditRefunds, Permissions.Receipts).Where(r => r.Status == CreditRefundStatus.Paid && r.RefundDate >= c.From && r.RefundDate <= c.To)
            .Select(r => new { r.AssignedToId, Amount = -r.Amount }).ToListAsync(c.Ct).ConfigureAwait(false));
        var people = leads.Select(x => x.AssignedToId).Concat(quotes.Select(x => x.AssignedToId)).Concat(orders.Select(x => x.AssignedToId))
            .Concat(sales.Select(x => x.AssignedToId)).Concat(money.Select(x => x.AssignedToId)).Distinct().ToList();
        var names = await c.UsersAsync(people).ConfigureAwait(false);
        var rows = people.Select(p => new object?[]
            {
                names.Of(p, "Unassigned"),
                leads.Count(x => x.AssignedToId == p),
                leads.Count(x => x.AssignedToId == p && x.Status == LeadStatus.Won),
                quotes.Count(x => x.AssignedToId == p),
                quotes.Where(x => x.AssignedToId == p).Sum(x => x.GrandTotal),
                orders.Count(x => x.AssignedToId == p),
                orders.Where(x => x.AssignedToId == p).Sum(x => x.Taxable),
                sales.Where(x => x.AssignedToId == p).Sum(x => x.Taxable),
                money.Where(x => x.AssignedToId == p).Sum(x => x.Amount),
            })
            .OrderByDescending(r => (decimal)r[7]!).ThenBy(r => (string)r[0]!, StringComparer.OrdinalIgnoreCase).ToList();
        return new([Col("person", "Salesperson"), Col("leads", "Leads", "number", true), Col("won", "Leads won", "number", true), Col("quotes", "Quotations", "number", true),
            Col("quoted", "Quoted value", "money", true), Col("orders", "Orders", "number", true), Col("ordered", "Order value (before GST)", "money", true),
            Col("sales", "Sales (before GST)", "money", true), Col("collected", "Collected", "money", true)], rows);
    }

    // ---- Sales ----

    private static async Task<ReportTable> QuotationRegister(ReportContext c)
    {
        var q = await c.Scope(c.Db.Quotations, Permissions.Quotations).Where(x => x.QuoteDate >= c.From && x.QuoteDate <= c.To && x.Status != QuotationStatus.Revised)
            .OrderBy(x => x.QuoteDate).ThenBy(x => x.Number)
            .Select(x => new { x.Number, x.VersionNumber, x.QuoteDate, x.ValidTill, x.CustomerId, x.LeadId, x.AssignedToId, x.Status, x.Taxable, x.Cgst, x.Sgst, x.Igst, x.GrandTotal })
            .ToListAsync(c.Ct).ConfigureAwait(false);
        var customers = await c.CustomersAsync(q.Select(x => x.CustomerId)).ConfigureAwait(false);
        var leadIds = q.Where(x => x.CustomerId == null).Select(x => x.LeadId).ToList();
        var leads = await c.Db.Leads.IgnoreQueryFilters([Mostrar.Infrastructure.Persistence.AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(l => leadIds.Contains(l.Id))
            .ToDictionaryAsync(l => l.Id, l => l.BusinessName, c.Ct).ConfigureAwait(false);
        var users = await c.UsersAsync(q.Select(x => x.AssignedToId)).ConfigureAwait(false);
        var statuses = await StatusNames.OfAsync(c.Db, StatusRecord.Quotation, c.Ct).ConfigureAwait(false);
        var rows = q.Select(x => new object?[]
        {
            x.VersionNumber > 1 ? $"{x.Number} v{x.VersionNumber}" : x.Number, x.QuoteDate, x.CustomerId is null ? leads.Of(x.LeadId) : customers.Of(x.CustomerId), users.Of(x.AssignedToId),
            x.ValidTill, statuses.GetValueOrDefault(x.Status.ToString(), x.Status.ToString()), x.Taxable, x.Cgst + x.Sgst + x.Igst, x.GrandTotal,
        }).ToList();
        return new([Col("number", "Quotation"), Col("date", "Date", "date"), Col("customer", "Customer or lead"), Col("salesperson", "Salesperson"), Col("validTill", "Valid till", "date"),
            Col("status", "Status"), Col("taxable", "Before GST", "money", true), Col("gst", "GST", "money", true), Col("total", "Total", "money", true)], rows);
    }

    private static async Task<ReportTable> OrderRegister(ReportContext c)
    {
        var o = await c.Scope(c.Db.SalesOrders, Permissions.Orders).Where(x => x.OrderDate >= c.From && x.OrderDate <= c.To && x.Status != SalesOrderStatus.Cancelled)
            .OrderBy(x => x.OrderDate).ThenBy(x => x.Number)
            .Select(x => new { x.Number, x.OrderDate, x.CustomerId, x.AssignedToId, x.PromisedDate, x.Status, x.Taxable, x.Cgst, x.Sgst, x.Igst, x.GrandTotal })
            .ToListAsync(c.Ct).ConfigureAwait(false);
        var customers = await c.CustomersAsync(o.Select(x => (long?)x.CustomerId)).ConfigureAwait(false);
        var users = await c.UsersAsync(o.Select(x => x.AssignedToId)).ConfigureAwait(false);
        var statuses = await StatusNames.OfAsync(c.Db, StatusRecord.SalesOrder, c.Ct).ConfigureAwait(false);
        var rows = o.Select(x => new object?[]
        {
            x.Number, x.OrderDate, customers.Of(x.CustomerId), users.Of(x.AssignedToId), x.PromisedDate, statuses.GetValueOrDefault(x.Status.ToString(), x.Status.ToString()),
            x.Taxable, x.Cgst + x.Sgst + x.Igst, x.GrandTotal,
        }).ToList();
        return new([Col("number", "Order"), Col("date", "Date", "date"), Col("customer", "Customer"), Col("salesperson", "Salesperson"), Col("promised", "Promised", "date"),
            Col("status", "Status"), Col("taxable", "Before GST", "money", true), Col("gst", "GST", "money", true), Col("total", "Total", "money", true)], rows);
    }

    private static async Task<ReportTable> PendingOrders(ReportContext c)
    {
        var o = await c.Scope(c.Db.SalesOrders, Permissions.Orders).Where(x => Pending.Contains(x.Status)).OrderBy(x => x.PromisedDate).ThenBy(x => x.Number)
            .Select(x => new { x.Id, x.Number, x.OrderDate, x.CustomerId, x.AssignedToId, x.PromisedDate, x.Status, x.GrandTotal }).ToListAsync(c.Ct).ConfigureAwait(false);
        var ids = o.Select(x => x.Id).ToList();
        var billed = await c.Db.Invoices.AsNoTracking().Where(i => ids.Contains(i.SalesOrderId) && Raised.Contains(i.Status))
            .GroupBy(i => i.SalesOrderId).Select(g => new { g.Key, Total = g.Sum(i => i.GrandTotal) }).ToDictionaryAsync(g => g.Key, g => g.Total, c.Ct).ConfigureAwait(false);
        foreach (var (orderId, amount) in await OrderMoney.ToBillAgainAsync(c.Db, c.Db.SalesOrders.Where(x => ids.Contains(x.Id)).Select(x => x.Id), c.Ct).ConfigureAwait(false))
        {
            billed[orderId] = billed.GetValueOrDefault(orderId) - amount; // credited to be billed again (task H.4)
        }

        var customers = await c.CustomersAsync(o.Select(x => (long?)x.CustomerId)).ConfigureAwait(false);
        var users = await c.UsersAsync(o.Select(x => x.AssignedToId)).ConfigureAwait(false);
        var statuses = await StatusNames.OfAsync(c.Db, StatusRecord.SalesOrder, c.Ct).ConfigureAwait(false);
        var rows = o.Select(x => new object?[]
        {
            x.Number, x.OrderDate, customers.Of(x.CustomerId), users.Of(x.AssignedToId), x.PromisedDate, Math.Max(0, c.Today.DayNumber - x.PromisedDate.DayNumber),
            statuses.GetValueOrDefault(x.Status.ToString(), x.Status.ToString()), x.GrandTotal, billed.GetValueOrDefault(x.Id), Math.Max(0m, x.GrandTotal - billed.GetValueOrDefault(x.Id)),
        }).ToList();
        return new([Col("number", "Order"), Col("date", "Date", "date"), Col("customer", "Customer"), Col("salesperson", "Salesperson"), Col("promised", "Promised", "date"),
            Col("daysLate", "Days late", "number"), Col("status", "Status"), Col("total", "Total", "money", true), Col("billed", "Billed", "money", true), Col("toBill", "Left to bill", "money", true)], rows);
    }

    private static async Task<ReportTable> DeliveryPerformance(ReportContext c)
    {
        var last = await c.Scope(c.Db.DeliveryChallans, Permissions.Dispatch).Where(d => d.DispatchedOn != null)
            .GroupBy(d => d.SalesOrderId).Select(g => new { OrderId = g.Key, On = g.Max(d => d.DispatchedOn) }).ToListAsync(c.Ct).ConfigureAwait(false);
        var inRange = last.Where(l => l.On >= c.From && l.On <= c.To).ToDictionary(l => l.OrderId, l => l.On!.Value);
        var ids = inRange.Keys.ToList();
        var o = await c.Scope(c.Db.SalesOrders, Permissions.Orders).Where(x => ids.Contains(x.Id) && (x.Status == SalesOrderStatus.Dispatched || x.Status == SalesOrderStatus.Installed || x.Status == SalesOrderStatus.Closed))
            .Select(x => new { x.Id, x.Number, x.CustomerId, x.PromisedDate }).ToListAsync(c.Ct).ConfigureAwait(false);
        var customers = await c.CustomersAsync(o.Select(x => (long?)x.CustomerId)).ConfigureAwait(false);
        var rows = o.OrderBy(x => inRange[x.Id]).Select(x =>
        {
            var days = inRange[x.Id].DayNumber - x.PromisedDate.DayNumber;
            return new object?[] { x.Number, customers.Of(x.CustomerId), x.PromisedDate, inRange[x.Id], days, days <= 0 ? "On time" : "Late" };
        }).ToList();
        return new([Col("number", "Order"), Col("customer", "Customer"), Col("promised", "Promised", "date"), Col("dispatched", "Dispatched on", "date"),
            Col("days", "Days late (minus = early)", "number"), Col("result", "Result")], rows);
    }

    // ---- Production ----

    private static async Task<ReportTable> JobsByStage(ReportContext c)
    {
        var jobs = await c.Scope(c.Db.JobCards, Permissions.JobCards)
            .Where(j => j.Status != JobCardStatus.Done && j.Status != JobCardStatus.Cancelled && !c.Db.SalesOrders.Any(o => o.Id == j.SalesOrderId && o.Status == SalesOrderStatus.Cancelled))
            .Select(j => new { j.Id, j.Status, j.TargetDate }).ToListAsync(c.Ct).ConfigureAwait(false);
        var ids = jobs.Select(j => j.Id).ToList();
        var stages = (await c.Db.JobCardStages.AsNoTracking().Where(s => ids.Contains(s.JobCardId)).Select(s => new { s.JobCardId, s.SortOrder, s.Name, s.Status })
            .ToListAsync(c.Ct).ConfigureAwait(false)).ToLookup(s => s.JobCardId);
        var placed = jobs.Select(j =>
        {
            if (j.Status == JobCardStatus.Packed)
            {
                return new Placed(int.MaxValue, "Packed", j.TargetDate);
            }

            var all = stages[j.Id].OrderBy(s => s.SortOrder).ToList();
            var current = all.FirstOrDefault(s => s.Status != JobCardStageStatus.Done);
            return current is null ? new Placed(int.MaxValue, "Packed", j.TargetDate)
                : current.Status == JobCardStageStatus.Waiting && all[0] == current ? new Placed(-1, "Not started", j.TargetDate)
                : new Placed(current.SortOrder, current.Name, j.TargetDate);
        }).ToList();
        var rows = placed.GroupBy(p => (p.Order, p.Name)).OrderBy(g => g.Key.Order)
            .Select(g => new object?[] { g.Key.Name, g.Count(), g.Count(p => p.Name != "Packed" && p.TargetDate < c.Today) }).ToList();
        return new([Col("stage", "Stage"), Col("jobs", "Job cards", "number", true), Col("late", "Late", "number", true)], rows);
    }

    private sealed record Placed(int Order, string Name, DateOnly TargetDate);

    private static async Task<ReportTable> JobDelays(ReportContext c)
    {
        var jobs = await c.Scope(c.Db.JobCards, Permissions.JobCards)
            .Where(j => j.Status != JobCardStatus.Done && j.Status != JobCardStatus.Packed && j.Status != JobCardStatus.Cancelled && j.TargetDate < c.Today
                && !c.Db.SalesOrders.Any(o => o.Id == j.SalesOrderId && o.Status == SalesOrderStatus.Cancelled)).OrderBy(j => j.TargetDate)
            .Select(j => new { j.Number, j.SalesOrderId, j.Title, j.TargetDate, j.Status }).ToListAsync(c.Ct).ConfigureAwait(false);
        var orderIds = jobs.Select(j => j.SalesOrderId).Distinct().ToList();
        var orders = await c.Db.SalesOrders.AsNoTracking().Where(o => orderIds.Contains(o.Id)).Select(o => new { o.Id, o.Number, o.CustomerId }).ToDictionaryAsync(o => o.Id, c.Ct).ConfigureAwait(false);
        var customers = await c.CustomersAsync(orders.Values.Select(o => (long?)o.CustomerId)).ConfigureAwait(false);
        var statuses = await StatusNames.OfAsync(c.Db, StatusRecord.JobCard, c.Ct).ConfigureAwait(false);
        var rows = jobs.Select(j => new object?[]
        {
            j.Number, orders.TryGetValue(j.SalesOrderId, out var o) ? o.Number : "—", orders.TryGetValue(j.SalesOrderId, out var o2) ? customers.Of(o2.CustomerId) : "—", j.Title,
            statuses.GetValueOrDefault(j.Status.ToString(), j.Status.ToString()), j.TargetDate, c.Today.DayNumber - j.TargetDate.DayNumber,
        }).ToList();
        return new([Col("number", "Job card"), Col("order", "Order"), Col("customer", "Customer"), Col("title", "Job"), Col("status", "Status"), Col("target", "Target date", "date"), Col("daysLate", "Days late", "number")], rows);
    }

    private static async Task<ReportTable> StageDays(ReportContext c)
    {
        var jobs = c.Scope(c.Db.JobCards, Permissions.JobCards);
        var done = await (
                from s in c.Db.JobCardStages.AsNoTracking()
                join j in jobs on s.JobCardId equals j.Id
                where s.StartedAtUtc != null && s.DoneAtUtc != null && s.DoneAtUtc >= c.FromUtc && s.DoneAtUtc < c.ToUtc
                select new { s.Name, s.PlannedDays, s.StartedAtUtc, s.DoneAtUtc }).ToListAsync(c.Ct).ConfigureAwait(false);
        var rows = done.GroupBy(s => s.Name).OrderBy(g => g.Key, StringComparer.OrdinalIgnoreCase).Select(g =>
        {
            var actual = decimal.Round((decimal)g.Average(s => (s.DoneAtUtc!.Value - s.StartedAtUtc!.Value).TotalDays), 1);
            var planned = decimal.Round(g.Average(s => s.PlannedDays), 1);
            return new object?[] { g.Key, g.Count(), actual, planned, actual - planned };
        }).ToList();
        return new([Col("stage", "Stage"), Col("times", "Times finished", "number", true), Col("actual", "Average days taken", "number"), Col("planned", "Average days planned", "number"),
            Col("difference", "Over (+) or under (−)", "number")], rows);
    }
}
