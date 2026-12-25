namespace Mostrar.Application.Dashboard;

// Dashboards (task 4.4, spec §11). Decided 29 Nov 2026 with the owner (all the recommended answers): one dashboard page whose
// parts follow the person's rights (a part shows only when they can open the list behind it) and whose numbers follow their
// data scope, so a Salesperson sees "my" numbers without any check on role names; sales = raised invoices before GST
// (cancelled left out); the chart shows this month and the 5 before it; "this week" = today and the next 6 days (IST).
// Each number uses the same rule as its list, so the dashboard and the list always agree.

/// <summary>A name with a count and a money value (a bar of a breakdown).</summary>
public sealed record DashboardSliceDto(string Key, string Name, int Count, decimal Value);

/// <summary>Sales (taxable value of raised invoices) of one month; <see cref="Month"/> is the first day of the month.</summary>
public sealed record SalesMonthDto(DateOnly Month, decimal Value);

/// <summary>Follow-ups screen: open leads due today and before today.</summary>
public sealed record DashboardFollowUpsDto(int Today, int Overdue);

/// <summary>Leads screen: open leads (as the list's "Open" filter) and leads made this month by source.</summary>
public sealed record DashboardLeadsDto(int Open, int NewThisMonth, IReadOnlyList<DashboardSliceDto> NewBySource);

/// <summary>Quotations screen: quotes in play by status (Draft, Waiting for approval, Sent, Approved) with their grand totals.</summary>
public sealed record DashboardQuotesDto(int WaitingApproval, IReadOnlyList<DashboardSliceDto> Pipeline);

/// <summary>
/// Orders screen: <see cref="Late"/> and <see cref="DueThisWeek"/> are the Orders list's "late" and "week" filters;
/// <see cref="ByStatus"/> counts the orders that are still going (Confirmed to Installed, and On hold).
/// <see cref="NotInvoiced"/> (also needs the Invoices screen): the list's "ToBill" filter: Ready, Dispatched or
/// Installed orders with quantity still to bill, and orders sent in part with something sent not yet billed (task H.2).
/// <see cref="WaitingAdvance"/> counts the list's "WaitingAdvance" filter, <see cref="AdvanceDue"/> is the ₹ of those advances still to come.
/// </summary>
public sealed record DashboardOrdersDto(int InProduction, int Late, int DueThisWeek, IReadOnlyList<DashboardSliceDto> ByStatus, int? NotInvoiced, int WaitingAdvance, decimal AdvanceDue);

/// <summary>Production board: jobs per column and the late ones, as on the board.</summary>
public sealed record DashboardProductionDto(int Jobs, int Late, IReadOnlyList<DashboardSliceDto> Columns);

/// <summary>Invoices screen: sales of this month, last month and the last 6 months (oldest first).</summary>
public sealed record DashboardSalesDto(decimal ThisMonth, decimal LastMonth, IReadOnlyList<SalesMonthDto> ByMonth);

/// <summary>Outstanding screen: the list's totals, and how many open invoices are past their due date.</summary>
public sealed record DashboardOutstandingDto(decimal Total, decimal Overdue, int OverdueInvoices);

/// <summary>Payables screen: the list's totals, and the open bills due today to 6 days ahead.</summary>
public sealed record DashboardPayablesDto(decimal Total, decimal Overdue, decimal DueThisWeek, int BillsDueThisWeek);

/// <summary>
/// The dashboard: a part is null when the person cannot open the screen behind it (or its module is off).
/// <see cref="Collections"/>: receipts this month (Receipts screen); <see cref="Expenses"/>: expenses this month (Expenses
/// screen); <see cref="LowStock"/>: materials at or below their minimum stock (the list's "Low stock" filter) (Materials screen).
/// </summary>
public sealed record DashboardDto(
    DateOnly Today,
    DashboardFollowUpsDto? FollowUps,
    DashboardLeadsDto? Leads,
    DashboardQuotesDto? Quotes,
    DashboardOrdersDto? Orders,
    DashboardProductionDto? Production,
    DashboardSalesDto? Sales,
    DashboardOutstandingDto? Outstanding,
    decimal? Collections,
    DashboardPayablesDto? Payables,
    decimal? Expenses,
    int? LowStock);

public static class DashboardRules
{
    /// <summary>Months in the Sales by month chart, this month included.</summary>
    public const int ChartMonths = 6;
}

public interface IDashboardService
{
    Task<DashboardDto> GetAsync(CancellationToken cancellationToken);
}
