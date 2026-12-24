using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Authorization;
using Mostrar.Application.Crm;
using Mostrar.Application.Dispatch;
using Mostrar.Application.Errors;
using Mostrar.Application.Exporting;
using Mostrar.Application.Paging;
using Mostrar.Application.Records;
using Mostrar.Application.Search;
using Mostrar.Domain.Common;
using Mostrar.Domain.Dispatch;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Records;
using Mostrar.Domain.Sales;
using Mostrar.Domain.Workflow;
using Mostrar.Infrastructure.Identity;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Sales;
using Mostrar.Infrastructure.Settings;

namespace Mostrar.Infrastructure.Dispatch;

/// <summary>Installation visits (task 5.1, spec §9). Rules: see <see cref="Installation"/>.</summary>
internal sealed class InstallationService(
    AppDbContext db,
    ICurrentPermissions permissions,
    IActivityRecorder activity,
    IClock clock,
    ITextSearch search,
    IExcelExporter exporter) : IInstallationService
{
    private static readonly Dictionary<string, Expression<Func<Installation, object?>>> Sortable = new(StringComparer.OrdinalIgnoreCase)
    {
        ["plannedDate"] = i => i.PlannedDate,
        ["doneOn"] = i => i.DoneOn,
        ["status"] = i => i.Status,
    };

    public async Task<PagedResult<InstallationListItemDto>> ListAsync(PageRequest request, InstallationListFilter filter, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        return await Rows(me, request, filter).ToPagedResultAsync(request, cancellationToken).ConfigureAwait(false);
    }

    public async Task<ExportFile> ExportAsync(PageRequest request, InstallationListFilter filter, string? columns, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var rows = await Rows(me, request, filter).ToExportRowsAsync(cancellationToken).ConfigureAwait(false);
        var names = await StatusNames.OfAsync(db, StatusRecord.Installation, cancellationToken).ConfigureAwait(false);
        return exporter.Build("Installations", ExportRules.Pick(InstallationExport.Columns(k => names.GetValueOrDefault(k, k)), columns), rows);
    }

    private IQueryable<InstallationListItemDto> Rows(EffectivePermissions me, PageRequest request, InstallationListFilter filter)
    {
        ArgumentNullException.ThrowIfNull(request);
        ArgumentNullException.ThrowIfNull(filter);
        var query = Visible(me).AsNoTracking().Where(i => !i.IsDeleted);
        if (!string.IsNullOrWhiteSpace(filter.Status) && !string.Equals(filter.Status, "all", StringComparison.OrdinalIgnoreCase))
        {
            var wanted = Enum.TryParse<InstallationStatus>(filter.Status, ignoreCase: true, out var s) && Enum.IsDefined(s)
                ? s
                : throw new InputValidationException("status", "Choose a status.");
            query = query.Where(i => i.Status == wanted);
        }

        if (filter.OrderId is { } orderId)
        {
            query = query.Where(i => i.SalesOrderId == orderId);
        }

        var customers = db.Customers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        var orders = db.SalesOrders.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        var showrooms = db.CustomerShowrooms.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        query = search.Apply(query, request.Search, i => i.DoneBy,
                i => customers.Where(c => c.Id == i.CustomerId).Select(c => c.BusinessName).FirstOrDefault(),
                i => orders.Where(o => o.Id == i.SalesOrderId).Select(o => o.Number).FirstOrDefault())
            .ApplySort(request.Sort, Sortable, "plannedDate");
        return query.Select(i => new InstallationListItemDto(i.Id, i.SalesOrderId,
            orders.Where(o => o.Id == i.SalesOrderId).Select(o => o.Number).FirstOrDefault() ?? string.Empty,
            customers.Where(c => c.Id == i.CustomerId).Select(c => c.BusinessName).FirstOrDefault() ?? string.Empty,
            showrooms.Where(s => s.Id == i.ShowroomId).Select(s => s.Name + ", " + s.City).FirstOrDefault(),
            i.PlannedDate, i.DoneOn, i.DoneBy, i.Status.ToString()));
    }

    public async Task<IReadOnlyList<StatusOptionDto>> StatusesAsync(CancellationToken cancellationToken)
    {
        var names = await StatusNames.OfAsync(db, StatusRecord.Installation, cancellationToken).ConfigureAwait(false);
        return [.. Enum.GetValues<InstallationStatus>().Select(s => new StatusOptionDto(s.ToString(), names[s.ToString()], s == InstallationStatus.Planned, false))];
    }

    public async Task<InstallationDto> GetAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var installation = await Visible(me).AsNoTracking().SingleOrDefaultAsync(i => i.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That installation was not found.");
        return await ToDtoAsync(me, installation, cancellationToken).ConfigureAwait(false);
    }

    public async Task<InstallationDto> CreateAsync(SaveInstallationRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        await using var tx = await MoneyLock.BeginAsync(db, db.SalesOrders.Where(o => o.Id == request.OrderId).Select(o => o.CustomerId), cancellationToken).ConfigureAwait(false);
        var order = await db.SalesOrders.WithinScope(me, Permissions.Dispatch).AsNoTracking().SingleOrDefaultAsync(o => o.Id == request.OrderId, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That order was not found.");
        if (!order.InstallationRequired)
        {
            throw new BusinessRuleException($"Order {order.Number} does not need installation. Tick Installation required on the order first.");
        }

        if (order.Status is SalesOrderStatus.Cancelled or SalesOrderStatus.OnHold)
        {
            throw new BusinessRuleException($"Order {order.Number} is cancelled or on hold.");
        }

        if (!await db.DeliveryChallans.AnyAsync(c => c.SalesOrderId == order.Id && c.Status != ChallanStatus.Ready, cancellationToken).ConfigureAwait(false))
        {
            throw new BusinessRuleException("Dispatch a delivery challan of this order first.");
        }

        if (await db.Installations.AnyAsync(i => i.SalesOrderId == order.Id, cancellationToken).ConfigureAwait(false))
        {
            throw new ConflictException("This order already has an installation.");
        }

        CheckPlanned(order, request.PlannedDate);
        var installation = new Installation(order);
        DomainRules.Apply(() => installation.Update(request.PlannedDate, request.DoneBy, request.Notes));
        db.Installations.Add(installation);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        activity.Add(SalesOrder.RecordKey, order.Id, ActivityKind.Note, $"Installation planned for {Date(request.PlannedDate)}.");
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(installation.Id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<InstallationDto> UpdateAsync(long id, SaveInstallationRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var installation = await FindAsync(me, id, request.Version, cancellationToken).ConfigureAwait(false);
        var order = await db.SalesOrders.AsNoTracking().SingleAsync(o => o.Id == installation.SalesOrderId, cancellationToken).ConfigureAwait(false);
        CheckPlanned(order, request.PlannedDate);
        DomainRules.Apply(() => installation.Update(request.PlannedDate, request.DoneBy, request.Notes));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<InstallationDto> MarkDoneAsync(long id, InstallationDoneRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        await using var tx = await MoneyLock.BeginAsync(db, db.Installations.Where(i => i.Id == id).Select(i => i.CustomerId), cancellationToken).ConfigureAwait(false);
        var installation = await FindAsync(me, id, request.Version, cancellationToken).ConfigureAwait(false);
        var order = await db.SalesOrders.AsNoTracking().SingleAsync(o => o.Id == installation.SalesOrderId, cancellationToken).ConfigureAwait(false);
        if (request.DoneOn > Today())
        {
            throw new InputValidationException("doneOn", "The date cannot be in the future.");
        }

        if (request.DoneOn < order.OrderDate)
        {
            throw new InputValidationException("doneOn", "The date cannot be before the order date.");
        }

        if (!await db.Attachments.AnyAsync(a => a.RecordType == Installation.RecordKey && a.RecordId == id, cancellationToken).ConfigureAwait(false))
        {
            throw new BusinessRuleException("Add at least one photo (before, after or the signed sheet) first.");
        }

        var names = await StatusNames.OfAsync(db, StatusRecord.Installation, cancellationToken).ConfigureAwait(false);
        DomainRules.Apply(() => installation.MarkDone(request.DoneOn, request.DoneBy ?? string.Empty, request.SignOffName ?? string.Empty, request.Notes));
        activity.Add(Installation.RecordKey, id, ActivityKind.StatusChange, $"{names["Planned"]} → {names["Done"]} (signed off by {installation.SignOffName})");
        activity.Add(SalesOrder.RecordKey, order.Id, ActivityKind.Note, $"Installation done on {Date(request.DoneOn)}, signed off by {installation.SignOffName}.");
        await OrderProgress.FollowAsync(db, activity, order.Id, "installation done", cancellationToken).ConfigureAwait(false);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task DeleteAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var installation = await Visible(me).SingleOrDefaultAsync(i => i.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That installation was not found.");
        if (installation.Status != InstallationStatus.Planned)
        {
            throw new BusinessRuleException("A done installation cannot be deleted.");
        }

        db.Installations.Remove(installation);
        activity.Add(SalesOrder.RecordKey, installation.SalesOrderId, ActivityKind.Note, "Planned installation deleted.");
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
    }

    private static void CheckPlanned(SalesOrder order, DateOnly plannedDate)
    {
        if (plannedDate < order.OrderDate)
        {
            throw new InputValidationException("plannedDate", "The planned date cannot be before the order date.");
        }
    }

    private async Task<InstallationDto> ToDtoAsync(EffectivePermissions me, Installation i, CancellationToken cancellationToken)
    {
        var customer = await db.Customers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(c => c.Id == i.CustomerId)
            .Select(c => new { c.BusinessName, c.AddressLine1, c.AddressLine2, c.City, c.PinCode }).FirstAsync(cancellationToken).ConfigureAwait(false);
        var orderNumber = await db.SalesOrders.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(o => o.Id == i.SalesOrderId)
            .Select(o => o.Number).FirstAsync(cancellationToken).ConfigureAwait(false);
        var showroom = i.ShowroomId is { } showroomId
            ? await db.CustomerShowrooms.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(s => s.Id == showroomId)
                .Select(s => new { s.Name, s.AddressLine1, s.AddressLine2, s.City, s.PinCode, s.ContactName, s.ContactMobile }).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
            : null;
        var contact = await db.CustomerContacts.AsNoTracking().Where(c => c.CustomerId == i.CustomerId).OrderByDescending(c => c.IsPrimary).ThenBy(c => c.Id)
            .Select(c => new { c.Name, c.Mobile }).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        var address = showroom is null
            ? Join(", ", customer.AddressLine1, customer.AddressLine2, customer.City, customer.PinCode)
            : Join(", ", showroom.AddressLine1, showroom.AddressLine2, showroom.City, showroom.PinCode);
        var person = showroom?.ContactMobile is not null
            ? Join(" · ", showroom.ContactName, showroom.ContactMobile)
            : contact is null ? null : Join(" · ", contact.Name, contact.Mobile);

        var planned = i.Status == InstallationStatus.Planned;
        var edit = me.Can(Permissions.Dispatch, PermissionActions.Edit) && planned;
        var doers = !planned || edit ? null
            : await StepDoers.NamesAsync(db, me, new Dictionary<string, (string, PermissionActions)> { ["fitted"] = (Permissions.Dispatch, PermissionActions.Edit) }, cancellationToken).ConfigureAwait(false);
        return new InstallationDto(i.Id, i.SalesOrderId, orderNumber, i.CustomerId, customer.BusinessName, showroom?.Name,
            address.Length == 0 ? null : address, person, i.PlannedDate, i.DoneOn, i.DoneBy, i.Notes, i.SignOffName, i.Status.ToString(),
            CanEdit: edit,
            CanMarkDone: edit,
            CanDelete: me.Can(Permissions.Dispatch, PermissionActions.Delete) && planned,
            WaitingFor: doers?.GetValueOrDefault("fitted"),
            i.Version);
    }

    private static string Join(string separator, params string?[] parts) => string.Join(separator, parts.Where(p => !string.IsNullOrWhiteSpace(p)));

    private static string Date(DateOnly date) => date.ToString("dd-MMM-yyyy", System.Globalization.CultureInfo.InvariantCulture);

    private async Task<Installation> FindAsync(EffectivePermissions me, long id, int? version, CancellationToken cancellationToken)
    {
        var installation = await Visible(me).SingleOrDefaultAsync(i => i.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That installation was not found.");
        Concurrency.Expect(db, installation, version);
        return installation;
    }

    private IQueryable<Installation> Visible(EffectivePermissions me) => db.Installations.WithinScope(me, Permissions.Dispatch);

    private DateOnly Today() => IndiaTime.DateOf(clock.UtcNow);
}

/// <summary>Installations have Activity and Attachments (the photos).</summary>
internal sealed class InstallationRecordType(AppDbContext db, ICurrentPermissions permissions) : IRecordType
{
    public string Key => Installation.RecordKey;

    public string ScreenKey => Permissions.Dispatch;

    public async Task<bool> IsVisibleAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        return await db.Installations.WithinScope(me, Permissions.Dispatch).AnyAsync(i => i.Id == id, cancellationToken).ConfigureAwait(false);
    }
}
