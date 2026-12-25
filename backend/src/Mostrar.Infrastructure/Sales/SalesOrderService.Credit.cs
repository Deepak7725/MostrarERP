using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Authorization;
using Mostrar.Application.Errors;
using Mostrar.Application.Sales;
using Mostrar.Domain.Dispatch;
using Mostrar.Domain.Production;
using Mostrar.Domain.Records;
using Mostrar.Domain.Sales;
using Mostrar.Domain.Tax;
using Mostrar.Domain.Workflow;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;

namespace Mostrar.Infrastructure.Sales;

/// <summary>The money follows the customer (task H.3): customer credit on an order, and an order closed with what was sent.</summary>
internal sealed partial class SalesOrderService
{
    private static bool CanTakeMoney(SalesOrder order) => order.Status is not (SalesOrderStatus.Cancelled or SalesOrderStatus.Closed);

    public async Task<SalesOrderDto> UseCreditAsync(long id, OrderCreditRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        await using var tx = await LockAsync(id, cancellationToken).ConfigureAwait(false);
        var order = await FindSameAsync(me, id, request.Version, cancellationToken).ConfigureAwait(false);
        if (!CanTakeMoney(order))
        {
            throw new BusinessRuleException($"Credit cannot be used: the order is {order.Status}.");
        }

        var left = await OrderMoney.LeftToReceiveAsync(db, order, cancellationToken).ConfigureAwait(false);
        if (left <= 0)
        {
            throw new BusinessRuleException("Nothing is left to receive on this order.");
        }

        var credits = (await CustomerCredit.TakeAsync(db, order.CustomerId, request.Amount, left, cancellationToken).ConfigureAwait(false))
            .ConvertAll(s => new OrderCredit(id, s.ReceiptId, s.CreditNoteId, s.Free));
        db.OrderCredits.AddRange(credits);
        activity.Add(SalesOrder.RecordKey, id, ActivityKind.Note, $"Customer credit used as advance: ₹{CustomerCredit.Money(request.Amount)}.");
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await OrderCredits.SetAgainstRaisedInvoicesAsync(db, activity, id, credits.Select(c => ((long?)null, (long?)c.Id, c.Amount)),
            take => $"Customer credit used on the order: ₹{CustomerCredit.Money(take)}.", cancellationToken).ConfigureAwait(false);
        await OrderProgress.FollowAsync(db, activity, id, "money", cancellationToken).ConfigureAwait(false);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<SalesOrderDto> TakeOffCreditAsync(long id, OrderVersionRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        await using var tx = await LockAsync(id, cancellationToken).ConfigureAwait(false);
        await FindSameAsync(me, id, request.Version, cancellationToken).ConfigureAwait(false);
        var given = await OrderCredits.GiveBackAsync(db, id, null, ownReceiptsToo: false, cancellationToken).ConfigureAwait(false);
        if (given <= 0)
        {
            throw new BusinessRuleException("No unused customer credit is on this order. What its invoices already used stays there.");
        }

        activity.Add(SalesOrder.RecordKey, id, ActivityKind.Note, $"Customer credit taken off again: ₹{CustomerCredit.Money(given)}.");
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<CloseShortOptionsDto> CloseShortOptionsAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var order = await Visible(me).AsNoTracking().SingleOrDefaultAsync(o => o.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That order was not found.");
        await CheckCloseShortAsync(me, order, cancellationToken).ConfigureAwait(false);
        var lines = await LineLimitsAsync(await db.SalesOrderLines.AsNoTracking().Where(l => l.SalesOrderId == id).OrderBy(l => l.IsCharge).ThenBy(l => l.SortOrder)
            .ToListAsync(cancellationToken).ConfigureAwait(false), id, cancellationToken).ConfigureAwait(false);
        var units = await db.MasterItems.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(m => db.SalesOrderLines.Any(l => l.SalesOrderId == id && l.UnitId == m.Id))
            .ToDictionaryAsync(m => m.Id, m => m.Name, cancellationToken).ConfigureAwait(false);
        var jobs = await ToStop(id).AsNoTracking().OrderBy(j => j.Id).Select(j => new { j.Id, j.Number, j.Title, j.Status }).ToListAsync(cancellationToken).ConfigureAwait(false);
        var names = await StatusNamesAsync(StatusRecord.JobCard, cancellationToken).ConfigureAwait(false);
        return new CloseShortOptionsDto(
            [.. lines.Select(l => new CloseShortLineDto(l.Line.Id, l.Line.IsCharge, l.Line.Description, l.Line.UnitId is { } unit ? units.GetValueOrDefault(unit) : null,
                l.Line.Quantity, l.Billed, l.Sent, l.Least, l.Line.IsCharge ? l.Line.Quantity : l.Sent is null ? null : l.Least))],
            [.. jobs.Select(j => new CloseShortJobDto(j.Id, j.Number, j.Title, names[j.Status.ToString()]))],
            order.GrandTotal,
            order.Version);
    }

    public async Task<SalesOrderDto> CloseShortAsync(long id, CloseShortRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        await using var tx = await LockAsync(id, cancellationToken).ConfigureAwait(false);
        var order = await FindSameAsync(me, id, request.Version, cancellationToken).ConfigureAwait(false);
        await CheckCloseShortAsync(me, order, cancellationToken).ConfigureAwait(false);

        var stored = await db.SalesOrderLines.Where(l => l.SalesOrderId == id).OrderBy(l => l.SortOrder).ToListAsync(cancellationToken).ConfigureAwait(false);
        var limits = (await LineLimitsAsync(stored, id, cancellationToken).ConfigureAwait(false)).ToDictionary(l => l.Line.Id);
        if (request.Lines.Count != stored.Count || request.Lines.Select(l => l.OrderLineId).Distinct().Count(limits.ContainsKey) != stored.Count)
        {
            throw new InputValidationException("lines", "Give the final quantity of every line and charge of the order.");
        }

        foreach (var (wanted, i) in request.Lines.Select((l, i) => (l, i)))
        {
            var limit = limits[wanted.OrderLineId];
            if (wanted.Quantity > limit.Line.Quantity || wanted.Quantity < limit.Least)
            {
                throw new InputValidationException($"lines[{i}].quantity", wanted.Quantity > limit.Line.Quantity ? $"Only {limit.Line.Quantity:0.###} were ordered."
                    : limit.Billed >= limit.Least ? $"{limit.Billed:0.###} are on an invoice already. To go lower, make a credit note first and choose Bill these goods again."
                    : $"{limit.Least:0.###} were sent already.");
            }
        }

        var final = request.Lines.ToDictionary(l => l.OrderLineId, l => l.Quantity);
        if (stored.All(l => final[l.Id] == l.Quantity))
        {
            throw new InputValidationException("lines", "Nothing is dropped: at least one quantity must be lower than ordered.");
        }

        if (stored.Where(l => !l.IsCharge).All(l => final[l.Id] == 0m))
        {
            throw new InputValidationException("lines", "At least one line needs a quantity: some goods were sent.");
        }

        var goods = stored.Where(l => !l.IsCharge).ToList();
        var charges = stored.Where(l => l.IsCharge).ToList();
        GstLineInput Input(SalesOrderLine l) => new(final[l.Id], l.Rate, l.DiscountPercent, l.GstPercent);
        var roundOff = await db.Companies.AsNoTracking().Where(c => c.Id == db.CurrentCompanyId).Select(c => c.RoundOff).FirstAsync(cancellationToken).ConfigureAwait(false);
        var totals = GstCalculator.Calculate(order.SellerStateCode, order.PlaceOfSupply, goods.Select(Input), charges.Select(Input), roundOff);
        var changes = stored.Where(l => final[l.Id] != l.Quantity).Select(l => $"{Short(l.Description)}: {l.Quantity:0.###} → {final[l.Id]:0.###}").ToList();
        var before = order.GrandTotal;
        DomainRules.Apply(() =>
        {
            order.CloseShort(request.Reason!, totals);
            foreach (var (line, amounts) in goods.Concat(charges).Zip(totals.Lines.Concat(totals.Charges)))
            {
                line.Reduce(final[line.Id], amounts);
            }
        });

        // Not sent and no longer wanted. Material issued to these cards can still be returned.
        var jobs = await ToStop(id).ToListAsync(cancellationToken).ConfigureAwait(false);
        var jobNames = await StatusNamesAsync(StatusRecord.JobCard, cancellationToken).ConfigureAwait(false);
        foreach (var job in jobs)
        {
            var from = job.Status;
            DomainRules.Apply(job.Cancel);
            activity.Add(JobCard.RecordKey, job.Id, ActivityKind.StatusChange, $"{jobNames[from.ToString()]} → {jobNames[job.Status.ToString()]} (order {order.Number} closed with what was sent)");
        }

        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        var kept = await OrderCredits.FreeSpareAsync(db, activity, order, cancellationToken).ConfigureAwait(false);
        activity.Add(SalesOrder.RecordKey, id, ActivityKind.Note, Note(order, before, changes, jobs, kept));
        await OrderProgress.FollowAsync(db, activity, id, "closed with what was sent", cancellationToken).ConfigureAwait(false);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    private static string Note(SalesOrder order, decimal before, List<string> changes, List<JobCard> jobs, decimal kept)
    {
        const int Shown = 20; // an activity line has room for about this many; the audit log keeps every line
        var list = string.Join("; ", changes.Take(Shown)) + (changes.Count > Shown ? $"; and {changes.Count - Shown} more" : string.Empty);
        return $"Closed with what was sent ({Short(order.ShortCloseReason!, 200)}). {list}. Total ₹{CustomerCredit.Money(before)} → ₹{CustomerCredit.Money(order.GrandTotal)}."
            + (jobs.Count > 0 ? $" Job cards cancelled: {string.Join(", ", jobs.Take(Shown).Select(j => j.Number))}{(jobs.Count > Shown ? $" and {jobs.Count - Shown} more" : string.Empty)}." : string.Empty)
            + (kept > 0 ? $" ₹{CustomerCredit.Money(kept)} received is now customer credit." : string.Empty);
    }

    private static string Short(string text, int most = 40) => text.Length <= most ? text : text[..(most - 1)] + "…";

    private IQueryable<JobCard> ToStop(long orderId) =>
        db.JobCards.Where(j => j.SalesOrderId == orderId && j.Status != JobCardStatus.Done && j.Status != JobCardStatus.Cancelled);

    /// <summary>Owner only, goods sent, and no challan still being prepared.</summary>
    private async Task CheckCloseShortAsync(EffectivePermissions me, SalesOrder order, CancellationToken cancellationToken)
    {
        if (!me.IsFullAccess)
        {
            throw new ForbiddenException("Only the Owner can close an order with what was sent.");
        }

        if (!order.CanCloseShort)
        {
            throw new BusinessRuleException(order.ShortCloseReason is not null ? "This order was already closed with what was sent."
                : order.Status == SalesOrderStatus.OnHold ? "This order is on hold. Resume it first."
                : $"This order cannot be closed with what was sent: it is {order.Status}.");
        }

        var challans = await db.DeliveryChallans.AsNoTracking().Where(c => c.SalesOrderId == order.Id).Select(c => new { c.Number, c.Status }).ToListAsync(cancellationToken).ConfigureAwait(false);
        if (challans.Find(c => c.Status == ChallanStatus.Ready) is { } open)
        {
            throw new BusinessRuleException($"Challan {open.Number} is still being prepared. Dispatch it or delete it first.");
        }

        if (challans.Count == 0)
        {
            throw new BusinessRuleException("Nothing of this order was sent yet. Cancel the order instead.");
        }
    }

    private sealed record LineLimit(SalesOrderLine Line, decimal Billed, decimal? Sent, decimal SentAtLeast)
    {
        public decimal Least => Math.Max(Billed, SentAtLeast);
    }

    private async Task<List<LineLimit>> LineLimitsAsync(List<SalesOrderLine> lines, long orderId, CancellationToken cancellationToken)
    {
        var billed = await InvoiceBalances.BilledAsync(db, [.. lines.Select(l => l.Id)], null, cancellationToken).ConfigureAwait(false);
        var sent = (await OrderGoods.SentAsync(db, db.SalesOrders.Where(o => o.Id == orderId).Select(o => o.Id), cancellationToken).ConfigureAwait(false)).ToDictionary(l => l.LineId);
        return lines.ConvertAll(l => new LineLimit(l, billed.GetValueOrDefault(l.Id), sent[l.Id].Sent, sent[l.Id].AtLeast));
    }

    /// <summary>Goods went out, and some of the order did not, or the job cards do not say so: the button is worth showing.</summary>
    private async Task<bool> PartSentAsync(SalesOrder order, List<SalesOrderLine> lines, CancellationToken cancellationToken)
    {
        var challans = await db.DeliveryChallans.Where(c => c.SalesOrderId == order.Id).Select(c => c.Status).ToListAsync(cancellationToken).ConfigureAwait(false);
        if (challans.Count == 0 || challans.Contains(ChallanStatus.Ready))
        {
            return false;
        }

        return (await LineLimitsAsync([.. lines.Where(l => !l.IsCharge)], order.Id, cancellationToken).ConfigureAwait(false))
            .Exists(l => l.Billed < l.Line.Quantity && (l.Sent is null || l.Sent < l.Line.Quantity));
    }

    private Task<Microsoft.EntityFrameworkCore.Storage.IDbContextTransaction> LockAsync(long id, CancellationToken cancellationToken) =>
        MoneyLock.BeginAsync(db, db.SalesOrders.Where(o => o.Id == id).Select(o => o.CustomerId), cancellationToken);

    /// <summary>The order exactly as the person saw it, checked before any rule: the same request sent twice is told so, not given a money error.</summary>
    private async Task<SalesOrder> FindSameAsync(EffectivePermissions me, long id, int? version, CancellationToken cancellationToken)
    {
        var order = await FindAsync(me, id, version, cancellationToken).ConfigureAwait(false);
        return order.Version == version ? order
            : throw new ConflictException($"Order {order.Number} changed since you opened it. Check it again.", ConflictException.Stale);
    }
}
