using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Authorization;
using Mostrar.Application.Errors;
using Mostrar.Application.Exporting;
using Mostrar.Application.Purchase;
using Mostrar.Application.Reports;
using Mostrar.Application.Sales;
using Mostrar.Domain.Common;
using Mostrar.Domain.Identity;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Infrastructure.Reports;

/// <summary>
/// The reports of spec §11 (task 5.2). Every report is one small definition (who may open it, its filters and a query that
/// returns columns and rows), so the screen, the Excel file and the permission check are the same for all of them.
/// A report is listed and run only for a person who can View the screens it reads, and its numbers are counted in the
/// data scope of those screens (so a Salesperson sees their own), exactly like the lists.
/// </summary>
internal sealed class ReportService(
    AppDbContext db,
    ICurrentPermissions permissions,
    IClock clock,
    IExcelExporter excel,
    IOutstandingService outstanding,
    IPayablesService payables) : IReportService
{
    public async Task<IReadOnlyList<ReportInfoDto>> ListAsync(CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        return [.. ReportDefinitions.All.Where(d => MayOpen(me, d)).Select(d => d.Info)];
    }

    public async Task<ReportResultDto> RunAsync(string key, ReportQuery query, CancellationToken cancellationToken)
    {
        var (def, ctx) = await PrepareAsync(key, query, cancellationToken).ConfigureAwait(false);
        var table = await def.Run(ctx).ConfigureAwait(false);
        IReadOnlyList<object?>? totals = table.Totals;
        if (totals is null && table.Columns.Any(c => c.Total))
        {
            var sums = new object?[table.Columns.Count];
            for (var i = 0; i < sums.Length; i++)
            {
                sums[i] = table.Columns[i].Total ? table.Rows.Sum(r => r[i] is null ? 0m : Convert.ToDecimal(r[i], CultureInfo.InvariantCulture)) : null;
            }

            sums[0] ??= "Total";
            totals = sums;
        }

        return new ReportResultDto(def.Info, def.Info.UsesDates ? ctx.From : null, def.Info.UsesDates ? ctx.To : null, table.Columns, [.. table.Rows], totals);
    }

    public async Task<ExportFile> ExportAsync(string key, ReportQuery query, CancellationToken cancellationToken)
    {
        var result = await RunAsync(key, query, cancellationToken).ConfigureAwait(false);
        var columns = result.Columns.Select((c, i) => new ExportColumn<IReadOnlyList<object?>>(c.Key, c.Header, r => Cell(r[i], c.Format), c.Format switch
        {
            "money" => ExportFormat.Money,
            "number" or "percent" => ExportFormat.Number,
            "date" => ExportFormat.Date,
            _ => ExportFormat.Text,
        })).ToList();
        var rows = result.Totals is null ? result.Rows : [.. result.Rows, result.Totals];
        return excel.Build(result.Info.Name, columns, rows);
    }

    private static object? Cell(object? value, string format) => format == "month" && value is DateOnly d ? d.ToString("MMM yyyy", CultureInfo.InvariantCulture) : value;

    private static bool MayOpen(EffectivePermissions me, ReportDefinition d) =>
        me.Can(Permissions.Reports, PermissionActions.View)
        && d.Needs.All(screen => me.Can(screen, PermissionActions.View))
        && (!d.NeedsCost || me.CanSeeCost);

    private async Task<(ReportDefinition Def, ReportContext Ctx)> PrepareAsync(string key, ReportQuery query, CancellationToken cancellationToken)
    {
        var def = ReportDefinitions.All.FirstOrDefault(d => d.Info.Key == key) ?? throw new NotFoundException("This report does not exist.");
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        if (!MayOpen(me, def))
        {
            throw new ForbiddenException("You don't have access to this report. Ask your Owner.");
        }

        var today = IndiaTime.DateOf(clock.UtcNow);
        var from = query.From ?? new DateOnly(today.Year, today.Month, 1);
        var to = query.To ?? today;
        if (to < from)
        {
            throw new InputValidationException("to", "The end date cannot be before the start date.");
        }

        return (def, new ReportContext(db, me, from, to, today, query.MaterialId, outstanding, payables, cancellationToken));
    }
}
