using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Authorization;
using Mostrar.Application.Crm;
using Mostrar.Application.Dispatch;
using Mostrar.Application.Errors;
using Mostrar.Application.Exporting;
using Mostrar.Application.Numbering;
using Mostrar.Application.Paging;
using Mostrar.Application.Records;
using Mostrar.Application.Search;
using Mostrar.Domain.Common;
using Mostrar.Domain.Dispatch;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Numbering;
using Mostrar.Domain.Production;
using Mostrar.Domain.Records;
using Mostrar.Domain.Sales;
using Mostrar.Domain.Workflow;
using Mostrar.Infrastructure.Documents;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Sales;
using Mostrar.Infrastructure.Settings;

namespace Mostrar.Infrastructure.Dispatch;

/// <summary>Delivery challans (task 5.1, spec §9). Rules: see <see cref="DeliveryChallan"/>.</summary>
internal sealed class ChallanService(
    AppDbContext db,
    ICurrentPermissions permissions,
    INumberingService numbering,
    IActivityRecorder activity,
    IClock clock,
    ITextSearch search,
    IExcelExporter exporter,
    Application.Files.IFileStore files,
    Files.DocumentCopies copies) : IChallanService
{
    /// <summary>Orders whose packed job cards can go on a challan.</summary>
    private static readonly SalesOrderStatus[] CanSend = [SalesOrderStatus.InProduction, SalesOrderStatus.Ready];

    private static readonly Dictionary<string, Expression<Func<DeliveryChallan, object?>>> Sortable = new(StringComparer.OrdinalIgnoreCase)
    {
        ["number"] = c => c.Id,
        ["challanDate"] = c => c.ChallanDate,
        ["status"] = c => c.Status,
    };

    public async Task<PagedResult<ChallanListItemDto>> ListAsync(PageRequest request, ChallanListFilter filter, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        return await Rows(me, request, filter).ToPagedResultAsync(request, cancellationToken).ConfigureAwait(false);
    }

    public async Task<ExportFile> ExportAsync(PageRequest request, ChallanListFilter filter, string? columns, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var rows = await Rows(me, request, filter).ToExportRowsAsync(cancellationToken).ConfigureAwait(false);
        var names = await StatusNames.OfAsync(db, StatusRecord.Challan, cancellationToken).ConfigureAwait(false);
        return exporter.Build("Delivery challans", ExportRules.Pick(ChallanExport.Columns(k => names.GetValueOrDefault(k, k)), columns), rows);
    }

    private IQueryable<ChallanListItemDto> Rows(EffectivePermissions me, PageRequest request, ChallanListFilter filter)
    {
        ArgumentNullException.ThrowIfNull(request);
        ArgumentNullException.ThrowIfNull(filter);
        // IgnoreQueryFilters on the name look-ups below switches the soft-delete filter off for the whole query, so it is repeated here.
        var query = Visible(me).AsNoTracking().Where(c => !c.IsDeleted);
        if (!string.IsNullOrWhiteSpace(filter.Status) && !string.Equals(filter.Status, "all", StringComparison.OrdinalIgnoreCase))
        {
            var wanted = Enum.TryParse<ChallanStatus>(filter.Status, ignoreCase: true, out var s) && Enum.IsDefined(s)
                ? s
                : throw new InputValidationException("status", "Choose a status.");
            query = query.Where(c => c.Status == wanted);
        }

        if (filter.OrderId is { } orderId)
        {
            query = query.Where(c => c.SalesOrderId == orderId);
        }

        var customers = db.Customers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        var orders = db.SalesOrders.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        var packages = db.DeliveryChallanPackages.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        query = search.Apply(query, request.Search, c => c.Number, c => c.VehicleNumber,
                c => customers.Where(x => x.Id == c.CustomerId).Select(x => x.BusinessName).FirstOrDefault(),
                c => orders.Where(o => o.Id == c.SalesOrderId).Select(o => o.Number).FirstOrDefault())
            .ApplySort(request.Sort, Sortable, "-number");
        return query.Select(c => new ChallanListItemDto(c.Id, c.Number, c.ChallanDate,
            customers.Where(x => x.Id == c.CustomerId).Select(x => x.BusinessName).FirstOrDefault() ?? string.Empty,
            c.SalesOrderId,
            orders.Where(o => o.Id == c.SalesOrderId).Select(o => o.Number).FirstOrDefault() ?? string.Empty,
            packages.Count(p => p.ChallanId == c.Id && !p.IsDeleted),
            c.Transporter, c.VehicleNumber, c.Status.ToString()));
    }

    public async Task<IReadOnlyList<StatusOptionDto>> StatusesAsync(CancellationToken cancellationToken)
    {
        var names = await StatusNames.OfAsync(db, StatusRecord.Challan, cancellationToken).ConfigureAwait(false);
        return [.. Enum.GetValues<ChallanStatus>().Select(s => new StatusOptionDto(s.ToString(), names[s.ToString()], s != ChallanStatus.Delivered, false))];
    }

    public async Task<DispatchOptionsDto> OptionsAsync(long orderId, long? challanId, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var order = await db.SalesOrders.WithinScope(me, Permissions.Dispatch).AsNoTracking().SingleOrDefaultAsync(o => o.Id == orderId, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That order was not found.");
        var jobs = await db.JobCards.AsNoTracking().Where(j => j.SalesOrderId == orderId).OrderBy(j => j.Id).ToListAsync(cancellationToken).ConfigureAwait(false);
        var elsewhere = await TakenAsync(orderId, challanId, cancellationToken).ConfigureAwait(false);
        var mine = challanId is { } id
            ? await db.DeliveryChallanJobs.AsNoTracking().Where(j => j.ChallanId == id).Select(j => j.JobCardId).ToListAsync(cancellationToken).ConfigureAwait(false)
            : [];
        var names = await StatusNames.OfAsync(db, StatusRecord.JobCard, cancellationToken).ConfigureAwait(false);
        var packed = jobs.Where(j => mine.Contains(j.Id) || (j.Status == JobCardStatus.Packed && !elsewhere.Contains(j.Id))).ToList();
        var parts = await ComponentsAsync([.. packed.Select(j => j.Id)], cancellationToken).ConfigureAwait(false);
        var free = packed.Select(j => new ChallanJobDto(j.Id, j.Number, j.Title, names[j.Status.ToString()], [.. parts[j.Id]])).ToList();
        var showrooms = await db.CustomerShowrooms.AsNoTracking().Where(s => s.CustomerId == order.CustomerId).OrderBy(s => s.Name)
            .Select(s => new ShowroomOptionDto(s.Id, s.Name)).ToListAsync(cancellationToken).ConfigureAwait(false);
        var customer = await db.Customers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(c => c.Id == order.CustomerId)
            .Select(c => c.BusinessName).FirstAsync(cancellationToken).ConfigureAwait(false);
        var anySent = await db.DeliveryChallans.AnyAsync(c => c.SalesOrderId == orderId && c.Status != ChallanStatus.Ready, cancellationToken).ConfigureAwait(false);
        var planned = await db.Installations.AnyAsync(i => i.SalesOrderId == orderId, cancellationToken).ConfigureAwait(false);
        var siteContact = await db.CustomerShowrooms.AsNoTracking().Where(s => s.Id == order.ShowroomId).Select(s => s.ContactName)
            .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        if (string.IsNullOrWhiteSpace(siteContact))
        {
            siteContact = await db.CustomerContacts.AsNoTracking().Where(c => c.CustomerId == order.CustomerId).OrderByDescending(c => c.IsPrimary).ThenBy(c => c.Id)
                .Select(c => c.Name).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        }

        var create = me.Can(Permissions.Dispatch, PermissionActions.Create);
        var orderNames = await StatusNames.OfAsync(db, StatusRecord.SalesOrder, cancellationToken).ConfigureAwait(false);
        return new DispatchOptionsDto(order.Id, order.Number, customer, orderNames[order.Status.ToString()], order.InstallationRequired, order.ShowroomId, showrooms, free,
            jobs.Count(j => j.Status is not (JobCardStatus.Done or JobCardStatus.Cancelled)),
            CanNewChallan: create && CanSend.Contains(order.Status) && free.Count > mine.Count,
            CanPlanInstallation: create && order.InstallationRequired && anySent && !planned
                && order.Status is not (SalesOrderStatus.Cancelled or SalesOrderStatus.OnHold),
            SiteContactName: siteContact);
    }

    public async Task<ChallanDto> GetAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var challan = await Visible(me).AsNoTracking().SingleOrDefaultAsync(c => c.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That challan was not found.");
        return await ToDtoAsync(me, challan, cancellationToken).ConfigureAwait(false);
    }

    public async Task<ChallanDto> CreateAsync(SaveChallanRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        // One save at a time for the customer (task F.46): two challans at once can never take the same job card.
        await using var tx = await MoneyLock.BeginAsync(db, db.SalesOrders.Where(o => o.Id == request.OrderId).Select(o => o.CustomerId), cancellationToken).ConfigureAwait(false);
        var order = await db.SalesOrders.WithinScope(me, Permissions.Dispatch).AsNoTracking().SingleOrDefaultAsync(o => o.Id == request.OrderId, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That order was not found.");
        CheckOrder(order);
        await CheckAsync(order, null, request, cancellationToken).ConfigureAwait(false);

        var challan = new DeliveryChallan(order);
        DomainRules.Apply(() =>
        {
            challan.Update(request.ChallanDate, request.ShowroomId);
            challan.SetTransport(request.Transporter, request.VehicleNumber, request.LrNumber, request.DriverPhone);
        });
        challan.SetNumber(await numbering.NextAsync(DocumentType.DeliveryChallan, challan.BranchId, cancellationToken).ConfigureAwait(false));
        db.DeliveryChallans.Add(challan);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        AddRows(challan.Id, request);
        activity.Add(DeliveryChallan.RecordKey, challan.Id, ActivityKind.Note, $"Made for order {order.Number}.");
        activity.Add(SalesOrder.RecordKey, order.Id, ActivityKind.Note, $"Delivery challan {challan.Number} made.");
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(challan.Id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<ChallanDto> UpdateAsync(long id, SaveChallanRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        await using var tx = await MoneyLock.BeginAsync(db, db.DeliveryChallans.Where(c => c.Id == id).Select(c => c.CustomerId), cancellationToken).ConfigureAwait(false);
        var challan = await FindAsync(me, id, request.Version, cancellationToken).ConfigureAwait(false);
        CheckPhone(request.DriverPhone);
        if (challan.Status == ChallanStatus.Ready)
        {
            var order = await db.SalesOrders.AsNoTracking().SingleAsync(o => o.Id == challan.SalesOrderId, cancellationToken).ConfigureAwait(false);
            await CheckAsync(order, id, request, cancellationToken).ConfigureAwait(false);
            DomainRules.Apply(() => challan.Update(request.ChallanDate, request.ShowroomId));
            db.DeliveryChallanJobs.RemoveRange(await db.DeliveryChallanJobs.Where(j => j.ChallanId == id).ToListAsync(cancellationToken).ConfigureAwait(false));
            db.DeliveryChallanPackages.RemoveRange(await db.DeliveryChallanPackages.Where(p => p.ChallanId == id).ToListAsync(cancellationToken).ConfigureAwait(false));
            AddRows(id, request);
        }

        // Dispatched: only the transport details change (a Delivered challan is refused by the domain).
        DomainRules.Apply(() => challan.SetTransport(request.Transporter, request.VehicleNumber, request.LrNumber, request.DriverPhone));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<ChallanDto> DispatchAsync(long id, ChallanActionRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        await using var tx = await MoneyLock.BeginAsync(db, db.DeliveryChallans.Where(c => c.Id == id).Select(c => c.CustomerId), cancellationToken).ConfigureAwait(false);
        var challan = await FindAsync(me, id, request.Version, cancellationToken).ConfigureAwait(false);
        if (challan.Status != ChallanStatus.Ready)
        {
            throw new BusinessRuleException("This challan is already dispatched.");
        }

        var order = await db.SalesOrders.AsNoTracking().SingleAsync(o => o.Id == challan.SalesOrderId, cancellationToken).ConfigureAwait(false);
        CheckOrder(order);
        var jobIds = await db.DeliveryChallanJobs.Where(j => j.ChallanId == id).Select(j => j.JobCardId).ToListAsync(cancellationToken).ConfigureAwait(false);
        var jobs = await db.JobCards.Where(j => jobIds.Contains(j.Id)).ToListAsync(cancellationToken).ConfigureAwait(false);
        if (jobs.Count == 0)
        {
            throw new BusinessRuleException("Tick at least one packed job card before dispatching.");
        }

        if (jobs.FirstOrDefault(j => j.Status != JobCardStatus.Packed) is { } moved)
        {
            throw new BusinessRuleException($"Job card {moved.Number} is no longer packed. Edit the challan first.");
        }

        var names = await StatusNames.OfAsync(db, StatusRecord.Challan, cancellationToken).ConfigureAwait(false);
        DomainRules.Apply(() => challan.Dispatch(Today()));
        foreach (var job in jobs)
        {
            job.MarkDispatched();
            activity.Add(JobCard.RecordKey, job.Id, ActivityKind.StatusChange, $"Dispatched on challan {challan.Number}.");
        }

        activity.Add(DeliveryChallan.RecordKey, id, ActivityKind.StatusChange, $"{names["Ready"]} → {names["Dispatched"]}");
        activity.Add(SalesOrder.RecordKey, order.Id, ActivityKind.Note, $"Delivery challan {challan.Number} dispatched.");
        await OrderProgress.FollowAsync(db, activity, order.Id, "all job cards dispatched", cancellationToken).ConfigureAwait(false);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<ChallanDto> DeliverAsync(long id, DeliverChallanRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var challan = await FindAsync(me, id, request.Version, cancellationToken).ConfigureAwait(false);
        if (request.DeliveredOn > Today())
        {
            throw new InputValidationException("deliveredOn", "The delivery date cannot be in the future.");
        }

        var names = await StatusNames.OfAsync(db, StatusRecord.Challan, cancellationToken).ConfigureAwait(false);
        DomainRules.Apply(() => challan.Deliver(request.DeliveredOn, request.ReceivedBy ?? string.Empty));
        activity.Add(DeliveryChallan.RecordKey, id, ActivityKind.StatusChange, $"{names["Dispatched"]} → {names["Delivered"]} (received by {challan.ReceivedBy})");
        activity.Add(SalesOrder.RecordKey, challan.SalesOrderId, ActivityKind.Note, $"Delivery challan {challan.Number} delivered, received by {challan.ReceivedBy}.");
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<DispatchMessageDto> MessageAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var challan = await Visible(me).AsNoTracking().SingleOrDefaultAsync(c => c.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That challan was not found.");
        if (challan.Status == ChallanStatus.Ready)
        {
            throw new BusinessRuleException("Dispatch the challan first.");
        }

        var customer = await db.Customers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(c => c.Id == challan.CustomerId)
            .Select(c => c.BusinessName).FirstAsync(cancellationToken).ConfigureAwait(false);
        var orderNumber = await db.SalesOrders.AsNoTracking().Where(o => o.Id == challan.SalesOrderId).Select(o => o.Number).FirstAsync(cancellationToken).ConfigureAwait(false);
        var mobile = await db.CustomerContacts.AsNoTracking().Where(c => c.CustomerId == challan.CustomerId)
            .OrderByDescending(c => c.IsPrimary).ThenBy(c => c.Id).Select(c => c.Mobile).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        var companyName = await db.Companies.AsNoTracking().Where(c => c.Id == db.CurrentCompanyId).Select(c => c.Name).FirstAsync(cancellationToken).ConfigureAwait(false);
        var template = await db.MessageTemplates.AsNoTracking().FirstOrDefaultAsync(t => t.Kind == MessageKind.Dispatch, cancellationToken).ConfigureAwait(false);
        // No public challan page exists, so {Link} carries the challan and transport details.
        var details = string.Join(", ", new[]
        {
            "challan " + challan.Number,
            challan.Transporter,
            challan.VehicleNumber is null ? null : "vehicle " + challan.VehicleNumber,
            challan.LrNumber is null ? null : "LR " + challan.LrNumber,
            challan.DriverPhone is null ? null : "driver " + challan.DriverPhone,
        }.Where(s => !string.IsNullOrWhiteSpace(s)));
        var values = new Dictionary<string, string>(StringComparer.Ordinal)
        {
            ["{CustomerName}"] = customer,
            ["{DocNo}"] = orderNumber,
            ["{Amount}"] = string.Empty,
            ["{Link}"] = details,
            ["{CompanyName}"] = companyName,
        };
        var text = values.Aggregate(template?.WhatsAppText ?? MessageTexts.Starting(MessageKind.Dispatch).WhatsApp,
            (t, v) => t.Replace(v.Key, v.Value, StringComparison.Ordinal));
        activity.Add(DeliveryChallan.RecordKey, id, ActivityKind.WhatsApp, "Dispatch message opened in WhatsApp.");
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return new DispatchMessageDto(mobile, text);
    }

    public async Task DeleteAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var challan = await Visible(me).SingleOrDefaultAsync(c => c.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That challan was not found.");
        if (challan.Status != ChallanStatus.Ready)
        {
            throw new BusinessRuleException("A dispatched challan cannot be deleted.");
        }

        db.DeliveryChallanJobs.RemoveRange(await db.DeliveryChallanJobs.Where(j => j.ChallanId == id).ToListAsync(cancellationToken).ConfigureAwait(false));
        db.DeliveryChallanPackages.RemoveRange(await db.DeliveryChallanPackages.Where(p => p.ChallanId == id).ToListAsync(cancellationToken).ConfigureAwait(false));
        db.DeliveryChallans.Remove(challan);
        activity.Add(SalesOrder.RecordKey, challan.SalesOrderId, ActivityKind.Note, $"Delivery challan {challan.Number} deleted.");
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
    }

    public async Task<ChallanFile> PdfAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var challan = await Visible(me).AsNoTracking().SingleOrDefaultAsync(c => c.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That challan was not found.");
        var dto = await ToDtoAsync(me, challan, cancellationToken).ConfigureAwait(false);
        var file = await ChallanDocuments.RenderAsync(db, files, challan, dto, clock.UtcNow, cancellationToken).ConfigureAwait(false);
        await copies.KeepAsync(file.Content, file.FileName, Files.DocumentCopies.Challans).ConfigureAwait(false);
        return file;
    }

    /// <summary>Date, delivery address, job cards (Packed, of this order, on no other challan) and the driver's phone.</summary>
    private async Task CheckAsync(SalesOrder order, long? challanId, SaveChallanRequest request, CancellationToken cancellationToken)
    {
        if (request.ChallanDate > Today())
        {
            throw new InputValidationException("challanDate", "The challan date cannot be in the future.");
        }

        if (request.ChallanDate < order.OrderDate)
        {
            throw new InputValidationException("challanDate", "The challan date cannot be before the order date.");
        }

        if (request.ShowroomId is { } showroomId
            && !await db.CustomerShowrooms.AnyAsync(s => s.Id == showroomId && s.CustomerId == order.CustomerId, cancellationToken).ConfigureAwait(false))
        {
            throw new InputValidationException("showroomId", "Choose one of the customer's showrooms.");
        }

        CheckPhone(request.DriverPhone);
        var ids = request.JobCardIds.Distinct().ToList();
        var jobs = await db.JobCards.AsNoTracking().Where(j => ids.Contains(j.Id) && j.SalesOrderId == order.Id).ToListAsync(cancellationToken).ConfigureAwait(false);
        if (jobs.Count != ids.Count)
        {
            throw new InputValidationException("jobCardIds", "Tick job cards of this order only.");
        }

        if (jobs.FirstOrDefault(j => j.Status != JobCardStatus.Packed) is { } notPacked)
        {
            throw new InputValidationException("jobCardIds", $"Job card {notPacked.Number} is not packed yet.");
        }

        var taken = await TakenAsync(order.Id, challanId, cancellationToken).ConfigureAwait(false);
        if (jobs.FirstOrDefault(j => taken.Contains(j.Id)) is { } onOther)
        {
            throw new InputValidationException("jobCardIds", $"Job card {onOther.Number} is already on another challan.");
        }
    }

    private static void CheckPhone(string? phone)
    {
        if (!string.IsNullOrWhiteSpace(phone) && User.TryNormalizeMobile(phone) is null)
        {
            throw new InputValidationException("driverPhone", "Enter a 10-digit mobile number.");
        }
    }

    private static void CheckOrder(SalesOrder order)
    {
        if (order.Status == SalesOrderStatus.OnHold)
        {
            throw new BusinessRuleException($"Order {order.Number} is on hold. Resume the order first.");
        }

        if (order.Status == SalesOrderStatus.Cancelled)
        {
            throw new BusinessRuleException($"Order {order.Number} was cancelled, so nothing can be dispatched.");
        }

        if (!CanSend.Contains(order.Status))
        {
            throw new BusinessRuleException($"Order {order.Number} has nothing packed to dispatch (it is {order.Status}).");
        }
    }

    /// <summary>Job cards of the order already on another live challan.</summary>
    private async Task<List<long>> TakenAsync(long orderId, long? exceptChallanId, CancellationToken cancellationToken) =>
        await (
                from j in db.DeliveryChallanJobs
                join c in db.DeliveryChallans on j.ChallanId equals c.Id
                where c.SalesOrderId == orderId && c.Id != exceptChallanId
                select j.JobCardId)
            .ToListAsync(cancellationToken).ConfigureAwait(false);

    private void AddRows(long challanId, SaveChallanRequest request)
    {
        db.DeliveryChallanJobs.AddRange(request.JobCardIds.Distinct().Select(j => new DeliveryChallanJob(challanId, j)));
        db.DeliveryChallanPackages.AddRange(request.Packages.Select((p, i) => new DeliveryChallanPackage(challanId, i + 1, p)));
    }

    /// <summary>The components of these job cards, in the card's order. A card cannot change after it is started, so a challan keeps saying what was sent.</summary>
    private async Task<ILookup<long, ChallanComponentDto>> ComponentsAsync(List<long> jobIds, CancellationToken cancellationToken)
    {
        var rows = await db.JobCardComponents.AsNoTracking().Where(c => jobIds.Contains(c.JobCardId)).OrderBy(c => c.SortOrder).ThenBy(c => c.Id)
            .Select(c => new
            {
                c.JobCardId,
                c.Name,
                c.Size,
                c.Finish,
                c.Quantity,
                c.SalesOrderLineId,
                UnitId = db.SalesOrderLines.Where(l => l.Id == c.SalesOrderLineId).Select(l => l.UnitId).FirstOrDefault(),
            }).ToListAsync(cancellationToken).ConfigureAwait(false);
        var unitIds = rows.Select(r => r.UnitId).OfType<long>().Distinct().ToList();
        var units = await db.MasterItems.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(m => unitIds.Contains(m.Id))
            .ToDictionaryAsync(m => m.Id, m => m.Name, cancellationToken).ConfigureAwait(false);
        return rows.ToLookup(r => r.JobCardId, r => new ChallanComponentDto(r.Name, r.Size, r.Finish, r.Quantity, r.UnitId is { } unit ? units.GetValueOrDefault(unit) : null, r.SalesOrderLineId));
    }

    private async Task<ChallanDto> ToDtoAsync(EffectivePermissions me, DeliveryChallan c, CancellationToken cancellationToken)
    {
        var jobIds = await db.DeliveryChallanJobs.AsNoTracking().Where(j => j.ChallanId == c.Id).Select(j => j.JobCardId).ToListAsync(cancellationToken).ConfigureAwait(false);
        var jobNames = await StatusNames.OfAsync(db, StatusRecord.JobCard, cancellationToken).ConfigureAwait(false);
        var cards = await db.JobCards.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(j => jobIds.Contains(j.Id)).OrderBy(j => j.Id)
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var parts = await ComponentsAsync(jobIds, cancellationToken).ConfigureAwait(false);
        var jobs = cards.Select(j => new ChallanJobDto(j.Id, j.Number, j.Title, jobNames[j.Status.ToString()], [.. parts[j.Id]])).ToList();
        var packages = await db.DeliveryChallanPackages.AsNoTracking().Where(p => p.ChallanId == c.Id).OrderBy(p => p.BoxNumber)
            .Select(p => new ChallanPackageDto(p.BoxNumber, p.Contents)).ToListAsync(cancellationToken).ConfigureAwait(false);
        var customer = await db.Customers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(x => x.Id == c.CustomerId)
            .Select(x => new { x.BusinessName, x.AddressLine1, x.AddressLine2, x.City, x.PinCode }).FirstAsync(cancellationToken).ConfigureAwait(false);
        var order = await db.SalesOrders.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(o => o.Id == c.SalesOrderId)
            .Select(o => new { o.Number, o.Status }).FirstAsync(cancellationToken).ConfigureAwait(false);
        var showroom = c.ShowroomId is { } showroomId
            ? await db.CustomerShowrooms.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(s => s.Id == showroomId)
                .Select(s => new { s.Name, s.AddressLine1, s.AddressLine2, s.City, s.PinCode }).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
            : null;
        var address = showroom is null
            ? Join(customer.AddressLine1, customer.AddressLine2, customer.City, customer.PinCode)
            : Join(showroom.AddressLine1, showroom.AddressLine2, showroom.City, showroom.PinCode);

        var edit = me.Can(Permissions.Dispatch, PermissionActions.Edit);
        var canGo = c.Status == ChallanStatus.Ready && order.Status != SalesOrderStatus.Cancelled;
        var unpacked = canGo ? cards.FirstOrDefault(j => j.Status != JobCardStatus.Packed)?.Number : null; // DispatchAsync refuses it
        return new ChallanDto(c.Id, c.Number, c.ChallanDate, c.SalesOrderId, order.Number, c.CustomerId, customer.BusinessName, c.ShowroomId,
            showroom?.Name ?? customer.BusinessName, address.Length == 0 ? null : address, jobs, packages,
            c.Transporter, c.VehicleNumber, c.LrNumber, c.DriverPhone, c.Status.ToString(), c.DispatchedOn, c.DeliveredOn, c.ReceivedBy,
            CanEdit: edit && c.Status == ChallanStatus.Ready,
            CanEditTransport: edit && c.Status != ChallanStatus.Delivered,
            CanDispatch: edit && canGo && unpacked is null,
            UnpackedJob: unpacked,
            CanDeliver: edit && c.Status == ChallanStatus.Dispatched,
            CanDelete: me.Can(Permissions.Dispatch, PermissionActions.Delete) && c.Status == ChallanStatus.Ready,
            CanPrint: me.Can(Permissions.Dispatch, PermissionActions.Print),
            c.Version);
    }

    private static string Join(params string?[] parts) => string.Join(", ", parts.Where(p => !string.IsNullOrWhiteSpace(p)));

    private async Task<DeliveryChallan> FindAsync(EffectivePermissions me, long id, int? version, CancellationToken cancellationToken)
    {
        var challan = await Visible(me).SingleOrDefaultAsync(c => c.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That challan was not found.");
        Concurrency.Expect(db, challan, version);
        return challan;
    }

    private IQueryable<DeliveryChallan> Visible(EffectivePermissions me) => db.DeliveryChallans.WithinScope(me, Permissions.Dispatch);

    private DateOnly Today() => IndiaTime.DateOf(clock.UtcNow);
}

/// <summary>Challans have Activity (and could hold attachments).</summary>
internal sealed class ChallanRecordType(AppDbContext db, ICurrentPermissions permissions) : IRecordType
{
    public string Key => DeliveryChallan.RecordKey;

    public string ScreenKey => Permissions.Dispatch;

    public async Task<bool> IsVisibleAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        return await db.DeliveryChallans.WithinScope(me, Permissions.Dispatch).AnyAsync(c => c.Id == id, cancellationToken).ConfigureAwait(false);
    }
}
