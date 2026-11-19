using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Errors;
using Mostrar.Application.Paging;
using Mostrar.Application.Search;
using Mostrar.Application.Settings;
using Mostrar.Domain.Masters;
using Mostrar.Domain.Organisation;
using Mostrar.Domain.Tax;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Infrastructure.Settings;

/// <summary>Settings → Tax: GST rates, HSN/SAC codes, rounding (task 0.10, spec §2.6).</summary>
internal sealed class TaxSettingsService(AppDbContext db, ITextSearch search, UsageChecker usage, ICurrentUser currentUser) : ITaxSettingsService
{
    private static readonly Dictionary<string, Expression<Func<HsnCode, object?>>> HsnSortable = new(StringComparer.OrdinalIgnoreCase)
    {
        ["code"] = h => h.Code,
        ["description"] = h => h.Description,
        ["isActive"] = h => h.IsActive,
    };

    public async Task<IReadOnlyList<TaxRateDto>> ListRatesAsync(CancellationToken cancellationToken)
    {
        var rates = await db.TaxRates.AsNoTracking()
            .OrderByDescending(r => r.IsActive).ThenBy(r => r.RatePercent)
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var used = await usage.UsedAsync<TaxRate>([.. rates.Select(r => r.Id)], cancellationToken).ConfigureAwait(false);
        return [.. rates.Select(r => ToDto(r, used.Contains(r.Id)))];
    }

    public async Task<TaxRateDto> CreateRateAsync(SaveTaxRateRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        await EnsureRateFreeAsync(request.RatePercent, null, cancellationToken).ConfigureAwait(false);
        var sortOrder = await db.TaxRates.MaxAsync(r => (int?)r.SortOrder, cancellationToken).ConfigureAwait(false) ?? 0;
        var rate = DomainRules.Apply(() => new TaxRate(0, request.RatePercent, sortOrder + 1, request.IsActive));
        db.TaxRates.Add(rate);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return ToDto(rate, inUse: false);
    }

    public async Task<TaxRateDto> UpdateRateAsync(long id, SaveTaxRateRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var rate = await FindRateAsync(id, cancellationToken).ConfigureAwait(false);
        Concurrency.Expect(db, rate, request.Version);
        var inUse = await usage.IsUsedAsync<TaxRate>(id, cancellationToken).ConfigureAwait(false);

        if (rate.RatePercent != request.RatePercent)
        {
            if (inUse)
            {
                throw new BusinessRuleException("This rate is in use, so its % cannot change. Add a new rate and switch this one off.");
            }

            await EnsureRateFreeAsync(request.RatePercent, id, cancellationToken).ConfigureAwait(false);
            DomainRules.Apply(() => rate.SetRate(request.RatePercent));
        }

        rate.SetActive(request.IsActive);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return ToDto(rate, inUse);
    }

    public async Task DeleteRateAsync(long id, CancellationToken cancellationToken)
    {
        var rate = await FindRateAsync(id, cancellationToken).ConfigureAwait(false);
        if (await usage.IsUsedAsync<TaxRate>(id, cancellationToken).ConfigureAwait(false))
        {
            throw new BusinessRuleException("This rate is in use, so it cannot be deleted. Switch it off instead.");
        }

        db.TaxRates.Remove(rate);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
    }

    public async Task<PagedResult<HsnCodeDto>> ListHsnAsync(PageRequest request, HsnListFilter filter, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        ArgumentNullException.ThrowIfNull(filter);
        var query = db.HsnCodes.AsNoTracking();
        if (!filter.IncludeInactive)
        {
            query = query.Where(h => h.IsActive);
        }

        query = search.Apply(query, request.Search, h => h.Code, h => h.Description).ApplySort(request.Sort, HsnSortable, "code");
        var page = await HsnProjection(query).ToPagedResultAsync(request, cancellationToken).ConfigureAwait(false);
        var used = await usage.UsedAsync<HsnCode>([.. page.Items.Select(h => h.Id)], cancellationToken).ConfigureAwait(false);
        return page with { Items = [.. page.Items.Select(h => h with { InUse = used.Contains(h.Id) })] };
    }

