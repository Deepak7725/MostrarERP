using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application;
using Mostrar.Application.Authorization;
using Mostrar.Application.Errors;
using Mostrar.Application.Exporting;
using Mostrar.Application.Paging;
using Mostrar.Application.Purchase;
using Mostrar.Application.Search;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Purchase;
using Mostrar.Domain.Tax;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;

namespace Mostrar.Infrastructure.Purchase;

/// <summary>Suppliers (task 3.2, spec §8). Rules: see <see cref="Supplier"/> and SupplierContracts.</summary>
internal sealed class SupplierService(AppDbContext db, ICurrentPermissions permissions, ITextSearch search, IExcelExporter exporter) : ISupplierService
{
    private static readonly Dictionary<string, Expression<Func<Supplier, object?>>> Sortable = new(StringComparer.OrdinalIgnoreCase)
    {
        ["name"] = s => s.Name,
        ["city"] = s => s.City,
        ["paymentTermsDays"] = s => s.PaymentTermsDays,
        ["newest"] = s => s.Id,
    };

    private sealed record Row(long Id, string Name, string? ContactPerson, string? Mobile, string? City, string StateCode, int? PaymentTermsDays, bool IsActive)
    {
        public SupplierListItemDto ToDto() => new(Id, Name, ContactPerson, Mobile, City, StateName(StateCode), PaymentTermsDays, IsActive);
    }

    public async Task<PagedResult<SupplierListItemDto>> ListAsync(PageRequest request, SupplierListFilter filter, CancellationToken cancellationToken)
    {
        var page = await Rows(request, filter).ToPagedResultAsync(request, cancellationToken).ConfigureAwait(false);
        return new PagedResult<SupplierListItemDto>([.. page.Items.Select(r => r.ToDto())], page.Total, page.Page, page.PageSize);
    }

    public async Task<ExportFile> ExportAsync(PageRequest request, SupplierListFilter filter, string? columns, CancellationToken cancellationToken)
    {
        var picked = ExportRules.Pick(SupplierExport.Columns, columns);
        var rows = await Rows(request, filter).ToExportRowsAsync(cancellationToken).ConfigureAwait(false);
        return exporter.Build("Suppliers", picked, [.. rows.Select(r => r.ToDto())]);
    }

    private IQueryable<Row> Rows(PageRequest request, SupplierListFilter filter)
    {
        ArgumentNullException.ThrowIfNull(request);
        ArgumentNullException.ThrowIfNull(filter);
        var query = db.Suppliers.AsNoTracking();
        if (!filter.ShowInactive)
        {
            query = query.Where(s => s.IsActive);
        }

        query = search.Apply(query, request.Search, s => s.Name, s => s.ContactPerson, s => s.City, s => s.Mobile)
            .ApplySort(request.Sort, Sortable, "name");
        return query.Select(s => new Row(s.Id, s.Name, s.ContactPerson, s.Mobile, s.City, s.StateCode, s.PaymentTermsDays, s.IsActive));
    }

    public async Task<SupplierDto> GetAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var s = await db.Suppliers.AsNoTracking().SingleOrDefaultAsync(x => x.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That supplier was not found.");
        return new SupplierDto(s.Id, s.Name, s.Gstin, s.ContactPerson, s.Mobile, s.Email, s.AddressLine1, s.AddressLine2, s.City, s.PinCode,
            s.StateCode, StateName(s.StateCode), s.PaymentTermsDays, s.MaterialsSupplied, s.IsActive, me.Can(Permissions.Suppliers, PermissionActions.Edit), s.Version);
    }

    public async Task<SupplierDto> CreateAsync(SaveSupplierRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        await CheckNameAsync(request.Name, null, cancellationToken).ConfigureAwait(false);
        var supplier = DomainRules.Apply(() =>
        {
            var created = new Supplier(request.Name, request.StateCode);
            Apply(created, request);
            return created;
        });
        db.Suppliers.Add(supplier);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(supplier.Id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<SupplierDto> UpdateAsync(long id, SaveSupplierRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var supplier = await db.Suppliers.SingleOrDefaultAsync(s => s.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That supplier was not found.");
        Concurrency.Expect(db, supplier, request.Version);
        await CheckNameAsync(request.Name, id, cancellationToken).ConfigureAwait(false);
        DomainRules.Apply(() => Apply(supplier, request));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    private static void Apply(Supplier s, SaveSupplierRequest r) =>
        s.Update(r.Name, r.Gstin, r.ContactPerson, r.Mobile, r.Email, r.AddressLine1, r.AddressLine2, r.City, r.PinCode, r.StateCode,
            r.PaymentTermsDays, r.MaterialsSupplied, r.IsActive);

    private async Task CheckNameAsync(string name, long? exceptId, CancellationToken cancellationToken)
    {
        var clean = name.Trim();
        // The shared search finds names containing it (any case, both databases); the exact match is then checked here.
        var similar = await search.Apply(db.Suppliers.AsNoTracking().Where(s => s.Id != exceptId), clean, s => s.Name)
            .Select(s => s.Name).ToListAsync(cancellationToken).ConfigureAwait(false);
        if (similar.Any(n => string.Equals(n, clean, StringComparison.OrdinalIgnoreCase)))
        {
            throw new InputValidationException("name", $"A supplier named {clean} already exists.");
        }
    }

    internal static string StateName(string code) => IndianStates.ByCode.GetValueOrDefault(code, code);
}

/// <summary>Top-bar search: suppliers by name, contact or city.</summary>
internal sealed class SupplierSearchProvider(AppDbContext db, ICurrentPermissions permissions, ITextSearch search) : IGlobalSearchProvider
{
    public string Group => "Suppliers";

    public int Order => 82;

    public async Task<IReadOnlyList<SearchHitDto>> SearchAsync(string term, int take, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        if (!me.Can(Permissions.Suppliers, PermissionActions.View))
        {
            return [];
        }

        var rows = await search.Apply(db.Suppliers.AsNoTracking().Where(s => s.IsActive), term, s => s.Name, s => s.ContactPerson, s => s.City)
            .OrderBy(s => s.Name).Take(take).Select(s => new { s.Id, s.Name, s.City })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        return [.. rows.Select(r => new SearchHitDto(r.Name, r.City ?? string.Empty, $"/suppliers/{r.Id}"))];
    }
}
