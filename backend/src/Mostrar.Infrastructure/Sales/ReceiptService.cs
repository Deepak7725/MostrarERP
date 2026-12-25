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
using Mostrar.Application.Records;
using Mostrar.Application.Sales;
using Mostrar.Application.Search;
using Mostrar.Domain.Common;
using Mostrar.Domain.Crm;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Masters;
using Mostrar.Domain.Numbering;
using Mostrar.Domain.Organisation;
using Mostrar.Domain.Records;
using Mostrar.Domain.Sales;
using Mostrar.Domain.Tax;
using Mostrar.Domain.Workflow;
using Mostrar.Infrastructure.Documents;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;

namespace Mostrar.Infrastructure.Sales;

/// <summary>
/// Advance receipts against orders (task 2.1) and payments against invoices (task 4.2), spec §10. Rules decided 28 Nov 2026:
/// see <see cref="Receipt"/> and CollectionContracts.
/// </summary>
internal sealed class ReceiptService(
    AppDbContext db,
    ICurrentPermissions permissions,
    INumberingService numbering,
    IActivityRecorder activity,
    IClock clock,
    ICurrentUser user,
    ITextSearch search,
    IExcelExporter exporter,
    Files.DocumentCopies copies) : IReceiptService
{
    private static readonly Dictionary<string, Expression<Func<Receipt, object?>>> Sortable = new(StringComparer.OrdinalIgnoreCase)
    {
        ["number"] = r => r.Id, // numbers are given in order; text would sort "RC/0010" before "RC/9"
        ["receiptDate"] = r => r.ReceiptDate,
        ["amount"] = r => r.Amount,
        ["status"] = r => r.Status,
    };

    private const string DefaultSort = "-number";

    private sealed record Row(
        Receipt R, string? OrderNumber, SalesOrderStatus? OrderStatus, string CustomerName, string Mode, string? BankName, string? BankAccountNumber, string? ReceivedBy, string? RefundMode);

    public async Task<PagedResult<ReceiptDto>> ListAsync(PageRequest request, ReceiptListFilter filter, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var page = await Rows(me, request, filter).ToPagedResultAsync(request, cancellationToken).ConfigureAwait(false);
        return new PagedResult<ReceiptDto>(await ToDtosAsync(me, page.Items, cancellationToken).ConfigureAwait(false), page.Total, page.Page, page.PageSize);
    }

    public async Task<ExportFile> ExportAsync(PageRequest request, ReceiptListFilter filter, string? columns, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var picked = ExportRules.Pick(ReceiptExport.Columns, columns);
        var rows = await Rows(me, request, filter).ToExportRowsAsync(cancellationToken).ConfigureAwait(false);
        return exporter.Build("Receipts", picked, await ToDtosAsync(me, rows, cancellationToken).ConfigureAwait(false));
    }

    private IQueryable<Row> Rows(EffectivePermissions me, PageRequest request, ReceiptListFilter filter, long? id = null)
    {
        ArgumentNullException.ThrowIfNull(request);
        ArgumentNullException.ThrowIfNull(filter);
        var query = Visible(me).AsNoTracking();
        if (id is { } receiptId)
        {
            query = query.Where(r => r.Id == receiptId);
        }

        var orders = db.SalesOrders.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        var customers = db.Customers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        var modes = db.MasterItems.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        var banks = db.BankAccounts.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        var users = db.Users.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);

        if (filter.OrderId is { } orderId)
        {
            query = query.Where(r => r.SalesOrderId == orderId);
        }

        if (filter.CustomerId is { } customerId)
        {
            query = query.Where(r => r.CustomerId == customerId);
        }

        if (filter.ModeId is { } modeId)
        {
            query = query.Where(r => r.PaymentModeId == modeId);
        }

        if (filter.From is { } from)
        {
            query = query.Where(r => r.ReceiptDate >= from);
        }

        if (filter.To is { } to)
        {
            query = query.Where(r => r.ReceiptDate <= to);
        }

        if (!string.IsNullOrWhiteSpace(filter.Status) && !string.Equals(filter.Status, "all", StringComparison.OrdinalIgnoreCase))
        {
            var wanted = Enum.TryParse<ReceiptStatus>(filter.Status, ignoreCase: true, out var s) && Enum.IsDefined(s)
                ? s
                : throw new InputValidationException("status", "Choose Received or Cancelled.");
            query = query.Where(r => r.Status == wanted);
        }

        query = search.Apply(query, request.Search, r => r.Number, r => r.Reference,
                r => customers.Where(c => c.Id == r.CustomerId).Select(c => c.BusinessName).FirstOrDefault(),
                r => orders.Where(o => o.Id == r.SalesOrderId).Select(o => o.Number).FirstOrDefault())
            .ApplySort(request.Sort, Sortable, DefaultSort);

        return query.Select(r => new Row(
            r,
            orders.Where(o => o.Id == r.SalesOrderId).Select(o => o.Number).FirstOrDefault(),
            orders.Where(o => o.Id == r.SalesOrderId).Select(o => (SalesOrderStatus?)o.Status).FirstOrDefault(),
            customers.Where(c => c.Id == r.CustomerId).Select(c => c.BusinessName).FirstOrDefault() ?? string.Empty,
            modes.Where(m => m.Id == r.PaymentModeId).Select(m => m.Name).FirstOrDefault() ?? string.Empty,
            banks.Where(b => b.Id == r.BankAccountId).Select(b => b.BankName).FirstOrDefault(),
            banks.Where(b => b.Id == r.BankAccountId).Select(b => b.AccountNumber).FirstOrDefault(),
            users.Where(u => u.Id == r.CreatedById).Select(u => u.FullName).FirstOrDefault(),
            modes.Where(m => m.Id == r.RefundModeId).Select(m => m.Name).FirstOrDefault()));
    }

    /// <summary>Adds the invoices each receipt is set against and its money left as customer credit.</summary>
    private async Task<List<ReceiptDto>> ToDtosAsync(EffectivePermissions me, IReadOnlyList<Row> rows, CancellationToken cancellationToken)
    {
        var ids = rows.Select(r => r.R.Id).ToList();
        var advances = await (
                from a in db.InvoiceAdvances.AsNoTracking()
                join i in db.Invoices.AsNoTracking() on a.InvoiceId equals i.Id
                where a.ReceiptId != null && ids.Contains(a.ReceiptId.Value)
                select new { ReceiptId = a.ReceiptId!.Value, i.Number, a.Amount })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var payments = await (
                from p in db.InvoicePayments.AsNoTracking()
                join i in db.Invoices.AsNoTracking() on p.InvoiceId equals i.Id
                where p.ReceiptId != null && ids.Contains(p.ReceiptId.Value)
                select new { ReceiptId = p.ReceiptId!.Value, i.Number, p.Amount })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var uses = advances.Concat(payments).GroupBy(u => u.ReceiptId).ToDictionary(g => g.Key, g => g.ToList());
        var onOrders = (await (
                    from c in db.OrderCredits.AsNoTracking()
                    join o in db.SalesOrders.AsNoTracking() on c.SalesOrderId equals o.Id
                    where c.ReceiptId != null && ids.Contains(c.ReceiptId.Value)
                    select new { ReceiptId = c.ReceiptId!.Value, o.Number, c.Amount })
                .ToListAsync(cancellationToken).ConfigureAwait(false)).ToLookup(c => c.ReceiptId);
        var paidBack = await CustomerCredit.PaidBack(db).Where(p => p.ReceiptId != null && ids.Contains(p.ReceiptId.Value)).GroupBy(p => p.ReceiptId!.Value)
            .Select(g => new { g.Key, Amount = g.Sum(p => p.Amount) }).ToDictionaryAsync(g => g.Key, g => g.Amount, cancellationToken).ConfigureAwait(false);
        return rows.Select(x =>
        {
            var own = uses.GetValueOrDefault(x.R.Id) ?? [];
            var numbers = string.Join(", ", own.Select(u => u.Number).OfType<string>().Distinct());
            // The same sum as CustomerCredit.SourcesAsync.
            var back = paidBack.GetValueOrDefault(x.R.Id);
            var credit = x.R.Status != ReceiptStatus.Received ? 0m
                : (x.R.SalesOrderId is null || x.R.OrderCancelOutcome == ReceiptOutcome.Credit ? x.R.Amount : x.R.Released)
                    - payments.Where(p => p.ReceiptId == x.R.Id).Sum(p => p.Amount) - onOrders[x.R.Id].Sum(c => c.Amount) - back;
            var orders = string.Join(", ", onOrders[x.R.Id].Select(c => c.Number).Distinct());
            return ToDto(me, x, numbers.Length == 0 ? null : numbers, credit, orders.Length == 0 ? null : orders, back);
        }).ToList();
    }

    private static ReceiptDto ToDto(EffectivePermissions me, Row x, string? invoices, decimal credit, string? creditOnOrders, decimal paidBack)
    {
        var r = x.R;
        return new ReceiptDto(
            r.Id,
            r.Number,
            r.ReceiptDate,
            r.SalesOrderId,
            x.OrderNumber,
            r.CustomerId,
            x.CustomerName,
            x.Mode,
            r.Reference,
            x.BankName is null ? null : BankLabel(x.BankName, x.BankAccountNumber),
            r.Amount,
            r.RefundedOn is null ? r.Status.ToString() : "Refunded",
            r.CancelReason,
            r.OrderCancelOutcome?.ToString(),
            x.ReceivedBy,
            invoices,
            credit,
            r.Status == ReceiptStatus.Received && paidBack == 0m && x.OrderStatus != SalesOrderStatus.Cancelled && me.Can(Permissions.Receipts, PermissionActions.Delete),
            r.Version,
            r.RefundedOn,
            x.RefundMode,
            r.RefundReference,
            r.CanMarkRefunded && me.Can(Permissions.Receipts, PermissionActions.Create),
            creditOnOrders,
            paidBack);
    }

    internal static string BankLabel(string bankName, string? accountNumber) =>
        accountNumber is { Length: > 4 } n ? $"{bankName} · …{n[^4..]}" : bankName;

    // shortcut: "no bank account needed" is decided by the mode being named Cash; when the lists get a flag for it, use that.
    private static bool IsCash(string modeName) => string.Equals(modeName, "Cash", StringComparison.OrdinalIgnoreCase);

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

    public async Task<ReceiptDto> GetAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var row = await Rows(me, new PageRequest(), new ReceiptListFilter(null, null, null, null, null, null), id)
            .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That receipt was not found.");
        return (await ToDtosAsync(me, [row], cancellationToken).ConfigureAwait(false))[0];
    }

    public async Task<ReceiptDto> CreateAsync(CreateReceiptRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        await using var tx = await MoneyLock.BeginAsync(db, db.SalesOrders.Where(o => o.Id == request.OrderId).Select(o => o.CustomerId), cancellationToken).ConfigureAwait(false);
        if (await SavedBeforeAsync(request.ClientKey, r => r.SalesOrderId == request.OrderId, request.ReceiptDate, request.PaymentModeId, request.Reference,
            request.BankAccountId, request.Amount, null, cancellationToken).ConfigureAwait(false) is { } first)
        {
            return first;
        }

        var order = await db.SalesOrders.WithinScope(me, Permissions.Orders).SingleOrDefaultAsync(o => o.Id == request.OrderId, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That order was not found.");
        if (order.Status is SalesOrderStatus.Cancelled or SalesOrderStatus.Closed)
        {
            throw new BusinessRuleException($"A payment cannot be recorded: the order is {order.Status}.");
        }

        var mode = await CheckPaymentAsync(request.ReceiptDate, request.PaymentModeId, request.BankAccountId, cancellationToken).ConfigureAwait(false);
        var left = await OrderMoney.LeftToReceiveAsync(db, order, cancellationToken).ConfigureAwait(false);
        if (request.Amount > left)
        {
            throw new InputValidationException("amount",
                $"The total received would go above the order total ₹{Money(order.GrandTotal)}. You can receive up to ₹{Money(left)} more.");
        }

        var receipt = DomainRules.Apply(() => new Receipt(order, request.ReceiptDate, request.PaymentModeId, request.Reference, request.BankAccountId, request.Amount) { ClientKey = request.ClientKey });
        db.Receipts.Add(receipt);
        receipt.SetNumber(await numbering.NextAsync(DocumentType.Receipt, order.BranchId, cancellationToken).ConfigureAwait(false));
        activity.Add(SalesOrder.RecordKey, order.Id, ActivityKind.Note, $"Receipt {receipt.Number}: ₹{Money(receipt.Amount)} received by {mode}.");
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        if (await OrderCredits.SetAgainstRaisedInvoicesAsync(db, activity, order.Id, [(receipt.Id, null, receipt.Amount)],
            take => $"Receipt {receipt.Number}: ₹{Money(take)} received on the order by {mode}.", cancellationToken).ConfigureAwait(false))
        {
            await OrderProgress.FollowAsync(db, activity, order.Id, "money", cancellationToken).ConfigureAwait(false);
            await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        }

        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);

        return await GetAsync(receipt.Id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<ReceiptDto> ReceivePaymentAsync(ReceivePaymentRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        await using var tx = await MoneyLock.BeginAsync(db, db.Customers.Where(c => c.Id == request.CustomerId).Select(c => c.Id), cancellationToken).ConfigureAwait(false);
        if (await SavedBeforeAsync(request.ClientKey, r => r.SalesOrderId == null && r.CustomerId == request.CustomerId, request.ReceiptDate, request.PaymentModeId, request.Reference,
            request.BankAccountId, request.Amount, request.Allocations, cancellationToken).ConfigureAwait(false) is { } first)
        {
            return first;
        }

        var customer = await db.Customers.AsNoTracking().Where(c => c.Id == request.CustomerId).Select(c => new { c.Id, c.AssignedToId })
            .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That customer was not found.");
        var mode = await CheckPaymentAsync(request.ReceiptDate, request.PaymentModeId, request.BankAccountId, cancellationToken).ConfigureAwait(false);

        var wanted = request.Allocations.Select((a, i) => (a, i)).Where(x => x.a.Amount > 0).ToList();
        if (wanted.Select(x => x.a.InvoiceId).Distinct().Count() != wanted.Count)
        {
            throw new InputValidationException("allocations", "Each invoice can be listed only once.");
        }

        var allocated = wanted.Sum(x => x.a.Amount);
        if (allocated > request.Amount)
        {
            throw new InputValidationException("amount", $"The amount must cover what is set against the invoices (₹{Money(allocated)}).");
        }

        // No overpayment (owner, 2 Dec 2026): a payment cannot be more than the customer owes on raised invoices.
        var due = (await db.Invoices.AsNoTracking().Where(i => i.CustomerId == customer.Id).ToListAsync(cancellationToken).ConfigureAwait(false))
            .Where(i => i.IsLive).Sum(i => i.Balance);
        if (request.Amount > due)
        {
            throw new InputValidationException("amount", due > 0
                ? $"The customer owes ₹{Money(due)} on their invoices. Receive up to that amount."
                : "The customer owes nothing on their invoices, so there is nothing to receive.");
        }

        var invoiceIds = wanted.Select(x => x.a.InvoiceId).ToList();
        // In my scope, or of a customer I look after: the box lists the old salesperson's invoices too (task J.2).
        var mine = db.Invoices.WithinScope(me, Permissions.Receipts).Select(i => i.Id);
        var lookedAfter = OutstandingService.LookedAfter(db, me, Permissions.Receipts);
        var invoices = await db.Invoices.Where(i => invoiceIds.Contains(i.Id) && (mine.Contains(i.Id) || lookedAfter.Contains(i.CustomerId)))
            .ToDictionaryAsync(i => i.Id, cancellationToken).ConfigureAwait(false);
        foreach (var (a, i) in wanted)
        {
            if (!invoices.TryGetValue(a.InvoiceId, out var invoice) || invoice.CustomerId != customer.Id || !invoice.IsLive)
            {
                throw new InputValidationException($"allocations[{i}].invoiceId", invoice?.CustomerId == customer.Id && invoice.Number is not null
                    ? $"{invoice.Number} is no longer open. Set the money against another invoice."
                    : "Choose a raised invoice of this customer.");
            }

            if (a.Amount > invoice.Balance)
            {
                throw new InputValidationException($"allocations[{i}].amount", $"Only ₹{Money(invoice.Balance)} is owed on {invoice.Number}.");
            }
        }

        var branchId = wanted.Count > 0 ? invoices[wanted[0].a.InvoiceId].BranchId : user.BranchId;
        var receipt = DomainRules.Apply(() => new Receipt(branchId, customer.Id, customer.AssignedToId, request.ReceiptDate, request.PaymentModeId, request.Reference,
            request.BankAccountId, request.Amount) { ClientKey = request.ClientKey });
        var names = await InvoiceService.StatusNamesAsync(db, cancellationToken).ConfigureAwait(false);
        db.Receipts.Add(receipt);
        receipt.SetNumber(await numbering.NextAsync(DocumentType.Receipt, branchId, cancellationToken).ConfigureAwait(false));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        foreach (var (a, _) in wanted)
        {
            var invoice = invoices[a.InvoiceId];
            var from = invoice.Status;
            db.InvoicePayments.Add(new InvoicePayment(invoice.Id, receipt.Id, null, a.Amount));
            DomainRules.Apply(() => invoice.AddPaid(a.Amount));
            activity.Add(Invoice.RecordKey, invoice.Id, ActivityKind.Note, $"Receipt {receipt.Number}: ₹{Money(a.Amount)} received by {mode}."
                + (from != invoice.Status ? $" {names[from.ToString()]} → {names[invoice.Status.ToString()]}." : string.Empty));
        }

        var credit = request.Amount - allocated;
        activity.Add(Customer.RecordKey, customer.Id, ActivityKind.Note, $"Receipt {receipt.Number}: ₹{Money(receipt.Amount)} received by {mode}."
            + (credit > 0 ? $" ₹{Money(credit)} kept as customer credit." : string.Empty));
        await OrderProgress.FollowAsync(db, activity, wanted.Select(w => invoices[w.a.InvoiceId].SalesOrderId), "money", cancellationToken).ConfigureAwait(false);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);

        return await GetAsync(receipt.Id, cancellationToken).ConfigureAwait(false);
    }

    /// <summary>
    /// Task F.45: the same save sent again because the first answer got lost returns the first receipt. Asked right after the lock and
    /// before every other check: the first save may have closed the order or paid the invoice.
    /// </summary>
    private async Task<ReceiptDto?> SavedBeforeAsync(Guid? key, Func<Receipt, bool> sameParty, DateOnly date, long modeId, string? reference, long? bankId, decimal amount,
        IReadOnlyList<PaymentAllocationRequest>? split, CancellationToken cancellationToken)
    {
        if (key is null || await db.Receipts.AsNoTracking().FirstOrDefaultAsync(r => r.ClientKey == key && r.CreatedById == user.UserId, cancellationToken).ConfigureAwait(false) is not { } first)
        {
            return null;
        }

        var same = sameParty(first) && first.ReceiptDate == date && first.PaymentModeId == modeId && first.BankAccountId == bankId && first.Amount == amount
            && first.Reference == TextRules.Optional(reference, Receipt.ReferenceMaxLength);
        if (same && split is not null)
        {
            var saved = await db.InvoicePayments.AsNoTracking().Where(p => p.ReceiptId == first.Id).Select(p => new PaymentAllocationRequest(p.InvoiceId, p.Amount))
                .ToListAsync(cancellationToken).ConfigureAwait(false);
            same = saved.ToHashSet().SetEquals(split.Where(a => a.Amount > 0));
        }

        var cancelled = first.Status == ReceiptStatus.Cancelled;
        return same && !cancelled
            ? await GetAsync(first.Id, cancellationToken).ConfigureAwait(false)
            : throw MoneyLock.AlreadySaved($"receipt {first.Number}", first.Amount, first.ReceiptDate, cancelled ? "cancelled" : null);
    }

    private Task<string> CheckPaymentAsync(DateOnly date, long modeId, long? bankAccountId, CancellationToken cancellationToken) =>
        CheckPaymentAsync(db, clock, "receiptDate", date, modeId, bankAccountId, "went to", cancellationToken);

    /// <summary>Date not in the future, an active payment mode, and a bank account unless the mode is Cash. Returns the mode's name.</summary>
    internal static async Task<string> CheckPaymentAsync(AppDbContext db, IClock clock, string dateField, DateOnly date, long modeId, long? bankAccountId, string bankMoney, CancellationToken cancellationToken)
    {
        if (date > IndiaTime.DateOf(clock.UtcNow))
        {
            throw new InputValidationException(dateField, "The date cannot be in the future.");
        }

        var mode = await db.MasterItems.AsNoTracking().Where(m => m.Id == modeId && m.List == MasterList.PaymentMode && m.IsActive)
            .Select(m => m.Name).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
            ?? throw new InputValidationException("paymentModeId", "Choose how it was paid.");
        if (bankAccountId is null && !IsCash(mode))
        {
            throw new InputValidationException("bankAccountId", $"Choose the bank account the money {bankMoney}.");
        }

        if (bankAccountId is { } bankId && !await db.BankAccounts.AnyAsync(b => b.Id == bankId, cancellationToken).ConfigureAwait(false))
        {
            throw new InputValidationException("bankAccountId", "Choose a bank account from the list.");
        }

        return mode;
    }

    public async Task<ReceiptDto> CancelAsync(long id, CancelReceiptRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        await using var tx = await MoneyLock.BeginAsync(db, db.Receipts.Where(r => r.Id == id).Select(r => r.CustomerId), cancellationToken).ConfigureAwait(false);
        var receipt = await Visible(me).SingleOrDefaultAsync(r => r.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That receipt was not found.");
        Concurrency.Expect(db, receipt, request.Version);
        if (receipt.SalesOrderId is { } orderId
            && await db.SalesOrders.Where(o => o.Id == orderId).Select(o => o.Status).FirstAsync(cancellationToken).ConfigureAwait(false) == SalesOrderStatus.Cancelled)
        {
            throw new BusinessRuleException("The order is cancelled: its money was already settled as a refund or customer credit.");
        }

        await CustomerCredit.CheckNotPaidBackAsync(db, id, null, $"receipt {receipt.Number}", cancellationToken).ConfigureAwait(false);

        // Task 4.2 (decided 28 Nov 2026): what the receipt paid on invoices is taken back; they go back to Raised or Part paid.
        var reason = request.Reason!.Trim();
        DomainRules.Apply(() => receipt.Cancel(reason));
        var advances = await db.InvoiceAdvances.Where(a => a.ReceiptId == id).ToListAsync(cancellationToken).ConfigureAwait(false);
        var payments = await db.InvoicePayments.Where(p => p.ReceiptId == id).ToListAsync(cancellationToken).ConfigureAwait(false);
        var invoiceIds = advances.Select(a => a.InvoiceId).Concat(payments.Select(p => p.InvoiceId)).Distinct().ToList();
        var invoices = await db.Invoices.Where(i => invoiceIds.Contains(i.Id)).ToListAsync(cancellationToken).ConfigureAwait(false);
        var names = await InvoiceService.StatusNamesAsync(db, cancellationToken).ConfigureAwait(false);
        foreach (var invoice in invoices)
        {
            var from = invoice.Status;
            var advance = advances.Where(a => a.InvoiceId == invoice.Id).Sum(a => a.Amount);
            var paid = payments.Where(p => p.InvoiceId == invoice.Id).Sum(p => p.Amount);
            DomainRules.Apply(() =>
            {
                invoice.ReleaseAdvance(advance);
                invoice.AddPaid(-paid);
            });
            activity.Add(Invoice.RecordKey, invoice.Id, ActivityKind.Note, $"Receipt {receipt.Number} cancelled ({reason}): ₹{Money(advance + paid)} no longer paid."
                + (from != invoice.Status ? $" {names[from.ToString()]} → {names[invoice.Status.ToString()]}." : string.Empty));
        }

        db.InvoiceAdvances.RemoveRange(advances);
        db.InvoicePayments.RemoveRange(payments);
        var orderIds = await OrderCredits.TakeOffAsync(db, activity, id, null, $"Receipt {receipt.Number}", reason, cancellationToken).ConfigureAwait(false);
        var note = $"Receipt {receipt.Number} of ₹{Money(receipt.Amount)} cancelled ({reason}).";
        if (receipt.SalesOrderId is { } order)
        {
            activity.Add(SalesOrder.RecordKey, order, ActivityKind.Note, note);
        }
        else
        {
            activity.Add(Customer.RecordKey, receipt.CustomerId, ActivityKind.Note, note);
        }

        await OrderProgress.FollowAsync(db, activity, invoices.Select(i => i.SalesOrderId).Concat(orderIds), "money", cancellationToken).ConfigureAwait(false);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<ReceiptDto> MarkRefundedAsync(long id, MarkRefundedRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var receipt = await Visible(me).SingleOrDefaultAsync(r => r.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That receipt was not found.");
        Concurrency.Expect(db, receipt, request.Version);
        if (!receipt.CanMarkRefunded)
        {
            throw new BusinessRuleException("Only money of a cancelled order that is still to be refunded can be marked refunded.");
        }

        if (request.RefundedOn > IndiaTime.DateOf(clock.UtcNow))
        {
            throw new InputValidationException("refundedOn", "The date cannot be in the future.");
        }

        if (request.RefundedOn < receipt.ReceiptDate)
        {
            throw new InputValidationException("refundedOn", "The refund cannot be before the receipt date.");
        }

        var mode = await db.MasterItems.AsNoTracking().Where(m => m.Id == request.PaymentModeId && m.List == MasterList.PaymentMode && m.IsActive)
            .Select(m => m.Name).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
            ?? throw new InputValidationException("paymentModeId", "Choose how it was paid back.");
        DomainRules.Apply(() => receipt.MarkRefunded(request.RefundedOn, request.PaymentModeId, request.Reference));
        activity.Add(SalesOrder.RecordKey, receipt.SalesOrderId!.Value, ActivityKind.Note,
            $"Receipt {receipt.Number}: ₹{Money(receipt.Amount)} refunded on {request.RefundedOn:dd-MMM-yyyy} by {mode}"
            + (string.IsNullOrWhiteSpace(receipt.RefundReference) ? "." : $" ({receipt.RefundReference})."));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<ReceiptFile> PdfAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var r = await Visible(me).AsNoTracking().SingleOrDefaultAsync(x => x.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That receipt was not found.");
        var orderNumber = await db.SalesOrders.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).Where(o => o.Id == r.SalesOrderId).Select(o => o.Number)
            .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        var against = (await GetAsync(id, cancellationToken).ConfigureAwait(false)).Invoices;
        var customer = await db.Customers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(c => c.Id == r.CustomerId)
            .Select(c => new { c.BusinessName, c.AddressLine1, c.AddressLine2, c.City, c.PinCode, c.StateCode, c.Gstin })
            .FirstAsync(cancellationToken).ConfigureAwait(false);
        var mode = await db.MasterItems.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).Where(m => m.Id == r.PaymentModeId).Select(m => m.Name)
            .FirstAsync(cancellationToken).ConfigureAwait(false);
        var bank = r.BankAccountId is { } bankId
            ? await db.BankAccounts.AsNoTracking().Where(b => b.Id == bankId).Select(b => new { b.BankName, b.AccountNumber }).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
            : null;
        var company = await db.Companies.AsNoTracking().FirstAsync(c => c.Id == r.CompanyId, cancellationToken).ConfigureAwait(false);
        var branchGstin = await db.Branches.AsNoTracking().Where(b => b.Id == r.BranchId).Select(b => b.Gstin).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        var images = await db.CompanyImages.AsNoTracking().ToDictionaryAsync(i => i.Kind, i => i.Data, cancellationToken).ConfigureAwait(false);
        var layout = await db.PrintLayouts.AsNoTracking().FirstOrDefaultAsync(p => p.Document == PrintDocument.Receipt, cancellationToken).ConfigureAwait(false)
            ?? new PrintLayout(r.CompanyId, PrintDocument.Receipt);

        var seller = new PrintBlock(company.Name,
        [
            .. new[]
            {
                Join(", ", company.AddressLine1, company.AddressLine2),
                company.City is null ? null : CityLine(company.City, company.PinCode, company.StateCode),
                Join(" · ", company.Phone, company.Email, (branchGstin ?? company.Gstin) is { } gstin ? "GSTIN " + gstin : null),
            }.OfType<string>().Where(s => s.Length > 0),
        ]);
        var party = new PrintBlock(customer.BusinessName,
        [
            .. new[]
            {
                Join(", ", customer.AddressLine1, customer.AddressLine2),
                CityLine(customer.City, customer.PinCode, customer.StateCode),
                customer.Gstin is null ? null : "GSTIN " + customer.Gstin,
            }.OfType<string>().Where(s => s.Length > 0),
        ]);
        List<(string, string)> details =
        [
            ("Date", Pdf.Date(r.ReceiptDate)),
            ("Paid by", mode),
        ];
        if (orderNumber is not null)
        {
            details.Insert(1, ("Order", orderNumber));
        }

        if (against is not null)
        {
            details.Add(("Against invoice", against));
        }
        if (r.Reference is not null)
        {
            details.Add(("Reference", r.Reference));
        }

        if (bank is not null)
        {
            details.Add(("Bank account", BankLabel(bank.BankName, bank.AccountNumber)));
        }

        var print = new ReceiptPrint(
            seller,
            images.GetValueOrDefault(CompanyImageKind.Logo),
            layout.ShowSignature ? images.GetValueOrDefault(CompanyImageKind.Signature) : null,
            r.Number,
            Pdf.Date(r.ReceiptDate),
            r.Status == ReceiptStatus.Cancelled,
            party,
            details,
            "₹" + Pdf.Money(r.Amount),
            AmountInWords.Rupees(r.Amount),
            layout.Footer);
        var file = new ReceiptFile(ReceiptPdf.Render(print), r.Number.Replace('/', '-') + ".pdf");
        await copies.KeepAsync(file.Content, file.FileName, Files.DocumentCopies.Receipts).ConfigureAwait(false);
        return file;
    }

    private IQueryable<Receipt> Visible(EffectivePermissions me) => db.Receipts.WithinScope(me, Permissions.Receipts);

    private static string Money(decimal value) => value.ToString("N2", CultureInfo.InvariantCulture);

    private static string CityLine(string? city, string? pin, string? stateCode) =>
        Join(", ", Join(" ", city, pin), stateCode is null ? null : IndianStates.ByCode.GetValueOrDefault(stateCode));

    private static string Join(string separator, params string?[] parts) =>
        string.Join(separator, parts.Where(p => !string.IsNullOrWhiteSpace(p)));
}

/// <summary>Top-bar search: receipts by number or customer name (opens the order).</summary>
internal sealed class ReceiptSearchProvider(AppDbContext db, ICurrentPermissions permissions, ITextSearch search) : IGlobalSearchProvider
{
    public string Group => "Receipts";

    public int Order => 46;

    public async Task<IReadOnlyList<SearchHitDto>> SearchAsync(string term, int take, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        if (!me.Can(Permissions.Receipts, PermissionActions.View))
        {
            return [];
        }

        var customers = db.Customers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        var query = db.Receipts.AsNoTracking().WithinScope(me, Permissions.Receipts);
        query = search.Apply(query, term, r => r.Number, r => customers.Where(c => c.Id == r.CustomerId).Select(c => c.BusinessName).FirstOrDefault());
        var rows = await query.OrderByDescending(r => r.Id).Take(take)
            .Select(r => new { r.Id, r.Number, r.SalesOrderId, r.CustomerId, Name = customers.Where(c => c.Id == r.CustomerId).Select(c => c.BusinessName).FirstOrDefault() })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        return [.. rows.Select(r => new SearchHitDto(r.Name ?? r.Number, r.Number, r.SalesOrderId is { } o ? $"/orders/{o}" : $"/customers/{r.CustomerId}"))];
    }
}
