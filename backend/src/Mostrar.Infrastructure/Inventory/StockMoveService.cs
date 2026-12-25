using Microsoft.EntityFrameworkCore;
using Mostrar.Application;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Authorization;
using Mostrar.Application.Errors;
using Mostrar.Application.Inventory;
using Mostrar.Domain.Common;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Inventory;
using Mostrar.Domain.Production;
using Mostrar.Domain.Sales;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;

namespace Mostrar.Infrastructure.Inventory;

/// <summary>Issue / return to a job card and stock adjustment (task 3.4). Rules: see StockMoveContracts.</summary>
internal sealed class StockMoveService(AppDbContext db, ICurrentPermissions permissions, IClock clock) : IStockMoveService
{
    public async Task<JobMaterialsDto> JobMaterialsAsync(long jobCardId, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var job = await FindJobAsync(me, jobCardId, cancellationToken).ConfigureAwait(false);
        return await ToDtoAsync(me, job, cancellationToken).ConfigureAwait(false);
    }

    public Task<JobMaterialsDto> IssueAsync(long jobCardId, JobStockMoveRequest request, CancellationToken cancellationToken) =>
        MoveAsync(jobCardId, request, issue: true, cancellationToken);

    public Task<JobMaterialsDto> ReturnAsync(long jobCardId, JobStockMoveRequest request, CancellationToken cancellationToken) =>
        MoveAsync(jobCardId, request, issue: false, cancellationToken);

    private async Task<JobMaterialsDto> MoveAsync(long jobCardId, JobStockMoveRequest request, bool issue, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        // The same lock as cancelling the order, so nothing is issued while it is being cancelled (task F.47).
        await using var tx = await MoneyLock.BeginAsync(db, db.SalesOrders.Where(o => db.JobCards.Any(j => j.Id == jobCardId && j.SalesOrderId == o.Id)).Select(o => o.CustomerId), cancellationToken).ConfigureAwait(false);
        var job = await FindJobAsync(me, jobCardId, cancellationToken).ConfigureAwait(false);
        if (!(issue ? CanIssue(job.Status) : CanReturn(job.Status)))
        {
            throw new BusinessRuleException(issue
                ? "Material can be issued only while the job is not Packed or Done."
                : "Material can be returned only until the job is Done.");
        }

        if (issue && await OrderCancelledAsync(job, cancellationToken).ConfigureAwait(false))
        {
            throw new BusinessRuleException("The order was cancelled, so no more material can be issued to this job.");
        }

        var ids = request.Lines.Select(l => l.MaterialId).ToList();
        var materials = await db.Materials.Where(m => ids.Contains(m.Id)).ToDictionaryAsync(m => m.Id, cancellationToken).ConfigureAwait(false);
        var onJob = issue ? [] : await StockCost.PerMaterialAsync(db, [job.Id], cancellationToken).ConfigureAwait(false);
        var allowNegative = await db.WorkflowSettings.AsNoTracking().Select(w => w.AllowNegativeStock).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        var today = IndiaTime.DateOf(clock.UtcNow);
        foreach (var line in request.Lines)
        {
            if (!materials.TryGetValue(line.MaterialId, out var material) || (issue && !material.IsActive))
            {
                throw new BusinessRuleException("Choose an active material.");
            }

            if (issue)
            {
                db.StockMovements.Add(DomainRules.Apply(() => material.StockOut(StockMovementType.IssueToJob, today, line.Quantity, allowNegative, job.Number, request.Note, job.Id)));
                continue;
            }

            var net = onJob.GetValueOrDefault(material.Id);
            if (line.Quantity > net.Quantity)
            {
                throw new BusinessRuleException($"Only {net.Quantity:0.###} of {material.Code} is on this job; you cannot return more.");
            }

            // Back at the job's own average issue rate, so the order's cost drops by exactly what came back.
            var rate = decimal.Round(net.Cost / net.Quantity, 4, MidpointRounding.AwayFromZero);
            db.StockMovements.Add(DomainRules.Apply(() => material.StockIn(StockMovementType.ReturnFromJob, today, line.Quantity, rate, job.Number, request.Note, job.Id)));
        }

        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        return await ToDtoAsync(me, job, cancellationToken).ConfigureAwait(false);
    }