    public async Task<HsnCodeDto> CreateHsnAsync(SaveHsnCodeRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var code = DomainRules.Apply(() => HsnCode.NormalizeCode(request.Code));
        await EnsureHsnFreeAsync(code, null, cancellationToken).ConfigureAwait(false);
        await EnsureRateUsableAsync(request.DefaultTaxRateId, null, cancellationToken).ConfigureAwait(false);
        var hsn = DomainRules.Apply(() =>
        {
            var h = new HsnCode(0, code, request.Description, request.DefaultTaxRateId);
            h.SetActive(request.IsActive);
            return h;
        });
        db.HsnCodes.Add(hsn);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetHsnAsync(hsn.Id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<HsnCodeDto> UpdateHsnAsync(long id, SaveHsnCodeRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var hsn = await db.HsnCodes.SingleOrDefaultAsync(h => h.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That HSN/SAC code was not found.");
        Concurrency.Expect(db, hsn, request.Version);
        var code = DomainRules.Apply(() => HsnCode.NormalizeCode(request.Code));
        await EnsureHsnFreeAsync(code, id, cancellationToken).ConfigureAwait(false);
        await EnsureRateUsableAsync(request.DefaultTaxRateId, hsn.DefaultTaxRateId, cancellationToken).ConfigureAwait(false);

        DomainRules.Apply(() => hsn.Update(code, request.Description, request.DefaultTaxRateId));
        hsn.SetActive(request.IsActive);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetHsnAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task DeleteHsnAsync(long id, CancellationToken cancellationToken)
    {
        var hsn = await db.HsnCodes.SingleOrDefaultAsync(h => h.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That HSN/SAC code was not found.");
        if (await usage.IsUsedAsync<HsnCode>(id, cancellationToken).ConfigureAwait(false))
        {
            throw new BusinessRuleException("This code is in use, so it cannot be deleted. Switch it off instead.");
        }

        db.HsnCodes.Remove(hsn);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
    }

    public async Task<RoundingDto> GetRoundingAsync(CancellationToken cancellationToken)
    {
        var company = await LoadCompanyAsync(cancellationToken).ConfigureAwait(false);
        return new RoundingDto(company.RoundOff.ToString(), company.Version);
    }

    public async Task<RoundingDto> SaveRoundingAsync(SaveRoundingRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var company = await LoadCompanyAsync(cancellationToken).ConfigureAwait(false);
        Concurrency.Expect(db, company, request.Version);
        company.SetRoundOff(Enum.Parse<RoundOffRule>(request.Rule));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return new RoundingDto(company.RoundOff.ToString(), company.Version);
    }

    private async Task<HsnCodeDto> GetHsnAsync(long id, CancellationToken cancellationToken)
    {
        var dto = await HsnProjection(db.HsnCodes.AsNoTracking().Where(h => h.Id == id)).SingleAsync(cancellationToken).ConfigureAwait(false);
        return dto with { InUse = await usage.IsUsedAsync<HsnCode>(id, cancellationToken).ConfigureAwait(false) };
    }

    private IQueryable<HsnCodeDto> HsnProjection(IQueryable<HsnCode> query) =>
        from h in query
        join r in db.TaxRates on h.DefaultTaxRateId equals r.Id into rates
        from r in rates.DefaultIfEmpty()
        select new HsnCodeDto(
            h.Id, h.Code, h.Description, h.Code.Substring(0, 2) == "99", h.DefaultTaxRateId, r == null ? null : r.Name, h.IsActive, false, h.Version);

    private async Task<TaxRate> FindRateAsync(long id, CancellationToken cancellationToken) =>
        await db.TaxRates.SingleOrDefaultAsync(r => r.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That GST rate was not found.");

    private async Task EnsureRateFreeAsync(decimal ratePercent, long? exceptId, CancellationToken cancellationToken)
    {
        if (await db.TaxRates.AnyAsync(r => r.RatePercent == ratePercent && r.Id != exceptId, cancellationToken).ConfigureAwait(false))
        {
            throw new InputValidationException("ratePercent", "This rate is already in the list.");
        }
    }

    private async Task EnsureHsnFreeAsync(string code, long? exceptId, CancellationToken cancellationToken)
    {
        if (await db.HsnCodes.AnyAsync(h => h.Code == code && h.Id != exceptId, cancellationToken).ConfigureAwait(false))
        {
            throw new InputValidationException("code", $"The code {code} is already in the list.");
        }
    }

    /// <summary>A new choice must be an active rate; keeping the rate the code already has is always fine.</summary>
    private async Task EnsureRateUsableAsync(long? rateId, long? currentRateId, CancellationToken cancellationToken)
    {
        if (rateId is null || rateId == currentRateId)
        {
            return;
        }

        if (!await db.TaxRates.AnyAsync(r => r.Id == rateId && r.IsActive, cancellationToken).ConfigureAwait(false))
        {
            throw new InputValidationException("defaultTaxRateId", "Choose an active GST rate.");
        }
    }

    private async Task<Company> LoadCompanyAsync(CancellationToken cancellationToken) =>
        await db.Companies.SingleOrDefaultAsync(c => c.Id == currentUser.CompanyId, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("The company was not found.");

    private static TaxRateDto ToDto(TaxRate r, bool inUse) => new(r.Id, r.Name, r.RatePercent, r.IsActive, inUse, r.Version);
}

/// <summary>Settings → Lists: the simple lists of spec §2.7 (task 0.10).</summary>
internal sealed class MasterListService(AppDbContext db, ITextSearch textSearch, UsageChecker usage) : IMasterListService
{
    public async Task<IReadOnlyList<MasterListDto>> ListsAsync(CancellationToken cancellationToken)
    {
        var counts = await db.MasterItems.AsNoTracking()
            .GroupBy(i => i.List)
            .Select(g => new { List = g.Key, Total = g.Count(), Active = g.Count(i => i.IsActive) })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        return
        [
            .. MasterLists.All.Select(l =>
            {
                var c = counts.SingleOrDefault(x => x.List == l.List);
                return new MasterListDto(l.List.ToString(), l.Name, l.ItemName, c?.Active ?? 0, c?.Total ?? 0);
            }),
        ];
    }

    public async Task<IReadOnlyList<MasterItemDto>> ItemsAsync(MasterList list, string? search, bool includeInactive, CancellationToken cancellationToken)
    {
        var query = db.MasterItems.AsNoTracking().Where(i => i.List == list);
        if (!includeInactive)
        {
            query = query.Where(i => i.IsActive);
        }

        var items = await textSearch.Apply(query, search, i => i.Name, i => i.Code)
            .OrderBy(i => i.SortOrder).ThenBy(i => i.Name).ThenBy(i => i.Id)
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        return await ToDtosAsync(items, cancellationToken).ConfigureAwait(false);
    }

    public async Task<MasterItemDto> CreateAsync(MasterList list, SaveMasterItemRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var existing = await db.MasterItems.Where(i => i.List == list).ToListAsync(cancellationToken).ConfigureAwait(false);
        if (existing.Count >= MasterLists.MaxItems)
        {
            throw new BusinessRuleException($"A list can hold up to {MasterLists.MaxItems} items. Switch off or delete some first.");
        }

        var item = DomainRules.Apply(() =>
        {
            var i = new MasterItem(0, list, request.Name, request.Code, existing.Count == 0 ? 1 : existing.Max(x => x.SortOrder) + 1);
            i.SetActive(request.IsActive);
            return i;
        });
        EnsureUnique(existing, item.Name, item.Code, null);
        db.MasterItems.Add(item);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return ToDto(item, inUse: false);
    }

    public async Task<MasterItemDto> UpdateAsync(MasterList list, long id, SaveMasterItemRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var existing = await db.MasterItems.Where(i => i.List == list).ToListAsync(cancellationToken).ConfigureAwait(false);
        var item = existing.SingleOrDefault(i => i.Id == id) ?? throw new NotFoundException("That item was not found.");
        Concurrency.Expect(db, item, request.Version);
        DomainRules.Apply(() => item.Update(request.Name, request.Code));
        EnsureUnique(existing, item.Name, item.Code, id);
        item.SetActive(request.IsActive);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return ToDto(item, await usage.IsUsedAsync<MasterItem>(id, cancellationToken).ConfigureAwait(false));
    }

    public async Task DeleteAsync(MasterList list, long id, CancellationToken cancellationToken)
    {
        var item = await db.MasterItems.SingleOrDefaultAsync(i => i.List == list && i.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That item was not found.");
        if (await usage.IsUsedAsync<MasterItem>(id, cancellationToken).ConfigureAwait(false))
        {
            throw new BusinessRuleException("This item is in use, so it cannot be deleted. Switch it off instead.");
        }

        db.MasterItems.Remove(item);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
    }

    public async Task<IReadOnlyList<MasterItemDto>> MoveAsync(MasterList list, long id, MoveMasterItemRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var items = await db.MasterItems.Where(i => i.List == list)
            .OrderBy(i => i.SortOrder).ThenBy(i => i.Name).ThenBy(i => i.Id)
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var item = items.SingleOrDefault(i => i.Id == id) ?? throw new NotFoundException("That item was not found.");

        // Number the list 1, 2, 3… (older rows may share a number), then swap with the nearest item the user can see.
        for (var n = 0; n < items.Count; n++)
        {
            if (items[n].SortOrder != n + 1)
            {
                items[n].SetSortOrder(n + 1);
            }
        }

        var visible = items.Where(i => request.IncludeInactive || i.IsActive || i.Id == id).ToList();
        var at = visible.IndexOf(item);
        var other = request.Direction == "up" ? at - 1 : at + 1;
        if (other >= 0 && other < visible.Count)
        {
            var neighbour = visible[other];
            var order = item.SortOrder;
            item.SetSortOrder(neighbour.SortOrder);
            neighbour.SetSortOrder(order);
        }

        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        var shown = items.Where(i => request.IncludeInactive || i.IsActive).OrderBy(i => i.SortOrder).ToList();
        return await ToDtosAsync(shown, cancellationToken).ConfigureAwait(false);
    }

    private static void EnsureUnique(List<MasterItem> existing, string name, string? code, long? exceptId)
    {
        if (existing.Any(i => i.Id != exceptId && string.Equals(i.Name, name, StringComparison.OrdinalIgnoreCase)))
        {
            throw new InputValidationException("name", $"\"{name}\" is already in this list.");
        }

        if (code is not null && existing.Any(i => i.Id != exceptId && string.Equals(i.Code, code, StringComparison.OrdinalIgnoreCase)))
        {
            throw new InputValidationException("code", $"Another item in this list already uses the code {code}.");
        }
    }

    private async Task<IReadOnlyList<MasterItemDto>> ToDtosAsync(List<MasterItem> items, CancellationToken cancellationToken)
    {
        var used = await usage.UsedAsync<MasterItem>([.. items.Select(i => i.Id)], cancellationToken).ConfigureAwait(false);
        return [.. items.Select(i => ToDto(i, used.Contains(i.Id)))];
    }

    private static MasterItemDto ToDto(MasterItem i, bool inUse) => new(i.Id, i.Name, i.Code, i.SortOrder, i.IsActive, inUse, i.Version);
}

/// <summary>Asks every registered <see cref="IUsageCheck{TEntity}"/> whether records are in use.</summary>
internal sealed class UsageChecker(IServiceProvider services)
{
    public async Task<IReadOnlySet<long>> UsedAsync<T>(IReadOnlyCollection<long> ids, CancellationToken cancellationToken)
    {
        var used = new HashSet<long>();
        if (ids.Count == 0)
        {
            return used;
        }

        foreach (var check in services.GetServices<IUsageCheck<T>>())
        {
            used.UnionWith(await check.FindUsedAsync(ids, cancellationToken).ConfigureAwait(false));
        }

        return used;
    }

    public async Task<bool> IsUsedAsync<T>(long id, CancellationToken cancellationToken) =>
        (await UsedAsync<T>([id], cancellationToken).ConfigureAwait(false)).Count > 0;
}

/// <summary>A GST rate is in use while an HSN/SAC code (even a switched-off one) has it as its usual rate.</summary>
internal sealed class HsnCodesUseTaxRates(AppDbContext db) : IUsageCheck<TaxRate>
{
    public async Task<IReadOnlySet<long>> FindUsedAsync(IReadOnlyCollection<long> ids, CancellationToken cancellationToken)
    {
        long?[] wanted = [.. ids.Select(id => (long?)id)];
        return (await db.HsnCodes.AsNoTracking()
            .Where(h => wanted.Contains(h.DefaultTaxRateId))
            .Select(h => h.DefaultTaxRateId!.Value).Distinct()
            .ToListAsync(cancellationToken).ConfigureAwait(false)).ToHashSet();
    }
}

/// <summary>Fills a new company's lists with the starting items (decided 19 Nov 2026).</summary>
public static class MasterSeeder
{
    public static void AddStartingItems(AppDbContext db, long companyId)
    {
        ArgumentNullException.ThrowIfNull(db);
        foreach (var group in MasterLists.Starting.GroupBy(s => s.List))
        {
            db.MasterItems.AddRange(group.Select((s, i) => new MasterItem(companyId, s.List, s.Name, s.Code, i + 1)));
        }
    }
}
