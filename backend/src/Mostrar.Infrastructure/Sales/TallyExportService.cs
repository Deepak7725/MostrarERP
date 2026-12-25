using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application;
using Mostrar.Application.Authorization;
using Mostrar.Application.Sales;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Masters;
using Mostrar.Domain.Sales;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Infrastructure.Sales;

/// <summary>Export for Tally (task 4.5). Rows are limited by each screen's own View right and data scope; nothing is saved or marked.</summary>
internal sealed class TallyExportService(AppDbContext db, ICurrentPermissions permissions) : ITallyExportService
{
    // shortcut: "cash" is decided by the payment mode being named Cash, like Receipts; use a list flag when it exists.
    private static bool IsCash(string modeName) => string.Equals(modeName, "Cash", StringComparison.OrdinalIgnoreCase);

    public async Task<TallyFile> ExportAsync(TallyExportRequest request, CancellationToken cancellationToken)
    {
        TallyXml.Check(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var (from, to) = (request.From, request.To);

        var invoices = await db.Invoices.WithinScope(me, Permissions.Invoices).AsNoTracking().Where(i => !i.IsDeleted)
            .Where(i => i.Taxable != 0m) // an all-₹0 invoice has no entries (task J.1)
            .Where(i => i.Status != InvoiceStatus.Draft && i.Status != InvoiceStatus.Cancelled && i.InvoiceDate >= from && i.InvoiceDate <= to)
            .OrderBy(i => i.InvoiceDate).ThenBy(i => i.Id).ToListAsync(cancellationToken).ConfigureAwait(false);
        var notes = !me.Can(Permissions.CreditNotes, PermissionActions.View) ? [] : await db.CreditNotes.WithinScope(me, Permissions.CreditNotes).AsNoTracking().Where(n => !n.IsDeleted)
            .Where(n => n.Taxable != 0m && n.Status == CreditNoteStatus.Issued && n.NoteDate >= from && n.NoteDate <= to)
            .OrderBy(n => n.NoteDate).ThenBy(n => n.Id).ToListAsync(cancellationToken).ConfigureAwait(false);
        var receipts = !me.Can(Permissions.Receipts, PermissionActions.View) ? [] : await db.Receipts.WithinScope(me, Permissions.Receipts).AsNoTracking().Where(r => !r.IsDeleted)
            .Where(r => r.Status == ReceiptStatus.Received && r.ReceiptDate >= from && r.ReceiptDate <= to)
            .OrderBy(r => r.ReceiptDate).ThenBy(r => r.Id).ToListAsync(cancellationToken).ConfigureAwait(false);

        // Task H.3: customer credit paid back is money out.
        var paidBack = !me.Can(Permissions.Receipts, PermissionActions.View) ? [] : await db.CreditRefunds.WithinScope(me, Permissions.Receipts).AsNoTracking()
            .Where(r => r.Status == CreditRefundStatus.Paid && r.RefundDate >= from && r.RefundDate <= to)
            .OrderBy(r => r.RefundDate).ThenBy(r => r.Id).ToListAsync(cancellationToken).ConfigureAwait(false);

        // Money of a cancelled order given back ("Mark refunded") is money out too, on the day it was paid back.
        var refunded = !me.Can(Permissions.Receipts, PermissionActions.View) ? [] : await db.Receipts.WithinScope(me, Permissions.Receipts).AsNoTracking().Where(r => !r.IsDeleted)
            .Where(r => r.Status == ReceiptStatus.Received && r.RefundedOn >= from && r.RefundedOn <= to)
            .OrderBy(r => r.RefundedOn).ThenBy(r => r.Id).ToListAsync(cancellationToken).ConfigureAwait(false);

        var customerIds = invoices.Select(i => i.CustomerId).Concat(notes.Select(n => n.CustomerId)).Concat(receipts.Select(r => r.CustomerId)).Concat(paidBack.Select(r => r.CustomerId)).Concat(refunded.Select(r => r.CustomerId)).Distinct().ToList();
        var invoiceNumbers = await db.Invoices.AsNoTracking().Where(i => notes.Select(n => n.InvoiceId).Contains(i.Id))
            .ToDictionaryAsync(i => i.Id, i => i.Number, cancellationToken).ConfigureAwait(false);
        var modeIds = receipts.Select(r => r.PaymentModeId).Concat(paidBack.Select(r => r.PaymentModeId)).Concat(refunded.Select(r => r.RefundModeId!.Value)).Distinct().ToList();
        // A payment mode or bank account removed since keeps its name here; without it the money would land in Cash (task F.46).
        var modes = await db.MasterItems.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(m => m.List == MasterList.PaymentMode && modeIds.Contains(m.Id))
            .ToDictionaryAsync(m => m.Id, m => m.Name, cancellationToken).ConfigureAwait(false);
        var banks = await db.BankAccounts.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking()
            .ToDictionaryAsync(b => b.Id, b => b.BankName, cancellationToken).ConfigureAwait(false);
        var everyone = await db.Customers.AsNoTracking().Select(c => new { c.Id, c.Code, c.BusinessName }).ToListAsync(cancellationToken).ConfigureAwait(false);
        var customers = TallyXml.PartyLedgers(everyone.Select(c => (c.Id, c.Code, c.BusinessName)),
            [request.SalesLedger, request.CgstLedger, request.SgstLedger, request.IgstLedger, request.RoundOffLedger, request.CashLedger, .. banks.Values]);

        var vouchers = new List<TallyVoucher>();
        vouchers.AddRange(invoices.Select(i => TallyXml.Sale("Sales", i.InvoiceDate, i.Number!, customers[i.CustomerId], $"Invoice {i.Number}",
            i.Taxable, i.Cgst, i.Sgst, i.Igst, i.RoundOff, i.GrandTotal, request)));
        vouchers.AddRange(notes.Select(n => TallyXml.Sale("Credit Note", n.NoteDate, n.Number, customers[n.CustomerId],
            $"Credit note {n.Number} against invoice {invoiceNumbers.GetValueOrDefault(n.InvoiceId)}: {n.Reason}",
            n.Taxable, n.Cgst, n.Sgst, n.Igst, n.RoundOff, n.GrandTotal, request)));
        string Mode(long modeId) => modes.GetValueOrDefault(modeId, string.Empty);
        string Bank(long modeId, long? bankId) => !IsCash(Mode(modeId)) && bankId is { } id && banks.TryGetValue(id, out var name) ? name : request.CashLedger.Trim();
        string How(long modeId, string? reference) => reference is { Length: > 0 } ? $"({Mode(modeId)}, {reference})" : $"({Mode(modeId)})";
        vouchers.AddRange(receipts.Select(r => TallyXml.Receipt(r.ReceiptDate, r.Number, customers[r.CustomerId], $"Receipt {r.Number} {How(r.PaymentModeId, r.Reference)}",
            Bank(r.PaymentModeId, r.BankAccountId), r.Amount)));
        vouchers.AddRange(paidBack.Select(r => TallyXml.Payment(r.RefundDate, $"CREDIT-BACK-{r.Id}", customers[r.CustomerId], $"Customer credit paid back {How(r.PaymentModeId, r.Reference)}",
            Bank(r.PaymentModeId, r.BankAccountId), r.Amount)));

        // shortcut: a refund does not store the bank it was paid from, so this is the bank the money came into. [Confirm] with the accountant; ask for the bank on Mark refunded if it is often another one.
        vouchers.AddRange(refunded.Select(r => TallyXml.Payment(r.RefundedOn!.Value, $"REFUND-{r.Number}", customers[r.CustomerId],
            $"Refund of receipt {r.Number} {How(r.RefundModeId!.Value, r.RefundReference)}" + (IsCash(Mode(r.RefundModeId.Value)) ? string.Empty : ". Check the bank: it is the one of the receipt."),
            Bank(r.RefundModeId.Value, r.BankAccountId), r.Amount)));

        var content = TallyXml.Build(vouchers, [.. customerIds.Select(id => customers[id])]);
        return new TallyFile(string.Create(CultureInfo.InvariantCulture, $"tally-{from:yyyyMMdd}-{to:yyyyMMdd}.xml"), content);
    }
}