    public async Task AdjustAsync(long materialId, StockAdjustmentRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        if (!me.IsFullAccess)
        {
            throw new ForbiddenException("Only the Owner adjusts stock.");
        }

        var material = await db.Materials.SingleOrDefaultAsync(m => m.Id == materialId, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That material was not found.");
        var allowNegative = await db.WorkflowSettings.AsNoTracking().Select(w => w.AllowNegativeStock).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        var today = IndiaTime.DateOf(clock.UtcNow);
        db.StockMovements.Add(request.Quantity > 0m
            ? DomainRules.Apply(() => material.StockIn(StockMovementType.Adjustment, today, request.Quantity, request.Rate ?? material.AverageCost, null, request.Reason))
            : DomainRules.Apply(() => material.StockOut(StockMovementType.Adjustment, today, -request.Quantity, allowNegative, null, request.Reason)));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
    }

    private static bool CanIssue(JobCardStatus s) => s is not (JobCardStatus.Packed or JobCardStatus.Done or JobCardStatus.Cancelled);

    private Task<bool> OrderCancelledAsync(JobCard job, CancellationToken cancellationToken) =>
        db.SalesOrders.AnyAsync(o => o.Id == job.SalesOrderId && o.Status == SalesOrderStatus.Cancelled, cancellationToken);

    private static bool CanReturn(JobCardStatus s) => s != JobCardStatus.Done;

    // Same visibility as the job card page (the explicit IsDeleted test: see JobCardService.Visible).
    private async Task<JobCard> FindJobAsync(EffectivePermissions me, long id, CancellationToken cancellationToken) =>
        await db.JobCards.WithinScope(me, Permissions.JobCards).Where(j => !j.IsDeleted).AsNoTracking()
            .SingleOrDefaultAsync(j => j.Id == id, cancellationToken).ConfigureAwait(false)
        ?? throw new NotFoundException("That job card was not found.");

    private async Task<JobMaterialsDto> ToDtoAsync(EffectivePermissions me, JobCard job, CancellationToken cancellationToken)
    {
        var moves = await db.StockMovements.AsNoTracking().Where(s => s.JobCardId == job.Id)
            .GroupBy(s => s.MaterialId)
            .Select(g => new
            {
                MaterialId = g.Key,
                Issued = g.Sum(s => s.QuantityOut),
                Returned = g.Sum(s => s.QuantityIn),
                Cost = g.Sum(s => (s.QuantityOut - s.QuantityIn) * s.Rate),
            })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var units = db.MasterItems.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking();
        var ids = moves.Select(m => m.MaterialId).ToList();
        var names = await db.Materials.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(m => ids.Contains(m.Id))
            .Select(m => new { m.Id, m.Code, m.Name, Unit = units.Where(u => u.Id == m.UnitId).Select(u => u.Name).FirstOrDefault() })
            .ToDictionaryAsync(m => m.Id, cancellationToken).ConfigureAwait(false);
        var lines = moves.Select(m =>
        {
            var n = names[m.MaterialId];
            var net = m.Issued - m.Returned;
            return new JobMaterialLineDto(m.MaterialId, n.Code, n.Name, n.Unit ?? string.Empty, m.Issued, m.Returned, net, StockCost.Money(net, m.Cost));
        }).OrderBy(l => l.Code, StringComparer.OrdinalIgnoreCase).ToList();

        var canMove = me.Can(Permissions.Materials, PermissionActions.Edit);
        var canIssue = canMove && CanIssue(job.Status) && !await OrderCancelledAsync(job, cancellationToken).ConfigureAwait(false);
        IReadOnlyList<IssueChoiceDto> choices = canIssue
            ? await db.Materials.AsNoTracking().Where(m => m.IsActive).OrderBy(m => m.Code)
                .Select(m => new IssueChoiceDto(m.Id, m.Code, m.Name, units.Where(u => u.Id == m.UnitId).Select(u => u.Name).FirstOrDefault() ?? string.Empty, m.StockOnHand))
                .ToListAsync(cancellationToken).ConfigureAwait(false)
            : [];
        return new JobMaterialsDto(lines, lines.Sum(l => l.Cost), canIssue, canMove && CanReturn(job.Status) && lines.Any(l => l.Net > 0m), choices);
    }
}

/// <summary>Material cost of job cards from their issue/return lines (task 3.4; spec §8: issued quantity × average cost at the time).</summary>
internal static class StockCost
{
    public static async Task<Dictionary<long, (decimal Quantity, decimal Cost)>> PerMaterialAsync(AppDbContext db, IReadOnlyCollection<long> jobCardIds, CancellationToken cancellationToken)
    {
        var rows = await db.StockMovements.AsNoTracking().Where(s => s.JobCardId != null && jobCardIds.Contains(s.JobCardId.Value))
            .GroupBy(s => s.MaterialId)
            .Select(g => new { g.Key, Quantity = g.Sum(s => s.QuantityOut - s.QuantityIn), Cost = g.Sum(s => (s.QuantityOut - s.QuantityIn) * s.Rate) })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        return rows.ToDictionary(r => r.Key, r => (r.Quantity, r.Cost));
    }

    /// <summary>The net cost in rupees; nothing left on the job = no cost (drops the paise left by rounding the return rate).</summary>
    public static decimal Money(decimal netQuantity, decimal cost) =>
        netQuantity == 0m ? 0m : decimal.Round(cost, 2, MidpointRounding.AwayFromZero);
}
