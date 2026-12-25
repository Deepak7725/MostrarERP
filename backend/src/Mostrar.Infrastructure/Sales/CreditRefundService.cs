using Microsoft.EntityFrameworkCore;
using Mostrar.Application;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Authorization;
using Mostrar.Application.Errors;
using Mostrar.Application.Records;
using Mostrar.Application.Sales;
using Mostrar.Domain.Common;
using Mostrar.Domain.Crm;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Records;
using Mostrar.Domain.Sales;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;

namespace Mostrar.Infrastructure.Sales;

/// <summary>Customer credit paid back to the customer (task H.3), see <see cref="CreditRefund"/>.</summary>
internal sealed class CreditRefundService(
    AppDbContext db,
    ICurrentPermissions permissions,
    ICurrentUser user,
    IActivityRecorder activity,
    IClock clock) : ICreditRefundService
{
    public async Task<IReadOnlyList<CreditRefundDto>> ListAsync(long customerId, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        return await ToDtosAsync(me, Visible(me).Where(r => r.CustomerId == customerId), cancellationToken).ConfigureAwait(false);
    }

    public async Task<CreditRefundDto> CreateAsync(CreateCreditRefundRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        await using var tx = await MoneyLock.BeginAsync(db, db.Customers.Where(c => c.Id == request.CustomerId).Select(c => c.Id), cancellationToken).ConfigureAwait(false);
        if (request.ClientKey is { } key
            && await db.CreditRefunds.AsNoTracking().FirstOrDefaultAsync(r => r.ClientKey == key && r.CreatedById == user.UserId, cancellationToken).ConfigureAwait(false) is { } first)
        {
            var cancelled = first.Status == CreditRefundStatus.Cancelled;
            var same = first.CustomerId == request.CustomerId && first.RefundDate == request.RefundDate && first.PaymentModeId == request.PaymentModeId
                && first.BankAccountId == request.BankAccountId && first.Amount == request.Amount && first.Reference == TextRules.Optional(request.Reference, Receipt.ReferenceMaxLength);
            return same && !cancelled
                ? await GetAsync(me, first.Id, cancellationToken).ConfigureAwait(false)
                : throw MoneyLock.AlreadySaved("credit paid back", first.Amount, first.RefundDate, cancelled ? "cancelled" : null);
        }

        var customer = await db.Customers.WithinScope(me, Permissions.Receipts).AsNoTracking().Where(c => c.Id == request.CustomerId)
            .Select(c => new { c.Id, c.AssignedToId }).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That customer was not found.");
        var mode = await ReceiptService.CheckPaymentAsync(db, clock, "refundDate", request.RefundDate, request.PaymentModeId, request.BankAccountId, "came from", cancellationToken).ConfigureAwait(false);
        var taken = await CustomerCredit.TakeAsync(db, customer.Id, request.Amount, decimal.MaxValue, cancellationToken).ConfigureAwait(false);
        if (taken.Max(s => s.Date) is var newest && request.RefundDate < newest)
        {
            throw new InputValidationException("refundDate", $"Part of this money came in on {newest:dd-MMM-yyyy}. It cannot be paid back before that.");
        }

        var refund = DomainRules.Apply(() => new CreditRefund(user.BranchId, customer.Id, customer.AssignedToId, request.RefundDate, request.PaymentModeId, request.Reference,
            request.BankAccountId, request.Amount) { ClientKey = request.ClientKey });
        db.CreditRefunds.Add(refund);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        db.CreditRefundParts.AddRange(taken.Select(s => new CreditRefundPart(refund.Id, s.ReceiptId, s.CreditNoteId, s.Free)));
        activity.Add(Customer.RecordKey, customer.Id, ActivityKind.Note, $"Customer credit paid back: ₹{CustomerCredit.Money(refund.Amount)} by {mode} on {refund.RefundDate:dd-MMM-yyyy}.");
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(me, refund.Id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<CreditRefundDto> CancelAsync(long id, CancelCreditRefundRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        await using var tx = await MoneyLock.BeginAsync(db, db.CreditRefunds.Where(r => r.Id == id).Select(r => r.CustomerId), cancellationToken).ConfigureAwait(false);
        var refund = await Visible(me).SingleOrDefaultAsync(r => r.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That entry was not found.");
        Concurrency.Expect(db, refund, request.Version);
        DomainRules.Apply(() => refund.Cancel(request.Reason!));
        activity.Add(Customer.RecordKey, refund.CustomerId, ActivityKind.Note,
            $"Credit paid back of ₹{CustomerCredit.Money(refund.Amount)} on {refund.RefundDate:dd-MMM-yyyy} cancelled ({refund.CancelReason}): the money is customer credit again.");
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(me, id, cancellationToken).ConfigureAwait(false);
    }

    private IQueryable<CreditRefund> Visible(EffectivePermissions me) => db.CreditRefunds.WithinScope(me, Permissions.Receipts);

    private async Task<CreditRefundDto> GetAsync(EffectivePermissions me, long id, CancellationToken cancellationToken) =>
        (await ToDtosAsync(me, Visible(me).Where(r => r.Id == id), cancellationToken).ConfigureAwait(false)).Single();

    private async Task<List<CreditRefundDto>> ToDtosAsync(EffectivePermissions me, IQueryable<CreditRefund> query, CancellationToken cancellationToken)
    {
        var modes = db.MasterItems.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        var banks = db.BankAccounts.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        var users = db.Users.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        var rows = await query.AsNoTracking().OrderByDescending(r => r.RefundDate).ThenByDescending(r => r.Id).Select(r => new
        {
            R = r,
            Mode = modes.Where(m => m.Id == r.PaymentModeId).Select(m => m.Name).FirstOrDefault(),
            Bank = banks.Where(b => b.Id == r.BankAccountId).Select(b => b.BankName).FirstOrDefault(),
            Account = banks.Where(b => b.Id == r.BankAccountId).Select(b => b.AccountNumber).FirstOrDefault(),
            By = users.Where(u => u.Id == r.CreatedById).Select(u => u.FullName).FirstOrDefault(),
        }).ToListAsync(cancellationToken).ConfigureAwait(false);
        var ids = rows.Select(r => r.R.Id).ToList();
        var sources = (await db.CreditRefundParts.AsNoTracking().Where(p => ids.Contains(p.CreditRefundId)).OrderBy(p => p.Id).Select(p => new
        {
            p.CreditRefundId,
            Number = db.Receipts.Where(r => r.Id == p.ReceiptId).Select(r => r.Number).FirstOrDefault() ?? db.CreditNotes.Where(n => n.Id == p.CreditNoteId).Select(n => n.Number).FirstOrDefault(),
        }).ToListAsync(cancellationToken).ConfigureAwait(false)).ToLookup(p => p.CreditRefundId, p => p.Number);
        var canCancel = me.Can(Permissions.Receipts, PermissionActions.Delete);
        return rows.ConvertAll(x => new CreditRefundDto(x.R.Id, x.R.CustomerId, x.R.RefundDate, x.Mode ?? string.Empty, x.R.Reference,
            x.Bank is null ? null : ReceiptService.BankLabel(x.Bank, x.Account), x.R.Amount, string.Join(", ", sources[x.R.Id]), x.R.Status.ToString(), x.R.CancelReason, x.By,
            canCancel && x.R.Status == CreditRefundStatus.Paid, x.R.Version));
    }
}
