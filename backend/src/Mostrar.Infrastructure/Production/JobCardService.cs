using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Authorization;
using Mostrar.Application.Crm;
using Mostrar.Application.Errors;
using Mostrar.Application.Exporting;
using Mostrar.Application.Files;
using Mostrar.Application.Numbering;
using Mostrar.Application.Paging;
using Mostrar.Application.Production;
using Mostrar.Application.Records;
using Mostrar.Application.Search;
using Mostrar.Domain.Common;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Numbering;
using Mostrar.Domain.Organisation;
using Mostrar.Domain.Production;
using Mostrar.Domain.Records;
using Mostrar.Domain.Sales;
using Mostrar.Domain.Tax;
using Mostrar.Domain.Workflow;
using Mostrar.Infrastructure.Documents;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Sales;
using Mostrar.Infrastructure.Settings;

namespace Mostrar.Infrastructure.Production;

/// <summary>Job cards (task 2.3, spec §7). Rules decided 28 Nov 2026: see <see cref="JobCard"/>.</summary>
internal sealed class JobCardService(
    AppDbContext db,
    ICurrentPermissions permissions,
    INumberingService numbering,
    IActivityRecorder activity,
    IClock clock,
    ITextSearch search,
    IExcelExporter exporter,
    IFileStore files,
    Files.DocumentCopies copies) : IJobCardService
{
    private static readonly Dictionary<string, Expression<Func<JobCard, object?>>> Sortable = new(StringComparer.OrdinalIgnoreCase)
    {
        ["number"] = j => j.Id, // numbers are given in order; text would sort "JC/0010" before "JC/9"
        ["targetDate"] = j => j.TargetDate,
        ["status"] = j => j.Status,
    };

    private const string DefaultSort = "-number";

    /// <summary>Orders that can still get job cards.</summary>
    private static readonly SalesOrderStatus[] CanMake = [SalesOrderStatus.Confirmed, SalesOrderStatus.InProduction];

    private sealed record Row(long Id, string Number, string Title, long OrderId, string OrderNumber, string CustomerName, DateOnly TargetDate, JobCardStatus Status)
    {
        public JobCardListItemDto ToDto() => new(Id, Number, Title, OrderId, OrderNumber, CustomerName, TargetDate, Status.ToString());
    }

    public async Task<PagedResult<JobCardListItemDto>> ListAsync(PageRequest request, JobCardListFilter filter, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var page = await Rows(me, request, filter).ToPagedResultAsync(request, cancellationToken).ConfigureAwait(false);
        return new PagedResult<JobCardListItemDto>([.. page.Items.Select(r => r.ToDto())], page.Total, page.Page, page.PageSize);
    }

    public async Task<ExportFile> ExportAsync(PageRequest request, JobCardListFilter filter, string? columns, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var names = await StatusNamesAsync(cancellationToken).ConfigureAwait(false);
        var picked = ExportRules.Pick(JobCardExport.Columns(key => names.GetValueOrDefault(key, key)), columns);
        var rows = await Rows(me, request, filter).ToExportRowsAsync(cancellationToken).ConfigureAwait(false);
        return exporter.Build("Job cards", picked, [.. rows.Select(r => r.ToDto())]);
    }

    private IQueryable<Row> Rows(EffectivePermissions me, PageRequest request, JobCardListFilter filter)
    {
        ArgumentNullException.ThrowIfNull(request);
        ArgumentNullException.ThrowIfNull(filter);
        var query = Visible(me).AsNoTracking();

        var orders = db.SalesOrders.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        var customers = db.Customers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);

        if (!string.IsNullOrWhiteSpace(filter.Status) && !string.Equals(filter.Status, JobCardListFilters.All, StringComparison.OrdinalIgnoreCase))
        {
            var wanted = Enum.TryParse<JobCardStatus>(filter.Status, ignoreCase: true, out var s) && Enum.IsDefined(s)
                ? s
                : throw new InputValidationException("status", "Choose a status.");
            query = query.Where(j => j.Status == wanted);
        }

        if (filter.OrderId is { } orderId)
        {
            query = query.Where(j => j.SalesOrderId == orderId);
        }

        query = search.Apply(query, request.Search, j => j.Number, j => j.Title,
                j => orders.Where(o => o.Id == j.SalesOrderId).Select(o => o.Number).FirstOrDefault(),
                j => customers.Where(c => c.Id == orders.Where(o => o.Id == j.SalesOrderId).Select(o => o.CustomerId).FirstOrDefault()).Select(c => c.BusinessName).FirstOrDefault())
            .ApplySort(request.Sort, Sortable, DefaultSort);

        return query.Select(j => new Row(
            j.Id,
            j.Number,
            j.Title,
            j.SalesOrderId,
            orders.Where(o => o.Id == j.SalesOrderId).Select(o => o.Number).FirstOrDefault() ?? string.Empty,
            customers.Where(c => c.Id == orders.Where(o => o.Id == j.SalesOrderId).Select(o => o.CustomerId).FirstOrDefault()).Select(c => c.BusinessName).FirstOrDefault() ?? string.Empty,
            j.TargetDate,
            j.Status));
    }

    public async Task<JobCardOptionsDto> OptionsAsync(CancellationToken cancellationToken)
    {
        var names = await StatusNamesAsync(cancellationToken).ConfigureAwait(false);
        return new JobCardOptionsDto([.. Enum.GetValues<JobCardStatus>().Select(s => new StatusOptionDto(s.ToString(), names.GetValueOrDefault(s.ToString(), s.ToString()), s is not (JobCardStatus.Done or JobCardStatus.Cancelled), false))]);
    }

    public async Task<JobCardDefaultsDto> DefaultsAsync(long orderId, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var promised = await db.SalesOrders.WithinScope(me, Permissions.Orders).AsNoTracking().Where(o => o.Id == orderId).Select(o => (DateOnly?)o.PromisedDate)
            .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That order was not found.");
        // Packing is the last stage in the list; whole days, rounded up.
        var packing = await db.ProductionStages.AsNoTracking().Where(s => s.IsActive).OrderByDescending(s => s.SortOrder).Select(s => (decimal?)s.StandardDays)
            .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false) ?? 0m;
        var target = promised.AddDays(-(int)Math.Ceiling(packing));
        var today = Today();
        return new JobCardDefaultsDto(target < today ? today : target);
    }

    public async Task<JobCardDto> GetAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var card = await Visible(me).AsNoTracking().SingleOrDefaultAsync(j => j.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That job card was not found.");
        return await ToDtoAsync(me, card, cancellationToken).ConfigureAwait(false);
    }

    public async Task<JobCardDto> CreateAsync(CreateJobCardRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        await using var tx = await MoneyLock.BeginAsync(db, db.SalesOrders.Where(o => o.Id == request.OrderId).Select(o => o.CustomerId), cancellationToken).ConfigureAwait(false);
        var order = await db.SalesOrders.WithinScope(me, Permissions.Orders).SingleOrDefaultAsync(o => o.Id == request.OrderId, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That order was not found.");
        if (request.Start)
        {
            if (!me.Can(Permissions.ProductionBoard, PermissionActions.Edit))
            {
                throw new ForbiddenException("You may make a job card, but not start the work.");
            }

            // Every card of the order counts here, also one this person may not see: there is never a second.
            var existing = await db.JobCards.Where(j => j.SalesOrderId == order.Id).OrderBy(j => j.Id).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
            if (existing is not null)
            {
                if (!await OnBoard(me).AnyAsync(j => j.Id == existing.Id, cancellationToken).ConfigureAwait(false))
                {
                    throw new ForbiddenException("This order already has a job card, and it is not one of yours.");
                }

                EnsureCanMove(order);
                if (existing.Status == JobCardStatus.Open)
                {
                    await StepAsync(order, existing, checkAdvance: true, Start, cancellationToken).ConfigureAwait(false);
                    await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
                    await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
                }

                return await MovedDtoAsync(me, existing, cancellationToken).ConfigureAwait(false);
            }
        }

        if (!CanMake.Contains(order.Status))
        {
            throw new BusinessRuleException($"A job card cannot be made: the order is {order.Status}.");
        }

        await CheckOrderLinesAsync(order.Id, request.Components!, cancellationToken).ConfigureAwait(false);
        var card = DomainRules.Apply(() => new JobCard(order, request.Title!, request.TargetDate, request.Notes));
        var stages = await db.ProductionStages.AsNoTracking().Where(s => s.IsActive).OrderBy(s => s.SortOrder).ThenBy(s => s.Id)
            .Select(s => new { s.Name, s.StandardDays, s.IsQc }).ToListAsync(cancellationToken).ConfigureAwait(false);

        db.JobCards.Add(card);
        card.SetNumber(await numbering.NextAsync(DocumentType.JobCard, order.BranchId, cancellationToken).ConfigureAwait(false));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        AddComponents(card, request.Components!);
        db.JobCardStages.AddRange(stages.Select((s, i) => new JobCardStage(card.Id, i, s.Name, s.StandardDays, s.IsQc)));
        activity.Add(JobCard.RecordKey, card.Id, ActivityKind.Note, $"Made on order {order.Number}.");
        activity.Add(SalesOrder.RecordKey, order.Id, ActivityKind.Note, $"Job card {card.Number} made: {card.Title}.");
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        if (request.Start)
        {
            await StepAsync(order, card, checkAdvance: true, Start, cancellationToken).ConfigureAwait(false); // refused: the card is not made either
            await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        }

        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        return request.Start
            ? await MovedDtoAsync(me, card, cancellationToken).ConfigureAwait(false)
            : await GetAsync(card.Id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<JobCardDto> UpdateAsync(long id, SaveJobCardRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var card = await FindAsync(me, id, request.Version, cancellationToken).ConfigureAwait(false);
        var orderDate = await db.SalesOrders.Where(o => o.Id == card.SalesOrderId).Select(o => o.OrderDate).FirstAsync(cancellationToken).ConfigureAwait(false);
        DomainRules.Apply(() => card.Update(orderDate, request.Title!, request.TargetDate, request.Notes));

        await CheckOrderLinesAsync(card.SalesOrderId, request.Components!, cancellationToken).ConfigureAwait(false);

        // Components are saved by position: the first rows are updated, extra ones added, left-over ones removed.
        var existing = await db.JobCardComponents.Where(c => c.JobCardId == id).OrderBy(c => c.SortOrder).ThenBy(c => c.Id).ToListAsync(cancellationToken).ConfigureAwait(false);
        var wanted = request.Components!;
        for (var i = 0; i < wanted.Count; i++)
        {
            var w = wanted[i];
            if (i < existing.Count)
            {
                var component = existing[i];
                DomainRules.Apply(() => component.Update(i, w.Name!, w.Size, w.Quantity, w.Material, w.Finish, w.Notes, w.OrderLineId));
            }
            else
            {
                DomainRules.Apply(() => db.JobCardComponents.Add(new JobCardComponent(id, i, w.Name!, w.Size, w.Quantity, w.Material, w.Finish, w.Notes, w.OrderLineId)));
            }
        }

        db.JobCardComponents.RemoveRange(existing.Skip(wanted.Count));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task DeleteAsync(long id, int? version, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        await using var tx = await MoneyLock.BeginAsync(db, CustomerOf(id), cancellationToken).ConfigureAwait(false);
        var card = await FindAsync(me, id, version, cancellationToken).ConfigureAwait(false);
        DomainRules.Apply(() => card.EnsureEditable("be deleted"));
        if ((await Inventory.StockCost.PerMaterialAsync(db, [id], cancellationToken).ConfigureAwait(false)).Values.Any(m => m.Quantity != 0m))
        {
            throw new BusinessRuleException("Material is issued to this job card. Return it first, then delete the card.");
        }

        db.JobCardComponents.RemoveRange(await db.JobCardComponents.Where(c => c.JobCardId == id).ToListAsync(cancellationToken).ConfigureAwait(false));
        db.JobCardStages.RemoveRange(await db.JobCardStages.Where(s => s.JobCardId == id).ToListAsync(cancellationToken).ConfigureAwait(false));
        db.JobCards.Remove(card);
        activity.Add(SalesOrder.RecordKey, card.SalesOrderId, ActivityKind.Note, $"Job card {card.Number} deleted.");
        await OrderProgress.FollowAsync(db, activity, card.SalesOrderId, $"job card {card.Number} deleted", cancellationToken).ConfigureAwait(false); // the others may all be packed or sent now
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
    }

    public async Task<ProductionBoardDto> BoardAsync(CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var now = clock.UtcNow;
        SalesOrderStatus[] live = [SalesOrderStatus.Confirmed, SalesOrderStatus.InProduction, SalesOrderStatus.Ready, SalesOrderStatus.OnHold];
        JobCardStatus[] onBoard = [JobCardStatus.Open, JobCardStatus.InProduction, JobCardStatus.QC, JobCardStatus.Rework, JobCardStatus.Packed];
        var cards = await (
                from j in OnBoard(me).AsNoTracking()
                join o in db.SalesOrders on j.SalesOrderId equals o.Id
                join c in db.Customers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]) on o.CustomerId equals c.Id
                where onBoard.Contains(j.Status) && live.Contains(o.Status)
                orderby j.TargetDate, j.Id
                select new { Card = j, OrderNumber = o.Number, OrderStatus = o.Status, Customer = c.BusinessName })
            .Take(500).ToListAsync(cancellationToken).ConfigureAwait(false);
        var ids = cards.Select(c => c.Card.Id).ToList();
        var stages = (await db.JobCardStages.AsNoTracking().Where(s => ids.Contains(s.JobCardId)).ToListAsync(cancellationToken).ConfigureAwait(false))
            .GroupBy(s => s.JobCardId)
            .ToDictionary(g => g.Key, g => (IReadOnlyList<JobCardStage>)[.. g.OrderBy(s => s.SortOrder).ThenBy(s => s.Id)]);
        var names = await StatusNamesAsync(cancellationToken).ConfigureAwait(false);

        // Columns follow Settings; a stage name only old cards still have (renamed or removed since) gets its own column at the end.
        var settings = await db.ProductionStages.AsNoTracking().Where(s => s.IsActive).OrderBy(s => s.SortOrder).ThenBy(s => s.Id)
            .Select(s => new { s.Name, s.IsQc }).ToListAsync(cancellationToken).ConfigureAwait(false);
        List<BoardColumnDto> columns = [new("open", "Not started", false), .. settings.Select(s => new BoardColumnDto(StageKey(s.Name), s.Name, s.IsQc))];
        foreach (var stage in stages.Values.SelectMany(s => s).Where(s => s.Status == JobCardStageStatus.InProgress))
        {
            if (!columns.Any(c => c.Key == StageKey(stage.Name)))
            {
                columns.Add(new(StageKey(stage.Name), stage.Name, stage.IsQc));
            }
        }

        columns.Add(new("packed", names[nameof(JobCardStatus.Packed)], false));

        var result = cards.Select(row =>
        {
            var j = row.Card;
            var own = stages.GetValueOrDefault(j.Id, []);
            var current = j.Status switch
            {
                JobCardStatus.Open => -1,
                JobCardStatus.Packed => own.Count,
                _ => JobCard.CurrentIndex(own),
            };
            var column = current < 0 ? "open" : current >= own.Count ? "packed" : StageKey(own[current].Name);
            var next = current + 1 < own.Count ? own[current + 1].Name : null;
            return new BoardCardDto(j.Id, j.Number, j.Title, j.SalesOrderId, row.OrderNumber, row.Customer, j.TargetDate, j.Status.ToString(), column,
                [.. own.Select(s => s.Name)], current, j.Status == JobCardStatus.QC, next, JobCard.WhyLate(j.Status, own, j.TargetDate, now)?.ToString(),
                row.OrderStatus == SalesOrderStatus.OnHold, j.Version);
        });
        return new ProductionBoardDto(columns, [.. result], me.Can(Permissions.ProductionBoard, PermissionActions.Edit), CanMoveBack(me));
    }

    public Task<JobCardDto> StartAsync(long id, JobCardMoveRequest request, CancellationToken cancellationToken) =>
        MoveAsync(id, request, checkAdvance: true, Start, cancellationToken);

    private static string Start(JobCard card, List<JobCardStage> stages, DateTime now)
    {
        card.Start(stages, now);
        return $"Production started: {stages[0].Name}.";
    }

    public Task<JobCardDto> FinishStageAsync(long id, JobCardMoveRequest request, CancellationToken cancellationToken) =>
        MoveAsync(id, request, checkAdvance: false, (card, stages, now) =>
        {
            var done = stages[JobCard.CurrentIndex(stages)].Name;
            card.FinishStage(stages, now);
            return $"{done} done → {After(card, stages)}.";
        }, cancellationToken);

    public Task<JobCardDto> PassQcAsync(long id, JobCardMoveRequest request, CancellationToken cancellationToken) =>
        MoveAsync(id, request, checkAdvance: false, (card, stages, now) =>
        {
            card.PassQc(stages, now, request.Note);
            return $"QC passed → {After(card, stages)}." + NoteText(request.Note);
        }, cancellationToken);

    public Task<JobCardDto> ReworkAsync(long id, JobCardMoveRequest request, CancellationToken cancellationToken) =>
        MoveAsync(id, request, checkAdvance: false, (card, stages, now) =>
        {
            card.SendToRework(stages, ToStage(request), now, RequiredNote(request, "Say what must be reworked."));
            return $"QC rework → back to {stages[ToStage(request)].Name}." + NoteText(request.Note);
        }, cancellationToken);

    public async Task<JobCardDto> MoveBackAsync(long id, JobCardMoveRequest request, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        if (!CanMoveBack(me))
        {
            throw new ForbiddenException("Only the Owner can move a job back.");
        }

        return await MoveAsync(id, request, checkAdvance: false, (card, stages, now) =>
        {
            card.MoveBack(stages, ToStage(request), now, RequiredNote(request, "Say why the job is moved back."));
            return $"Moved back to {stages[ToStage(request)].Name}." + NoteText(request.Note);
        }, cancellationToken).ConfigureAwait(false);
    }

    public async Task<JobCardDto> UndoMoveAsync(long id, JobCardMoveRequest request, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        return await MoveAsync(id, request, checkAdvance: false, (card, stages, now) =>
        {
            if (card.UpdatedById != me.UserId)
            {
                throw new BusinessRuleException("Only the person who moved the job can undo it.");
            }

            card.UndoMove(stages, now);
            return card.Status == JobCardStatus.Open ? "Undone: not started." : $"Undone: {stages[JobCard.CurrentIndex(stages)].Name} goes on.";
        }, cancellationToken).ConfigureAwait(false);
    }

    private async Task<JobCardDto> MoveAsync(long id, JobCardMoveRequest request, bool checkAdvance, Func<JobCard, List<JobCardStage>, DateTime, string> step, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        await using var tx = await MoneyLock.BeginAsync(db, CustomerOf(id), cancellationToken).ConfigureAwait(false);
        var card = await OnBoard(me).SingleOrDefaultAsync(j => j.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That job card was not found.");
        Concurrency.Expect(db, card, request.Version);
        if (card.Version != request.Version)
        {
            throw new ConflictException($"Job card {card.Number} has moved on since. Check where it is now.", ConflictException.Stale); // before the step, which would say "cannot be started now"
        }

        var order = await db.SalesOrders.FirstAsync(o => o.Id == card.SalesOrderId, cancellationToken).ConfigureAwait(false);
        await StepAsync(order, card, checkAdvance, step, cancellationToken).ConfigureAwait(false);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        return await MovedDtoAsync(me, card, cancellationToken).ConfigureAwait(false);
    }

    private static void EnsureCanMove(SalesOrder order)
    {
        if (order.Status == SalesOrderStatus.OnHold)
        {
            throw new BusinessRuleException($"Order {order.Number} is on hold. Resume the order first.");
        }

        if (order.Status is not (SalesOrderStatus.Confirmed or SalesOrderStatus.InProduction or SalesOrderStatus.Ready))
        {
            throw new BusinessRuleException($"Jobs of order {order.Number} can no longer move (it is {order.Status}).");
        }
    }

    /// <summary>
    /// The one place a job moves: checks the order, applies the step, writes Activity and lets the order follow its jobs. The caller
    /// holds the <see cref="MoneyLock"/>, saves and commits.
    /// </summary>
    private async Task StepAsync(SalesOrder order, JobCard card, bool checkAdvance, Func<JobCard, List<JobCardStage>, DateTime, string> step, CancellationToken cancellationToken)
    {
        EnsureCanMove(order);
        if (checkAdvance)
        {
            var received = await OrderMoney.ReceivedAsync(db, order.Id, cancellationToken).ConfigureAwait(false);
            if (received < order.AdvanceRequired)
            {
                throw new BusinessRuleException(
                    $"Production cannot start: the advance received is {Money(received)} of the {Money(order.AdvanceRequired)} required. Receive the payment on order {order.Number} first.");
            }
        }

        var stages = await db.JobCardStages.Where(s => s.JobCardId == card.Id).OrderBy(s => s.SortOrder).ThenBy(s => s.Id).ToListAsync(cancellationToken).ConfigureAwait(false);
        var text = DomainRules.Apply(() => step(card, stages, clock.UtcNow));
        activity.Add(JobCard.RecordKey, card.Id, ActivityKind.StatusChange, text);
        var why = card.Status == JobCardStatus.Open ? $"start of job card {card.Number} undone"
            : order.Status == SalesOrderStatus.Ready ? $"job card {card.Number} moved back" : $"job card {card.Number} started";
        await OrderProgress.FollowAsync(db, activity, order.Id, why, cancellationToken).ConfigureAwait(false);
    }

    /// <summary>Someone may move jobs on the board without seeing the job cards themselves: they get back only what the board shows.</summary>
    private async Task<JobCardDto> MovedDtoAsync(EffectivePermissions me, JobCard card, CancellationToken cancellationToken)
    {
        var dto = await ToDtoAsync(me, card, cancellationToken).ConfigureAwait(false);
        return me.Can(Permissions.JobCards, PermissionActions.View) && await Visible(me).AnyAsync(j => j.Id == card.Id, cancellationToken).ConfigureAwait(false)
            ? dto
            : dto with { Showroom = null, Notes = null, AssignedTo = null, CreatedBy = null, Components = [], Stages = [.. dto.Stages.Select(s => s with { Note = null })] };
    }

    /// <summary>For the lock: an order and all its job cards change one save at a time (task F.46).</summary>
    private IQueryable<long> CustomerOf(long jobCardId) =>
        db.SalesOrders.Where(o => db.JobCards.Any(j => j.Id == jobCardId && j.SalesOrderId == o.Id)).Select(o => o.CustomerId);

    private static string StageKey(string name) => "s:" + name;

    private static string After(JobCard card, List<JobCardStage> stages) =>
        card.Status == JobCardStatus.Packed ? "Packed" : stages[JobCard.CurrentIndex(stages)].Name;

    private static int ToStage(JobCardMoveRequest request) =>
        request.ToStage ?? throw new InputValidationException("toStage", "Choose the stage to go back to.");

    private static string RequiredNote(JobCardMoveRequest request, string message) =>
        string.IsNullOrWhiteSpace(request.Note) ? throw new InputValidationException("note", message) : request.Note;

    private static string NoteText(string? note) => string.IsNullOrWhiteSpace(note) ? string.Empty : $" Note: {note.Trim()}";

    private static string Money(decimal amount) => "₹" + amount.ToString("N2", System.Globalization.CultureInfo.InvariantCulture);

    /// <summary>"The Owner" = a full-access role (roles are data; the Owner role is the full-access one).</summary>
    private static bool CanMoveBack(EffectivePermissions me) => me.IsFullAccess;

    // Moves use the Production board row's scope; the explicit IsDeleted test is for the same reason as Visible.
    private IQueryable<JobCard> OnBoard(EffectivePermissions me) => db.JobCards.WithinScope(me, Permissions.ProductionBoard).Where(j => !j.IsDeleted);

    public async Task<JobCardFile> PdfAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var card = await Visible(me).AsNoTracking().SingleOrDefaultAsync(j => j.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That job card was not found.");
        var dto = await ToDtoAsync(me, card, cancellationToken).ConfigureAwait(false);
        var order = await db.SalesOrders.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().FirstAsync(o => o.Id == card.SalesOrderId, cancellationToken).ConfigureAwait(false);
        var quotation = await db.Quotations.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(q => q.Id == order.QuotationId)
            .Select(q => new { q.Number, q.VersionNumber, q.ShopDesignId }).FirstAsync(cancellationToken).ConfigureAwait(false);
        var customer = await db.Customers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(c => c.Id == order.CustomerId)
            .Select(c => new { c.BusinessName, c.City }).FirstAsync(cancellationToken).ConfigureAwait(false);
        var revision = await db.QuotationDesigns.AsNoTracking().Where(d => d.QuotationNumber == quotation.Number && d.Status == DesignStatus.Approved)
            .Select(d => d.Revision).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        var company = await db.Companies.AsNoTracking().FirstAsync(c => c.Id == card.CompanyId, cancellationToken).ConfigureAwait(false);
        var images = await db.CompanyImages.AsNoTracking().Where(i => i.Kind == CompanyImageKind.Logo).Select(i => i.Data).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        var layout = await db.PrintLayouts.AsNoTracking().FirstOrDefaultAsync(p => p.Document == PrintDocument.JobCard, cancellationToken).ConfigureAwait(false);
        var design = quotation.ShopDesignId is { } designId ? await NewestSnapshotAsync(designId, cancellationToken).ConfigureAwait(false) : null;

        var photos = await ItemPhotos.ForOrderLinesAsync(db, files, dto.Components.Select(c => c.OrderLineId), cancellationToken).ConfigureAwait(false);

        var address = string.Join(", ", new[] { company.AddressLine1, company.City }.Where(s => !string.IsNullOrWhiteSpace(s)));
        List<(string, string)> details =
        [
            ("Sales order", dto.OrderNumber),
            ("Quotation", quotation.Number + (quotation.VersionNumber > 1 ? $" v{quotation.VersionNumber}" : string.Empty)),
        ];
        if (revision is not null)
        {
            details.Add(("Design", $"Rev {revision} (approved)"));
        }

        details.Add(("Issued", Pdf.Date(IndiaTime.DateOf(card.CreatedAtUtc))));
        List<string> customerLines = [];
        if (dto.Showroom is not null)
        {
            customerLines.Add(dto.Showroom);
        }

        customerLines.Add(dto.Title);
        var print = new JobCardPrint(
            new PrintBlock(company.Name, address.Length > 0 ? [address] : []),
            images,
            card.Number,
            dto.Title,
            Pdf.Date(card.TargetDate),
            new PrintBlock(string.Join(", ", new[] { customer.BusinessName, customer.City }.Where(s => !string.IsNullOrWhiteSpace(s))), customerLines),
            details,
            design,
            dto.Components,
            photos,
            dto.Stages,
            card.Notes,
            IndiaTimeText(clock.UtcNow),
            layout?.Footer);
        var file = new JobCardFile(JobCardPdf.Render(print), card.Number.Replace('/', '-') + ".pdf");
        await copies.KeepAsync(file.Content, file.FileName, Files.DocumentCopies.JobCards).ConfigureAwait(false);
        return file;
    }

    /// <summary>The newest "Snapshot N" picture (PNG or JPEG) of the shop design revision; a missing or damaged file leaves the picture box empty.</summary>
    private async Task<byte[]?> NewestSnapshotAsync(long designId, CancellationToken cancellationToken)
    {
        var key = await db.Attachments.AsNoTracking()
            .Where(a => a.RecordType == Domain.Design.ShopDesign.RecordKey && a.RecordId == designId && a.FileName.StartsWith("Snapshot ") && (a.ContentType == AttachmentTypes.Png || a.ContentType == AttachmentTypes.Jpeg))
            .OrderByDescending(a => a.Id).Select(a => a.StorageKey).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        return key is null ? null : await Pdf.ImageAsync(files, key, cancellationToken).ConfigureAwait(false);
    }

    private static string IndiaTimeText(DateTime utc) => (utc + IndiaTime.Offset).ToString("dd-MMM-yyyy HH:mm", System.Globalization.CultureInfo.InvariantCulture);

    /// <summary>A component may point only at a goods line of its own order (task H.2).</summary>
    private async Task CheckOrderLinesAsync(long orderId, IReadOnlyList<JobCardComponentRequest> components, CancellationToken cancellationToken)
    {
        if (components.All(c => c.OrderLineId is null))
        {
            return;
        }

        var lines = await db.SalesOrderLines.Where(l => l.SalesOrderId == orderId && !l.IsCharge).Select(l => l.Id).ToListAsync(cancellationToken).ConfigureAwait(false);
        for (var i = 0; i < components.Count; i++)
        {
            if (components[i].OrderLineId is { } line && !lines.Contains(line))
            {
                throw new InputValidationException($"components[{i}].orderLineId", "This line is not on the order. Copy the order lines again.");
            }
        }
    }

    private void AddComponents(JobCard card, IReadOnlyList<JobCardComponentRequest> components) =>
        db.JobCardComponents.AddRange(components.Select((c, i) =>
            DomainRules.Apply(() => new JobCardComponent(card.Id, i, c.Name!, c.Size, c.Quantity, c.Material, c.Finish, c.Notes, c.OrderLineId))));

    private async Task<JobCard> FindAsync(EffectivePermissions me, long id, int? version, CancellationToken cancellationToken)
    {
        var card = await Visible(me).SingleOrDefaultAsync(j => j.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That job card was not found.");
        Concurrency.Expect(db, card, version);
        return card;
    }

    // The explicit IsDeleted test is needed: the list also ignores the soft-delete filter on orders and customers, and EF then drops it for the whole query.
    private IQueryable<JobCard> Visible(EffectivePermissions me) => db.JobCards.WithinScope(me, Permissions.JobCards).Where(j => !j.IsDeleted);

    private DateOnly Today() => IndiaTime.DateOf(clock.UtcNow);

    /// <summary>Status key → the name shown (Settings → Workflow renames; blank = standard name).</summary>
    private async Task<Dictionary<string, string>> StatusNamesAsync(CancellationToken cancellationToken)
    {
        var labels = await db.StatusLabels.AsNoTracking().Where(l => l.Record == StatusRecord.JobCard)
            .ToDictionaryAsync(l => l.StatusKey, l => l.DisplayName, cancellationToken).ConfigureAwait(false);
        return Statuses.Of(StatusRecord.JobCard).ToDictionary(s => s.Key, s => labels.GetValueOrDefault(s.Key, s.DefaultName));
    }

    private async Task<JobCardDto> ToDtoAsync(EffectivePermissions me, JobCard j, CancellationToken cancellationToken)
    {
        var components = await db.JobCardComponents.AsNoTracking().Where(c => c.JobCardId == j.Id).OrderBy(c => c.SortOrder).ThenBy(c => c.Id)
            .Select(c => new JobCardComponentDto(c.Name, c.Size, c.Quantity, c.Material, c.Finish, c.Notes, c.SalesOrderLineId)).ToListAsync(cancellationToken).ConfigureAwait(false);
        var stages = await db.JobCardStages.AsNoTracking().Where(s => s.JobCardId == j.Id).OrderBy(s => s.SortOrder).ThenBy(s => s.Id)
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var order = await db.SalesOrders.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(o => o.Id == j.SalesOrderId)
            .Select(o => new { o.Number, o.Status, o.CustomerId, o.ShowroomId }).FirstAsync(cancellationToken).ConfigureAwait(false);
        var customer = await db.Customers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(c => c.Id == order.CustomerId)
            .Select(c => c.BusinessName).FirstAsync(cancellationToken).ConfigureAwait(false);
        var showroom = order.ShowroomId is { } showroomId
            ? await db.CustomerShowrooms.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(s => s.Id == showroomId)
                .Select(s => s.Name).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
            : null;
        var people = await db.Users.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking()
            .Where(u => u.Id == j.AssignedToId || u.Id == j.CreatedById)
            .ToDictionaryAsync(u => u.Id, u => u.FullName, cancellationToken).ConfigureAwait(false);
        return new JobCardDto(
            j.Id,
            j.Number,
            j.Title,
            j.SalesOrderId,
            order.Number,
            order.Status.ToString(),
            order.CustomerId,
            customer,
            showroom,
            j.TargetDate,
            j.Notes,
            j.Status.ToString(),
            j.AssignedToId is { } a ? people.GetValueOrDefault(a) : null,
            components,
            [.. stages.Select(s => new JobCardStageDto(s.Name, s.PlannedDays, s.IsQc, s.Status.ToString(), s.StartedAtUtc, s.DoneAtUtc, s.Note))],
            j.CreatedAtUtc,
            j.CreatedById is { } by ? people.GetValueOrDefault(by) : null,
            j.IsEditable && me.Can(Permissions.JobCards, PermissionActions.Edit),
            j.IsEditable && me.Can(Permissions.JobCards, PermissionActions.Delete),
            j.Version,
            JobCard.WhyLate(j.Status, stages, j.TargetDate, clock.UtcNow)?.ToString(),
            order.Status == SalesOrderStatus.OnHold,
            j.Status is not (JobCardStatus.Packed or JobCardStatus.Done) && j.IsOnBoard && order.Status is SalesOrderStatus.Confirmed or SalesOrderStatus.InProduction or SalesOrderStatus.Ready
                && me.Can(Permissions.ProductionBoard, PermissionActions.Edit),
            j.Status is not (JobCardStatus.Open or JobCardStatus.Done) && j.IsOnBoard && order.Status is SalesOrderStatus.InProduction or SalesOrderStatus.Ready && CanMoveBack(me));
    }
}

/// <summary>Job cards have Attachments and an Activity timeline (task 1.1 page kit).</summary>
internal sealed class JobCardRecordType(AppDbContext db, ICurrentPermissions permissions) : IRecordType
{
    public string Key => JobCard.RecordKey;

    public string ScreenKey => Permissions.JobCards;

    public async Task<bool> IsVisibleAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        return await db.JobCards.WithinScope(me, Permissions.JobCards).AnyAsync(j => j.Id == id, cancellationToken).ConfigureAwait(false);
    }
}

/// <summary>Top-bar search: job cards by number, title, order number or customer name (only those the person may see).</summary>
internal sealed class JobCardSearchProvider(AppDbContext db, ICurrentPermissions permissions, ITextSearch search) : IGlobalSearchProvider
{
    public string Group => "Job cards";

    public int Order => 47;

    public async Task<IReadOnlyList<SearchHitDto>> SearchAsync(string term, int take, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        if (!me.Can(Permissions.JobCards, PermissionActions.View))
        {
            return [];
        }

        var orders = db.SalesOrders.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        var customers = db.Customers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        var query = db.JobCards.AsNoTracking().WithinScope(me, Permissions.JobCards);
        query = search.Apply(query, term, j => j.Number, j => j.Title,
            j => customers.Where(c => c.Id == orders.Where(o => o.Id == j.SalesOrderId).Select(o => o.CustomerId).FirstOrDefault()).Select(c => c.BusinessName).FirstOrDefault());
        var rows = await query.OrderByDescending(j => j.Id).Take(take).Select(j => new { j.Id, j.Number, j.Title }).ToListAsync(cancellationToken).ConfigureAwait(false);
        return [.. rows.Select(r => new SearchHitDto(r.Title, r.Number, $"/job-cards/{r.Id}"))];
    }
}
