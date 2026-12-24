using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Authorization;
using Mostrar.Application.Crm;
using Mostrar.Application.Errors;
using Mostrar.Application.Exporting;
using Mostrar.Application.Paging;
using Mostrar.Application.Purchase;
using Mostrar.Application.Records;
using Mostrar.Application.Search;
using Mostrar.Application.Settings;
using Mostrar.Domain.Common;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Masters;
using Mostrar.Domain.Purchase;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;

namespace Mostrar.Infrastructure.Purchase;

/// <summary>Day-to-day expenses (task 4.3, spec §10). Rules: see <see cref="Expense"/>.</summary>
internal sealed class ExpenseService(
    AppDbContext db,
    ICurrentUser currentUser,
    ICurrentPermissions permissions,
    IClock clock,
    ITextSearch search,
    IExcelExporter exporter) : IExpenseService
{
    private static readonly Dictionary<string, Expression<Func<Expense, object?>>> Sortable = new(StringComparer.OrdinalIgnoreCase)
    {
        ["expenseDate"] = e => e.ExpenseDate,
        ["amount"] = e => e.Amount,
    };

    public async Task<PagedResult<ExpenseListItemDto>> ListAsync(PageRequest request, ExpenseListFilter filter, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        return await Rows(me, request, filter).ToPagedResultAsync(request, cancellationToken).ConfigureAwait(false);
    }

    public async Task<ExportFile> ExportAsync(PageRequest request, ExpenseListFilter filter, string? columns, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var rows = await Rows(me, request, filter).ToExportRowsAsync(cancellationToken).ConfigureAwait(false);
        return exporter.Build("Expenses", ExportRules.Pick(ExpenseExport.Columns, columns), rows);
    }

    private IQueryable<ExpenseListItemDto> Rows(EffectivePermissions me, PageRequest request, ExpenseListFilter filter)
    {
        ArgumentNullException.ThrowIfNull(request);
        ArgumentNullException.ThrowIfNull(filter);
        // IgnoreQueryFilters on the name look-ups below switches the soft-delete filter off for the whole query, so it is repeated here.
        var query = Visible(me).AsNoTracking().Where(e => !e.IsDeleted);
        if (filter.HeadId is { } head)
        {
            query = query.Where(e => e.ExpenseHeadId == head);
        }

        if (filter.From is { } from)
        {
            query = query.Where(e => e.ExpenseDate >= from);
        }

        if (filter.To is { } to)
        {
            query = query.Where(e => e.ExpenseDate <= to);
        }

        var items = db.MasterItems.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        query = search.Apply(query, request.Search, e => e.PaidTo, e => e.Note, e => items.Where(m => m.Id == e.ExpenseHeadId).Select(m => m.Name).FirstOrDefault())
            .ApplySort(request.Sort, Sortable, "-expenseDate");
        return query.Select(e => new ExpenseListItemDto(e.Id, e.ExpenseDate,
            items.Where(m => m.Id == e.ExpenseHeadId).Select(m => m.Name).FirstOrDefault() ?? string.Empty,
            e.Amount, e.GstAmount, items.Where(m => m.Id == e.PaymentModeId).Select(m => m.Name).FirstOrDefault(), e.PaidTo, e.Note));
    }

    public async Task<ExpenseOptionsDto> OptionsAsync(CancellationToken cancellationToken)
    {
        async Task<List<OptionDto>> ListAsync(MasterList list) =>
            await db.MasterItems.AsNoTracking().Where(m => m.List == list && m.IsActive).OrderBy(m => m.Name)
                .Select(m => new OptionDto(m.Id, m.Name)).ToListAsync(cancellationToken).ConfigureAwait(false);
        return new ExpenseOptionsDto(await ListAsync(MasterList.ExpenseHead).ConfigureAwait(false), await ListAsync(MasterList.PaymentMode).ConfigureAwait(false));
    }

    public async Task<ExpenseDto> GetAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var e = await Visible(me).AsNoTracking().SingleOrDefaultAsync(x => x.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That expense was not found.");
        var names = await db.MasterItems.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking()
            .Where(m => m.Id == e.ExpenseHeadId || m.Id == e.PaymentModeId).ToDictionaryAsync(m => m.Id, m => m.Name, cancellationToken).ConfigureAwait(false);
        return new ExpenseDto(e.Id, e.ExpenseDate, e.ExpenseHeadId, names[e.ExpenseHeadId], e.Amount, e.GstAmount, e.PaymentModeId,
            e.PaymentModeId is { } mode ? names.GetValueOrDefault(mode) : null, e.PaidTo, e.Note,
            CanEdit: me.Can(Permissions.Expenses, PermissionActions.Edit),
            CanDelete: me.Can(Permissions.Expenses, PermissionActions.Delete),
            e.Version);
    }

    public async Task<ExpenseDto> CreateAsync(SaveExpenseRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        await using var tx = await MoneyLock.BeginForUserAsync(db, currentUser.UserId, cancellationToken).ConfigureAwait(false);
        if (await SavedBeforeAsync(request, cancellationToken).ConfigureAwait(false) is { } first)
        {
            return first;
        }

        await CheckAsync(request, null, cancellationToken).ConfigureAwait(false);
        var expense = new Expense(currentUser.UserId) { ClientKey = request.ClientKey };
        DomainRules.Apply(() => expense.Update(request.ExpenseDate ?? Today(), request.ExpenseHeadId, request.Amount, request.GstAmount, request.PaymentModeId, request.PaidTo, request.Note));
        CheckNotFuture(expense.ExpenseDate);
        db.Expenses.Add(expense);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(expense.Id, cancellationToken).ConfigureAwait(false);
    }

    /// <summary>Task F.45: the same expense sent again because the first answer got lost (see ReceiptService). A deleted one counts too.</summary>
    private async Task<ExpenseDto?> SavedBeforeAsync(SaveExpenseRequest request, CancellationToken cancellationToken)
    {
        if (request.ClientKey is not { } key
            || await db.Expenses.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking()
                .FirstOrDefaultAsync(e => e.ClientKey == key && e.CreatedById == currentUser.UserId, cancellationToken).ConfigureAwait(false) is not { } first)
        {
            return null;
        }

        var same = !first.IsDeleted && first.ExpenseDate == (request.ExpenseDate ?? first.ExpenseDate) && first.ExpenseHeadId == request.ExpenseHeadId && first.Amount == request.Amount
            && first.GstAmount == request.GstAmount && first.PaymentModeId == request.PaymentModeId
            && first.PaidTo == TextRules.Optional(request.PaidTo, Expense.PaidToMaxLength) && first.Note == TextRules.Optional(request.Note, Expense.NoteMaxLength);
        return same
            ? await GetAsync(first.Id, cancellationToken).ConfigureAwait(false)
            : throw MoneyLock.AlreadySaved("an expense", first.Amount, first.ExpenseDate, first.IsDeleted ? "deleted" : null);
    }

    public async Task<ExpenseDto> UpdateAsync(long id, SaveExpenseRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var expense = await Visible(me).SingleOrDefaultAsync(e => e.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That expense was not found.");
        Concurrency.Expect(db, expense, request.Version);
        await CheckAsync(request, expense, cancellationToken).ConfigureAwait(false);
        DomainRules.Apply(() => expense.Update(request.ExpenseDate ?? expense.ExpenseDate, request.ExpenseHeadId, request.Amount, request.GstAmount, request.PaymentModeId, request.PaidTo, request.Note));
        CheckNotFuture(expense.ExpenseDate);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task DeleteAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var expense = await Visible(me).SingleOrDefaultAsync(e => e.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That expense was not found.");
        db.Expenses.Remove(expense); // soft delete: hidden, never erased
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
    }

    /// <summary>The head and mode must be on the lists (the ones already on the expense may stay).</summary>
    private async Task CheckAsync(SaveExpenseRequest request, Expense? current, CancellationToken cancellationToken)
    {
        var keepHead = current?.ExpenseHeadId;
        var keepMode = current?.PaymentModeId;
        if (!await db.MasterItems.AsNoTracking().AnyAsync(m => m.Id == request.ExpenseHeadId && m.List == MasterList.ExpenseHead && (m.IsActive || m.Id == keepHead), cancellationToken).ConfigureAwait(false))
        {
            throw new InputValidationException("expenseHeadId", "Choose the expense head. Add heads in Settings → Lists.");
        }

        if (request.PaymentModeId is { } modeId
            && !await db.MasterItems.AsNoTracking().AnyAsync(m => m.Id == modeId && m.List == MasterList.PaymentMode && (m.IsActive || m.Id == keepMode), cancellationToken).ConfigureAwait(false))
        {
            throw new InputValidationException("paymentModeId", "Choose how it was paid.");
        }
    }

    private void CheckNotFuture(DateOnly date)
    {
        if (date > Today())
        {
            throw new InputValidationException("expenseDate", "The date cannot be in the future.");
        }
    }

    private DateOnly Today() => IndiaTime.DateOf(clock.UtcNow);

    private IQueryable<Expense> Visible(EffectivePermissions me) => db.Expenses.WithinScope(me, Permissions.Expenses);
}

/// <summary>Expenses have Activity and Attachments (a photo of the bill goes here).</summary>
internal sealed class ExpenseRecordType(AppDbContext db, ICurrentPermissions permissions) : IRecordType
{
    public string Key => Expense.RecordKey;

    public string ScreenKey => Permissions.Expenses;

    public async Task<bool> IsVisibleAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        return await db.Expenses.WithinScope(me, Permissions.Expenses).AnyAsync(e => e.Id == id, cancellationToken).ConfigureAwait(false);
    }
}

/// <summary>An expense head or payment mode used on an expense cannot be deleted from Settings → Lists.</summary>
internal sealed class ExpensesUseListItems(AppDbContext db) : IUsageCheck<MasterItem>
{
    async Task<IReadOnlySet<long>> IUsageCheck<MasterItem>.FindUsedAsync(IReadOnlyCollection<long> ids, CancellationToken cancellationToken)
    {
        var all = db.Expenses.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking();
        var heads = await all.Where(e => ids.Contains(e.ExpenseHeadId)).Select(e => e.ExpenseHeadId).Distinct().ToListAsync(cancellationToken).ConfigureAwait(false);
        var modes = await all.Where(e => e.PaymentModeId != null && ids.Contains(e.PaymentModeId.Value)).Select(e => e.PaymentModeId!.Value).Distinct().ToListAsync(cancellationToken).ConfigureAwait(false);
        return heads.Concat(modes).ToHashSet();
    }
}
