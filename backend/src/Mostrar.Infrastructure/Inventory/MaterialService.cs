using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Authorization;
using Mostrar.Application.Catalogue;
using Mostrar.Application.Errors;
using Mostrar.Application.Exporting;
using Mostrar.Application.Inventory;
using Mostrar.Application.Paging;
using Mostrar.Application.Records;
using Mostrar.Application.Search;
using Mostrar.Application.Settings;
using Mostrar.Domain.Common;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Inventory;
using Mostrar.Domain.Masters;
using Mostrar.Domain.Purchase;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;

namespace Mostrar.Infrastructure.Inventory;

/// <summary>Materials and their stock ledger (task 3.1, spec §8). Rules: see <see cref="Material"/> and MaterialContracts.</summary>
internal sealed class MaterialService(
    AppDbContext db,
    ICurrentPermissions permissions,
    IClock clock,
    ITextSearch search,
    IExcelExporter exporter) : IMaterialService
{
    private static readonly Dictionary<string, Expression<Func<Material, object?>>> Sortable = new(StringComparer.OrdinalIgnoreCase)
    {
        ["code"] = m => m.Code,
        ["name"] = m => m.Name,
        ["stockOnHand"] = m => m.StockOnHand,
        ["newest"] = m => m.Id,
    };

    public async Task<PagedResult<MaterialListItemDto>> ListAsync(PageRequest request, MaterialListFilter filter, CancellationToken cancellationToken) =>
        await Rows(request, filter).ToPagedResultAsync(request, cancellationToken).ConfigureAwait(false);

    public async Task<ExportFile> ExportAsync(PageRequest request, MaterialListFilter filter, string? columns, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var all = me.CanSeeCost ? [.. MaterialExport.Columns, .. MaterialExport.CostColumns] : MaterialExport.Columns;
        var picked = ExportRules.Pick(all, columns);
        var rows = await Rows(request, filter).ToExportRowsAsync(cancellationToken).ConfigureAwait(false);
        return exporter.Build("Materials", picked, rows);
    }

    private IQueryable<MaterialListItemDto> Rows(PageRequest request, MaterialListFilter filter)
    {
        ArgumentNullException.ThrowIfNull(request);
        ArgumentNullException.ThrowIfNull(filter);
        var query = db.Materials.AsNoTracking();
        if (!filter.ShowInactive)
        {
            query = query.Where(m => m.IsActive);
        }

        if (filter.CategoryId is { } categoryId)
        {
            query = query.Where(m => m.CategoryId == categoryId);
        }

        if (filter.LowStock)
        {
            query = query.Where(m => m.MinimumStock != null && m.StockOnHand <= m.MinimumStock);
        }

        var items = db.MasterItems.AsNoTracking();
        query = search.Apply(query, request.Search, m => m.Code, m => m.Name,
                m => items.Where(i => i.Id == m.CategoryId).Select(i => i.Name).FirstOrDefault())
            .ApplySort(request.Sort, Sortable, "name");

        return query.Select(m => new MaterialListItemDto(
            m.Id,
            m.Code,
            m.Name,
            items.Where(i => i.Id == m.CategoryId).Select(i => i.Name).FirstOrDefault()!,
            items.Where(i => i.Id == m.UnitId).Select(i => i.Name).FirstOrDefault()!,
            m.StockOnHand,
            m.MinimumStock,
            m.ReorderQuantity,
            m.AverageCost,
            m.StockOnHand * m.AverageCost,
            m.MinimumStock != null && m.StockOnHand <= m.MinimumStock,
            m.IsActive));
    }

    public async Task<MaterialOptionsDto> OptionsAsync(CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var items = await db.MasterItems.AsNoTracking().Where(m => m.List == MasterList.MaterialCategory || m.List == MasterList.Unit)
            .OrderBy(m => m.SortOrder).ThenBy(m => m.Name)
            .Select(m => new { m.Id, m.List, m.Name, m.IsActive })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        IReadOnlyList<ListOptionDto> Of(MasterList list) => [.. items.Where(m => m.List == list).Select(m => new ListOptionDto(m.Id, m.Name, m.IsActive))];
        var hsn = await db.HsnCodes.AsNoTracking().OrderBy(h => h.Code)
            .Select(h => new HsnOptionDto(h.Id, h.Code, h.Description, h.DefaultTaxRateId, h.IsActive))
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var rates = await db.TaxRates.AsNoTracking().OrderBy(r => r.SortOrder).ThenBy(r => r.RatePercent)
            .Select(r => new TaxOptionDto(r.Id, r.Name, r.IsActive))
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        return new MaterialOptionsDto(Of(MasterList.MaterialCategory), Of(MasterList.Unit), hsn, rates, me.CanSeeCost);
    }

    public async Task<MaterialDto> GetAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var m = await db.Materials.AsNoTracking().SingleOrDefaultAsync(x => x.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That material was not found.");
        var lines = await db.StockMovements.AsNoTracking().Where(s => s.MaterialId == id)
            .OrderBy(s => s.Id).Take(2).ToListAsync(cancellationToken).ConfigureAwait(false);
        var opening = lines.FirstOrDefault(s => s.Type == StockMovementType.Opening);
        long[] ids = [m.CategoryId, m.UnitId];
        var names = await db.MasterItems.AsNoTracking().Where(i => ids.Contains(i.Id)).ToDictionaryAsync(i => i.Id, i => i.Name, cancellationToken).ConfigureAwait(false);
        var hsn = await db.HsnCodes.AsNoTracking().Where(h => h.Id == m.HsnCodeId).Select(h => h.Code).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        var gst = await db.TaxRates.AsNoTracking().Where(t => t.Id == m.TaxRateId).Select(t => t.Name).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        // Already ordered and still to come (task G.6): the furthest one, then the newest. Its number only for someone who may open it.
        var coming = db.PurchaseOrders.AsNoTracking().Where(p =>
            p.Status != PurchaseOrderStatus.Received && p.Status != PurchaseOrderStatus.Closed && p.Status != PurchaseOrderStatus.Cancelled
            && db.PurchaseOrderLines.Any(l => l.PurchaseOrderId == p.Id && l.MaterialId == id
                && l.Quantity > db.GoodsReceiptLines
                    .Where(r => r.PurchaseOrderLineId == l.Id && db.GoodsReceipts.Any(g => g.Id == r.GoodsReceiptId && g.Status == GoodsReceiptStatus.Posted))
                    .Sum(r => r.AcceptedQuantity)));
        var orders = coming
            .OrderBy(p => p.Status == PurchaseOrderStatus.Sent || p.Status == PurchaseOrderStatus.PartReceived ? 0 : p.Status == PurchaseOrderStatus.Approved ? 1 : 2)
            .ThenByDescending(p => p.Id);
        var first = await orders.Select(p => new { p.Id, p.Number, p.Status }).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        var order = first is not null && me.Can(Permissions.PurchaseOrders, PermissionActions.View)
            && await db.PurchaseOrders.WithinScope(me, Permissions.PurchaseOrders).AnyAsync(p => p.Id == first.Id, cancellationToken).ConfigureAwait(false) ? first : null;
        return new MaterialDto(
            m.Id, m.Code, m.Name, m.CategoryId, names.GetValueOrDefault(m.CategoryId, string.Empty), m.UnitId, names.GetValueOrDefault(m.UnitId, string.Empty),
            m.MinimumStock, m.ReorderQuantity, m.HsnCodeId, hsn, m.TaxRateId, gst, m.LastPurchaseRate, m.AverageCost,
            decimal.Round(m.StockOnHand * m.AverageCost, 2, MidpointRounding.AwayFromZero), m.StockOnHand, m.IsLow, m.IsActive,
            opening?.Date, opening?.QuantityIn, opening?.Rate,
            CanChangeOpening: lines.All(s => s.Type == StockMovementType.Opening),
            CanEdit: me.Can(Permissions.Materials, PermissionActions.Edit),
            OpenOrderStatus: first?.Status.ToString(),
            OpenOrderId: order?.Id,
            OpenOrderNumber: order?.Number,
            m.Version);
    }

    public async Task<MaterialDto> CreateAsync(SaveMaterialRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var code = DomainRules.Apply(() => Material.NormalizeCode(request.Code));
        await CheckCodeAsync(code, null, cancellationToken).ConfigureAwait(false);
        await CheckReferencesAsync(request, null, cancellationToken).ConfigureAwait(false);
        CheckOpeningDate(request);

        var material = DomainRules.Apply(() => new Material(code, request.Name, request.CategoryId, request.UnitId, request.MinimumStock,
            request.ReorderQuantity, request.HsnCodeId, request.TaxRateId));
        if (!request.IsActive)
        {
            Update(material, request);
        }

        await using var tx = await db.Database.BeginTransactionAsync(cancellationToken).ConfigureAwait(false);
        db.Materials.Add(material);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        if (me.CanSeeCost && request.OpeningQuantity is { } qty)
        {
            db.StockMovements.Add(DomainRules.Apply(() => material.StockIn(StockMovementType.Opening, request.OpeningDate!.Value, qty, request.OpeningRate!.Value, null, null)));
            await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        }

        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(material.Id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<MaterialDto> UpdateAsync(long id, SaveMaterialRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var material = await db.Materials.SingleOrDefaultAsync(m => m.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That material was not found.");
        Concurrency.Expect(db, material, request.Version);

        var code = DomainRules.Apply(() => Material.NormalizeCode(request.Code));
        await CheckCodeAsync(code, id, cancellationToken).ConfigureAwait(false);
        await CheckReferencesAsync(request, material, cancellationToken).ConfigureAwait(false);
        var lines = await db.StockMovements.Where(s => s.MaterialId == id).ToListAsync(cancellationToken).ConfigureAwait(false);
        if (request.UnitId != material.UnitId && lines.Count > 0)
        {
            throw new InputValidationException("unitId", "The unit cannot change once stock is recorded.");
        }

        material.SetCode(code);
        Update(material, request);

        // The opening line follows the form only while it is the whole ledger, and only for people who see cost.
        if (me.CanSeeCost && lines.All(s => s.Type == StockMovementType.Opening))
        {
            CheckOpeningDate(request);
            var opening = lines.SingleOrDefault();
            if (request.OpeningQuantity is not { } qty)
            {
                if (opening is not null)
                {
                    db.StockMovements.Remove(opening);
                }

                material.ResetToOpening(null);
            }
            else if (opening is null)
            {
                db.StockMovements.Add(DomainRules.Apply(() => material.StockIn(StockMovementType.Opening, request.OpeningDate!.Value, qty, request.OpeningRate!.Value, null, null)));
            }
            else
            {
                DomainRules.Apply(() => opening.ChangeOpening(request.OpeningDate!.Value, qty, request.OpeningRate!.Value));
                material.ResetToOpening(opening);
            }
        }

        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<PagedResult<StockLedgerLineDto>> LedgerAsync(long id, PageRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var page = request.Normalized();
        if (!await db.Materials.AnyAsync(m => m.Id == id, cancellationToken).ConfigureAwait(false))
        {
            throw new NotFoundException("That material was not found.");
        }

        // shortcut: the whole ledger is read to work out the running balance; fine for thousands of lines per material. Upgrade to a window query if it grows.
        var lines = await db.StockMovements.AsNoTracking().Where(s => s.MaterialId == id)
            .OrderBy(s => s.Date).ThenBy(s => s.Id).ToListAsync(cancellationToken).ConfigureAwait(false);
        var balance = 0m;
        var rows = new List<StockLedgerLineDto>(lines.Count);
        foreach (var s in lines)
        {
            balance += s.QuantityIn - s.QuantityOut;
            rows.Add(new StockLedgerLineDto(s.Id, s.Date, s.Type, s.Reference, s.Note, s.QuantityIn, s.QuantityOut, balance, s.Rate));
        }

        rows.Reverse();
        return new PagedResult<StockLedgerLineDto>([.. rows.Skip((page.Page - 1) * page.PageSize).Take(page.PageSize)], rows.Count, page.Page, page.PageSize);
    }

    private static void Update(Material material, SaveMaterialRequest r) =>
        DomainRules.Apply(() => material.Update(r.Name, r.CategoryId, r.UnitId, r.MinimumStock, r.ReorderQuantity, r.HsnCodeId, r.TaxRateId, r.IsActive));

    private void CheckOpeningDate(SaveMaterialRequest r)
    {
        if (r.OpeningQuantity is not null && r.OpeningDate > IndiaTime.DateOf(clock.UtcNow))
        {
            throw new InputValidationException("openingDate", "The date cannot be in the future.");
        }
    }

    private async Task CheckCodeAsync(string code, long? exceptId, CancellationToken cancellationToken)
    {
        if (await db.Materials.AnyAsync(m => m.Code == code && m.Id != exceptId, cancellationToken).ConfigureAwait(false))
        {
            throw new InputValidationException("code", $"Another material already uses the code {code}.");
        }
    }

    /// <summary>Category, unit, HSN and GST rate must exist and be on (a material may keep one switched off later).</summary>
    private async Task CheckReferencesAsync(SaveMaterialRequest r, Material? current, CancellationToken cancellationToken)
    {
        await CheckItemAsync(r.CategoryId, MasterList.MaterialCategory, current?.CategoryId, "categoryId", "Choose the category.", cancellationToken).ConfigureAwait(false);
        await CheckItemAsync(r.UnitId, MasterList.Unit, current?.UnitId, "unitId", "Choose the unit.", cancellationToken).ConfigureAwait(false);
        var currentHsn = current?.HsnCodeId;
        var currentRate = current?.TaxRateId;
        if (r.HsnCodeId is { } hsnId
            && !await db.HsnCodes.AnyAsync(h => h.Id == hsnId && (h.IsActive || h.Id == currentHsn), cancellationToken).ConfigureAwait(false))
        {
            throw new InputValidationException("hsnCodeId", "Choose the HSN code.");
        }

        if (r.TaxRateId is { } rateId
            && !await db.TaxRates.AnyAsync(t => t.Id == rateId && (t.IsActive || t.Id == currentRate), cancellationToken).ConfigureAwait(false))
        {
            throw new InputValidationException("taxRateId", "Choose the GST rate.");
        }
    }

    private async Task CheckItemAsync(long id, MasterList list, long? currentId, string field, string message, CancellationToken cancellationToken)
    {
        if (!await db.MasterItems.AnyAsync(m => m.Id == id && m.List == list && (m.IsActive || m.Id == currentId), cancellationToken).ConfigureAwait(false))
        {
            throw new InputValidationException(field, message);
        }
    }
}

/// <summary>Materials have Activity and Attachments (task 1.1 page kit).</summary>
internal sealed class MaterialRecordType(AppDbContext db) : IRecordType
{
    public string Key => Material.RecordKey;

    public string ScreenKey => Permissions.Materials;

    public async Task<bool> IsVisibleAsync(long id, CancellationToken cancellationToken) =>
        await db.Materials.AnyAsync(m => m.Id == id, cancellationToken).ConfigureAwait(false);
}

/// <summary>Top-bar search: materials by code or name.</summary>
internal sealed class MaterialSearchProvider(AppDbContext db, ICurrentPermissions permissions, ITextSearch search) : IGlobalSearchProvider
{
    public string Group => "Materials";

    public int Order => 80;

    public async Task<IReadOnlyList<SearchHitDto>> SearchAsync(string term, int take, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        if (!me.Can(Permissions.Materials, PermissionActions.View))
        {
            return [];
        }

        var rows = await search.Apply(db.Materials.AsNoTracking().Where(m => m.IsActive), term, m => m.Code, m => m.Name)
            .OrderBy(m => m.Name).Take(take).Select(m => new { m.Id, m.Code, m.Name })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        return [.. rows.Select(r => new SearchHitDto(r.Name, r.Code, $"/materials/{r.Id}"))];
    }
}

/// <summary>A category or unit, HSN code or GST rate chosen on a material (even a switched-off one) cannot be deleted.</summary>
internal sealed class MaterialsUseListItems(AppDbContext db) : IUsageCheck<MasterItem>, IUsageCheck<TaxRate>, IUsageCheck<HsnCode>
{
    private IQueryable<Material> All => db.Materials.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking();

    public async Task<IReadOnlySet<long>> FindUsedAsync(IReadOnlyCollection<long> ids, CancellationToken cancellationToken)
    {
        var rows = await All.Where(m => ids.Contains(m.CategoryId) || ids.Contains(m.UnitId))
            .Select(m => new { m.CategoryId, m.UnitId }).ToListAsync(cancellationToken).ConfigureAwait(false);
        var used = rows.SelectMany(r => new[] { r.CategoryId, r.UnitId }).ToHashSet();
        used.IntersectWith(ids);
        return used;
    }

    async Task<IReadOnlySet<long>> IUsageCheck<TaxRate>.FindUsedAsync(IReadOnlyCollection<long> ids, CancellationToken cancellationToken) =>
        (await All.Where(m => m.TaxRateId != null && ids.Contains(m.TaxRateId.Value)).Select(m => m.TaxRateId!.Value).Distinct()
            .ToListAsync(cancellationToken).ConfigureAwait(false)).ToHashSet();

    async Task<IReadOnlySet<long>> IUsageCheck<HsnCode>.FindUsedAsync(IReadOnlyCollection<long> ids, CancellationToken cancellationToken) =>
        (await All.Where(m => m.HsnCodeId != null && ids.Contains(m.HsnCodeId.Value)).Select(m => m.HsnCodeId!.Value).Distinct()
            .ToListAsync(cancellationToken).ConfigureAwait(false)).ToHashSet();
}
