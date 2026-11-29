using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Authorization;
using Mostrar.Application.Purchase;
using Mostrar.Application.Reports;
using Mostrar.Application.Sales;
using Mostrar.Domain.Common;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Infrastructure.Reports;

/// <summary>Rows follow the column order. <see cref="Totals"/> is set only when the report works out its own total row.</summary>
internal sealed record ReportTable(List<ReportColumnDto> Columns, List<object?[]> Rows, object?[]? Totals = null);

internal sealed record ReportDefinition(ReportInfoDto Info, string[] Needs, bool NeedsCost, Func<ReportContext, Task<ReportTable>> Run);

/// <summary>What a report query needs: the database, the person's rights, the dates (IST) and name look-ups.</summary>
internal sealed record ReportContext(
    AppDbContext Db,
    EffectivePermissions Me,
    DateOnly From,
    DateOnly To,
    DateOnly Today,
    long? MaterialId,
    IOutstandingService Outstanding,
    IPayablesService Payables,
    CancellationToken Ct)
{
    /// <summary>Start of the From day and the day after To, as UTC (the dates are IST).</summary>
    public DateTime FromUtc => Utc(From);

    public DateTime ToUtc => Utc(To.AddDays(1));

    public static ReportColumnDto Col(string key, string header, string format = "text", bool total = false) => new(key, header, format, total);

    /// <summary>The query in the data scope of a screen, like that screen's list.</summary>
    public IQueryable<T> Scope<T>(IQueryable<T> query, string screen)
        where T : class, IAuditable, IBranchOwned => query.AsNoTracking().WithinScope(Me, screen);

    public Task<Dictionary<long, string>> UsersAsync(IEnumerable<long?> ids)
    {
        var list = ids.Where(i => i != null).Select(i => i!.Value).Distinct().ToList();
        return Db.Users.AsNoTracking().Where(u => list.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.FullName, Ct);
    }

    public Task<Dictionary<long, string>> MastersAsync(IEnumerable<long?> ids)
    {
        var list = ids.Where(i => i != null).Select(i => i!.Value).Distinct().ToList();
        return Db.MasterItems.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(m => list.Contains(m.Id)).ToDictionaryAsync(m => m.Id, m => m.Name, Ct);
    }

    public Task<Dictionary<long, string>> CustomersAsync(IEnumerable<long?> ids)
    {
        var list = ids.Where(i => i != null).Select(i => i!.Value).Distinct().ToList();
        return Db.Customers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(m => list.Contains(m.Id)).ToDictionaryAsync(m => m.Id, m => m.BusinessName, Ct);
    }

    public Task<Dictionary<long, string>> SuppliersAsync(IEnumerable<long?> ids)
    {
        var list = ids.Where(i => i != null).Select(i => i!.Value).Distinct().ToList();
        return Db.Suppliers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(m => list.Contains(m.Id)).ToDictionaryAsync(m => m.Id, m => m.Name, Ct);
    }

    public Task<Dictionary<long, string>> MaterialsAsync(IEnumerable<long?> ids)
    {
        var list = ids.Where(i => i != null).Select(i => i!.Value).Distinct().ToList();
        return Db.Materials.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(m => list.Contains(m.Id)).ToDictionaryAsync(m => m.Id, m => m.Name, Ct);
    }

    private static DateTime Utc(DateOnly day) => DateTime.SpecifyKind(day.ToDateTime(TimeOnly.MinValue) - IndiaTime.Offset, DateTimeKind.Utc);
}

internal static class ReportNames
{
    public static string Of(this Dictionary<long, string> names, long? id, string none = "—") =>
        id is { } key && names.TryGetValue(key, out var name) ? name : none;
}
