using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Authorization;
using Mostrar.Application.Errors;
using Mostrar.Application.Exporting;
using Mostrar.Application.Numbering;
using Mostrar.Application.Paging;
using Mostrar.Application.Purchase;
using Mostrar.Application.Records;
using Mostrar.Application.Search;
using Mostrar.Application.Settings;
using Mostrar.Domain.Common;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Inventory;
using Mostrar.Domain.Numbering;
using Mostrar.Domain.Purchase;
using Mostrar.Domain.Records;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;

namespace Mostrar.Infrastructure.Purchase;

/// <summary>Goods receipts (task 3.3, spec §8). Rules: see <see cref="GoodsReceipt"/> and GoodsReceiptContracts.</summary>
internal sealed class GoodsReceiptService(
    AppDbContext db,
    ICurrentUser currentUser,
    ICurrentPermissions permissions,
    INumberingService numbering,
    IActivityRecorder activity,
    IClock clock,
    ITextSearch search,
    IExcelExporter exporter) : IGoodsReceiptService
{
    private static readonly Dictionary<string, Expression<Func<GoodsReceipt, object?>>> Sortable = new(StringComparer.OrdinalIgnoreCase)
    {
        ["number"] = g => g.Id, // numbers are given in order; text would sort "GRN/0010" before "GRN/9"
        ["grnDate"] = g => g.GrnDate,
        ["status"] = g => g.Status,
    };

    private sealed record LineIn(long MaterialId, long? PoLineId, decimal Received, decimal Accepted, decimal Rate, string? Note);

    public async Task<PagedResult<GoodsReceiptListItemDto>> ListAsync(PageRequest request, GoodsReceiptListFilter filter, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        return await Rows(me, request, filter).ToPagedResultAsync(request, cancellationToken).ConfigureAwait(false);
    }

    public async Task<ExportFile> ExportAsync(PageRequest request, GoodsReceiptListFilter filter, string? columns, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var rows = await Rows(me, request, filter).ToExportRowsAsync(cancellationToken).ConfigureAwait(false);
        return exporter.Build("Goods receipts", ExportRules.Pick(GoodsReceiptExport.Columns, columns), rows);
    }

    private IQueryable<GoodsReceiptListItemDto> Rows(EffectivePermissions me, PageRequest request, GoodsReceiptListFilter filter)
    {
        ArgumentNullException.ThrowIfNull(request);
        ArgumentNullException.ThrowIfNull(filter);
        // IgnoreQueryFilters on the name look-ups below switches the soft-delete filter off for the whole query, so it is repeated here.
        var query = Visible(me).AsNoTracking().Where(g => !g.IsDeleted);
        if (!string.IsNullOrWhiteSpace(filter.Status))
        {
            var wanted = Enum.TryParse<GoodsReceiptStatus>(filter.Status, ignoreCase: true, out var s) && Enum.IsDefined(s)
                ? s
                : throw new InputValidationException("status", "Choose a status.");
            query = query.Where(g => g.Status == wanted);
        }

        if (filter.SupplierId is { } supplierId)
        {
            query = query.Where(g => g.SupplierId == supplierId);
        }

        if (filter.PurchaseOrderId is { } poId)
        {
            query = query.Where(g => g.PurchaseOrderId == poId);
        }

        var suppliers = db.Suppliers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        var orders = db.PurchaseOrders.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        query = search.Apply(query, request.Search, g => g.Number, g => g.SupplierInvoiceNo,
                g => suppliers.Where(s => s.Id == g.SupplierId).Select(s => s.Name).FirstOrDefault())
            .ApplySort(request.Sort, Sortable, "-number");
        return query.Select(g => new GoodsReceiptListItemDto(g.Id, g.Number, g.GrnDate,
            suppliers.Where(s => s.Id == g.SupplierId).Select(s => s.Name).FirstOrDefault() ?? string.Empty,
            orders.Where(o => o.Id == g.PurchaseOrderId).Select(o => o.Number).FirstOrDefault(),
            g.SupplierInvoiceNo, g.Status.ToString()));
    }

    public async Task<GoodsReceiptOptionsDto> OptionsAsync(CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var suppliers = await db.Suppliers.AsNoTracking().OrderBy(s => s.Name)
            .Select(s => new GrSupplierOptionDto(s.Id, s.Name, s.IsActive)).ToListAsync(cancellationToken).ConfigureAwait(false);
        var units = db.MasterItems.AsNoTracking();
        var materials = await db.Materials.AsNoTracking().OrderBy(m => m.Name)
            .Select(m => new GrMaterialOptionDto(m.Id, m.Code, m.Name, units.Where(u => u.Id == m.UnitId).Select(u => u.Name).FirstOrDefault()!, m.LastPurchaseRate, m.IsActive))
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var names = db.Suppliers.AsNoTracking();
        var open = await db.PurchaseOrders.AsNoTracking()
            .Where(p => p.Status == PurchaseOrderStatus.Approved || p.Status == PurchaseOrderStatus.Sent || p.Status == PurchaseOrderStatus.PartReceived)
            .OrderByDescending(p => p.Id)
            .Select(p => new GrOpenOrderDto(p.Id, p.Number, p.SupplierId, names.Where(s => s.Id == p.SupplierId).Select(s => s.Name).FirstOrDefault()!))
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        return new GoodsReceiptOptionsDto(suppliers, materials, open, me.CanSeeCost);
    }

    public async Task<GoodsReceiptOrderDto> OrderBalanceAsync(long purchaseOrderId, CancellationToken cancellationToken)
    {
        var po = await db.PurchaseOrders.AsNoTracking().SingleOrDefaultAsync(p => p.Id == purchaseOrderId, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That purchase order was not found.");
        if (!PurchaseOrder.CanReceive(po.Status))
        {
            throw new BusinessRuleException("Goods can be received only against an Approved, Sent or Part received purchase order.");
        }

        var supplier = await db.Suppliers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(s => s.Id == po.SupplierId).Select(s => s.Name).FirstAsync(cancellationToken).ConfigureAwait(false);
        var lines = await db.PurchaseOrderLines.AsNoTracking().Where(l => l.PurchaseOrderId == po.Id).OrderBy(l => l.SortOrder).ToListAsync(cancellationToken).ConfigureAwait(false);
        var before = await AcceptedBeforeAsync(lines.Select(l => l.Id).ToList(), null, cancellationToken).ConfigureAwait(false);
        var materialIds = lines.Select(l => l.MaterialId).ToList();
        var materials = await db.Materials.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(m => materialIds.Contains(m.Id))
            .ToDictionaryAsync(m => m.Id, m => new { m.Code, m.Name }, cancellationToken).ConfigureAwait(false);
        var units = await UnitsAsync(lines.Select(l => l.UnitId), cancellationToken).ConfigureAwait(false);
        var open = lines.Select(l =>
        {
            var done = before.GetValueOrDefault(l.Id);
            return new GrOrderLineDto(l.Id, l.MaterialId, materials[l.MaterialId].Code, materials[l.MaterialId].Name, units.GetValueOrDefault(l.UnitId, string.Empty),
                l.Quantity, done, Math.Max(0m, l.Quantity - done), l.Rate);
        }).Where(l => l.Balance > 0m).ToList();
        return new GoodsReceiptOrderDto(po.Id, po.Number, po.SupplierId, supplier, open);
    }

    public async Task<GoodsReceiptDto> GetAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var grn = await Visible(me).AsNoTracking().SingleOrDefaultAsync(g => g.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That goods receipt was not found.");
        return await ToDtoAsync(me, grn, cancellationToken).ConfigureAwait(false);
    }

    public async Task<GoodsReceiptDto> CreateAsync(SaveGoodsReceiptRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        RequireCost(me);
        var lines = request.Lines.Select(ToIn).ToList();
        var supplierId = await CheckAsync(request.SupplierId, request.PurchaseOrderId, lines, null, null, cancellationToken).ConfigureAwait(false);
        var grn = new GoodsReceipt(Today());
        DomainRules.Apply(() => grn.Update(request.GrnDate ?? Today(), supplierId, request.PurchaseOrderId, request.SupplierInvoiceNo, request.SupplierInvoiceDate, request.Notes));
        CheckNotFuture(grn.GrnDate);

        await using (var tx = await db.Database.BeginTransactionAsync(cancellationToken).ConfigureAwait(false))
        {
            db.GoodsReceipts.Add(grn);
            grn.SetNumber(await numbering.NextAsync(DocumentType.GoodsReceipt, currentUser.BranchId, cancellationToken).ConfigureAwait(false));
            await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
            SyncLines(grn.Id, [], lines);
            await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
            await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        }

        return await GetAsync(grn.Id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<GoodsReceiptDto> UpdateAsync(long id, SaveGoodsReceiptRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        RequireCost(me);
        var grn = await FindAsync(me, id, request.Version, cancellationToken).ConfigureAwait(false);
        if (!grn.IsEditable)
        {
            throw new BusinessRuleException("A posted goods receipt cannot be changed. Correct stock with an adjustment.");
        }

        var existing = await db.GoodsReceiptLines.Where(l => l.GoodsReceiptId == id).OrderBy(l => l.SortOrder).ToListAsync(cancellationToken).ConfigureAwait(false);
        var lines = request.Lines.Select(ToIn).ToList();
        var supplierId = await CheckAsync(request.SupplierId, request.PurchaseOrderId, lines, id, existing, cancellationToken).ConfigureAwait(false);
        DomainRules.Apply(() => grn.Update(request.GrnDate ?? grn.GrnDate, supplierId, request.PurchaseOrderId, request.SupplierInvoiceNo, request.SupplierInvoiceDate, request.Notes));
        CheckNotFuture(grn.GrnDate);
        SyncLines(id, existing, lines);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<GoodsReceiptDto> PostAsync(long id, GoodsReceiptActionRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        // One save at a time for the supplier (task H.1): the balance, the stock and the order are read inside the lock.
        var supplierId = await db.GoodsReceipts.Where(g => g.Id == id).Select(g => g.SupplierId).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        await using var tx = await MoneyLock.BeginForSupplierAsync(db, supplierId, cancellationToken).ConfigureAwait(false);
        var grn = await FindAsync(me, id, request.Version, cancellationToken).ConfigureAwait(false);
        var rows = await db.GoodsReceiptLines.Where(l => l.GoodsReceiptId == id).OrderBy(l => l.SortOrder).ToListAsync(cancellationToken).ConfigureAwait(false);
        var lines = rows.Select(l => new LineIn(l.MaterialId, l.PurchaseOrderLineId, l.ReceivedQuantity, l.AcceptedQuantity, l.Rate, l.Note)).ToList();
        if (lines.Count == 0)
        {
            throw new BusinessRuleException("Add at least one line before posting.");
        }

        // The balance is checked again: another receipt may have been posted since this one was saved.
        await CheckAsync(grn.SupplierId, grn.PurchaseOrderId, lines, id, rows, cancellationToken).ConfigureAwait(false);
        DomainRules.Apply(grn.Post);

        var materialIds = rows.Select(l => l.MaterialId).Distinct().ToList();
        var materials = await db.Materials.Where(m => materialIds.Contains(m.Id)).ToDictionaryAsync(m => m.Id, cancellationToken).ConfigureAwait(false);
        foreach (var line in rows.Where(l => l.AcceptedQuantity > 0m))
        {
            var material = materials[line.MaterialId];
            db.StockMovements.Add(DomainRules.Apply(() => material.StockIn(StockMovementType.GoodsReceipt, grn.GrnDate, line.AcceptedQuantity, line.Rate, grn.Number, null)));
            material.NotePurchaseRate(line.Rate);
        }

        activity.Add(GoodsReceipt.RecordKey, id, ActivityKind.StatusChange, "Draft → Posted");
        if (grn.PurchaseOrderId is { } poId)
        {
            await ReceiveOnOrderAsync(poId, grn, rows, cancellationToken).ConfigureAwait(false);
        }

        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task DeleteAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var grn = await Visible(me).SingleOrDefaultAsync(g => g.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That goods receipt was not found.");
        if (!grn.IsEditable)
        {
            throw new BusinessRuleException("A posted goods receipt cannot be deleted. Correct stock with an adjustment.");
        }

        db.GoodsReceiptLines.RemoveRange(await db.GoodsReceiptLines.Where(l => l.GoodsReceiptId == id).ToListAsync(cancellationToken).ConfigureAwait(false));
        db.GoodsReceipts.Remove(grn); // soft delete: hidden, never erased; the number is not given again
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
    }

    /// <summary>Moves the purchase order to Part received, or Received when every line is fully accepted.</summary>
    private async Task ReceiveOnOrderAsync(long poId, GoodsReceipt grn, List<GoodsReceiptLine> rows, CancellationToken cancellationToken)
    {
        var po = await db.PurchaseOrders.SingleAsync(p => p.Id == poId, cancellationToken).ConfigureAwait(false);
        var poLines = await db.PurchaseOrderLines.AsNoTracking().Where(l => l.PurchaseOrderId == poId).ToListAsync(cancellationToken).ConfigureAwait(false);
        var before = await AcceptedBeforeAsync(poLines.Select(l => l.Id).ToList(), grn.Id, cancellationToken).ConfigureAwait(false);
        var now = rows.Where(r => r.PurchaseOrderLineId != null).GroupBy(r => r.PurchaseOrderLineId!.Value).ToDictionary(g => g.Key, g => g.Sum(r => r.AcceptedQuantity));
        var complete = poLines.All(l => before.GetValueOrDefault(l.Id) + now.GetValueOrDefault(l.Id) >= l.Quantity);
        var from = po.Status;
        DomainRules.Apply(() => po.Receive(complete));
        activity.Add(PurchaseOrder.RecordKey, poId, ActivityKind.StatusChange, $"{from} → {po.Status} (goods receipt {grn.Number})");
    }

    /// <summary>
    /// Checks the header and lines and returns the supplier to save. With a purchase order the supplier is the order's, every line
    /// belongs to an order line of the same material, and accepted quantities stay within what is still open.
    /// </summary>
    private async Task<long> CheckAsync(long supplierId, long? purchaseOrderId, List<LineIn> lines, long? grnId, List<GoodsReceiptLine>? existing, CancellationToken cancellationToken)
    {
        var keepMaterials = existing?.Select(l => l.MaterialId).ToHashSet() ?? [];
        if (purchaseOrderId is null)
        {
            if (!await db.Suppliers.AsNoTracking().AnyAsync(s => s.Id == supplierId && (s.IsActive || (grnId != null && db.GoodsReceipts.Any(g => g.Id == grnId && g.SupplierId == supplierId))), cancellationToken).ConfigureAwait(false))
            {
                throw new InputValidationException("supplierId", "Choose the supplier.");
            }

            var ids = lines.Select(l => l.MaterialId).Distinct().ToList();
            var ok = await db.Materials.AsNoTracking().Where(m => ids.Contains(m.Id) && (m.IsActive || keepMaterials.Contains(m.Id))).Select(m => m.Id).ToListAsync(cancellationToken).ConfigureAwait(false);
            for (var i = 0; i < lines.Count; i++)
            {
                if (lines[i].PoLineId is not null)
                {
                    throw new InputValidationException($"lines[{i}].purchaseOrderLineId", "This receipt has no purchase order.");
                }

                if (!ok.Contains(lines[i].MaterialId))
                {
                    throw new InputValidationException($"lines[{i}].materialId", "Choose the material.");
                }
            }

            return supplierId;
        }

        var po = await db.PurchaseOrders.AsNoTracking().SingleOrDefaultAsync(p => p.Id == purchaseOrderId, cancellationToken).ConfigureAwait(false)
            ?? throw new InputValidationException("purchaseOrderId", "Choose a purchase order.");
        if (!PurchaseOrder.CanReceive(po.Status))
        {
            throw new InputValidationException("purchaseOrderId", "Goods can be received only against an Approved, Sent or Part received purchase order.");
        }

        var poLines = await db.PurchaseOrderLines.AsNoTracking().Where(l => l.PurchaseOrderId == po.Id).ToDictionaryAsync(l => l.Id, cancellationToken).ConfigureAwait(false);
        var before = await AcceptedBeforeAsync([.. poLines.Keys], grnId, cancellationToken).ConfigureAwait(false);
        var used = new HashSet<long>();
        for (var i = 0; i < lines.Count; i++)
        {
            var l = lines[i];
            if (l.PoLineId is not { } lineId || !poLines.TryGetValue(lineId, out var ordered) || ordered.MaterialId != l.MaterialId)
            {
                throw new InputValidationException($"lines[{i}].purchaseOrderLineId", "Each line must be a line of the purchase order.");
            }

            if (!used.Add(lineId))
            {
                throw new InputValidationException($"lines[{i}].purchaseOrderLineId", "That purchase order line is already on this receipt.");
            }

            var balance = ordered.Quantity - before.GetValueOrDefault(lineId);
            if (l.Accepted > balance)
            {
                throw new InputValidationException($"lines[{i}].acceptedQuantity", $"Only {balance:0.###} is still open on the purchase order.");
            }
        }

        return po.SupplierId;
    }

    /// <summary>Accepted quantity per purchase order line on posted receipts (leaving out one receipt).</summary>
    private async Task<Dictionary<long, decimal>> AcceptedBeforeAsync(List<long> poLineIds, long? exceptGrnId, CancellationToken cancellationToken)
    {
        var rows = await (
                from l in db.GoodsReceiptLines.AsNoTracking()
                join g in db.GoodsReceipts.AsNoTracking() on l.GoodsReceiptId equals g.Id
                where g.Status == GoodsReceiptStatus.Posted && g.Id != exceptGrnId && l.PurchaseOrderLineId != null && poLineIds.Contains(l.PurchaseOrderLineId.Value)
                select new { LineId = l.PurchaseOrderLineId!.Value, l.AcceptedQuantity })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        return rows.GroupBy(r => r.LineId).ToDictionary(g => g.Key, g => g.Sum(r => r.AcceptedQuantity));
    }

    /// <summary>Updates the stored lines by position; extra old rows are removed.</summary>
    private void SyncLines(long grnId, List<GoodsReceiptLine> existing, List<LineIn> lines)
    {
        for (var i = 0; i < lines.Count; i++)
        {
            GoodsReceiptLine line;
            if (i < existing.Count)
            {
                line = existing[i];
            }
            else
            {
                line = new GoodsReceiptLine(grnId, i);
                db.GoodsReceiptLines.Add(line);
            }

            var d = lines[i];
            DomainRules.Apply(() => line.Set(d.MaterialId, d.PoLineId, d.Received, d.Accepted, d.Rate, d.Note));
        }

        db.GoodsReceiptLines.RemoveRange(existing.Skip(lines.Count));
    }

    private static LineIn ToIn(SaveGoodsReceiptLineRequest r) => new(r.MaterialId, r.PurchaseOrderLineId, r.ReceivedQuantity, r.AcceptedQuantity, r.Rate, r.Note);

    private async Task<Dictionary<long, string>> UnitsAsync(IEnumerable<long> ids, CancellationToken cancellationToken)
    {
        var unitIds = ids.Distinct().ToList();
        return await db.MasterItems.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(m => unitIds.Contains(m.Id))
            .ToDictionaryAsync(m => m.Id, m => m.Name, cancellationToken).ConfigureAwait(false);
    }

    private async Task<GoodsReceiptDto> ToDtoAsync(EffectivePermissions me, GoodsReceipt grn, CancellationToken cancellationToken)
    {
        var supplier = await db.Suppliers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(s => s.Id == grn.SupplierId)
            .Select(s => s.Name).FirstAsync(cancellationToken).ConfigureAwait(false);
        var po = grn.PurchaseOrderId is { } poId
            ? await db.PurchaseOrders.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(p => p.Id == poId).Select(p => new { p.Number, p.Status }).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
            : null;
        var rows = await db.GoodsReceiptLines.AsNoTracking().Where(l => l.GoodsReceiptId == grn.Id).OrderBy(l => l.SortOrder).ToListAsync(cancellationToken).ConfigureAwait(false);
        var materialIds = rows.Select(l => l.MaterialId).ToList();
        var materials = await db.Materials.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(m => materialIds.Contains(m.Id))
            .ToDictionaryAsync(m => m.Id, m => new { m.Code, m.Name, m.UnitId }, cancellationToken).ConfigureAwait(false);
        var units = await UnitsAsync(materials.Values.Select(m => m.UnitId), cancellationToken).ConfigureAwait(false);
        var poLineIds = rows.Where(l => l.PurchaseOrderLineId != null).Select(l => l.PurchaseOrderLineId!.Value).ToList();
        var ordered = poLineIds.Count == 0
            ? []
            : await db.PurchaseOrderLines.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(l => poLineIds.Contains(l.Id)).ToDictionaryAsync(l => l.Id, l => l.Quantity, cancellationToken).ConfigureAwait(false);
        var before = await AcceptedBeforeAsync(poLineIds, grn.Id, cancellationToken).ConfigureAwait(false);
        var lines = rows.Select(l =>
        {
            var m = materials[l.MaterialId];
            return new GoodsReceiptLineDto(l.MaterialId, m.Code, m.Name, units.GetValueOrDefault(m.UnitId, string.Empty), l.PurchaseOrderLineId,
                l.PurchaseOrderLineId is { } p ? ordered.GetValueOrDefault(p) : null,
                l.PurchaseOrderLineId is { } q ? before.GetValueOrDefault(q) : null,
                l.ReceivedQuantity, l.AcceptedQuantity, l.RejectedQuantity, l.Rate, l.Note);
        }).ToList();

        // The live bill of this receipt (task G.6). Its number only for someone who may open it.
        var bills = db.SupplierBills.AsNoTracking().Where(b => b.GoodsReceiptId == grn.Id && b.Status != SupplierBillStatus.Cancelled);
        var bill = me.Can(Permissions.SupplierBills, PermissionActions.View)
            ? await bills.WithinScope(me, Permissions.SupplierBills).Select(b => new { b.Id, b.BillNo }).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
            : null;
        var orderClosed = grn.IsEditable && po is not null && !PurchaseOrder.CanReceive(po.Status); // saving and posting are refused then
        var edit = me.Can(Permissions.GoodsReceipts, PermissionActions.Edit) && grn.IsEditable && !orderClosed;
        return new GoodsReceiptDto(grn.Id, grn.Number, grn.GrnDate, grn.SupplierId, supplier, grn.PurchaseOrderId, po?.Number, grn.SupplierInvoiceNo,
            grn.SupplierInvoiceDate, grn.Notes, grn.Status.ToString(), lines,
            CanEdit: edit,
            CanPost: edit && lines.Count > 0,
            CanDelete: me.Can(Permissions.GoodsReceipts, PermissionActions.Delete) && grn.IsEditable,
            OrderClosed: orderClosed,
            IsBilled: bill is not null || await bills.AnyAsync(cancellationToken).ConfigureAwait(false),
            BillId: bill?.Id,
            BillNo: bill?.BillNo,
            grn.Version);
    }

    private async Task<GoodsReceipt> FindAsync(EffectivePermissions me, long id, int? version, CancellationToken cancellationToken)
    {
        var grn = await Visible(me).SingleOrDefaultAsync(g => g.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That goods receipt was not found.");
        Concurrency.Expect(db, grn, version);
        return grn;
    }

    private IQueryable<GoodsReceipt> Visible(EffectivePermissions me) => db.GoodsReceipts.WithinScope(me, Permissions.GoodsReceipts);

    private static void RequireCost(EffectivePermissions me)
    {
        if (!me.CanSeeCost)
        {
            throw new BusinessRuleException("Entering purchase rates needs the \"See cost\" right.");
        }
    }

    private void CheckNotFuture(DateOnly date)
    {
        if (date > Today())
        {
            throw new InputValidationException("grnDate", "The receipt date cannot be in the future.");
        }
    }

    private DateOnly Today() => IndiaTime.DateOf(clock.UtcNow);
}

/// <summary>Goods receipts have Activity and Attachments (the supplier's invoice photo goes here).</summary>
internal sealed class GoodsReceiptRecordType(AppDbContext db, ICurrentPermissions permissions) : IRecordType
{
    public string Key => GoodsReceipt.RecordKey;

    public string ScreenKey => Permissions.GoodsReceipts;

    public async Task<bool> IsVisibleAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        return await db.GoodsReceipts.WithinScope(me, Permissions.GoodsReceipts).AnyAsync(g => g.Id == id, cancellationToken).ConfigureAwait(false);
    }
}

/// <summary>Top-bar search: goods receipts by number, supplier or the supplier's invoice number.</summary>
internal sealed class GoodsReceiptSearchProvider(AppDbContext db, ICurrentPermissions permissions, ITextSearch search) : IGlobalSearchProvider
{
    public string Group => "Goods receipts";

    public int Order => 85;

    public async Task<IReadOnlyList<SearchHitDto>> SearchAsync(string term, int take, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        if (!me.Can(Permissions.GoodsReceipts, PermissionActions.View))
        {
            return [];
        }

        var suppliers = db.Suppliers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        var rows = await search.Apply(db.GoodsReceipts.WithinScope(me, Permissions.GoodsReceipts).AsNoTracking().Where(g => !g.IsDeleted), term, g => g.Number, g => g.SupplierInvoiceNo,
                g => suppliers.Where(s => s.Id == g.SupplierId).Select(s => s.Name).FirstOrDefault())
            .OrderByDescending(g => g.Id).Take(take)
            .Select(g => new { g.Id, g.Number, Supplier = suppliers.Where(s => s.Id == g.SupplierId).Select(s => s.Name).FirstOrDefault() })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        return [.. rows.Select(r => new SearchHitDto(r.Number, r.Supplier ?? string.Empty, $"/goods-receipts/{r.Id}"))];
    }
}
