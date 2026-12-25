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
using Mostrar.Domain.Masters;
using Mostrar.Domain.Numbering;
using Mostrar.Domain.Purchase;
using Mostrar.Domain.Records;
using Mostrar.Domain.Tax;
using Mostrar.Domain.Workflow;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;

namespace Mostrar.Infrastructure.Purchase;

/// <summary>
/// Purchase orders (task 3.2, spec §8). Rules: see <see cref="PurchaseOrder"/> and PurchaseOrderContracts. Totals are worked out
/// by <see cref="GstCalculator"/> on every save of a Draft and stored; the supplier's state is the seller, our state the place of supply.
/// </summary>
internal sealed class PurchaseOrderService(
    AppDbContext db,
    ICurrentUser currentUser,
    ICurrentPermissions permissions,
    INumberingService numbering,
    IActivityRecorder activity,
    IClock clock,
    ITextSearch search,
    IExcelExporter exporter) : IPurchaseOrderService
{
    private static readonly Dictionary<string, Expression<Func<PurchaseOrder, object?>>> Sortable = new(StringComparer.OrdinalIgnoreCase)
    {
        ["number"] = p => p.Id, // numbers are given in order; text would sort "PO/0010" before "PO/9"
        ["poDate"] = p => p.PoDate,
        ["expectedDate"] = p => p.ExpectedDate,
        ["grandTotal"] = p => p.GrandTotal,
        ["status"] = p => p.Status,
    };

    private sealed record Row(long Id, string Number, DateOnly PoDate, DateOnly? ExpectedDate, string? Supplier, decimal GrandTotal, PurchaseOrderStatus Status)
    {
        public PurchaseOrderListItemDto ToDto() => new(Id, Number, PoDate, ExpectedDate, Supplier ?? string.Empty, GrandTotal, Status.ToString());
    }

    private sealed record Draft(long MaterialId, long UnitId, string? Hsn, decimal Quantity, decimal Rate, long TaxRateId, decimal GstPercent)
    {
        public GstLineInput Input => new(Quantity, Rate, 0, GstPercent);
    }

    public async Task<PagedResult<PurchaseOrderListItemDto>> ListAsync(PageRequest request, PurchaseOrderListFilter filter, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var page = await Rows(me, request, filter).ToPagedResultAsync(request, cancellationToken).ConfigureAwait(false);
        return new PagedResult<PurchaseOrderListItemDto>([.. page.Items.Select(r => r.ToDto())], page.Total, page.Page, page.PageSize);
    }

    public async Task<ExportFile> ExportAsync(PageRequest request, PurchaseOrderListFilter filter, string? columns, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var names = await StatusNamesAsync(cancellationToken).ConfigureAwait(false);
        var head = PurchaseOrderExport.Columns(key => names.GetValueOrDefault(key, key));
        var picked = ExportRules.Pick(me.CanSeeCost ? [.. head, .. PurchaseOrderExport.CostColumns] : head, columns);
        var rows = await Rows(me, request, filter).ToExportRowsAsync(cancellationToken).ConfigureAwait(false);
        return exporter.Build("Purchase orders", picked, [.. rows.Select(r => r.ToDto())]);
    }

    private IQueryable<Row> Rows(EffectivePermissions me, PageRequest request, PurchaseOrderListFilter filter)
    {
        ArgumentNullException.ThrowIfNull(request);
        ArgumentNullException.ThrowIfNull(filter);
        var query = Visible(me).AsNoTracking();
        if (!string.IsNullOrWhiteSpace(filter.Status))
        {
            var wanted = Enum.TryParse<PurchaseOrderStatus>(filter.Status, ignoreCase: true, out var s) && Enum.IsDefined(s)
                ? s
                : throw new InputValidationException("status", "Choose a status.");
            query = query.Where(p => p.Status == wanted);
        }

        if (filter.SupplierId is { } supplierId)
        {
            query = query.Where(p => p.SupplierId == supplierId);
        }

        var suppliers = db.Suppliers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        query = search.Apply(query, request.Search, p => p.Number, p => suppliers.Where(s => s.Id == p.SupplierId).Select(s => s.Name).FirstOrDefault())
            .ApplySort(request.Sort, Sortable, "-number");
        return query.Select(p => new Row(p.Id, p.Number, p.PoDate, p.ExpectedDate,
            suppliers.Where(s => s.Id == p.SupplierId).Select(s => s.Name).FirstOrDefault(), p.GrandTotal, p.Status));
    }

    public async Task<PurchaseOrderOptionsDto> OptionsAsync(CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var suppliers = await db.Suppliers.AsNoTracking().OrderBy(s => s.Name)
            .Select(s => new PoSupplierOptionDto(s.Id, s.Name, s.StateCode, s.IsActive)).ToListAsync(cancellationToken).ConfigureAwait(false);
        var units = db.MasterItems.AsNoTracking();
        var hsn = db.HsnCodes.AsNoTracking();
        var materials = await db.Materials.AsNoTracking().OrderBy(m => m.Name)
            .Select(m => new PoMaterialOptionDto(m.Id, m.Code, m.Name,
                units.Where(u => u.Id == m.UnitId).Select(u => u.Name).FirstOrDefault()!,
                hsn.Where(h => h.Id == m.HsnCodeId).Select(h => h.Code).FirstOrDefault(),
                m.TaxRateId, m.LastPurchaseRate, m.IsActive))
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var rates = await db.TaxRates.AsNoTracking().OrderBy(r => r.SortOrder).ThenBy(r => r.RatePercent)
            .Select(r => new PoTaxRateOptionDto(r.Id, r.Name, r.RatePercent, r.IsActive)).ToListAsync(cancellationToken).ConfigureAwait(false);
        var names = await StatusNamesAsync(cancellationToken).ConfigureAwait(false);
        var statuses = Enum.GetValues<PurchaseOrderStatus>().Select(s => new PoStatusOptionDto(s.ToString(), names.GetValueOrDefault(s.ToString(), s.ToString()))).ToList();
        var terms = await db.PrintLayouts.AsNoTracking().Where(p => p.Document == PrintDocument.PurchaseOrder).Select(p => p.Terms)
            .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        return new PurchaseOrderOptionsDto(suppliers, materials, rates, statuses, terms, me.CanSeeCost);
    }

    public async Task<PurchaseOrderPreviewDto> PreviewAsync(PurchaseOrderPreviewRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        RequireCost(me);
        var supplierState = await SupplierStateAsync(request.SupplierId, cancellationToken).ConfigureAwait(false);
        var drafts = await BuildAsync(request.Lines, [], cancellationToken).ConfigureAwait(false);
        var ours = await OurStateAsync(currentUser.BranchId, cancellationToken).ConfigureAwait(false);
        var totals = await CalculateAsync(supplierState, ours, drafts, cancellationToken).ConfigureAwait(false);
        return new PurchaseOrderPreviewDto([.. totals.Lines.Select(l => l.Amount)], TotalsOf(totals));
    }

    public async Task<PurchaseOrderDto> GetAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var po = await Visible(me).AsNoTracking().SingleOrDefaultAsync(p => p.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That purchase order was not found.");
        return await ToDtoAsync(me, po, cancellationToken).ConfigureAwait(false);
    }

    public async Task<PurchaseOrderDto> CreateAsync(SavePurchaseOrderRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        RequireCost(me);
        var supplierState = await CheckSupplierAsync(request.SupplierId, null, cancellationToken).ConfigureAwait(false);
        var drafts = await BuildAsync(request.Lines, [], cancellationToken).ConfigureAwait(false);
        var ours = await OurStateAsync(currentUser.BranchId, cancellationToken).ConfigureAwait(false);
        var totals = await CalculateAsync(supplierState, ours, drafts, cancellationToken).ConfigureAwait(false);

        var po = new PurchaseOrder(Today());
        DomainRules.Apply(() => po.Update(request.SupplierId, request.ExpectedDate, request.Terms, request.Notes));
        po.SetTotals(supplierState, ours, totals);

        // The number is given inside the same transaction as the save, so a failed save leaves no gap.
        await using (var tx = await db.Database.BeginTransactionAsync(cancellationToken).ConfigureAwait(false))
        {
            db.PurchaseOrders.Add(po);
            po.SetNumber(await numbering.NextAsync(DocumentType.PurchaseOrder, currentUser.BranchId, cancellationToken).ConfigureAwait(false));
            await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
            SyncLines(po.Id, [], drafts, totals);
            await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
            await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        }

        return await GetAsync(po.Id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<PurchaseOrderDto> UpdateAsync(long id, SavePurchaseOrderRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        RequireCost(me);
        var po = await FindAsync(me, id, request.Version, cancellationToken).ConfigureAwait(false);
        if (!po.IsEditable)
        {
            throw new BusinessRuleException("Only a Draft can be changed. Cancel this purchase order and make a new one.");
        }

        var supplierState = await CheckSupplierAsync(request.SupplierId, po.SupplierId, cancellationToken).ConfigureAwait(false);
        var existing = await db.PurchaseOrderLines.Where(l => l.PurchaseOrderId == id).OrderBy(l => l.SortOrder).ToListAsync(cancellationToken).ConfigureAwait(false);
        var drafts = await BuildAsync(request.Lines, existing, cancellationToken).ConfigureAwait(false);
        var ours = await OurStateAsync(po.BranchId, cancellationToken).ConfigureAwait(false);
        var totals = await CalculateAsync(supplierState, ours, drafts, cancellationToken).ConfigureAwait(false);

        DomainRules.Apply(() => po.Update(request.SupplierId, request.ExpectedDate, request.Terms, request.Notes));
        po.SetTotals(supplierState, ours, totals);
        SyncLines(id, existing, drafts, totals);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<PurchaseOrderDto> SubmitAsync(long id, PurchaseOrderActionRequest request, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var po = await FindAsync(me, id, request.Version, cancellationToken).ConfigureAwait(false);
        var waits = po.NeedsApproval(Limit(me));
        await ChangeAsync(po, p => p.Submit(waits, me.UserId!.Value, clock.UtcNow),
            waits ? "total is above your approval limit" : null, cancellationToken).ConfigureAwait(false);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<PurchaseOrderDto> ApproveAsync(long id, PurchaseOrderActionRequest request, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var po = await FindAsync(me, id, request.Version, cancellationToken).ConfigureAwait(false);
        if (po.NeedsApproval(Limit(me)))
        {
            throw new BusinessRuleException("This purchase order is above your approval limit. The Owner (or someone with a higher limit) approves it.");
        }

        await ChangeAsync(po, p => p.Approve(me.UserId!.Value, clock.UtcNow), null, cancellationToken).ConfigureAwait(false);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<PurchaseOrderDto> ReturnAsync(long id, PurchaseOrderActionRequest request, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var po = await FindAsync(me, id, request.Version, cancellationToken).ConfigureAwait(false);
        var reason = RequiredReason(request.Reason, "Say why it is returned.");
        await ChangeAsync(po, p => p.Return(reason), reason, cancellationToken).ConfigureAwait(false);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<PurchaseOrderDto> MarkSentAsync(long id, PurchaseOrderActionRequest request, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var po = await FindAsync(me, id, request.Version, cancellationToken).ConfigureAwait(false);
        await ChangeAsync(po, p => p.MarkSent(clock.UtcNow), null, cancellationToken).ConfigureAwait(false);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<PurchaseOrderDto> CancelAsync(long id, PurchaseOrderActionRequest request, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var po = await FindAsync(me, id, request.Version, cancellationToken).ConfigureAwait(false);
        var reason = RequiredReason(request.Reason, "Say why it is cancelled.");
        await ChangeAsync(po, p => p.Cancel(reason), reason, cancellationToken).ConfigureAwait(false);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<PurchaseOrderDto> CloseAsync(long id, PurchaseOrderActionRequest request, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        // Same lock as posting a goods receipt (task H.1): a second part receipt does not change the order's Version, so only the lock stops one landing on a closed order.
        var supplierId = await db.PurchaseOrders.Where(p => p.Id == id).Select(p => p.SupplierId).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        await using var tx = await MoneyLock.BeginForSupplierAsync(db, supplierId, cancellationToken).ConfigureAwait(false);
        var po = await FindAsync(me, id, request.Version, cancellationToken).ConfigureAwait(false);
        await ChangeAsync(po, p => p.Close(), null, cancellationToken).ConfigureAwait(false);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task DeleteAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var po = await Visible(me).SingleOrDefaultAsync(p => p.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That purchase order was not found.");
        if (po.Status != PurchaseOrderStatus.Draft)
        {
            throw new BusinessRuleException("Only a Draft can be deleted. Cancel the others.");
        }

        db.PurchaseOrderLines.RemoveRange(await db.PurchaseOrderLines.Where(l => l.PurchaseOrderId == id).ToListAsync(cancellationToken).ConfigureAwait(false));
        db.PurchaseOrders.Remove(po); // soft delete: hidden, never erased; the number is not given again
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
    }

    /// <summary>The one place a status changes here: applies the domain step and adds the Activity line ("Draft → Approved (…)").</summary>
    private async Task ChangeAsync(PurchaseOrder po, Action<PurchaseOrder> step, string? detail, CancellationToken cancellationToken)
    {
        var names = await StatusNamesAsync(cancellationToken).ConfigureAwait(false);
        var from = po.Status;
        DomainRules.Apply(() => step(po));
        var text = $"{names[from.ToString()]} → {names[po.Status.ToString()]}" + (detail is null ? string.Empty : $" ({detail})");
        activity.Add(PurchaseOrder.RecordKey, po.Id, ActivityKind.StatusChange, text);
    }

    /// <summary>Updates the stored lines by position; extra old rows are removed.</summary>
    private void SyncLines(long purchaseOrderId, List<PurchaseOrderLine> existing, List<Draft> drafts, GstTotals totals)
    {
        for (var i = 0; i < drafts.Count; i++)
        {
            PurchaseOrderLine line;
            if (i < existing.Count)
            {
                line = existing[i];
            }
            else
            {
                line = new PurchaseOrderLine(purchaseOrderId, i);
                db.PurchaseOrderLines.Add(line);
            }

            var d = drafts[i];
            DomainRules.Apply(() => line.Set(d.MaterialId, d.UnitId, d.Hsn, d.Quantity, d.Rate, d.TaxRateId, d.GstPercent));
            line.SetResult(totals.Lines[i]);
        }

        db.PurchaseOrderLines.RemoveRange(existing.Skip(drafts.Count));
    }

    /// <summary>Resolves the lines against the materials and GST rates. A switched-off material or rate may stay on a line that already has it.</summary>
    private async Task<List<Draft>> BuildAsync(IReadOnlyList<SavePurchaseOrderLineRequest> lines, List<PurchaseOrderLine> existing, CancellationToken cancellationToken)
    {
        var keepMaterials = existing.Select(l => l.MaterialId).ToHashSet();
        var keepRates = existing.Select(l => l.TaxRateId).ToHashSet();
        var materialIds = lines.Select(l => l.MaterialId).Distinct().ToList();
        var materials = await (
                from m in db.Materials.AsNoTracking()
                where materialIds.Contains(m.Id)
                select new { m.Id, m.UnitId, m.IsActive, Hsn = db.HsnCodes.Where(h => h.Id == m.HsnCodeId).Select(h => h.Code).FirstOrDefault() })
            .ToDictionaryAsync(m => m.Id, cancellationToken).ConfigureAwait(false);
        var rates = await db.TaxRates.AsNoTracking().ToDictionaryAsync(r => r.Id, r => new { r.RatePercent, r.IsActive }, cancellationToken).ConfigureAwait(false);

        var drafts = new List<Draft>(lines.Count);
        for (var i = 0; i < lines.Count; i++)
        {
            var r = lines[i];
            var field = $"lines[{i}]";
            if (!materials.TryGetValue(r.MaterialId, out var m) || !(m.IsActive || keepMaterials.Contains(m.Id)))
            {
                throw new InputValidationException($"{field}.materialId", "Choose the material.");
            }

            if (r.TaxRateId is not { } rateId || !rates.TryGetValue(rateId, out var rate) || !(rate.IsActive || keepRates.Contains(rateId)))
            {
                throw new InputValidationException($"{field}.taxRateId", "Choose the GST rate.");
            }

            drafts.Add(new Draft(m.Id, m.UnitId, m.Hsn, r.Quantity, r.Rate, rateId, rate.RatePercent));
        }

        return drafts;
    }

    private async Task<GstTotals> CalculateAsync(string supplierState, string ourState, List<Draft> drafts, CancellationToken cancellationToken)
    {
        var roundOff = await db.Companies.AsNoTracking().Where(c => c.Id == db.CurrentCompanyId).Select(c => c.RoundOff)
            .FirstAsync(cancellationToken).ConfigureAwait(false);
        return GstCalculator.Calculate(supplierState, ourState, drafts.Select(d => d.Input), [], roundOff);
    }

    private static PurchaseOrderTotalsDto TotalsOf(GstTotals t) =>
        new(t.IsInterState, t.Taxable, t.Cgst, t.Sgst, t.Igst, t.RoundOff, t.GrandTotal, AmountInWords.Rupees(t.GrandTotal));

    /// <summary>The supplier must exist and be on (the one already on the order may stay). Returns its state.</summary>
    private async Task<string> CheckSupplierAsync(long supplierId, long? currentId, CancellationToken cancellationToken) =>
        await db.Suppliers.AsNoTracking().Where(s => s.Id == supplierId && (s.IsActive || s.Id == currentId)).Select(s => s.StateCode)
            .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
        ?? throw new InputValidationException("supplierId", "Choose the supplier.");

    private async Task<string> SupplierStateAsync(long supplierId, CancellationToken cancellationToken) =>
        await db.Suppliers.AsNoTracking().Where(s => s.Id == supplierId).Select(s => s.StateCode).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
        ?? throw new InputValidationException("supplierId", "Choose the supplier.");

    /// <summary>The branch's state, else the company's: where the goods are delivered.</summary>
    private async Task<string> OurStateAsync(long? branchId, CancellationToken cancellationToken) =>
        (branchId is null
            ? null
            : await db.Branches.AsNoTracking().Where(b => b.Id == branchId).Select(b => b.StateCode).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false))
        ?? await db.Companies.AsNoTracking().Where(c => c.Id == db.CurrentCompanyId).Select(c => c.StateCode).FirstAsync(cancellationToken).ConfigureAwait(false);

    private async Task<PurchaseOrder> FindAsync(EffectivePermissions me, long id, int? version, CancellationToken cancellationToken)
    {
        var po = await Visible(me).SingleOrDefaultAsync(p => p.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That purchase order was not found.");
        Concurrency.Expect(db, po, version);
        return po;
    }

    private async Task<PurchaseOrderDto> ToDtoAsync(EffectivePermissions me, PurchaseOrder po, CancellationToken cancellationToken)
    {
        var supplier = await db.Suppliers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(s => s.Id == po.SupplierId)
            .Select(s => s.Name).FirstAsync(cancellationToken).ConfigureAwait(false);
        var rows = await db.PurchaseOrderLines.AsNoTracking().Where(l => l.PurchaseOrderId == po.Id).OrderBy(l => l.SortOrder).ToListAsync(cancellationToken).ConfigureAwait(false);
        var materialIds = rows.Select(l => l.MaterialId).ToList();
        var materials = await db.Materials.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(m => materialIds.Contains(m.Id))
            .ToDictionaryAsync(m => m.Id, m => new { m.Code, m.Name }, cancellationToken).ConfigureAwait(false);
        var unitIds = rows.Select(l => l.UnitId).Distinct().ToList();
        var units = await db.MasterItems.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(m => unitIds.Contains(m.Id))
            .ToDictionaryAsync(m => m.Id, m => m.Name, cancellationToken).ConfigureAwait(false);
        var lines = rows.Select(l =>
        {
            var gst = l.Cgst + l.Sgst + l.Igst;
            var m = materials[l.MaterialId];
            return new PurchaseOrderLineDto(l.MaterialId, m.Code, m.Name, units.GetValueOrDefault(l.UnitId, string.Empty), l.HsnCode, l.Quantity, l.Rate,
                l.TaxRateId, l.GstPercent, l.Taxable, gst, l.Taxable + gst);
        }).ToList();
        var approvedBy = po.ApprovedById is { } by
            ? await db.Users.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(u => u.Id == by).Select(u => u.FullName).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
            : null;
        var names = await StatusNamesAsync(cancellationToken).ConfigureAwait(false);
        var interState = po.SupplierStateCode != po.OurStateCode;
        var totals = new PurchaseOrderTotalsDto(interState, po.Taxable, po.Cgst, po.Sgst, po.Igst, po.RoundOff, po.GrandTotal, AmountInWords.Rupees(po.GrandTotal));

        var edit = me.Can(Permissions.PurchaseOrders, PermissionActions.Edit);
        var approve = me.Can(Permissions.PurchaseOrders, PermissionActions.Approve);
        var pending = po.Status == PurchaseOrderStatus.PendingApproval;
        return new PurchaseOrderDto(
            po.Id, po.Number, po.PoDate, po.SupplierId, supplier, po.ExpectedDate, po.Terms, po.Notes,
            po.Status.ToString(), names.GetValueOrDefault(po.Status.ToString(), po.Status.ToString()), lines, totals,
            po.ReturnedReason, po.CancelledReason, approvedBy, po.ApprovedAtUtc, po.SentAtUtc,
            CanEdit: edit && po.IsEditable,
            CanSubmit: edit && po.IsEditable && po.GrandTotal > 0m,
            WillWaitForApproval: po.NeedsApproval(Limit(me)),
            CanApprove: approve && pending && !po.NeedsApproval(Limit(me)),
            CanReturn: approve && pending,
            CanSend: edit && po.Status == PurchaseOrderStatus.Approved,
            CanCancel: edit && PurchaseOrder.CanCancel(po.Status),
            CanDelete: me.Can(Permissions.PurchaseOrders, PermissionActions.Delete) && po.Status == PurchaseOrderStatus.Draft,
            CanReceive: me.Can(Permissions.GoodsReceipts, PermissionActions.Create) && PurchaseOrder.CanReceive(po.Status),
            CanClose: approve && po.Status is PurchaseOrderStatus.PartReceived or PurchaseOrderStatus.Received,
            po.Version);
    }

    private IQueryable<PurchaseOrder> Visible(EffectivePermissions me) => db.PurchaseOrders.WithinScope(me, Permissions.PurchaseOrders);

    /// <summary>The person's PO approval limit; null = no limit (the Owner, or a role with the limit left blank).</summary>
    private static decimal? Limit(EffectivePermissions me) => me.IsFullAccess ? null : me.PoApprovalLimit;

    private static void RequireCost(EffectivePermissions me)
    {
        if (!me.CanSeeCost)
        {
            throw new BusinessRuleException("Entering purchase rates needs the \"See cost\" right.");
        }
    }

    private static string RequiredReason(string? reason, string message) =>
        string.IsNullOrWhiteSpace(reason) ? throw new InputValidationException("reason", message) : reason.Trim();

    private DateOnly Today() => IndiaTime.DateOf(clock.UtcNow);

    /// <summary>Status key → the name shown (Settings → Workflow renames; blank = standard name).</summary>
    private async Task<Dictionary<string, string>> StatusNamesAsync(CancellationToken cancellationToken)
    {
        var labels = await db.StatusLabels.AsNoTracking().Where(l => l.Record == StatusRecord.PurchaseOrder)
            .ToDictionaryAsync(l => l.StatusKey, l => l.DisplayName, cancellationToken).ConfigureAwait(false);
        return Statuses.Of(StatusRecord.PurchaseOrder).ToDictionary(s => s.Key, s => labels.GetValueOrDefault(s.Key, s.DefaultName));
    }
}

/// <summary>Purchase orders have Activity and Attachments (task 1.1 page kit).</summary>
internal sealed class PurchaseOrderRecordType(AppDbContext db, ICurrentPermissions permissions) : IRecordType
{
    public string Key => PurchaseOrder.RecordKey;

    public string ScreenKey => Permissions.PurchaseOrders;

    public async Task<bool> IsVisibleAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        return await db.PurchaseOrders.WithinScope(me, Permissions.PurchaseOrders).AnyAsync(p => p.Id == id, cancellationToken).ConfigureAwait(false);
    }
}

/// <summary>Top-bar search: purchase orders by number or supplier.</summary>
internal sealed class PurchaseOrderSearchProvider(AppDbContext db, ICurrentPermissions permissions, ITextSearch search) : IGlobalSearchProvider
{
    public string Group => "Purchase orders";

    public int Order => 84;

    public async Task<IReadOnlyList<SearchHitDto>> SearchAsync(string term, int take, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        if (!me.Can(Permissions.PurchaseOrders, PermissionActions.View))
        {
            return [];
        }

        var suppliers = db.Suppliers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        var rows = await search.Apply(db.PurchaseOrders.WithinScope(me, Permissions.PurchaseOrders).AsNoTracking(), term, p => p.Number,
                p => suppliers.Where(s => s.Id == p.SupplierId).Select(s => s.Name).FirstOrDefault())
            .OrderByDescending(p => p.Id).Take(take)
            .Select(p => new { p.Id, p.Number, Supplier = suppliers.Where(s => s.Id == p.SupplierId).Select(s => s.Name).FirstOrDefault() })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        return [.. rows.Select(r => new SearchHitDto(r.Number, r.Supplier ?? string.Empty, $"/purchase-orders/{r.Id}"))];
    }
}

/// <summary>A GST rate or unit used on a purchase order line cannot be deleted.</summary>
internal sealed class PurchaseOrdersUseListItems(AppDbContext db) : IUsageCheck<TaxRate>, IUsageCheck<MasterItem>
{
    private IQueryable<PurchaseOrderLine> All => db.PurchaseOrderLines.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking();

    async Task<IReadOnlySet<long>> IUsageCheck<TaxRate>.FindUsedAsync(IReadOnlyCollection<long> ids, CancellationToken cancellationToken) =>
        (await All.Where(l => ids.Contains(l.TaxRateId)).Select(l => l.TaxRateId).Distinct().ToListAsync(cancellationToken).ConfigureAwait(false)).ToHashSet();

    async Task<IReadOnlySet<long>> IUsageCheck<MasterItem>.FindUsedAsync(IReadOnlyCollection<long> ids, CancellationToken cancellationToken) =>
        (await All.Where(l => ids.Contains(l.UnitId)).Select(l => l.UnitId).Distinct().ToListAsync(cancellationToken).ConfigureAwait(false)).ToHashSet();
}
