using System.Globalization;
using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Authorization;
using Mostrar.Application.Errors;
using Mostrar.Application.Exporting;
using Mostrar.Application.Numbering;
using Mostrar.Application.Paging;
using Mostrar.Application.Records;
using Mostrar.Application.Sales;
using Mostrar.Application.Search;
using Mostrar.Domain.Common;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Numbering;
using Mostrar.Domain.Records;
using Mostrar.Domain.Sales;
using Mostrar.Domain.Tax;
using Mostrar.Domain.Workflow;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;

namespace Mostrar.Infrastructure.Sales;

/// <summary>Invoices (task 4.1, spec §10). Rules: see <see cref="Invoice"/> and InvoiceContracts.</summary>
internal sealed class InvoiceService(
    AppDbContext db,
    ICurrentPermissions permissions,
    INumberingService numbering,
    IActivityRecorder activity,
    IClock clock,
    ITextSearch search,
    IExcelExporter exporter,
    Application.Files.IFileStore files,
    Files.DocumentCopies copies) : IInvoiceService
{
    private static readonly Dictionary<string, Expression<Func<Invoice, object?>>> Sortable = new(StringComparer.OrdinalIgnoreCase)
    {
        ["number"] = i => i.Id,
        ["invoiceDate"] = i => i.InvoiceDate,
        ["dueDate"] = i => i.DueDate,
        ["grandTotal"] = i => i.GrandTotal,
        ["status"] = i => i.Status,
    };

    public async Task<PagedResult<InvoiceListItemDto>> ListAsync(PageRequest request, InvoiceListFilter filter, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        return await Rows(me, request, filter).ToPagedResultAsync(request, cancellationToken).ConfigureAwait(false);
    }

    public async Task<ExportFile> ExportAsync(PageRequest request, InvoiceListFilter filter, string? columns, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var rows = await Rows(me, request, filter).ToExportRowsAsync(cancellationToken).ConfigureAwait(false);
        var names = await StatusNamesAsync(db, cancellationToken).ConfigureAwait(false);
        return exporter.Build("Invoices", ExportRules.Pick(InvoiceExport.Columns(k => names.GetValueOrDefault(k, k)), columns), rows);
    }

    private IQueryable<InvoiceListItemDto> Rows(EffectivePermissions me, PageRequest request, InvoiceListFilter filter)
    {
        ArgumentNullException.ThrowIfNull(request);
        ArgumentNullException.ThrowIfNull(filter);
        // IgnoreQueryFilters on the name look-ups below switches the soft-delete filter off for the whole query, so it is repeated here.
        var query = Visible(me).AsNoTracking().Where(i => !i.IsDeleted);
        if (!string.IsNullOrWhiteSpace(filter.Status) && !string.Equals(filter.Status, "all", StringComparison.OrdinalIgnoreCase))
        {
            var wanted = Enum.TryParse<InvoiceStatus>(filter.Status, ignoreCase: true, out var s) && Enum.IsDefined(s)
                ? s
                : throw new InputValidationException("status", "Choose a status.");
            query = query.Where(i => i.Status == wanted);
        }

        if (filter.CustomerId is { } customerId)
        {
            query = query.Where(i => i.CustomerId == customerId);
        }

        if (filter.OrderId is { } orderId)
        {
            query = query.Where(i => i.SalesOrderId == orderId);
        }

        if (filter.From is { } from)
        {
            query = query.Where(i => i.InvoiceDate >= from);
        }

        if (filter.To is { } to)
        {
            query = query.Where(i => i.InvoiceDate <= to);
        }

        var customers = db.Customers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        var orders = db.SalesOrders.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        query = search.Apply(query, request.Search, i => i.Number,
                i => customers.Where(c => c.Id == i.CustomerId).Select(c => c.BusinessName).FirstOrDefault(),
                i => orders.Where(o => o.Id == i.SalesOrderId).Select(o => o.Number).FirstOrDefault())
            .ApplySort(request.Sort, Sortable, "-number");
        return query.Select(i => new InvoiceListItemDto(i.Id, i.Number, i.InvoiceDate, i.DueDate,
            customers.Where(c => c.Id == i.CustomerId).Select(c => c.BusinessName).FirstOrDefault() ?? string.Empty,
            orders.Where(o => o.Id == i.SalesOrderId).Select(o => o.Number).FirstOrDefault() ?? string.Empty,
            i.GrandTotal, i.Status == InvoiceStatus.Cancelled ? 0m : i.GrandTotal - i.AdvanceAdjusted - i.AmountPaid - i.Credited, i.Status.ToString()));
    }

    public async Task<InvoiceDto> GetAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var invoice = await Visible(me).AsNoTracking().SingleOrDefaultAsync(i => i.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That invoice was not found.");
        return await ToDtoAsync(me, invoice, cancellationToken).ConfigureAwait(false);
    }

    public async Task<IReadOnlyList<Application.Crm.StatusOptionDto>> StatusesAsync(CancellationToken cancellationToken)
    {
        var names = await StatusNamesAsync(db, cancellationToken).ConfigureAwait(false);
        return [.. Enum.GetValues<InvoiceStatus>().Select(s => new Application.Crm.StatusOptionDto(s.ToString(), names[s.ToString()], s is not (InvoiceStatus.Paid or InvoiceStatus.Cancelled), false))];
    }

    public async Task<InvoiceDto> CreateAsync(CreateInvoiceRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        await using var tx = await MoneyLock.BeginAsync(db, db.SalesOrders.Where(o => o.Id == request.OrderId).Select(o => o.CustomerId), cancellationToken).ConfigureAwait(false);
        var order = await db.SalesOrders.WithinScope(me, Permissions.Orders).AsNoTracking().SingleOrDefaultAsync(o => o.Id == request.OrderId, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That order was not found.");
        CheckOrder(order.Status);
        var orderLines = await db.SalesOrderLines.AsNoTracking().Where(l => l.SalesOrderId == order.Id).OrderBy(l => l.SortOrder).ToListAsync(cancellationToken).ConfigureAwait(false);
        var billed = await InvoiceBalances.BilledAsync(db, [.. orderLines.Select(l => l.Id)], null, cancellationToken).ConfigureAwait(false);
        var open = orderLines.Select(l => (Line: l, Left: l.Quantity - billed.GetValueOrDefault(l.Id))).Where(x => x.Left > 0).ToList();
        if (open.Count == 0)
        {
            throw new BusinessRuleException("Everything on this order is already invoiced.");
        }

        // One draft per order at a time (task G.1): a second tap opens the draft there is, as it was left.
        if (await Visible(me).Where(i => i.SalesOrderId == order.Id && i.Status == InvoiceStatus.Draft).OrderBy(i => i.Id).Select(i => (long?)i.Id)
            .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false) is { } draftId)
        {
            return await GetAsync(draftId, cancellationToken).ConfigureAwait(false);
        }

        var invoice = new Invoice(order);
        DomainRules.Apply(() => invoice.Update(Today(), order.PlaceOfSupply, 0));
        db.Invoices.Add(invoice);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await ApplyAsync(invoice, Today(), order.PlaceOfSupply, [.. open.Select(x => (x.Line, x.Left, (string?)null))], [], cancellationToken).ConfigureAwait(false);
        activity.Add(Invoice.RecordKey, invoice.Id, ActivityKind.Note, $"Draft made from order {order.Number}.");
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);

        return await GetAsync(invoice.Id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<InvoiceDto> UpdateAsync(long id, SaveInvoiceRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        await using var tx = await MoneyLock.BeginAsync(db, db.Invoices.Where(i => i.Id == id).Select(i => i.CustomerId), cancellationToken).ConfigureAwait(false);
        var invoice = await FindAsync(me, id, request.Version, cancellationToken).ConfigureAwait(false);
        if (!invoice.IsDraft)
        {
            throw new BusinessRuleException("A raised invoice cannot be changed. Cancel it or make a credit note.");
        }

        if (request.PlaceOfSupply is not { } pos || !IndianStates.IsValidCode(pos))
        {
            throw new InputValidationException("placeOfSupply", "Choose the place of supply.");
        }

        var orderLines = await db.SalesOrderLines.AsNoTracking().Where(l => l.SalesOrderId == invoice.SalesOrderId).ToDictionaryAsync(l => l.Id, cancellationToken).ConfigureAwait(false);
        var billed = await InvoiceBalances.BilledAsync(db, [.. orderLines.Keys], invoice.Id, cancellationToken).ConfigureAwait(false);
        var wanted = new List<(SalesOrderLine Line, decimal Quantity, string? Hsn)>();
        var seen = new HashSet<long>();
        for (var i = 0; i < request.Lines.Count; i++)
        {
            var r = request.Lines[i];
            if (!orderLines.TryGetValue(r.SalesOrderLineId, out var line) || !seen.Add(r.SalesOrderLineId))
            {
                throw new InputValidationException($"lines[{i}].salesOrderLineId", "Each line must be a different line of the order.");
            }

            var left = line.Quantity - billed.GetValueOrDefault(line.Id);
            if (r.Quantity > left)
            {
                throw new InputValidationException($"lines[{i}].quantity", $"Only {Qty(left)} is left to bill.");
            }

            if (r.Quantity > 0)
            {
                wanted.Add((line, r.Quantity, r.HsnCode));
            }
        }

        if (wanted.Count == 0)
        {
            throw new InputValidationException("lines", "Bill at least one line (quantity above 0).");
        }

        CheckNotFuture(request.InvoiceDate);
        var existing = await db.InvoiceLines.Where(l => l.InvoiceId == id).ToListAsync(cancellationToken).ConfigureAwait(false);
        await ApplyAsync(invoice, request.InvoiceDate, pos, [.. wanted.OrderBy(w => w.Line.SortOrder)], existing, cancellationToken).ConfigureAwait(false);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<InvoiceDto> RaiseAsync(long id, InvoiceActionRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        await using var tx = await MoneyLock.BeginAsync(db, db.Invoices.Where(i => i.Id == id).Select(i => i.CustomerId), cancellationToken).ConfigureAwait(false);
        var invoice = await FindAsync(me, id, request.Version, cancellationToken).ConfigureAwait(false);
        if (!invoice.IsDraft)
        {
            throw new BusinessRuleException("This invoice is already raised.");
        }

        var order = await db.SalesOrders.AsNoTracking().SingleAsync(o => o.Id == invoice.SalesOrderId, cancellationToken).ConfigureAwait(false);
        CheckOrder(order.Status);
        CheckNotFuture(invoice.InvoiceDate);
        var lines = await db.InvoiceLines.AsNoTracking().Where(l => l.InvoiceId == id).OrderBy(l => l.SortOrder).ToListAsync(cancellationToken).ConfigureAwait(false);
        if (lines.Count == 0)
        {
            throw new BusinessRuleException("Bill at least one line before raising.");
        }

        if (lines.Any(l => l.HsnCode is null))
        {
            throw new BusinessRuleException("Every line needs an HSN/SAC code before the invoice is raised. Type it on the line. The codes are in Settings → Tax.");
        }

        // The printed invoice takes the branch GSTIN, else the company's (InvoiceDocuments); a tax invoice needs one.
        var hasGstin = await db.Branches.AnyAsync(b => b.Id == invoice.BranchId && b.Gstin != null, cancellationToken).ConfigureAwait(false)
            || await db.Companies.AnyAsync(c => c.Id == invoice.CompanyId && c.Gstin != null, cancellationToken).ConfigureAwait(false);
        if (!hasGstin)
        {
            throw new BusinessRuleException("Add the company GSTIN in Settings → Company first.");
        }

        // Checked again: since this Draft was saved, another invoice may have been raised or the order closed with what was sent.
        var orderLines = await db.SalesOrderLines.AsNoTracking().Where(l => l.SalesOrderId == order.Id).ToDictionaryAsync(l => l.Id, cancellationToken).ConfigureAwait(false);
        var billed = await InvoiceBalances.BilledAsync(db, [.. orderLines.Keys], id, cancellationToken).ConfigureAwait(false);
        if (lines.Any(l => l.Quantity > orderLines[l.SalesOrderLineId].Quantity - billed.GetValueOrDefault(l.SalesOrderLineId)))
        {
            throw new BusinessRuleException((lines.Any(l => l.Quantity > orderLines[l.SalesOrderLineId].Quantity)
                ? "The order was closed with what was sent, and this Draft bills more than the order now holds."
                : "Other invoices of this order already bill some of these goods.") + " Open the Draft again and correct the quantities.");
        }

        var names = await StatusNamesAsync(db, cancellationToken).ConfigureAwait(false);
        var advances = await OrderCredits.FreeAsync(db, order.Id, cancellationToken).ConfigureAwait(false);
        var left = invoice.GrandTotal;
        var used = new List<OrderCredits.FreeAdvance>();
        foreach (var advance in advances)
        {
            if (left <= 0)
            {
                break;
            }

            var take = Math.Min(advance.Free, left);
            used.Add(advance with { Free = take });
            left -= take;
        }

        var number = await numbering.NextAsync(DocumentType.Invoice, invoice.BranchId, cancellationToken).ConfigureAwait(false);
        var parties = await InvoiceDocuments.PartiesTodayAsync(db, invoice, cancellationToken).ConfigureAwait(false); // kept from today on (task F.45)
        DomainRules.Apply(() => invoice.Raise(number, used.Sum(u => u.Free), parties));
        db.InvoiceAdvances.AddRange(used.Select(u => new InvoiceAdvance(invoice.Id, u.ReceiptId, u.OrderCreditId, u.Free)));
        activity.Add(Invoice.RecordKey, id, ActivityKind.StatusChange, $"{names["Draft"]} → {names[invoice.Status.ToString()]}"
            + (invoice.AdvanceAdjusted > 0 ? $" (advance ₹{Money(invoice.AdvanceAdjusted)} adjusted)" : string.Empty));
        activity.Add(SalesOrder.RecordKey, order.Id, ActivityKind.Note, $"Invoice {number} of ₹{Money(invoice.GrandTotal)} raised.");
        await OrderProgress.FollowAsync(db, activity, order.Id, "money", cancellationToken).ConfigureAwait(false);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);

        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<InvoiceDto> CancelAsync(long id, CancelInvoiceRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        await using var tx = await MoneyLock.BeginAsync(db, db.Invoices.Where(i => i.Id == id).Select(i => i.CustomerId), cancellationToken).ConfigureAwait(false);
        var invoice = await FindAsync(me, id, request.Version, cancellationToken).ConfigureAwait(false);
        if (!invoice.IsLive)
        {
            throw new BusinessRuleException(invoice.IsDraft ? "A Draft is deleted, not cancelled." : "This invoice is already cancelled.");
        }

        // Spec §10: cancel only while no payment (or credit note) is recorded against the invoice; the order's advance goes back to the order.
        // The note is looked up: on an invoice paid by its advance all of it became customer credit, and Credited stays 0 (task H.4).
        if (await db.CreditNotes.Where(n => n.InvoiceId == id && n.Status == CreditNoteStatus.Issued).Select(n => n.Number).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false) is { } note)
        {
            throw new BusinessRuleException($"Credit note {note} is made against this invoice, so it cannot be cancelled. Credit back what is left of it with another credit note, or cancel {note} first.");
        }

        if (invoice.AmountPaid != 0)
        {
            throw new BusinessRuleException("A payment is recorded against this invoice, so it cannot be cancelled. "
                + "Make a credit note and tick Bill these goods again: the money becomes customer credit, and you can make a new invoice and pay it with that credit.");
        }

        var reason = request.Reason!.Trim();
        var names = await StatusNamesAsync(db, cancellationToken).ConfigureAwait(false);
        var from = invoice.Status;
        var released = invoice.AdvanceAdjusted;
        db.InvoiceAdvances.RemoveRange(await db.InvoiceAdvances.Where(a => a.InvoiceId == id).ToListAsync(cancellationToken).ConfigureAwait(false));
        DomainRules.Apply(() => invoice.Cancel(reason));
        activity.Add(Invoice.RecordKey, id, ActivityKind.StatusChange, $"{names[from.ToString()]} → {names[invoice.Status.ToString()]} ({reason})"
            + (released > 0 ? $"; advance ₹{Money(released)} back on the order" : string.Empty));
        activity.Add(SalesOrder.RecordKey, invoice.SalesOrderId, ActivityKind.Note, $"Invoice {invoice.Number} cancelled ({reason}).");
        await OrderProgress.FollowAsync(db, activity, invoice.SalesOrderId, "money", cancellationToken).ConfigureAwait(false);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<InvoiceDto> UseCreditAsync(long id, UseCreditRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        await using var tx = await MoneyLock.BeginAsync(db, db.Invoices.Where(i => i.Id == id).Select(i => i.CustomerId), cancellationToken).ConfigureAwait(false);
        var invoice = await FindAsync(me, id, request.Version, cancellationToken).ConfigureAwait(false);
        if (!invoice.IsLive || invoice.Balance <= 0)
        {
            throw new BusinessRuleException("Nothing is owed on this invoice.");
        }

        foreach (var source in await CustomerCredit.TakeAsync(db, invoice.CustomerId, request.Amount, invoice.Balance, cancellationToken).ConfigureAwait(false))
        {
            db.InvoicePayments.Add(new InvoicePayment(invoice.Id, source.ReceiptId, source.CreditNoteId, source.Free));
        }

        var names = await StatusNamesAsync(db, cancellationToken).ConfigureAwait(false);
        var from = invoice.Status;
        DomainRules.Apply(() => invoice.AddPaid(request.Amount));
        activity.Add(Invoice.RecordKey, id, ActivityKind.Note, $"Customer credit ₹{Money(request.Amount)} used."
            + (from != invoice.Status ? $" {names[from.ToString()]} → {names[invoice.Status.ToString()]}." : string.Empty));
        await OrderProgress.FollowAsync(db, activity, invoice.SalesOrderId, "money", cancellationToken).ConfigureAwait(false);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);

        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task DeleteAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var invoice = await Visible(me).SingleOrDefaultAsync(i => i.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That invoice was not found.");
        if (!invoice.IsDraft)
        {
            throw new BusinessRuleException("A raised invoice cannot be deleted. Cancel it instead.");
        }

        db.InvoiceLines.RemoveRange(await db.InvoiceLines.Where(l => l.InvoiceId == id).ToListAsync(cancellationToken).ConfigureAwait(false));
        db.Invoices.Remove(invoice);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
    }

    public async Task<InvoiceFile> PdfAsync(long id, InvoiceCopy copy, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var invoice = await Visible(me).AsNoTracking().SingleOrDefaultAsync(i => i.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That invoice was not found.");
        var dto = await ToDtoAsync(me, invoice, cancellationToken).ConfigureAwait(false);
        var file = await InvoiceDocuments.RenderAsync(db, files, invoice, dto, copy, cancellationToken).ConfigureAwait(false);
        if (invoice.Number is not null) // a draft has no number yet and is not kept
        {
            var name = copy == InvoiceCopy.Original ? invoice.Number : $"{invoice.Number} {copy}";
            await copies.KeepAsync(file.Content, name, Files.DocumentCopies.Invoices, Application.Files.FileKeys.FinancialYear(invoice.InvoiceDate)).ConfigureAwait(false);
        }

        return file;
    }

    /// <summary>Sets the header and lines of a Draft and works out the GST again (the order line's rate, discount and GST %).</summary>
    private async Task ApplyAsync(Invoice invoice, DateOnly date, string placeOfSupply, List<(SalesOrderLine Line, decimal Quantity, string? Hsn)> wanted,
        List<InvoiceLine> existing, CancellationToken cancellationToken)
    {
        var terms = await db.Customers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).Where(c => c.Id == invoice.CustomerId).Select(c => c.PaymentTermDays)
            .FirstAsync(cancellationToken).ConfigureAwait(false);
        var roundOff = await db.Companies.AsNoTracking().Where(c => c.Id == db.CurrentCompanyId).Select(c => c.RoundOff).FirstAsync(cancellationToken).ConfigureAwait(false);
        DomainRules.Apply(() => invoice.Update(date, placeOfSupply, terms));
        var totals = GstCalculator.Calculate(invoice.SellerStateCode, placeOfSupply,
            wanted.Select(w => new GstLineInput(w.Quantity, w.Line.Rate, w.Line.DiscountPercent, w.Line.GstPercent)), [], roundOff);
        invoice.SetTotals(totals);

        var byOrderLine = existing.ToDictionary(l => l.SalesOrderLineId);
        for (var i = 0; i < wanted.Count; i++)
        {
            var (line, quantity, hsn) = wanted[i];
            if (!byOrderLine.Remove(line.Id, out var row))
            {
                row = new InvoiceLine(invoice.Id, line.Id);
                db.InvoiceLines.Add(row);
            }

            var amounts = totals.Lines[i];
            DomainRules.Apply(() => row.Set(i, quantity, line.HsnCode ?? hsn, amounts));
        }

        db.InvoiceLines.RemoveRange(byOrderLine.Values);
    }

    private async Task<InvoiceDto> ToDtoAsync(EffectivePermissions me, Invoice inv, CancellationToken cancellationToken)
    {
        var orderLines = await db.SalesOrderLines.AsNoTracking().Where(l => l.SalesOrderId == inv.SalesOrderId).OrderBy(l => l.SortOrder).ToListAsync(cancellationToken).ConfigureAwait(false);
        var rows = await db.InvoiceLines.AsNoTracking().Where(l => l.InvoiceId == inv.Id).ToDictionaryAsync(l => l.SalesOrderLineId, cancellationToken).ConfigureAwait(false);
        var billed = await InvoiceBalances.BilledAsync(db, [.. orderLines.Select(l => l.Id)], inv.Id, cancellationToken).ConfigureAwait(false);
        var itemIds = orderLines.SelectMany(l => new[] { l.FinishId, l.ColourId, l.UnitId }).OfType<long>().Distinct().ToList();
        var items = await db.MasterItems.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(m => itemIds.Contains(m.Id))
            .ToDictionaryAsync(m => m.Id, m => m.Name, cancellationToken).ConfigureAwait(false);
        string? Item(long? key) => key is { } k ? items.GetValueOrDefault(k) : null;

        // A Draft lists every order line still open (or already on it); a raised invoice only its own lines.
        var shown = inv.IsDraft
            ? [.. orderLines.Where(l => rows.ContainsKey(l.Id) || l.Quantity > billed.GetValueOrDefault(l.Id))]
            : orderLines.Where(l => rows.ContainsKey(l.Id)).OrderBy(l => rows[l.Id].SortOrder).ToList();
        var sent = inv.IsDraft
            ? (await OrderGoods.SentAsync(db, db.SalesOrders.Where(o => o.Id == inv.SalesOrderId).Select(o => o.Id), cancellationToken).ConfigureAwait(false)).ToDictionary(x => x.LineId, x => x.Sent)
            : [];
        var lines = shown.Select(l =>
        {
            var row = rows.GetValueOrDefault(l.Id);
            var name = l.Description.Split('\n', 2, StringSplitOptions.TrimEntries);
            var details = QuotationDocuments.Join(" · ", name.Length > 1 ? name[1] : null,
                QuotationDocuments.SizeText(l.LengthMm, l.WidthMm, l.HeightMm), Item(l.FinishId), Item(l.ColourId));
            var gst = row is null ? 0m : row.Cgst + row.Sgst + row.Igst;
            return new InvoiceLineDto(l.Id, l.IsCharge, name[0], details.Length == 0 ? null : details, Item(l.UnitId),
                l.HsnCode ?? row?.HsnCode, l.HsnCode is not null, l.Quantity, l.Quantity - billed.GetValueOrDefault(l.Id),
                row?.Quantity ?? 0m, l.Rate, l.DiscountPercent, l.GstPercent, row?.Taxable ?? 0m, gst, (row?.Taxable ?? 0m) + gst, sent.GetValueOrDefault(l.Id));
        }).ToList();

        var c = await db.Customers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(x => x.Id == inv.CustomerId)
            .Select(x => new { x.BusinessName, x.Gstin }).FirstAsync(cancellationToken).ConfigureAwait(false);
        // Task F.45: the stored buyer, also when it had no GSTIN. BuyerBlock tells whether it is stored, never BuyerGstin.
        var (buyer, buyerGstin) = InvoiceDocuments.Block(inv.BuyerBlock) is { } stored ? (stored.Title, inv.BuyerGstin) : (c.BusinessName, c.Gstin);
        var orderNumber = await db.SalesOrders.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(o => o.Id == inv.SalesOrderId)
            .Select(o => o.Number).FirstAsync(cancellationToken).ConfigureAwait(false);
        var shipTo = InvoiceDocuments.Block(inv.ShipToBlock) is { } place ? place.Title : inv.ShowroomId is { } showroomId
            ? await db.CustomerShowrooms.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(s => s.Id == showroomId).Select(s => s.Name)
                .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
            : null;
        var advances = await (
                from a in db.InvoiceAdvances.AsNoTracking()
                join r in db.Receipts.AsNoTracking() on a.ReceiptId equals r.Id
                where a.InvoiceId == inv.Id
                orderby r.ReceiptDate, r.Id
                select new InvoiceAdvanceDto(r.Id, r.Number, r.ReceiptDate, a.Amount))
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var fromCredit = await db.InvoiceAdvances.AsNoTracking().Where(a => a.InvoiceId == inv.Id && a.OrderCreditId != null)
            .Select(a => new { a.OrderCreditId, a.Amount }).ToListAsync(cancellationToken).ConfigureAwait(false);
        if (fromCredit.Count > 0)
        {
            var credits = (await OrderCredits.ListAsync(db, inv.SalesOrderId, cancellationToken).ConfigureAwait(false)).ToDictionary(c => c.Id);
            advances = [.. advances.Concat(fromCredit.Select(a => (c: credits[a.OrderCreditId!.Value], a.Amount))
                .Select(x => new InvoiceAdvanceDto(x.c.ReceiptId, x.c.Number, x.c.Date, x.Amount, IsCredit: true, x.c.CreditNoteId))).OrderBy(a => a.ReceiptDate)];
        }

        var available = inv.IsDraft ? (await OrderCredits.FreeAsync(db, inv.SalesOrderId, cancellationToken).ConfigureAwait(false)).Sum(a => a.Free) : 0m;
        var payments = await (
                from p in db.InvoicePayments.AsNoTracking()
                join r in db.Receipts.AsNoTracking() on p.ReceiptId equals (long?)r.Id
                where p.InvoiceId == inv.Id
                select new InvoiceMoneyDto("Payment", r.Id, r.Number, r.ReceiptDate, p.Amount))
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        payments.AddRange(await (
                from p in db.InvoicePayments.AsNoTracking()
                join n in db.CreditNotes.AsNoTracking() on p.CreditNoteId equals (long?)n.Id
                where p.InvoiceId == inv.Id
                select new InvoiceMoneyDto("Credit", n.Id, n.Number, n.NoteDate, p.Amount))
            .ToListAsync(cancellationToken).ConfigureAwait(false));
        payments.AddRange(await db.CreditNotes.AsNoTracking().Where(n => n.InvoiceId == inv.Id && n.Status == CreditNoteStatus.Issued)
            .Select(n => new InvoiceMoneyDto("CreditNote", n.Id, n.Number, n.NoteDate, n.Applied)).ToListAsync(cancellationToken).ConfigureAwait(false));
        var owed = inv.IsLive ? inv.Balance : 0m;
        var credit = owed > 0 ? await CustomerCredit.TotalAsync(db, inv.CustomerId, cancellationToken).ConfigureAwait(false) : 0m;
        var receive = me.Can(Permissions.Receipts, PermissionActions.Create) && owed > 0;

        var notes = me.Can(Permissions.CreditNotes, PermissionActions.View)
            ? await db.CreditNotes.WithinScope(me, Permissions.CreditNotes).AsNoTracking().Where(n => n.InvoiceId == inv.Id && n.Status == CreditNoteStatus.Issued)
                .OrderBy(n => n.Id).Select(n => new InvoiceCreditNoteDto(n.Id, n.Number, n.NoteDate, n.GrandTotal, n.BillAgain)).ToListAsync(cancellationToken).ConfigureAwait(false)
            : [];
        var credited = await (
                from l in db.CreditNoteLines.AsNoTracking()
                join n in db.CreditNotes.AsNoTracking() on l.CreditNoteId equals n.Id
                where n.InvoiceId == inv.Id && n.Status == CreditNoteStatus.Issued
                select new { l.InvoiceLineId, l.Quantity })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var leftToCredit = rows.Values.Any(r => r.Quantity > credited.Where(c => c.InvoiceLineId == r.Id).Sum(c => c.Quantity));

        var edit = me.Can(Permissions.Invoices, PermissionActions.Edit) && inv.IsDraft;
        var delete = me.Can(Permissions.Invoices, PermissionActions.Delete);
        return new InvoiceDto(inv.Id, inv.Number, inv.InvoiceDate, inv.DueDate, inv.CustomerId, buyer, buyerGstin, inv.SalesOrderId, orderNumber, shipTo,
            inv.PlaceOfSupply, inv.SellerStateCode, inv.Status.ToString(), inv.CancelReason, lines,
            new InvoiceTotalsDto(inv.PlaceOfSupply != inv.SellerStateCode, inv.Taxable, inv.Cgst, inv.Sgst, inv.Igst, inv.RoundOff, inv.GrandTotal, AmountInWords.Rupees(inv.GrandTotal)),
            advances, available, inv.AdvanceAdjusted, inv.AmountPaid, inv.Credited, [.. payments.OrderBy(p => p.Date)],
            inv.Status == InvoiceStatus.Cancelled ? 0m : inv.Balance, credit,
            CanEdit: edit,
            CanRaise: edit && rows.Count > 0,
            CanCancel: delete && inv.IsLive && inv.AmountPaid == 0 && !payments.Any(p => p.Kind == "CreditNote"),
            CanDelete: delete && inv.IsDraft,
            CanReceivePayment: receive,
            CanUseCredit: receive && credit > 0,
            CanCreditNote: me.Can(Permissions.CreditNotes, PermissionActions.Create) && inv.IsLive && leftToCredit,
            inv.Version,
            notes);
    }

    private async Task<Invoice> FindAsync(EffectivePermissions me, long id, int? version, CancellationToken cancellationToken)
    {
        var invoice = await Visible(me).SingleOrDefaultAsync(i => i.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That invoice was not found.");
        Concurrency.Expect(db, invoice, version);
        return invoice;
    }

    private IQueryable<Invoice> Visible(EffectivePermissions me) => db.Invoices.WithinScope(me, Permissions.Invoices);

    private static void CheckOrder(SalesOrderStatus status)
    {
        if (status is SalesOrderStatus.Cancelled or SalesOrderStatus.OnHold)
        {
            throw new BusinessRuleException("A cancelled order or an order on hold cannot be invoiced.");
        }
    }

    private void CheckNotFuture(DateOnly date)
    {
        if (date > Today())
        {
            throw new InputValidationException("invoiceDate", "The invoice date cannot be in the future.");
        }
    }

    private DateOnly Today() => IndiaTime.DateOf(clock.UtcNow);

    private static string Money(decimal value) => value.ToString("N2", CultureInfo.InvariantCulture);

    private static string Qty(decimal value) => value.ToString("0.###", CultureInfo.InvariantCulture);

    /// <summary>Status key → the name shown (Settings → Workflow renames; blank = standard name).</summary>
    internal static async Task<Dictionary<string, string>> StatusNamesAsync(AppDbContext db, CancellationToken cancellationToken)
    {
        var labels = await db.StatusLabels.AsNoTracking().Where(l => l.Record == StatusRecord.Invoice)
            .ToDictionaryAsync(l => l.StatusKey, l => l.DisplayName, cancellationToken).ConfigureAwait(false);
        return Statuses.Of(StatusRecord.Invoice).ToDictionary(s => s.Key, s => labels.GetValueOrDefault(s.Key, s.DefaultName));
    }
}

/// <summary>What is already billed on an order's lines; shared by invoices and the order page.</summary>
internal static class InvoiceBalances
{
    /// <summary>
    /// The one definition of billed: quantities on raised (not cancelled) invoices, less those credited to be billed again (task H.4,
    /// negative rows). Goods on any other credit note still count as billed. For use inside a query; keep it in a variable first.
    /// </summary>
    public static IQueryable<BilledRow> Rows(AppDbContext db)
    {
        var invoices = db.Invoices.AsNoTracking().Where(i => i.Status == InvoiceStatus.Raised || i.Status == InvoiceStatus.PartPaid || i.Status == InvoiceStatus.Paid);
        var billed =
            from l in db.InvoiceLines.AsNoTracking()
            join i in invoices on l.InvoiceId equals i.Id
            select new BilledRow { OrderLineId = l.SalesOrderLineId, InvoiceId = i.Id, Quantity = l.Quantity };
        var freed =
            from c in db.CreditNoteLines.AsNoTracking()
            join n in db.CreditNotes.AsNoTracking() on c.CreditNoteId equals n.Id
            join l in db.InvoiceLines.AsNoTracking() on c.InvoiceLineId equals l.Id
            join i in invoices on l.InvoiceId equals i.Id
            where n.BillAgain && n.Status == CreditNoteStatus.Issued
            select new BilledRow { OrderLineId = l.SalesOrderLineId, InvoiceId = i.Id, Quantity = -c.Quantity };
        return billed.Concat(freed);
    }

    /// <summary>Billed quantity per order line (see <see cref="Rows"/>), leaving out one invoice.</summary>
    public static async Task<Dictionary<long, decimal>> BilledAsync(AppDbContext db, List<long> orderLineIds, long? exceptInvoiceId, CancellationToken cancellationToken)
    {
        var rows = await Rows(db).Where(r => orderLineIds.Contains(r.OrderLineId) && r.InvoiceId != exceptInvoiceId).ToListAsync(cancellationToken).ConfigureAwait(false);
        return rows.GroupBy(r => r.OrderLineId).ToDictionary(g => g.Key, g => g.Sum(r => r.Quantity));
    }

    /// <summary>True when an invoice can still be made for some of these order lines.</summary>
    public static async Task<bool> LeftToBillAsync(AppDbContext db, List<SalesOrderLine> lines, CancellationToken cancellationToken)
    {
        var billed = await BilledAsync(db, [.. lines.Select(l => l.Id)], null, cancellationToken).ConfigureAwait(false);
        return lines.Exists(l => l.Quantity > billed.GetValueOrDefault(l.Id));
    }
}

internal sealed class BilledRow
{
    public long OrderLineId { get; init; }

    public long InvoiceId { get; init; }

    public decimal Quantity { get; init; }
}

/// <summary>Invoices have Activity and Attachments.</summary>
internal sealed class InvoiceRecordType(AppDbContext db, ICurrentPermissions permissions) : IRecordType
{
    public string Key => Invoice.RecordKey;

    public string ScreenKey => Permissions.Invoices;

    public async Task<bool> IsVisibleAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        return await db.Invoices.WithinScope(me, Permissions.Invoices).AnyAsync(i => i.Id == id, cancellationToken).ConfigureAwait(false);
    }
}

/// <summary>Top-bar search: invoices by number or customer.</summary>
internal sealed class InvoiceSearchProvider(AppDbContext db, ICurrentPermissions permissions, ITextSearch search) : IGlobalSearchProvider
{
    public string Group => "Invoices";

    public int Order => 55;

    public async Task<IReadOnlyList<SearchHitDto>> SearchAsync(string term, int take, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        if (!me.Can(Permissions.Invoices, PermissionActions.View))
        {
            return [];
        }

        var customers = db.Customers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        var rows = await search.Apply(db.Invoices.WithinScope(me, Permissions.Invoices).AsNoTracking().Where(i => !i.IsDeleted), term, i => i.Number,
                i => customers.Where(c => c.Id == i.CustomerId).Select(c => c.BusinessName).FirstOrDefault())
            .OrderByDescending(i => i.Id).Take(take)
            .Select(i => new { i.Id, i.Number, Name = customers.Where(c => c.Id == i.CustomerId).Select(c => c.BusinessName).FirstOrDefault() })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        return [.. rows.Select(r => new SearchHitDto(r.Number ?? "Draft invoice", r.Name ?? string.Empty, $"/invoices/{r.Id}"))];
    }
}
