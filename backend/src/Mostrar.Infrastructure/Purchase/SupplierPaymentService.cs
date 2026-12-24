using System.Globalization;
using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Authorization;
using Mostrar.Application.Crm;
using Mostrar.Application.Errors;
using Mostrar.Application.Exporting;
using Mostrar.Application.Numbering;
using Mostrar.Application.Paging;
using Mostrar.Application.Purchase;
using Mostrar.Application.Records;
using Mostrar.Application.Sales;
using Mostrar.Application.Search;
using Mostrar.Domain.Common;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Masters;
using Mostrar.Domain.Numbering;
using Mostrar.Domain.Purchase;
using Mostrar.Domain.Records;
using Mostrar.Domain.Sales;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;

namespace Mostrar.Infrastructure.Purchase;

/// <summary>Supplier payments, split over the supplier's open bills (task 4.3, spec §10). Rules: see <see cref="SupplierPayment"/>.</summary>
internal sealed class SupplierPaymentService(
    AppDbContext db,
    ICurrentUser currentUser,
    ICurrentPermissions permissions,
    INumberingService numbering,
    IActivityRecorder activity,
    IClock clock,
    ITextSearch search,
    IExcelExporter exporter) : ISupplierPaymentService
{
    private static readonly Dictionary<string, Expression<Func<SupplierPayment, object?>>> Sortable = new(StringComparer.OrdinalIgnoreCase)
    {
        ["number"] = p => p.Id, // numbers are given in order; text would sort "SP/0010" before "SP/9"
        ["paymentDate"] = p => p.PaymentDate,
        ["amount"] = p => p.Amount,
        ["status"] = p => p.Status,
    };

    public async Task<PagedResult<SupplierPaymentListItemDto>> ListAsync(PageRequest request, SupplierPaymentListFilter filter, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        return await Rows(me, request, filter).ToPagedResultAsync(request, cancellationToken).ConfigureAwait(false);
    }

    public async Task<ExportFile> ExportAsync(PageRequest request, SupplierPaymentListFilter filter, string? columns, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var rows = await Rows(me, request, filter).ToExportRowsAsync(cancellationToken).ConfigureAwait(false);
        return exporter.Build("Supplier payments", ExportRules.Pick(SupplierPaymentExport.Columns, columns), rows);
    }

    private IQueryable<SupplierPaymentListItemDto> Rows(EffectivePermissions me, PageRequest request, SupplierPaymentListFilter filter)
    {
        ArgumentNullException.ThrowIfNull(request);
        ArgumentNullException.ThrowIfNull(filter);
        var query = Visible(me).AsNoTracking().Where(p => !p.IsDeleted);
        if (!string.IsNullOrWhiteSpace(filter.Status))
        {
            var wanted = Enum.TryParse<SupplierPaymentStatus>(filter.Status, ignoreCase: true, out var s) && Enum.IsDefined(s)
                ? s
                : throw new InputValidationException("status", "Choose a status.");
            query = query.Where(p => p.Status == wanted);
        }

        if (filter.SupplierId is { } supplierId)
        {
            query = query.Where(p => p.SupplierId == supplierId);
        }

        if (filter.From is { } from)
        {
            query = query.Where(p => p.PaymentDate >= from);
        }

        if (filter.To is { } to)
        {
            query = query.Where(p => p.PaymentDate <= to);
        }

        var suppliers = db.Suppliers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        var modes = db.MasterItems.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        query = search.Apply(query, request.Search, p => p.Number, p => p.Reference, p => suppliers.Where(s => s.Id == p.SupplierId).Select(s => s.Name).FirstOrDefault())
            .ApplySort(request.Sort, Sortable, "-number");
        return query.Select(p => new SupplierPaymentListItemDto(p.Id, p.Number, p.PaymentDate, p.SupplierId,
            suppliers.Where(s => s.Id == p.SupplierId).Select(s => s.Name).FirstOrDefault() ?? string.Empty,
            modes.Where(m => m.Id == p.PaymentModeId).Select(m => m.Name).FirstOrDefault() ?? string.Empty,
            p.Reference, p.Amount, p.Status.ToString()));
    }

    public async Task<ReceiptOptionsDto> OptionsAsync(CancellationToken cancellationToken)
    {
        var modes = await db.MasterItems.AsNoTracking().Where(m => m.List == MasterList.PaymentMode && m.IsActive)
            .OrderBy(m => m.Name).Select(m => new { m.Id, m.Name }).ToListAsync(cancellationToken).ConfigureAwait(false);
        var banks = await db.BankAccounts.AsNoTracking().OrderBy(b => b.BankName).Select(b => new { b.Id, b.BankName, b.AccountNumber })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        return new ReceiptOptionsDto(
            [.. modes.Select(m => new OptionDto(m.Id, m.Name))],
            [.. modes.Where(m => IsCash(m.Name)).Select(m => m.Id)],
            [.. banks.Select(b => new BankAccountOptionDto(b.Id, BankLabel(b.BankName, b.AccountNumber)))]);
    }

    public async Task<SupplierPaymentDto> GetAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var p = await Visible(me).AsNoTracking().SingleOrDefaultAsync(x => x.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That supplier payment was not found.");
        var supplier = await db.Suppliers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(s => s.Id == p.SupplierId).Select(s => s.Name)
            .FirstAsync(cancellationToken).ConfigureAwait(false);
        var mode = await db.MasterItems.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(m => m.Id == p.PaymentModeId).Select(m => m.Name)
            .FirstAsync(cancellationToken).ConfigureAwait(false);
        var bank = p.BankAccountId is { } bankId
            ? await db.BankAccounts.AsNoTracking().Where(b => b.Id == bankId).Select(b => new { b.BankName, b.AccountNumber }).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
            : null;

        // A cancelled payment keeps no allocations (they are removed), so only a live payment lists its bills.
        var bills = await (
                from a in db.SupplierPaymentAllocations.AsNoTracking()
                join b in db.SupplierBills.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking() on a.SupplierBillId equals b.Id
                where a.SupplierPaymentId == id && !a.IsDeleted
                orderby b.DueDate, b.Id
                select new PaidBillDto(b.Id, b.BillNo, b.BillDate, a.Amount))
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        return new SupplierPaymentDto(p.Id, p.Number, p.PaymentDate, p.SupplierId, supplier, mode, p.Reference,
            bank is null ? null : BankLabel(bank.BankName, bank.AccountNumber), p.Amount, p.Status.ToString(), p.CancelReason, bills,
            CanCancel: me.Can(Permissions.SupplierPayments, PermissionActions.Delete) && p.Status == SupplierPaymentStatus.Paid,
            p.Version);
    }

    public async Task<SupplierPaymentDto> PayAsync(PaySupplierRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        await using var tx = await MoneyLock.BeginForSupplierAsync(db, request.SupplierId, cancellationToken).ConfigureAwait(false);
        if (await SavedBeforeAsync(request, cancellationToken).ConfigureAwait(false) is { } first)
        {
            return first;
        }

        if (!await db.Suppliers.AsNoTracking().AnyAsync(s => s.Id == request.SupplierId, cancellationToken).ConfigureAwait(false))
        {
            throw new NotFoundException("That supplier was not found.");
        }

        var mode = await CheckPaymentAsync(request.PaymentDate, request.PaymentModeId, request.BankAccountId, cancellationToken).ConfigureAwait(false);
        var wanted = request.Allocations.Select((a, i) => (a, i)).Where(x => x.a.Amount > 0).ToList();
        if (wanted.Count == 0)
        {
            throw new InputValidationException("allocations", "Set the payment against at least one bill.");
        }

        if (wanted.Select(x => x.a.BillId).Distinct().Count() != wanted.Count)
        {
            throw new InputValidationException("allocations", "Each bill can be listed only once.");
        }

        var allocated = wanted.Sum(x => x.a.Amount);
        if (allocated != request.Amount)
        {
            throw new InputValidationException("amount", $"The amount must equal what is set against the bills (₹{Money(allocated)}). A payment cannot be kept as supplier credit.");
        }

        var billIds = wanted.Select(x => x.a.BillId).ToList();
        var bills = await db.SupplierBills.WithinScope(me, Permissions.SupplierPayments).Where(b => billIds.Contains(b.Id)).ToDictionaryAsync(b => b.Id, cancellationToken).ConfigureAwait(false);
        foreach (var (a, i) in wanted)
        {
            if (!bills.TryGetValue(a.BillId, out var bill) || bill.SupplierId != request.SupplierId || !bill.IsLive)
            {
                throw new InputValidationException($"allocations[{i}].billId", bill?.SupplierId == request.SupplierId
                    ? $"Bill {bill.BillNo} is no longer open. Set the money against another bill."
                    : "Choose an open bill of this supplier.");
            }

            if (a.Amount > bill.Balance)
            {
                throw new InputValidationException($"allocations[{i}].amount", $"Only ₹{Money(bill.Balance)} is owed on bill {bill.BillNo}.");
            }
        }

        var branchId = bills[wanted[0].a.BillId].BranchId ?? currentUser.BranchId;
        var payment = DomainRules.Apply(() => new SupplierPayment(branchId, request.SupplierId, currentUser.UserId, request.PaymentDate, request.PaymentModeId, request.Reference,
            request.BankAccountId, request.Amount) { ClientKey = request.ClientKey });
        db.SupplierPayments.Add(payment);
        payment.SetNumber(await numbering.NextAsync(DocumentType.SupplierPayment, branchId, cancellationToken).ConfigureAwait(false));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        foreach (var (a, _) in wanted)
        {
            var bill = bills[a.BillId];
            db.SupplierPaymentAllocations.Add(new SupplierPaymentAllocation(payment.Id, bill.Id, a.Amount));
            DomainRules.Apply(() => bill.AddPaid(a.Amount));
            activity.Add(SupplierBill.RecordKey, bill.Id, ActivityKind.Note, $"Payment {payment.Number}: ₹{Money(a.Amount)} paid by {mode}. Now {bill.Status}.");
        }

        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);

        return await GetAsync(payment.Id, cancellationToken).ConfigureAwait(false);
    }

    /// <summary>Task F.45: the same payment sent again because the first answer got lost (see ReceiptService).</summary>
    private async Task<SupplierPaymentDto?> SavedBeforeAsync(PaySupplierRequest request, CancellationToken cancellationToken)
    {
        if (request.ClientKey is not { } key
            || await db.SupplierPayments.AsNoTracking().FirstOrDefaultAsync(p => p.ClientKey == key && p.CreatedById == currentUser.UserId, cancellationToken).ConfigureAwait(false) is not { } first)
        {
            return null;
        }

        var cancelled = first.Status == SupplierPaymentStatus.Cancelled;
        if (!cancelled && first.SupplierId == request.SupplierId && first.PaymentDate == request.PaymentDate && first.PaymentModeId == request.PaymentModeId
            && first.BankAccountId == request.BankAccountId && first.Amount == request.Amount && first.Reference == TextRules.Optional(request.Reference, SupplierPayment.ReferenceMaxLength))
        {
            var saved = await db.SupplierPaymentAllocations.AsNoTracking().Where(a => a.SupplierPaymentId == first.Id).Select(a => new BillAllocationRequest(a.SupplierBillId, a.Amount))
                .ToListAsync(cancellationToken).ConfigureAwait(false);
            if (saved.ToHashSet().SetEquals(request.Allocations.Where(a => a.Amount > 0)))
            {
                return await GetAsync(first.Id, cancellationToken).ConfigureAwait(false);
            }
        }

        throw MoneyLock.AlreadySaved($"payment {first.Number}", first.Amount, first.PaymentDate, cancelled ? "cancelled" : null);
    }

    public async Task<SupplierPaymentDto> CancelAsync(long id, CancelSupplierPaymentRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var payment = await Visible(me).SingleOrDefaultAsync(p => p.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That supplier payment was not found.");
        Concurrency.Expect(db, payment, request.Version);
        var reason = request.Reason!.Trim();
        DomainRules.Apply(() => payment.Cancel(reason));

        // What the payment paid is taken back; the bills go back to Open or Part paid.
        var allocations = await db.SupplierPaymentAllocations.Where(a => a.SupplierPaymentId == id).ToListAsync(cancellationToken).ConfigureAwait(false);
        var billIds = allocations.Select(a => a.SupplierBillId).Distinct().ToList();
        var bills = await db.SupplierBills.Where(b => billIds.Contains(b.Id)).ToListAsync(cancellationToken).ConfigureAwait(false);
        foreach (var bill in bills)
        {
            var paid = allocations.Where(a => a.SupplierBillId == bill.Id).Sum(a => a.Amount);
            DomainRules.Apply(() => bill.AddPaid(-paid));
            activity.Add(SupplierBill.RecordKey, bill.Id, ActivityKind.Note, $"Payment {payment.Number} cancelled ({reason}): ₹{Money(paid)} no longer paid. Now {bill.Status}.");
        }

        db.SupplierPaymentAllocations.RemoveRange(allocations);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    /// <summary>Date not in the future, an active payment mode, and a bank account unless the mode is Cash. Returns the mode's name.</summary>
    private async Task<string> CheckPaymentAsync(DateOnly date, long modeId, long? bankAccountId, CancellationToken cancellationToken)
    {
        if (date > IndiaTime.DateOf(clock.UtcNow))
        {
            throw new InputValidationException("paymentDate", "The date cannot be in the future.");
        }

        var mode = await db.MasterItems.AsNoTracking().Where(m => m.Id == modeId && m.List == MasterList.PaymentMode && m.IsActive)
            .Select(m => m.Name).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
            ?? throw new InputValidationException("paymentModeId", "Choose how it was paid.");
        if (bankAccountId is null && !IsCash(mode))
        {
            throw new InputValidationException("bankAccountId", "Choose the bank account the money came from.");
        }

        if (bankAccountId is { } bankId && !await db.BankAccounts.AnyAsync(b => b.Id == bankId, cancellationToken).ConfigureAwait(false))
        {
            throw new InputValidationException("bankAccountId", "Choose a bank account from the list.");
        }

        return mode;
    }

    // shortcut: "no bank account needed" is decided by the mode being named Cash (same as receipts); when the lists get a flag for it, use that.
    private static bool IsCash(string modeName) => string.Equals(modeName, "Cash", StringComparison.OrdinalIgnoreCase);

    private static string BankLabel(string bankName, string? accountNumber) =>
        accountNumber is { Length: > 4 } n ? $"{bankName} · …{n[^4..]}" : bankName;

    private static string Money(decimal value) => value.ToString("N2", CultureInfo.InvariantCulture);

    private IQueryable<SupplierPayment> Visible(EffectivePermissions me) => db.SupplierPayments.WithinScope(me, Permissions.SupplierPayments);
}

/// <summary>Supplier payments have Activity and Attachments (a bank advice or cheque photo).</summary>
internal sealed class SupplierPaymentRecordType(AppDbContext db, ICurrentPermissions permissions) : IRecordType
{
    public string Key => SupplierPayment.RecordKey;

    public string ScreenKey => Permissions.SupplierPayments;

    public async Task<bool> IsVisibleAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        return await db.SupplierPayments.WithinScope(me, Permissions.SupplierPayments).AnyAsync(p => p.Id == id, cancellationToken).ConfigureAwait(false);
    }
}
