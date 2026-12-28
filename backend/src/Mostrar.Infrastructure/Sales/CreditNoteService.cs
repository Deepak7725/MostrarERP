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
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;

namespace Mostrar.Infrastructure.Sales;

/// <summary>Credit notes (task 4.2, spec §10). Rules: see <see cref="CreditNote"/>.</summary>
internal sealed class CreditNoteService(
    AppDbContext db,
    ICurrentPermissions permissions,
    INumberingService numbering,
    IActivityRecorder activity,
    IClock clock,
    ITextSearch search,
    IExcelExporter exporter,
    Application.Files.IFileStore files,
    Files.DocumentCopies copies) : ICreditNoteService
{
    private static readonly Dictionary<string, Expression<Func<CreditNote, object?>>> Sortable = new(StringComparer.OrdinalIgnoreCase)
    {
        ["number"] = n => n.Id,
        ["noteDate"] = n => n.NoteDate,
        ["grandTotal"] = n => n.GrandTotal,
        ["status"] = n => n.Status,
    };

    public async Task<PagedResult<CreditNoteListItemDto>> ListAsync(PageRequest request, CreditNoteListFilter filter, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        return await Rows(me, request, filter).ToPagedResultAsync(request, cancellationToken).ConfigureAwait(false);
    }

    public async Task<ExportFile> ExportAsync(PageRequest request, CreditNoteListFilter filter, string? columns, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var rows = await Rows(me, request, filter).ToExportRowsAsync(cancellationToken).ConfigureAwait(false);
        return exporter.Build("Credit notes", ExportRules.Pick(CreditNoteExport.Columns, columns), rows);
    }

    private IQueryable<CreditNoteListItemDto> Rows(EffectivePermissions me, PageRequest request, CreditNoteListFilter filter)
    {
        ArgumentNullException.ThrowIfNull(request);
        ArgumentNullException.ThrowIfNull(filter);
        // IgnoreQueryFilters on the name look-ups below switches the soft-delete filter off for the whole query, so it is repeated here.
        var query = Visible(me).AsNoTracking().Where(n => !n.IsDeleted);
        if (!string.IsNullOrWhiteSpace(filter.Status) && !string.Equals(filter.Status, "all", StringComparison.OrdinalIgnoreCase))
        {
            var wanted = Enum.TryParse<CreditNoteStatus>(filter.Status, ignoreCase: true, out var s) && Enum.IsDefined(s)
                ? s
                : throw new InputValidationException("status", "Choose Issued or Cancelled.");
            query = query.Where(n => n.Status == wanted);
        }

        if (filter.CustomerId is { } customerId)
        {
            query = query.Where(n => n.CustomerId == customerId);
        }

        if (filter.InvoiceId is { } invoiceId)
        {
            query = query.Where(n => n.InvoiceId == invoiceId);
        }

        if (filter.From is { } from)
        {
            query = query.Where(n => n.NoteDate >= from);
        }

        if (filter.To is { } to)
        {
            query = query.Where(n => n.NoteDate <= to);
        }

        var customers = db.Customers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        var invoices = db.Invoices.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        query = search.Apply(query, request.Search, n => n.Number, n => n.Reason,
                n => customers.Where(c => c.Id == n.CustomerId).Select(c => c.BusinessName).FirstOrDefault(),
                n => invoices.Where(i => i.Id == n.InvoiceId).Select(i => i.Number).FirstOrDefault())
            .ApplySort(request.Sort, Sortable, "-number");
        return query.Select(n => new CreditNoteListItemDto(n.Id, n.Number, n.NoteDate, n.InvoiceId,
            invoices.Where(i => i.Id == n.InvoiceId).Select(i => i.Number).FirstOrDefault() ?? string.Empty,
            customers.Where(c => c.Id == n.CustomerId).Select(c => c.BusinessName).FirstOrDefault() ?? string.Empty,
            n.Reason, n.GrandTotal, n.Status.ToString()));
    }

    public async Task<CreditNoteDto> GetAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var note = await Visible(me).AsNoTracking().SingleOrDefaultAsync(n => n.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That credit note was not found.");
        return await ToDtoAsync(me, note, cancellationToken).ConfigureAwait(false);
    }

    public async Task<IReadOnlyList<CreditableLineDto>> CreditableAsync(long invoiceId, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var invoice = await db.Invoices.WithinScope(me, Permissions.CreditNotes).AsNoTracking().SingleOrDefaultAsync(i => i.Id == invoiceId, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That invoice was not found.");
        var lines = await LinesAsync(invoice.Id, cancellationToken).ConfigureAwait(false);
        return [.. lines.Select(l => new CreditableLineDto(l.Line.Id, l.Description, l.Unit, l.Line.Quantity, l.Line.Quantity - l.Credited, l.Order.Rate, l.Order.DiscountPercent, l.Line.GstPercent))];
    }

    public async Task<CreditNoteDto> CreateAsync(CreateCreditNoteRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        await using var tx = await MoneyLock.BeginAsync(db, db.Invoices.Where(i => i.Id == request.InvoiceId).Select(i => i.CustomerId), cancellationToken).ConfigureAwait(false);
        if (await SavedBeforeAsync(request, me.UserId, cancellationToken).ConfigureAwait(false) is { } first)
        {
            return first;
        }

        var invoice = await db.Invoices.WithinScope(me, Permissions.CreditNotes).SingleOrDefaultAsync(i => i.Id == request.InvoiceId, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That invoice was not found.");
        if (!invoice.IsLive)
        {
            throw new BusinessRuleException("A credit note is made only against a raised invoice.");
        }

        if (request.NoteDate > IndiaTime.DateOf(clock.UtcNow))
        {
            throw new InputValidationException("noteDate", "The date cannot be in the future.");
        }

        if (request.NoteDate < invoice.InvoiceDate)
        {
            throw new InputValidationException("noteDate", "The date cannot be before the invoice date.");
        }

        var lines = (await LinesAsync(invoice.Id, cancellationToken).ConfigureAwait(false)).ToDictionary(l => l.Line.Id);
        var wanted = new List<(InvoiceLineRow Row, decimal Quantity)>();
        for (var i = 0; i < request.Lines.Count; i++)
        {
            var r = request.Lines[i];
            if (r.Quantity == 0)
            {
                continue;
            }

            if (!lines.TryGetValue(r.InvoiceLineId, out var row) || wanted.Any(w => w.Row.Line.Id == r.InvoiceLineId))
            {
                throw new InputValidationException($"lines[{i}].invoiceLineId", "Each line must be a different line of the invoice.");
            }

            var left = row.Line.Quantity - row.Credited;
            if (r.Quantity > left)
            {
                throw new InputValidationException($"lines[{i}].quantity", $"Only {left.ToString("0.###", CultureInfo.InvariantCulture)} is left to credit back.");
            }

            wanted.Add((row, r.Quantity));
        }

        if (wanted.Count == 0)
        {
            throw new InputValidationException("lines", "Credit back at least one line (quantity above 0).");
        }

        wanted = [.. wanted.OrderBy(w => w.Row.Line.SortOrder)];
        var roundOff = await db.Companies.AsNoTracking().Where(c => c.Id == db.CurrentCompanyId).Select(c => c.RoundOff).FirstAsync(cancellationToken).ConfigureAwait(false);
        var totals = GstCalculator.Calculate(invoice.SellerStateCode, invoice.PlaceOfSupply,
            wanted.Select(w => new GstLineInput(w.Quantity, w.Row.Order.Rate, w.Row.Order.DiscountPercent, w.Row.Line.GstPercent)), [], roundOff);

        // Rounded with the invoice's earlier notes, so notes in parts never give back a rupee more or less than the invoice; the last one takes its exact rest.
        var earlier = await db.CreditNotes.AsNoTracking().Where(n => n.InvoiceId == invoice.Id && n.Status == CreditNoteStatus.Issued)
            .Select(n => new { n.GrandTotal, Exact = n.GrandTotal - n.RoundOff }).ToListAsync(cancellationToken).ConfigureAwait(false);
        var exact = totals.GrandTotal - totals.RoundOff;
        var isLast = lines.Values.All(l => l.Credited + wanted.Where(w => w.Row == l).Sum(w => w.Quantity) == l.Line.Quantity);
        var credited = isLast ? invoice.GrandTotal : Math.Min(GstCalculator.Round(earlier.Sum(n => n.Exact) + exact, roundOff), invoice.GrandTotal);
        var total = credited - earlier.Sum(n => n.GrandTotal);
        totals = totals with { GrandTotal = total, RoundOff = total - exact };
        // Task F.45: the buyer of its invoice, so both stay in the same GST group; the seller of today. [Confirm] with the accountant.
        var parties = await InvoiceDocuments.PartiesTodayAsync(db, invoice, cancellationToken).ConfigureAwait(false);
        if (invoice.BuyerBlock is not null)
        {
            parties = parties with { Buyer = invoice.BuyerBlock, BuyerGstin = invoice.BuyerGstin };
        }

        var note = DomainRules.Apply(() => new CreditNote(invoice, request.NoteDate, request.Reason!.Trim(), totals, parties) { ClientKey = request.ClientKey, BillAgain = request.BillAgain });
        var number = await numbering.NextAsync(DocumentType.CreditNote, invoice.BranchId, cancellationToken).ConfigureAwait(false);
        DomainRules.Apply(() => note.Issue(number, invoice));
        db.CreditNotes.Add(note);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        for (var i = 0; i < wanted.Count; i++)
        {
            var (row, quantity) = wanted[i];
            var amounts = totals.Lines[i];
            db.CreditNoteLines.Add(DomainRules.Apply(() => new CreditNoteLine(note.Id, row.Line.Id, i, quantity, row.Line.HsnCode, amounts)));
        }

        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false); // OrderProgress reads the lines
        var credit = note.GrandTotal - note.Applied;
        var again = note.BillAgain ? " These goods can be billed again." : string.Empty;
        activity.Add(CreditNote.RecordKey, note.Id, ActivityKind.Note, $"Issued against invoice {invoice.Number} ({note.Reason}).{again}");
        activity.Add(Invoice.RecordKey, invoice.Id, ActivityKind.Note, $"Credit note {number} of ₹{Money(note.GrandTotal)} ({note.Reason})."
            + (credit > 0 ? $" ₹{Money(credit)} kept as customer credit." : string.Empty) + again);
        if (note.BillAgain)
        {
            activity.Add(SalesOrder.RecordKey, invoice.SalesOrderId, ActivityKind.Note, $"Credit note {number} on invoice {invoice.Number} ({note.Reason}): its goods can be billed again.");
        }

        await OrderProgress.FollowAsync(db, activity, invoice.SalesOrderId, "money", cancellationToken).ConfigureAwait(false);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);

        return await GetAsync(note.Id, cancellationToken).ConfigureAwait(false);
    }

    /// <summary>Task F.45: the same credit note sent again because the first answer got lost (see ReceiptService).</summary>
    private async Task<CreditNoteDto?> SavedBeforeAsync(CreateCreditNoteRequest request, long? userId, CancellationToken cancellationToken)
    {
        if (request.ClientKey is not { } key
            || await db.CreditNotes.AsNoTracking().FirstOrDefaultAsync(n => n.ClientKey == key && n.CreatedById == userId, cancellationToken).ConfigureAwait(false) is not { } first)
        {
            return null;
        }

        var cancelled = first.Status == CreditNoteStatus.Cancelled;
        if (!cancelled && first.InvoiceId == request.InvoiceId && first.NoteDate == request.NoteDate && first.Reason == request.Reason!.Trim()
            && first.BillAgain == request.BillAgain)
        {
            var saved = await db.CreditNoteLines.AsNoTracking().Where(l => l.CreditNoteId == first.Id).Select(l => new CreditNoteLineRequest(l.InvoiceLineId, l.Quantity))
                .ToListAsync(cancellationToken).ConfigureAwait(false);
            if (saved.ToHashSet().SetEquals(request.Lines.Where(l => l.Quantity != 0)))
            {
                return await GetAsync(first.Id, cancellationToken).ConfigureAwait(false);
            }
        }

        throw MoneyLock.AlreadySaved($"credit note {first.Number}", first.GrandTotal, first.NoteDate, cancelled ? "cancelled" : null);
    }

    public async Task<CreditNoteDto> CancelAsync(long id, CancelCreditNoteRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        await using var tx = await MoneyLock.BeginAsync(db, db.CreditNotes.Where(n => n.Id == id).Select(n => n.CustomerId), cancellationToken).ConfigureAwait(false);
        var note = await Visible(me).SingleOrDefaultAsync(n => n.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That credit note was not found.");
        Concurrency.Expect(db, note, request.Version);
        if (note.Status != CreditNoteStatus.Issued)
        {
            throw new BusinessRuleException("This credit note is already cancelled.");
        }

        await CustomerCredit.CheckNotPaidBackAsync(db, null, id, $"credit note {note.Number}", cancellationToken).ConfigureAwait(false);
        if (await BilledTwiceAsync(note, cancellationToken).ConfigureAwait(false) is { } why)
        {
            throw new BusinessRuleException(why);
        }

        // Its left-over money used on other invoices (or later on its own) is taken back first.
        var reason = request.Reason!.Trim();
        var used = await db.InvoicePayments.Where(p => p.CreditNoteId == id).ToListAsync(cancellationToken).ConfigureAwait(false);
        var invoiceIds = used.Select(p => p.InvoiceId).Append(note.InvoiceId).Distinct().ToList();
        var invoices = await db.Invoices.Where(i => invoiceIds.Contains(i.Id)).ToDictionaryAsync(i => i.Id, cancellationToken).ConfigureAwait(false);
        foreach (var group in used.GroupBy(p => p.InvoiceId))
        {
            var invoice = invoices[group.Key];
            var amount = group.Sum(p => p.Amount);
            DomainRules.Apply(() => invoice.AddPaid(-amount));
            activity.Add(Invoice.RecordKey, invoice.Id, ActivityKind.Note, $"Credit note {note.Number} cancelled ({reason}): ₹{Money(amount)} of its credit no longer used here.");
        }

        db.InvoicePayments.RemoveRange(used);
        var orderIds = await OrderCredits.TakeOffAsync(db, activity, null, id, $"Credit note {note.Number}", reason, cancellationToken).ConfigureAwait(false);
        DomainRules.Apply(() => note.Cancel(reason, invoices[note.InvoiceId]));
        activity.Add(CreditNote.RecordKey, id, ActivityKind.StatusChange, $"Issued → Cancelled ({reason})");
        activity.Add(Invoice.RecordKey, note.InvoiceId, ActivityKind.Note, $"Credit note {note.Number} cancelled ({reason}).");

        // Those invoices are owed again: money kept on their orders pays them, and what an order no longer needs is customer credit.
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        orderIds = [.. invoices.Values.Select(i => i.SalesOrderId).Concat(orderIds).Distinct()];
        foreach (var order in await db.SalesOrders.Where(o => orderIds.Contains(o.Id)).ToListAsync(cancellationToken).ConfigureAwait(false))
        {
            var kept = await OrderCredits.FreeSpareAsync(db, activity, order, cancellationToken).ConfigureAwait(false);
            if (kept > 0)
            {
                activity.Add(SalesOrder.RecordKey, order.Id, ActivityKind.Note, $"Credit note {note.Number} cancelled ({reason}): ₹{Money(kept)} received is now customer credit.");
            }
        }

        await OrderProgress.FollowAsync(db, activity, orderIds, "money", cancellationToken).ConfigureAwait(false);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<CreditNoteFile> PdfAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var note = await Visible(me).AsNoTracking().SingleOrDefaultAsync(n => n.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That credit note was not found.");
        var dto = await ToDtoAsync(me, note, cancellationToken).ConfigureAwait(false);
        var invoiceDate = await db.Invoices.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).Where(i => i.Id == note.InvoiceId).Select(i => i.InvoiceDate)
            .FirstAsync(cancellationToken).ConfigureAwait(false);
        var file = await InvoiceDocuments.RenderCreditNoteAsync(db, files, note, dto, invoiceDate, cancellationToken).ConfigureAwait(false);
        await copies.KeepAsync(file.Content, file.FileName, Files.DocumentCopies.CreditNotes).ConfigureAwait(false);
        return file;
    }

    /// <summary>
    /// Why cancelling a "bill again" note would bill goods twice; null when it would not. Its goods are on an invoice again: a raised one
    /// whose line for them was written after the note (a line only changes while its invoice is a Draft; a Draft does not count, raising
    /// it checks what is left). Or the order was closed with what was sent since, so there is no room for them.
    /// </summary>
    private async Task<string?> BilledTwiceAsync(CreditNote note, CancellationToken cancellationToken)
    {
        if (!note.BillAgain)
        {
            return null;
        }

        var goods = await (
                from c in db.CreditNoteLines
                join l in db.InvoiceLines on c.InvoiceLineId equals l.Id
                join o in db.SalesOrderLines on l.SalesOrderLineId equals o.Id
                where c.CreditNoteId == note.Id
                select new { o.Id, Ordered = o.Quantity, c.Quantity })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var orderLineIds = goods.ConvertAll(g => g.Id);
        var again = await (
                from l in db.InvoiceLines
                join i in db.Invoices on l.InvoiceId equals i.Id
                where i.Id != note.InvoiceId && (i.Status == InvoiceStatus.Raised || i.Status == InvoiceStatus.PartPaid || i.Status == InvoiceStatus.Paid)
                    && l.UpdatedAtUtc >= note.CreatedAtUtc && orderLineIds.Contains(l.SalesOrderLineId)
                orderby i.Id
                select i.Number)
            .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        if (again is not null)
        {
            return $"The goods of this credit note were billed again on invoice {again}, so it cannot be cancelled: they would be billed twice.";
        }

        var billed = await InvoiceBalances.BilledAsync(db, orderLineIds, null, cancellationToken).ConfigureAwait(false);
        return goods.Exists(g => billed.GetValueOrDefault(g.Id) + g.Quantity > g.Ordered)
            ? "The order was closed with what was sent after this credit note, so it cannot be cancelled: more would be billed than the order holds."
            : null;
    }

    private sealed record InvoiceLineRow(InvoiceLine Line, SalesOrderLine Order, string Description, string? Unit, decimal Credited);

    /// <summary>The invoice's lines with their order line, unit and the quantity already on issued credit notes.</summary>
    private async Task<List<InvoiceLineRow>> LinesAsync(long invoiceId, CancellationToken cancellationToken)
    {
        var rows = await (
                from l in db.InvoiceLines.AsNoTracking()
                join o in db.SalesOrderLines.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking() on l.SalesOrderLineId equals o.Id
                where l.InvoiceId == invoiceId && !l.IsDeleted
                orderby l.SortOrder
                select new { l, o })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var ids = rows.Select(r => r.l.Id).ToList();
        var credited = await (
                from cl in db.CreditNoteLines.AsNoTracking()
                join n in db.CreditNotes.AsNoTracking() on cl.CreditNoteId equals n.Id
                where n.Status == CreditNoteStatus.Issued && ids.Contains(cl.InvoiceLineId)
                group cl by cl.InvoiceLineId into g
                select new { g.Key, Quantity = g.Sum(x => x.Quantity) })
            .ToDictionaryAsync(g => g.Key, g => g.Quantity, cancellationToken).ConfigureAwait(false);
        var unitIds = rows.Select(r => r.o.UnitId).OfType<long>().Distinct().ToList();
        var units = await db.MasterItems.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(m => unitIds.Contains(m.Id))
            .ToDictionaryAsync(m => m.Id, m => m.Name, cancellationToken).ConfigureAwait(false);
        return [.. rows.Select(r => new InvoiceLineRow(r.l, r.o, r.o.Description.Split('\n', 2, StringSplitOptions.TrimEntries)[0],
            r.o.UnitId is { } u ? units.GetValueOrDefault(u) : null, credited.GetValueOrDefault(r.l.Id)))];
    }

    private async Task<CreditNoteDto> ToDtoAsync(EffectivePermissions me, CreditNote note, CancellationToken cancellationToken)
    {
        var invoiceLines = (await LinesAsync(note.InvoiceId, cancellationToken).ConfigureAwait(false)).ToDictionary(l => l.Line.Id);
        var rows = await db.CreditNoteLines.AsNoTracking().Where(l => l.CreditNoteId == note.Id).OrderBy(l => l.SortOrder).ToListAsync(cancellationToken).ConfigureAwait(false);
        var lines = rows.Select(r =>
        {
            var src = invoiceLines.GetValueOrDefault(r.InvoiceLineId);
            var gst = r.Cgst + r.Sgst + r.Igst;
            return new CreditNoteLineDto(r.InvoiceLineId, src?.Description ?? string.Empty, r.HsnCode, src?.Unit, r.Quantity, src?.Order.Rate ?? 0m,
                src?.Order.DiscountPercent ?? 0m, r.GstPercent, r.Taxable, gst, r.Taxable + gst);
        }).ToList();
        var invoiceNumber = await db.Invoices.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).Where(i => i.Id == note.InvoiceId).Select(i => i.Number)
            .FirstAsync(cancellationToken).ConfigureAwait(false);
        var customer = InvoiceDocuments.Block(note.BuyerBlock)?.Title
            ?? await db.Customers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).Where(c => c.Id == note.CustomerId).Select(c => c.BusinessName)
                .FirstAsync(cancellationToken).ConfigureAwait(false);
        var paidBack = await CustomerCredit.PaidBack(db).Where(p => p.CreditNoteId == note.Id).SumAsync(p => (decimal?)p.Amount, cancellationToken).ConfigureAwait(false) ?? 0m;
        var creditLeft = note.Status == CreditNoteStatus.Cancelled ? 0m : note.GrandTotal - note.Applied - paidBack
            - (await db.InvoicePayments.Where(p => p.CreditNoteId == note.Id).SumAsync(p => (decimal?)p.Amount, cancellationToken).ConfigureAwait(false) ?? 0m)
            - (await db.OrderCredits.Where(c => c.CreditNoteId == note.Id).SumAsync(c => (decimal?)c.Amount, cancellationToken).ConfigureAwait(false) ?? 0m);
        var canCancel = note.Status == CreditNoteStatus.Issued && me.Can(Permissions.CreditNotes, PermissionActions.Delete) && paidBack == 0m
            && await BilledTwiceAsync(note, cancellationToken).ConfigureAwait(false) is null;
        return new CreditNoteDto(note.Id, note.Number, note.NoteDate, note.InvoiceId, invoiceNumber ?? string.Empty, note.CustomerId, customer, note.Reason,
            note.Status.ToString(), note.CancelReason, lines,
            new InvoiceTotalsDto(note.PlaceOfSupply != note.SellerStateCode, note.Taxable, note.Cgst, note.Sgst, note.Igst, note.RoundOff, note.GrandTotal,
                AmountInWords.Rupees(note.GrandTotal)),
            note.Applied,
            CanCancel: canCancel,
            note.Version,
            note.BillAgain,
            creditLeft,
            paidBack);
    }

    private IQueryable<CreditNote> Visible(EffectivePermissions me) => db.CreditNotes.WithinScope(me, Permissions.CreditNotes);

    private static string Money(decimal value) => value.ToString("N2", CultureInfo.InvariantCulture);
}

/// <summary>Credit notes have Activity and Attachments.</summary>
internal sealed class CreditNoteRecordType(AppDbContext db, ICurrentPermissions permissions) : IRecordType
{
    public string Key => CreditNote.RecordKey;

    public string ScreenKey => Permissions.CreditNotes;

    public async Task<bool> IsVisibleAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        return await db.CreditNotes.WithinScope(me, Permissions.CreditNotes).AnyAsync(n => n.Id == id, cancellationToken).ConfigureAwait(false);
    }
}
