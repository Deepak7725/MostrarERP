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

/// <summary>Advance receipts against orders (task 2.1, spec §10). Rules decided 28 Nov 2026: see <see cref="Receipt"/>.</summary>
internal sealed class ReceiptService(
    AppDbContext db,
    ICurrentPermissions permissions,
    INumberingService numbering,
    IActivityRecorder activity,
    IClock clock,
    ITextSearch search,
    IExcelExporter exporter) : IReceiptService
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
        Receipt R, string OrderNumber, SalesOrderStatus OrderStatus, string CustomerName, string Mode, string? BankName, string? BankAccountNumber, string? ReceivedBy);

    public async Task<PagedResult<ReceiptDto>> ListAsync(PageRequest request, ReceiptListFilter filter, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var page = await Rows(me, request, filter).ToPagedResultAsync(request, cancellationToken).ConfigureAwait(false);
        return new PagedResult<ReceiptDto>([.. page.Items.Select(r => ToDto(me, r))], page.Total, page.Page, page.PageSize);
    }

    public async Task<ExportFile> ExportAsync(PageRequest request, ReceiptListFilter filter, string? columns, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var picked = ExportRules.Pick(ReceiptExport.Columns, columns);
        var rows = await Rows(me, request, filter).ToExportRowsAsync(cancellationToken).ConfigureAwait(false);
        return exporter.Build("Receipts", picked, [.. rows.Select(r => ToDto(me, r))]);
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
            orders.Where(o => o.Id == r.SalesOrderId).Select(o => o.Number).FirstOrDefault() ?? string.Empty,
            orders.Where(o => o.Id == r.SalesOrderId).Select(o => o.Status).FirstOrDefault(),
            customers.Where(c => c.Id == r.CustomerId).Select(c => c.BusinessName).FirstOrDefault() ?? string.Empty,
            modes.Where(m => m.Id == r.PaymentModeId).Select(m => m.Name).FirstOrDefault() ?? string.Empty,
            banks.Where(b => b.Id == r.BankAccountId).Select(b => b.BankName).FirstOrDefault(),
            banks.Where(b => b.Id == r.BankAccountId).Select(b => b.AccountNumber).FirstOrDefault(),
            users.Where(u => u.Id == r.CreatedById).Select(u => u.FullName).FirstOrDefault()));
    }

    private static ReceiptDto ToDto(EffectivePermissions me, Row x)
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
            r.Status.ToString(),
            r.CancelReason,
            r.OrderCancelOutcome?.ToString(),
            x.ReceivedBy,
            r.Status == ReceiptStatus.Received && x.OrderStatus != SalesOrderStatus.Cancelled && me.Can(Permissions.Receipts, PermissionActions.Delete),
            r.Version);
    }

    private static string BankLabel(string bankName, string? accountNumber) =>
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
        return ToDto(me, row);
    }

    public async Task<ReceiptDto> CreateAsync(CreateReceiptRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var order = await db.SalesOrders.WithinScope(me, Permissions.Orders).SingleOrDefaultAsync(o => o.Id == request.OrderId, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That order was not found.");
        if (order.Status is SalesOrderStatus.Cancelled or SalesOrderStatus.Closed)
        {
            throw new BusinessRuleException($"A payment cannot be recorded: the order is {order.Status}.");
        }

        if (request.ReceiptDate > IndiaTime.DateOf(clock.UtcNow))
        {
            throw new InputValidationException("receiptDate", "The date cannot be in the future.");
        }

        var mode = await db.MasterItems.AsNoTracking().Where(m => m.Id == request.PaymentModeId && m.List == MasterList.PaymentMode && m.IsActive)
            .Select(m => m.Name).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
            ?? throw new InputValidationException("paymentModeId", "Choose how it was paid.");
        if (request.BankAccountId is null && !IsCash(mode))
        {
            throw new InputValidationException("bankAccountId", "Choose the bank account the money went to.");
        }

        if (request.BankAccountId is { } bankId && !await db.BankAccounts.AnyAsync(b => b.Id == bankId, cancellationToken).ConfigureAwait(false))
        {
            throw new InputValidationException("bankAccountId", "Choose a bank account from the list.");
        }

        var received = await ReceivedAsync(order.Id, cancellationToken).ConfigureAwait(false);
        if (received + request.Amount > order.GrandTotal)
        {
            throw new InputValidationException("amount",
                $"The total received would go above the order total ₹{Money(order.GrandTotal)}. You can receive up to ₹{Money(order.GrandTotal - received)} more.");
        }

        var receipt = DomainRules.Apply(() => new Receipt(order, request.ReceiptDate, request.PaymentModeId, request.Reference, request.BankAccountId, request.Amount));
        await using (var tx = await db.Database.BeginTransactionAsync(cancellationToken).ConfigureAwait(false))
        {
            db.Receipts.Add(receipt);
            receipt.SetNumber(await numbering.NextAsync(DocumentType.Receipt, order.BranchId, cancellationToken).ConfigureAwait(false));
            activity.Add(SalesOrder.RecordKey, order.Id, ActivityKind.Note, $"Receipt {receipt.Number}: ₹{Money(receipt.Amount)} received by {mode}.");
            await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
            await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        }

        return await GetAsync(receipt.Id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<ReceiptDto> CancelAsync(long id, CancelReceiptRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var receipt = await Visible(me).SingleOrDefaultAsync(r => r.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That receipt was not found.");
        Concurrency.Expect(db, receipt, request.Version);
        var orderStatus = await db.SalesOrders.Where(o => o.Id == receipt.SalesOrderId).Select(o => o.Status).FirstAsync(cancellationToken).ConfigureAwait(false);
        if (orderStatus == SalesOrderStatus.Cancelled)
        {
            throw new BusinessRuleException("The order is cancelled: its money was already settled as a refund or customer credit.");
        }

        var adjustedOn = await (
                from a in db.InvoiceAdvances
                join i in db.Invoices on a.InvoiceId equals i.Id
                where a.ReceiptId == id
                select i.Number).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        if (adjustedOn is not null)
        {
            throw new BusinessRuleException($"This receipt is adjusted on invoice {adjustedOn}. Cancel that invoice first.");
        }

        var reason = request.Reason!.Trim();
        DomainRules.Apply(() => receipt.Cancel(reason));
        activity.Add(SalesOrder.RecordKey, receipt.SalesOrderId, ActivityKind.Note, $"Receipt {receipt.Number} of ₹{Money(receipt.Amount)} cancelled ({reason}).");
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<ReceiptFile> PdfAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var r = await Visible(me).AsNoTracking().SingleOrDefaultAsync(x => x.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That receipt was not found.");
        var orderNumber = await db.SalesOrders.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).Where(o => o.Id == r.SalesOrderId).Select(o => o.Number)
            .FirstAsync(cancellationToken).ConfigureAwait(false);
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
            ("Order", orderNumber),
            ("Paid by", mode),
        ];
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
            layout.Logo,
            layout.ShowSignature ? images.GetValueOrDefault(CompanyImageKind.Signature) : null,
            r.Number,
            Pdf.Date(r.ReceiptDate),
            r.Status == ReceiptStatus.Cancelled,
            party,
            details,
            "₹" + Pdf.Money(r.Amount),
            AmountInWords.Rupees(r.Amount),
            layout.Footer);
        return new ReceiptFile(ReceiptPdf.Render(print), r.Number.Replace('/', '-') + ".pdf");
    }

    private IQueryable<Receipt> Visible(EffectivePermissions me) => db.Receipts.WithinScope(me, Permissions.Receipts);

    /// <summary>The money still counted on an order: receipts that are not cancelled.</summary>
    private async Task<decimal> ReceivedAsync(long orderId, CancellationToken cancellationToken) =>
        await db.Receipts.Where(r => r.SalesOrderId == orderId && r.Status == ReceiptStatus.Received)
            .SumAsync(r => (decimal?)r.Amount, cancellationToken).ConfigureAwait(false) ?? 0m;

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
            .Select(r => new { r.Id, r.Number, r.SalesOrderId, Name = customers.Where(c => c.Id == r.CustomerId).Select(c => c.BusinessName).FirstOrDefault() })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        return [.. rows.Select(r => new SearchHitDto(r.Name ?? r.Number, r.Number, $"/orders/{r.SalesOrderId}"))];
    }
}
