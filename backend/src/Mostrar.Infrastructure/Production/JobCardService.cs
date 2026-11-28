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
    IFileStore files) : IJobCardService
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
        return new JobCardOptionsDto([.. Enum.GetValues<JobCardStatus>().Select(s => new StatusOptionDto(s.ToString(), names.GetValueOrDefault(s.ToString(), s.ToString()), s != JobCardStatus.Done, false))]);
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
        var order = await db.SalesOrders.WithinScope(me, Permissions.Orders).SingleOrDefaultAsync(o => o.Id == request.OrderId, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That order was not found.");
        if (!CanMake.Contains(order.Status))
        {
            throw new BusinessRuleException($"A job card cannot be made: the order is {order.Status}.");
        }

        var card = DomainRules.Apply(() => new JobCard(order, request.Title!, request.TargetDate, request.Notes));
        var stages = await db.ProductionStages.AsNoTracking().Where(s => s.IsActive).OrderBy(s => s.SortOrder).ThenBy(s => s.Id)
            .Select(s => new { s.Name, s.StandardDays }).ToListAsync(cancellationToken).ConfigureAwait(false);

        await using (var tx = await db.Database.BeginTransactionAsync(cancellationToken).ConfigureAwait(false))
        {
            db.JobCards.Add(card);
            card.SetNumber(await numbering.NextAsync(DocumentType.JobCard, order.BranchId, cancellationToken).ConfigureAwait(false));
            await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
            AddComponents(card, request.Components!);
            db.JobCardStages.AddRange(stages.Select((s, i) => new JobCardStage(card.Id, i, s.Name, s.StandardDays)));
            activity.Add(JobCard.RecordKey, card.Id, ActivityKind.Note, $"Made on order {order.Number}.");
            activity.Add(SalesOrder.RecordKey, order.Id, ActivityKind.Note, $"Job card {card.Number} made: {card.Title}.");
            await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
            await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        }

        return await GetAsync(card.Id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<JobCardDto> UpdateAsync(long id, SaveJobCardRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var card = await FindAsync(me, id, request.Version, cancellationToken).ConfigureAwait(false);
        var orderDate = await db.SalesOrders.Where(o => o.Id == card.SalesOrderId).Select(o => o.OrderDate).FirstAsync(cancellationToken).ConfigureAwait(false);
        DomainRules.Apply(() => card.Update(orderDate, request.Title!, request.TargetDate, request.Notes));

        // Components are saved by position: the first rows are updated, extra ones added, left-over ones removed.
        var existing = await db.JobCardComponents.Where(c => c.JobCardId == id).OrderBy(c => c.SortOrder).ThenBy(c => c.Id).ToListAsync(cancellationToken).ConfigureAwait(false);
        var wanted = request.Components!;
        for (var i = 0; i < wanted.Count; i++)
        {
            var w = wanted[i];
            if (i < existing.Count)
            {
                var component = existing[i];
                DomainRules.Apply(() => component.Update(i, w.Name!, w.Size, w.Quantity, w.Material, w.Finish, w.Notes));
            }
            else
            {
                DomainRules.Apply(() => db.JobCardComponents.Add(new JobCardComponent(id, i, w.Name!, w.Size, w.Quantity, w.Material, w.Finish, w.Notes)));
            }
        }

        db.JobCardComponents.RemoveRange(existing.Skip(wanted.Count));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task DeleteAsync(long id, int? version, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var card = await FindAsync(me, id, version, cancellationToken).ConfigureAwait(false);
        DomainRules.Apply(() => card.EnsureEditable("be deleted"));
        db.JobCardComponents.RemoveRange(await db.JobCardComponents.Where(c => c.JobCardId == id).ToListAsync(cancellationToken).ConfigureAwait(false));
        db.JobCardStages.RemoveRange(await db.JobCardStages.Where(s => s.JobCardId == id).ToListAsync(cancellationToken).ConfigureAwait(false));
        db.JobCards.Remove(card);
        activity.Add(SalesOrder.RecordKey, card.SalesOrderId, ActivityKind.Note, $"Job card {card.Number} deleted.");
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
    }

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
            dto.Stages,
            card.Notes,
            IndiaTimeText(clock.UtcNow),
            layout?.Footer);
        return new JobCardFile(JobCardPdf.Render(print), card.Number.Replace('/', '-') + ".pdf");
    }

    /// <summary>The newest "Snapshot N.png" of the shop design revision; a missing or damaged file leaves the picture box empty.</summary>
    private async Task<byte[]?> NewestSnapshotAsync(long designId, CancellationToken cancellationToken)
    {
        var key = await db.Attachments.AsNoTracking()
            .Where(a => a.RecordType == Domain.Design.ShopDesign.RecordKey && a.RecordId == designId && a.FileName.StartsWith("Snapshot ") && a.ContentType == "image/png")
            .OrderByDescending(a => a.Id).Select(a => a.StorageKey).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        if (key is null)
        {
            return null;
        }

        try
        {
            await using var stream = files.OpenRead(key);
            using var copy = new MemoryStream();
            await stream.CopyToAsync(copy, cancellationToken).ConfigureAwait(false);
            var bytes = copy.ToArray();
            Pdf.EnsureReady();
            QuestPDF.Infrastructure.Image.FromBinaryData(bytes).Dispose();
            return bytes;
        }
        catch (Exception e) when (e is IOException or QuestPDF.Drawing.Exceptions.DocumentComposeException)
        {
            return null;
        }
    }

    private static string IndiaTimeText(DateTime utc) => (utc + IndiaTime.Offset).ToString("dd-MMM-yyyy HH:mm", System.Globalization.CultureInfo.InvariantCulture);

    private void AddComponents(JobCard card, IReadOnlyList<JobCardComponentRequest> components) =>
        db.JobCardComponents.AddRange(components.Select((c, i) =>
            DomainRules.Apply(() => new JobCardComponent(card.Id, i, c.Name!, c.Size, c.Quantity, c.Material, c.Finish, c.Notes))));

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
            .Select(c => new JobCardComponentDto(c.Name, c.Size, c.Quantity, c.Material, c.Finish, c.Notes)).ToListAsync(cancellationToken).ConfigureAwait(false);
        var stages = await db.JobCardStages.AsNoTracking().Where(s => s.JobCardId == j.Id).OrderBy(s => s.SortOrder).ThenBy(s => s.Id)
            .Select(s => new JobCardStageDto(s.Name, s.PlannedDays)).ToListAsync(cancellationToken).ConfigureAwait(false);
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
            stages,
            j.CreatedAtUtc,
            j.CreatedById is { } by ? people.GetValueOrDefault(by) : null,
            j.IsEditable && me.Can(Permissions.JobCards, PermissionActions.Edit),
            j.IsEditable && me.Can(Permissions.JobCards, PermissionActions.Delete),
            j.Version);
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
