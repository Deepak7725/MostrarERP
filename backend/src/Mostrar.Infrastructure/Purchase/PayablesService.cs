using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Authorization;
using Mostrar.Application.Errors;
using Mostrar.Application.Exporting;
using Mostrar.Application.Paging;
using Mostrar.Application.Purchase;
using Mostrar.Application.Search;
using Mostrar.Domain.Common;
using Mostrar.Domain.Purchase;
using Mostrar.Domain.Sales;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Infrastructure.Purchase;

/// <summary>What Mostrar owes each supplier, with ageing from the due date, and a supplier's open bills (task 4.3, spec §10).</summary>
internal sealed class PayablesService(
    AppDbContext db,
    ICurrentPermissions permissions,
    IClock clock,
    ITextSearch search,
    IExcelExporter exporter) : IPayablesService
{
    private static readonly Dictionary<string, Expression<Func<PayablesRowDto, object?>>> Sortable = new(StringComparer.OrdinalIgnoreCase)
    {
        ["supplier"] = r => r.Supplier,
        ["oldestDue"] = r => r.OldestDue,
        ["notDue"] = r => r.NotDue,
        ["days1To30"] = r => r.Days1To30,
        ["days31To60"] = r => r.Days31To60,
        ["days61To90"] = r => r.Days61To90,
        ["over90"] = r => r.Over90,
        ["total"] = r => r.Total,
    };

    private sealed record Open(long Id, string BillNo, long SupplierId, DateOnly BillDate, DateOnly DueDate, decimal GrandTotal, decimal Balance);

    public async Task<PayablesPageDto> ListAsync(PageRequest request, PayablesFilter filter, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var rows = await RowsAsync(request, filter, cancellationToken).ConfigureAwait(false);
        var r = request.Normalized();
        var totals = new PayablesTotalsDto(rows.Sum(x => x.NotDue), rows.Sum(x => x.Days1To30), rows.Sum(x => x.Days31To60), rows.Sum(x => x.Days61To90),
            rows.Sum(x => x.Over90), rows.Sum(x => x.Total));
        return new PayablesPageDto([.. rows.Skip((r.Page - 1) * r.PageSize).Take(r.PageSize)], rows.Count, r.Page, r.PageSize, totals);
    }

    public async Task<ExportFile> ExportAsync(PageRequest request, PayablesFilter filter, string? columns, CancellationToken cancellationToken)
    {
        var rows = await RowsAsync(request, filter, cancellationToken).ConfigureAwait(false);
        return exporter.Build("Payables", ExportRules.Pick(PayablesExport.Columns, columns), rows);
    }

    /// <summary>
    /// Every supplier Mostrar owes, grouped and sorted in memory.
    /// shortcut: loads all open bills of the scope at once (a few hundred at Mostrar's size); move the grouping into SQL if it ever runs into thousands.
    /// </summary>
    private async Task<List<PayablesRowDto>> RowsAsync(PageRequest request, PayablesFilter filter, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(filter);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var query = OpenQuery(me);
        if (!string.IsNullOrWhiteSpace(request.Search))
        {
            var matching = search.Apply(db.Suppliers.AsNoTracking(), request.Search, s => s.Name).Select(s => s.Id);
            query = query.Where(b => matching.Contains(b.SupplierId));
        }

        var open = await Project(query).ToListAsync(cancellationToken).ConfigureAwait(false);
        var ids = open.Select(o => o.SupplierId).Distinct().ToList();
        var names = await db.Suppliers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(s => ids.Contains(s.Id))
            .ToDictionaryAsync(s => s.Id, s => s.Name, cancellationToken).ConfigureAwait(false);
        var today = Today();
        var rows = open.GroupBy(o => o.SupplierId).Select(g =>
        {
            decimal In(AgeBucket bucket) => g.Where(o => Ageing.Of(o.DueDate, today) == bucket).Sum(o => o.Balance);
            return new PayablesRowDto(g.Key, names[g.Key], g.Count(), g.Min(o => o.DueDate),
                In(AgeBucket.NotDue), In(AgeBucket.Days1To30), In(AgeBucket.Days31To60), In(AgeBucket.Days61To90), In(AgeBucket.Over90),
                g.Sum(o => o.Balance));
        });
        if (filter.OverdueOnly)
        {
            rows = rows.Where(r => r.Total > r.NotDue);
        }

        return [.. rows.OrderBy(r => r.SupplierId).AsQueryable().ApplySort(request.Sort, Sortable, "-total")];
    }

    public async Task<SupplierAccountDto> AccountAsync(long supplierId, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var name = await db.Suppliers.AsNoTracking().Where(s => s.Id == supplierId).Select(s => s.Name).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That supplier was not found.");
        var open = await Project(OpenQuery(me).Where(b => b.SupplierId == supplierId)).ToListAsync(cancellationToken).ConfigureAwait(false);
        var today = Today();
        var bills = open.OrderBy(o => o.DueDate).ThenBy(o => o.Id)
            .Select(o => new OpenBillDto(o.Id, o.BillNo, o.BillDate, o.DueDate, o.GrandTotal, o.Balance, Math.Max(0, today.DayNumber - o.DueDate.DayNumber)))
            .ToList();
        return new SupplierAccountDto(supplierId, name, bills.Sum(b => b.Balance), bills.Where(b => b.DaysOverdue > 0).Sum(b => b.Balance), bills);
    }

    /// <summary>Open and Part paid bills with a balance, within the Payables data scope.</summary>
    private IQueryable<SupplierBill> OpenQuery(EffectivePermissions me) =>
        db.SupplierBills.WithinScope(me, Permissions.Payables).AsNoTracking()
            .Where(b => (b.Status == SupplierBillStatus.Open || b.Status == SupplierBillStatus.PartPaid) && b.GrandTotal - b.AmountPaid > 0);

    private static IQueryable<Open> Project(IQueryable<SupplierBill> query) =>
        query.Select(b => new Open(b.Id, b.BillNo, b.SupplierId, b.BillDate, b.DueDate, b.GrandTotal, b.GrandTotal - b.AmountPaid));

    private DateOnly Today() => IndiaTime.DateOf(clock.UtcNow);
}
