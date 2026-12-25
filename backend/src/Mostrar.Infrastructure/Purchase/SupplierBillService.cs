using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Authorization;
using Mostrar.Application.Errors;
using Mostrar.Application.Exporting;
using Mostrar.Application.Paging;
using Mostrar.Application.Purchase;
using Mostrar.Application.Records;
using Mostrar.Application.Search;
using Mostrar.Domain.Common;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Purchase;
using Mostrar.Domain.Records;
using Mostrar.Domain.Tax;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;

namespace Mostrar.Infrastructure.Purchase;

/// <summary>Supplier bills (task 4.3, spec §10). Rules: see <see cref="SupplierBill"/> and PayablesContracts.</summary>
internal sealed class SupplierBillService(
    AppDbContext db,
    ICurrentUser currentUser,
    ICurrentPermissions permissions,
    IActivityRecorder activity,
    IClock clock,
    ITextSearch search,
    IExcelExporter exporter) : ISupplierBillService
{
    private static readonly Dictionary<string, Expression<Func<SupplierBill, object?>>> Sortable = new(StringComparer.OrdinalIgnoreCase)
    {
        ["billNo"] = b => b.BillNo,
        ["billDate"] = b => b.BillDate,
        ["dueDate"] = b => b.DueDate,
        ["grandTotal"] = b => b.GrandTotal,
        ["balance"] = b => b.GrandTotal - b.AmountPaid,
        ["status"] = b => b.Status,
    };

    public async Task<PagedResult<SupplierBillListItemDto>> ListAsync(PageRequest request, SupplierBillListFilter filter, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        return await Rows(me, request, filter).ToPagedResultAsync(request, cancellationToken).ConfigureAwait(false);
    }

    public async Task<ExportFile> ExportAsync(PageRequest request, SupplierBillListFilter filter, string? columns, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var rows = await Rows(me, request, filter).ToExportRowsAsync(cancellationToken).ConfigureAwait(false);
        return exporter.Build("Supplier bills", ExportRules.Pick(SupplierBillExport.Columns, columns), rows);
    }

    private IQueryable<SupplierBillListItemDto> Rows(EffectivePermissions me, PageRequest request, SupplierBillListFilter filter)
    {
        ArgumentNullException.ThrowIfNull(request);
        ArgumentNullException.ThrowIfNull(filter);
        // IgnoreQueryFilters on the name look-ups below switches the soft-delete filter off for the whole query, so it is repeated here.
        var query = Visible(me).AsNoTracking().Where(b => !b.IsDeleted);
        if (!string.IsNullOrWhiteSpace(filter.Status))
        {
            if (string.Equals(filter.Status, "unpaid", StringComparison.OrdinalIgnoreCase))
            {
                query = query.Where(b => b.Status == SupplierBillStatus.Open || b.Status == SupplierBillStatus.PartPaid);
            }
            else
            {
                var wanted = Enum.TryParse<SupplierBillStatus>(filter.Status, ignoreCase: true, out var s) && Enum.IsDefined(s)
                    ? s
                    : throw new InputValidationException("status", "Choose a status.");
                query = query.Where(b => b.Status == wanted);
            }
        }

        if (filter.SupplierId is { } supplierId)
        {
            query = query.Where(b => b.SupplierId == supplierId);
        }

        if (filter.From is { } from)
        {
            query = query.Where(b => b.BillDate >= from);
        }

        if (filter.To is { } to)
        {
            query = query.Where(b => b.BillDate <= to);
        }

        var suppliers = db.Suppliers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        var receipts = db.GoodsReceipts.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        query = search.Apply(query, request.Search, b => b.BillNo, b => suppliers.Where(s => s.Id == b.SupplierId).Select(s => s.Name).FirstOrDefault())
            .ApplySort(request.Sort, Sortable, "-billDate");
        return query.Select(b => new SupplierBillListItemDto(b.Id, b.SupplierId,
            suppliers.Where(s => s.Id == b.SupplierId).Select(s => s.Name).FirstOrDefault() ?? string.Empty,
            b.BillNo, b.BillDate, b.DueDate,
            receipts.Where(g => g.Id == b.GoodsReceiptId).Select(g => g.Number).FirstOrDefault(),
            b.GrandTotal, b.GrandTotal - b.AmountPaid, b.Status.ToString()));
    }

    public async Task<SupplierBillOptionsDto> OptionsAsync(CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var suppliers = await db.Suppliers.AsNoTracking().OrderBy(s => s.Name)
            .Select(s => new BillSupplierOptionDto(s.Id, s.Name, s.StateCode, s.PaymentTermsDays, s.IsActive)).ToListAsync(cancellationToken).ConfigureAwait(false);
        var percents = await db.TaxRates.AsNoTracking().Where(r => r.IsActive).OrderBy(r => r.RatePercent).Select(r => r.RatePercent).ToListAsync(cancellationToken).ConfigureAwait(false);
        var billed = db.SupplierBills.AsNoTracking().Where(b => !b.IsDeleted && b.Status != SupplierBillStatus.Cancelled && b.GoodsReceiptId != null).Select(b => b.GoodsReceiptId!.Value);
        var names = db.Suppliers.AsNoTracking();
        var receipts = await db.GoodsReceipts.WithinScope(me, Permissions.GoodsReceipts).AsNoTracking()
            .Where(g => !g.IsDeleted && g.Status == GoodsReceiptStatus.Posted && !billed.Contains(g.Id))
            .OrderByDescending(g => g.Id)
            .Select(g => new BillableReceiptDto(g.Id, g.Number, g.SupplierId, names.Where(s => s.Id == g.SupplierId).Select(s => s.Name).FirstOrDefault()!))
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        return new SupplierBillOptionsDto(suppliers, percents, receipts);
    }

    public async Task<BillFromReceiptDto> FromReceiptAsync(long goodsReceiptId, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var grn = await db.GoodsReceipts.WithinScope(me, Permissions.GoodsReceipts).AsNoTracking().SingleOrDefaultAsync(g => g.Id == goodsReceiptId, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That goods receipt was not found.");
        if (grn.Status != GoodsReceiptStatus.Posted)
        {
            throw new BusinessRuleException("Only a posted goods receipt can be billed.");
        }

        await EnsureNotBilledAsync(goodsReceiptId, null, cancellationToken).ConfigureAwait(false);
        var supplier = await db.Suppliers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(s => s.Id == grn.SupplierId).Select(s => s.Name)
            .FirstAsync(cancellationToken).ConfigureAwait(false);
        var rows = await db.GoodsReceiptLines.AsNoTracking().Where(l => l.GoodsReceiptId == grn.Id && l.AcceptedQuantity > 0m).OrderBy(l => l.SortOrder)
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var materialIds = rows.Select(l => l.MaterialId).Distinct().ToList();
        var materials = await db.Materials.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(m => materialIds.Contains(m.Id))
            .Select(m => new
            {
                m.Id,
                m.Name,
                Hsn = db.HsnCodes.Where(h => h.Id == m.HsnCodeId).Select(h => h.Code).FirstOrDefault(),
                Gst = db.TaxRates.Where(r => r.Id == m.TaxRateId).Select(r => (decimal?)r.RatePercent).FirstOrDefault(),
            })
            .ToDictionaryAsync(m => m.Id, cancellationToken).ConfigureAwait(false);
        var lines = rows.Select(l =>
        {
            var m = materials[l.MaterialId];
            return new SaveSupplierBillLineRequest(m.Name, m.Hsn, l.AcceptedQuantity, l.Rate, m.Gst ?? 0m);
        }).ToList();
        return new BillFromReceiptDto(grn.Id, grn.Number, grn.SupplierId, supplier, grn.SupplierInvoiceNo, grn.SupplierInvoiceDate, lines);
    }

    public async Task<SupplierBillDto> GetAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var bill = await Visible(me).AsNoTracking().SingleOrDefaultAsync(b => b.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That supplier bill was not found.");
        return await ToDtoAsync(me, bill, cancellationToken).ConfigureAwait(false);
    }

    public async Task<SupplierBillDto> CreateAsync(SaveSupplierBillRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        // One save at a time for the supplier (task H.1): the goods receipt and the bill number are checked inside the lock.
        await using var tx = await MoneyLock.BeginForSupplierAsync(db, request.SupplierId, cancellationToken).ConfigureAwait(false);
        var check = await CheckAsync(request, null, cancellationToken).ConfigureAwait(false);
        var bill = new SupplierBill(currentUser.UserId);
        DomainRules.Apply(() =>
        {
            bill.Update(request.SupplierId, request.BillNo, request.BillDate, check.DueDate, request.GoodsReceiptId, check.SupplierState, check.OurState, request.Notes);
            bill.SetTotals(check.Totals);
        });

        db.SupplierBills.Add(bill);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        SyncLines(bill.Id, [], request.Lines, check.Totals);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(bill.Id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<SupplierBillDto> UpdateAsync(long id, SaveSupplierBillRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        // The lock of the supplier the bill will have is enough: the checks look only at that supplier's bills and receipts. A payment
        // that holds the old supplier's lock changes this bill's Version, so one of the two is refused. One lock can never deadlock.
        await using var tx = await MoneyLock.BeginForSupplierAsync(db, request.SupplierId, cancellationToken).ConfigureAwait(false);
        var bill = await FindAsync(me, id, request.Version, cancellationToken).ConfigureAwait(false);
        if (!bill.IsEditable)
        {
            throw new BusinessRuleException("A bill with a payment on it, or a cancelled bill, cannot be changed. Cancel the payment first.");
        }

        var check = await CheckAsync(request, id, cancellationToken).ConfigureAwait(false);
        var existing = await db.SupplierBillLines.Where(l => l.SupplierBillId == id).OrderBy(l => l.SortOrder).ToListAsync(cancellationToken).ConfigureAwait(false);
        DomainRules.Apply(() =>
        {
            bill.Update(request.SupplierId, request.BillNo, request.BillDate, check.DueDate, request.GoodsReceiptId, check.SupplierState, check.OurState, request.Notes);
            bill.SetTotals(check.Totals);
        });
        SyncLines(id, existing, request.Lines, check.Totals);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<SupplierBillDto> CancelAsync(long id, CancelSupplierBillRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var bill = await FindAsync(me, id, request.Version, cancellationToken).ConfigureAwait(false);
        var reason = request.Reason!.Trim();
        DomainRules.Apply(() => bill.Cancel(reason));
        activity.Add(SupplierBill.RecordKey, id, ActivityKind.StatusChange, $"Cancelled: {reason}");
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    private sealed record Checked(DateOnly DueDate, string SupplierState, string OurState, GstTotals Totals);

    /// <summary>Checks the header and lines and works out the due date and the GST.</summary>
    private async Task<Checked> CheckAsync(SaveSupplierBillRequest request, long? billId, CancellationToken cancellationToken)
    {
        if (request.BillDate > IndiaTime.DateOf(clock.UtcNow))
        {
            throw new InputValidationException("billDate", "The bill date cannot be in the future.");
        }

        var supplier = await db.Suppliers.AsNoTracking()
            .Where(s => s.Id == request.SupplierId && (s.IsActive || (billId != null && db.SupplierBills.Any(b => b.Id == billId && b.SupplierId == s.Id))))
            .Select(s => new { s.StateCode, s.PaymentTermsDays }).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
            ?? throw new InputValidationException("supplierId", "Choose the supplier.");

        var billNo = request.BillNo.Trim();
        var others = await db.SupplierBills.AsNoTracking()
            .Where(b => b.SupplierId == request.SupplierId && b.Status != SupplierBillStatus.Cancelled && b.Id != billId).Select(b => b.BillNo)
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        if (others.Any(n => string.Equals(n, billNo, StringComparison.OrdinalIgnoreCase)))
        {
            throw new InputValidationException("billNo", "This supplier already has a bill with that number.");
        }

        if (request.GoodsReceiptId is { } grnId)
        {
            var grn = await db.GoodsReceipts.AsNoTracking().Where(g => g.Id == grnId).Select(g => new { g.SupplierId, g.Status }).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
                ?? throw new InputValidationException("goodsReceiptId", "Choose a goods receipt.");
            if (grn.Status != GoodsReceiptStatus.Posted || grn.SupplierId != request.SupplierId)
            {
                throw new InputValidationException("goodsReceiptId", "Choose a posted goods receipt of this supplier.");
            }

            await EnsureNotBilledAsync(grnId, billId, cancellationToken).ConfigureAwait(false);
        }

        // A line's GST % is one of the active rates, or one the bill already carries (a rate switched off later).
        var active = await db.TaxRates.AsNoTracking().Where(r => r.IsActive).Select(r => r.RatePercent).ToListAsync(cancellationToken).ConfigureAwait(false);
        var kept = billId is null
            ? []
            : await db.SupplierBillLines.AsNoTracking().Where(l => l.SupplierBillId == billId).Select(l => l.GstPercent).ToListAsync(cancellationToken).ConfigureAwait(false);
        for (var i = 0; i < request.Lines.Count; i++)
        {
            if (!active.Contains(request.Lines[i].GstPercent) && !kept.Contains(request.Lines[i].GstPercent))
            {
                throw new InputValidationException($"lines[{i}].gstPercent", "Choose the GST rate.");
            }
        }

        var ourState = await OurStateAsync(currentUser.BranchId, cancellationToken).ConfigureAwait(false);
        var roundOff = await db.Companies.AsNoTracking().Where(c => c.Id == db.CurrentCompanyId).Select(c => c.RoundOff).FirstAsync(cancellationToken).ConfigureAwait(false);
        var totals = GstCalculator.Calculate(supplier.StateCode, ourState,
            request.Lines.Select(l => new GstLineInput(l.Quantity, l.Rate, 0m, l.GstPercent)), [], roundOff);
        var due = request.DueDate ?? request.BillDate.AddDays(supplier.PaymentTermsDays ?? 0);
        if (due < request.BillDate)
        {
            throw new InputValidationException("dueDate", "The due date cannot be before the bill date.");
        }

        return new Checked(due, supplier.StateCode, ourState, totals);
    }

    private async Task EnsureNotBilledAsync(long goodsReceiptId, long? exceptBillId, CancellationToken cancellationToken)
    {
        if (await db.SupplierBills.AsNoTracking().AnyAsync(b => b.GoodsReceiptId == goodsReceiptId && b.Status != SupplierBillStatus.Cancelled && b.Id != exceptBillId, cancellationToken).ConfigureAwait(false))
        {
            throw new BusinessRuleException("This goods receipt already has a supplier bill. Cancel that bill first.");
        }
    }

    /// <summary>The branch's state, else the company's: where the goods are delivered.</summary>
    private async Task<string> OurStateAsync(long? branchId, CancellationToken cancellationToken) =>
        (branchId is null
            ? null
            : await db.Branches.AsNoTracking().Where(b => b.Id == branchId).Select(b => b.StateCode).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false))
        ?? await db.Companies.AsNoTracking().Where(c => c.Id == db.CurrentCompanyId).Select(c => c.StateCode).FirstAsync(cancellationToken).ConfigureAwait(false);

    /// <summary>Updates the stored lines by position; extra old rows are removed.</summary>
    private void SyncLines(long billId, List<SupplierBillLine> existing, IReadOnlyList<SaveSupplierBillLineRequest> lines, GstTotals totals)
    {
        for (var i = 0; i < lines.Count; i++)
        {
            SupplierBillLine line;
            if (i < existing.Count)
            {
                line = existing[i];
            }
            else
            {
                line = new SupplierBillLine(billId, i);
                db.SupplierBillLines.Add(line);
            }

            var d = lines[i];
            DomainRules.Apply(() => line.Set(d.Description, d.HsnCode, d.Quantity, d.Rate, totals.Lines[i]));
        }

        db.SupplierBillLines.RemoveRange(existing.Skip(lines.Count));
    }

    private async Task<SupplierBillDto> ToDtoAsync(EffectivePermissions me, SupplierBill bill, CancellationToken cancellationToken)
    {
        var supplier = await db.Suppliers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(s => s.Id == bill.SupplierId).Select(s => s.Name)
            .FirstAsync(cancellationToken).ConfigureAwait(false);
        var grnNumber = bill.GoodsReceiptId is { } gid
            ? await db.GoodsReceipts.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(g => g.Id == gid).Select(g => g.Number).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
            : null;
        var rows = await db.SupplierBillLines.AsNoTracking().Where(l => l.SupplierBillId == bill.Id).OrderBy(l => l.SortOrder).ToListAsync(cancellationToken).ConfigureAwait(false);
        var lines = rows.Select(l =>
        {
            var gst = l.Cgst + l.Sgst + l.Igst;
            return new SupplierBillLineDto(l.Description, l.HsnCode, l.Quantity, l.Rate, l.GstPercent, l.Taxable, gst, l.Taxable + gst);
        }).ToList();
        var payments = await (
                from a in db.SupplierPaymentAllocations.AsNoTracking()
                join p in db.SupplierPayments.AsNoTracking() on a.SupplierPaymentId equals p.Id
                where a.SupplierBillId == bill.Id && !a.IsDeleted && p.Status == SupplierPaymentStatus.Paid
                orderby p.PaymentDate, p.Id
                select new BillPaymentDto(p.Id, p.Number, p.PaymentDate, a.Amount))
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var totals = new PurchaseOrderTotalsDto(bill.SupplierStateCode != bill.OurStateCode, bill.Taxable, bill.Cgst, bill.Sgst, bill.Igst, bill.RoundOff, bill.GrandTotal, AmountInWords.Rupees(bill.GrandTotal));
        return new SupplierBillDto(bill.Id, bill.SupplierId, supplier, bill.BillNo, bill.BillDate, bill.DueDate, bill.GoodsReceiptId, grnNumber, bill.Notes, bill.Status.ToString(),
            bill.CancelReason, lines, totals, bill.AmountPaid, bill.Balance, payments,
            CanEdit: me.Can(Permissions.SupplierBills, PermissionActions.Edit) && bill.IsEditable,
            CanCancel: me.Can(Permissions.SupplierBills, PermissionActions.Delete) && bill.IsEditable,
            CanPay: me.Can(Permissions.SupplierPayments, PermissionActions.Create) && bill.IsLive,
            bill.Version);
    }

    private async Task<SupplierBill> FindAsync(EffectivePermissions me, long id, int? version, CancellationToken cancellationToken)
    {
        var bill = await Visible(me).SingleOrDefaultAsync(b => b.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That supplier bill was not found.");
        Concurrency.Expect(db, bill, version);
        return bill;
    }

    private IQueryable<SupplierBill> Visible(EffectivePermissions me) => db.SupplierBills.WithinScope(me, Permissions.SupplierBills);
}

/// <summary>Supplier bills have Activity and Attachments (a photo of the supplier's bill goes here).</summary>
internal sealed class SupplierBillRecordType(AppDbContext db, ICurrentPermissions permissions) : IRecordType
{
    public string Key => SupplierBill.RecordKey;

    public string ScreenKey => Permissions.SupplierBills;

    public async Task<bool> IsVisibleAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        return await db.SupplierBills.WithinScope(me, Permissions.SupplierBills).AnyAsync(b => b.Id == id, cancellationToken).ConfigureAwait(false);
    }
}

/// <summary>Top-bar search: supplier bills by the supplier's bill number or supplier name.</summary>
internal sealed class SupplierBillSearchProvider(AppDbContext db, ICurrentPermissions permissions, ITextSearch search) : IGlobalSearchProvider
{
    public string Group => "Supplier bills";

    public int Order => 86;

    public async Task<IReadOnlyList<SearchHitDto>> SearchAsync(string term, int take, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        if (!me.Can(Permissions.SupplierBills, PermissionActions.View))
        {
            return [];
        }

        var suppliers = db.Suppliers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        var rows = await search.Apply(db.SupplierBills.WithinScope(me, Permissions.SupplierBills).AsNoTracking().Where(b => !b.IsDeleted), term, b => b.BillNo,
                b => suppliers.Where(s => s.Id == b.SupplierId).Select(s => s.Name).FirstOrDefault())
            .OrderByDescending(b => b.Id).Take(take)
            .Select(b => new { b.Id, b.BillNo, Supplier = suppliers.Where(s => s.Id == b.SupplierId).Select(s => s.Name).FirstOrDefault() })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        return [.. rows.Select(r => new SearchHitDto(r.BillNo, r.Supplier ?? string.Empty, $"/supplier-bills/{r.Id}"))];
    }
}
