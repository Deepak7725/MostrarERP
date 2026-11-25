using System.Globalization;
using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application;
using Mostrar.Application.Authorization;
using Mostrar.Application.Catalogue;
using Mostrar.Application.Errors;
using Mostrar.Application.Exporting;
using Mostrar.Application.Paging;
using Mostrar.Application.Records;
using Mostrar.Application.Search;
using Mostrar.Application.Settings;
using Mostrar.Domain.Catalogue;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Masters;
using Mostrar.Domain.Records;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;

namespace Mostrar.Infrastructure.Catalogue;

/// <summary>
/// The catalogue (task 1.6, spec §4). Rules decided 26 Nov 2026: a product and all its sizes are saved together; every
/// product has at least one size; cost prices are read and changed only by people with See cost; products are switched
/// off, never deleted; the bulk price update changes sale prices only, rounds to the nearest rupee and applies exactly
/// what the preview showed.
/// </summary>
internal sealed class ProductService(
    AppDbContext db,
    ICurrentPermissions permissions,
    IActivityRecorder activity,
    ITextSearch search,
    IExcelExporter exporter,
    UsageChecker usage) : IProductService
{
    private static readonly Dictionary<string, Expression<Func<Product, object?>>> Sortable = new(StringComparer.OrdinalIgnoreCase)
    {
        ["code"] = p => p.Code,
        ["name"] = p => p.Name,
        ["newest"] = p => p.Id,
    };

    private const string DefaultSort = "name";

    public async Task<PagedResult<ProductListItemDto>> ListAsync(PageRequest request, ProductListFilter filter, CancellationToken cancellationToken) =>
        await Rows(request, filter).ToPagedResultAsync(request, cancellationToken).ConfigureAwait(false);

    public async Task<ExportFile> ExportAsync(PageRequest request, ProductListFilter filter, string? columns, CancellationToken cancellationToken)
    {
        var picked = ExportRules.Pick(ProductExport.Columns, columns);
        var rows = await Rows(request, filter).ToExportRowsAsync(cancellationToken).ConfigureAwait(false);
        return exporter.Build("Products", picked, rows);
    }

    /// <summary>The searched, filtered and sorted list, shared by the page and its export.</summary>
    private IQueryable<ProductListItemDto> Rows(PageRequest request, ProductListFilter filter)
    {
        ArgumentNullException.ThrowIfNull(request);
        ArgumentNullException.ThrowIfNull(filter);
        var query = db.Products.AsNoTracking();
        if (!filter.ShowInactive)
        {
            query = query.Where(p => p.IsActive);
        }

        if (filter.CategoryId is { } categoryId)
        {
            query = query.Where(p => p.CategoryId == categoryId);
        }

        if (filter.ModelId is { } modelId)
        {
            query = query.Where(p => p.ModelId == modelId);
        }

        var items = db.MasterItems.AsNoTracking();
        var hsn = db.HsnCodes.AsNoTracking();
        var rates = db.TaxRates.AsNoTracking();
        var variants = db.ProductVariants.AsNoTracking();
        var files = db.Attachments.AsNoTracking();

        query = search.Apply(query, request.Search, p => p.Code, p => p.Name,
                p => items.Where(m => m.Id == p.CategoryId).Select(m => m.Name).FirstOrDefault(),
                p => items.Where(m => m.Id == p.ModelId).Select(m => m.Name).FirstOrDefault())
            .ApplySort(request.Sort, Sortable, DefaultSort);

        return query.Select(p => new ProductListItemDto(
            p.Id,
            p.Code,
            p.Name,
            items.Where(m => m.Id == p.CategoryId).Select(m => m.Name).FirstOrDefault()!,
            items.Where(m => m.Id == p.ModelId).Select(m => m.Name).FirstOrDefault(),
            items.Where(m => m.Id == p.UnitId).Select(m => m.Name).FirstOrDefault()!,
            hsn.Where(h => h.Id == p.HsnCodeId).Select(h => h.Code).FirstOrDefault()!,
            rates.Where(r => r.Id == p.TaxRateId).Select(r => r.Name).FirstOrDefault()!,

            // The chosen main photo, else the oldest photo (decided 26 Nov 2026).
            files.Where(a => a.RecordType == Product.RecordKey && a.RecordId == p.Id && a.ContentType.StartsWith("image/"))
                .OrderBy(a => a.Id == p.MainPhotoId ? 0 : 1).ThenBy(a => a.Id).Select(a => (long?)a.Id).FirstOrDefault(),
            variants.Where(v => v.ProductId == p.Id && v.IsActive).Min(v => (decimal?)v.SalePrice),
            variants.Where(v => v.ProductId == p.Id && v.IsActive).Max(v => (decimal?)v.SalePrice),
            variants.Count(v => v.ProductId == p.Id && v.IsActive),
            p.IsActive));
    }

    public async Task<ProductOptionsDto> OptionsAsync(CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var items = await db.MasterItems.AsNoTracking().OrderBy(m => m.SortOrder).ThenBy(m => m.Name)
            .Select(m => new { m.Id, m.List, m.Name, m.IsActive })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        IReadOnlyList<ListOptionDto> Of(MasterList list) => [.. items.Where(m => m.List == list).Select(m => new ListOptionDto(m.Id, m.Name, m.IsActive))];

        var hsn = await db.HsnCodes.AsNoTracking().OrderBy(h => h.Code)
            .Select(h => new HsnOptionDto(h.Id, h.Code, h.Description, h.DefaultTaxRateId, h.IsActive))
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var rates = await db.TaxRates.AsNoTracking().OrderBy(r => r.SortOrder).ThenBy(r => r.RatePercent)
            .Select(r => new TaxOptionDto(r.Id, r.Name, r.IsActive))
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        return new ProductOptionsDto(Of(MasterList.ProductCategory), Of(MasterList.ProductModel), Of(MasterList.Unit), Of(MasterList.Finish),
            Of(MasterList.Colour), hsn, rates, me.CanSeeCost);
    }

    public async Task<ProductDto> GetAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var product = await db.Products.AsNoTracking().SingleOrDefaultAsync(p => p.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That product was not found.");
        return await ToDtoAsync(me, product, cancellationToken).ConfigureAwait(false);
    }

    public async Task<ProductDto> CreateAsync(SaveProductRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var code = DomainRules.Apply(() => Product.NormalizeCode(request.Code));
        await CheckCodeAsync(code, null, cancellationToken).ConfigureAwait(false);
        await CheckReferencesAsync(request, null, [], cancellationToken).ConfigureAwait(false);

        var product = DomainRules.Apply(() => new Product(code, request.Name, request.CategoryId, request.ModelId, request.UnitId,
            request.HsnCodeId, request.TaxRateId, request.Description));
        if (!request.IsActive)
        {
            DomainRules.Apply(() => product.Update(request.Name, request.CategoryId, request.ModelId, request.UnitId, request.HsnCodeId,
                request.TaxRateId, request.Description, isActive: false));
        }

        await using var tx = await db.Database.BeginTransactionAsync(cancellationToken).ConfigureAwait(false);
        db.Products.Add(product);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        ApplyVariants(me, product, [], request.Variants);
        SyncOptions(product.Id, [], request);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(product.Id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<ProductDto> UpdateAsync(long id, SaveProductRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var product = await db.Products.SingleOrDefaultAsync(p => p.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That product was not found.");

        // shortcut: only the product row carries the version; two people changing only sizes at once → the last save wins. Upgrade if it bites.
        Concurrency.Expect(db, product, request.Version);

        var code = DomainRules.Apply(() => Product.NormalizeCode(request.Code));
        await CheckCodeAsync(code, id, cancellationToken).ConfigureAwait(false);
        var options = await db.ProductOptions.Where(o => o.ProductId == id).ToListAsync(cancellationToken).ConfigureAwait(false);
        await CheckReferencesAsync(request, product, options, cancellationToken).ConfigureAwait(false);
        var variants = await db.ProductVariants.Where(v => v.ProductId == id).ToListAsync(cancellationToken).ConfigureAwait(false);
        var kept = request.Variants.Select(v => v.Id).OfType<long>().ToHashSet();
        var removed = variants.Where(v => !kept.Contains(v.Id)).ToList();
        var used = await usage.UsedAsync<ProductVariant>([.. removed.Select(v => v.Id)], cancellationToken).ConfigureAwait(false);
        if (removed.FirstOrDefault(v => used.Contains(v.Id)) is { } inUse)
        {
            throw new BusinessRuleException($"Size \"{inUse.Label}\" is on a quotation, so it cannot be removed. Switch it off instead.");
        }

        product.SetCode(code);
        DomainRules.Apply(() => product.Update(request.Name, request.CategoryId, request.ModelId, request.UnitId, request.HsnCodeId,
            request.TaxRateId, request.Description, request.IsActive));
        ApplyVariants(me, product, variants, request.Variants);
        SyncOptions(id, options, request);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<ProductDto> SetMainPhotoAsync(long id, long attachmentId, CancellationToken cancellationToken)
    {
        var product = await db.Products.SingleOrDefaultAsync(p => p.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That product was not found.");
        var isPhoto = await db.Attachments.AnyAsync(a => a.Id == attachmentId && a.RecordType == Product.RecordKey && a.RecordId == id
            && a.ContentType.StartsWith("image/"), cancellationToken).ConfigureAwait(false);
        if (!isPhoto)
        {
            throw new InputValidationException("attachmentId", "Choose one of this product's photos.");
        }

        product.SetMainPhoto(attachmentId);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<PriceUpdatePreviewDto> PreviewPriceUpdateAsync(PriceUpdateRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var changes = await ChangesAsync(request.CategoryId, request.Percent, tracked: false, cancellationToken).ConfigureAwait(false);
        return new PriceUpdatePreviewDto(
            [.. changes.Take(ProductRules.PreviewRows).Select(c => c.Row)],
            changes.Count,
            changes.Select(c => c.Row.ProductId).Distinct().Count());
    }

    public async Task<PriceUpdateResultDto> ApplyPriceUpdateAsync(ApplyPriceUpdateRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var changes = await ChangesAsync(request.CategoryId, request.Percent, tracked: true, cancellationToken).ConfigureAwait(false);
        if (changes.Count != request.ExpectedCount)
        {
            throw new ConflictException("Products or prices changed since the preview. Preview the change again.");
        }

        foreach (var change in changes)
        {
            DomainRules.Apply(() => change.Variant!.SetSalePrice(change.Row.NewPrice));
        }

        var sign = request.Percent.ToString("+0.##;-0.##", CultureInfo.InvariantCulture);
        foreach (var product in changes.GroupBy(c => c.Row.ProductId))
        {
            activity.Add(Product.RecordKey, product.Key, ActivityKind.StatusChange,
                $"Sale prices changed {sign}% (rounded to the nearest rupee): {product.Count()} size(s)");
        }

        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return new PriceUpdateResultDto(changes.Count, changes.Select(c => c.Row.ProductId).Distinct().Count());
    }

    private sealed record Change(PriceChangeDto Row, ProductVariant? Variant);

    /// <summary>Every size (of switched-off products and sizes too) in the category whose price changes by the percentage.</summary>
    private async Task<List<Change>> ChangesAsync(long? categoryId, decimal percent, bool tracked, CancellationToken cancellationToken)
    {
        // AsNoTracking anywhere in a query makes the whole query untracked, so the tracked path must not use it at all.
        var variants = tracked ? db.ProductVariants : db.ProductVariants.AsNoTracking();
        var products = tracked ? db.Products : db.Products.AsNoTracking();
        var rows = await (from v in variants
                          join p in products on v.ProductId equals p.Id
                          where categoryId == null || p.CategoryId == categoryId
                          orderby p.Name, p.Id, v.Id
                          select new { Variant = v, ProductId = p.Id, p.Code, p.Name })
            .ToListAsync(cancellationToken).ConfigureAwait(false);

        var changes = new List<Change>();
        foreach (var r in rows)
        {
            var old = r.Variant.SalePrice;
            var price = decimal.Round(old * (1m + (percent / 100m)), 0, MidpointRounding.AwayFromZero);
            if (price == old)
            {
                continue;
            }

            if (price <= 0m || price > ProductVariant.MaxPrice)
            {
                throw new BusinessRuleException($"{r.Name} ({r.Variant.Label}) would get a price of ₹{price:0}. Use a smaller change, or one category at a time.");
            }

            changes.Add(new Change(new PriceChangeDto(r.ProductId, r.Code, r.Name, r.Variant.Id, r.Variant.Label, old, price), tracked ? r.Variant : null));
        }

        return changes;
    }

    private void ApplyVariants(EffectivePermissions me, Product product, List<ProductVariant> existing, IReadOnlyList<SaveVariantRequest> requested)
    {
        var byId = existing.ToDictionary(v => v.Id);
        var seen = new HashSet<long>();
        var labels = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        for (var i = 0; i < requested.Count; i++)
        {
            var r = requested[i];
            if (!labels.Add((r.Label ?? string.Empty).Trim()))
            {
                throw new InputValidationException($"variants[{i}].label", "Two sizes have the same name.");
            }

            if (r.Id is { } id)
            {
                if (!byId.TryGetValue(id, out var variant) || !seen.Add(id))
                {
                    throw new InputValidationException("variants", "A size was not found. Reload the page and try again.");
                }

                DomainRules.Apply(() => variant.Update(r.Label!, r.LengthMm, r.WidthMm, r.HeightMm, r.SalePrice, me.CanSeeCost ? r.CostPrice : variant.CostPrice, r.IsActive));
            }
            else
            {
                db.ProductVariants.Add(DomainRules.Apply(() => new ProductVariant(product.Id, r.Label!, r.LengthMm, r.WidthMm, r.HeightMm,
                    r.SalePrice, me.CanSeeCost ? r.CostPrice : null, r.IsActive)));
            }
        }

        foreach (var gone in existing.Where(v => !seen.Contains(v.Id)))
        {
            db.ProductVariants.Remove(gone); // soft delete: hidden, never erased (sizes on quotations were refused above)
        }

        if (product.IsActive && !requested.Any(v => v.IsActive))
        {
            throw new BusinessRuleException("An active product needs at least one active size. Switch the product off, or keep one size on.");
        }
    }

    private void SyncOptions(long productId, List<ProductOption> existing, SaveProductRequest request)
    {
        var wanted = (request.FinishIds ?? []).Concat(request.ColourIds ?? []).Distinct().ToHashSet();
        foreach (var option in existing.Where(o => !wanted.Contains(o.MasterItemId)))
        {
            db.ProductOptions.Remove(option);
        }

        foreach (var id in wanted.Where(w => existing.All(o => o.MasterItemId != w)))
        {
            db.ProductOptions.Add(new ProductOption(productId, id));
        }
    }

    private async Task CheckCodeAsync(string code, long? exceptId, CancellationToken cancellationToken)
    {
        if (await db.Products.AnyAsync(p => p.Code == code && p.Id != exceptId, cancellationToken).ConfigureAwait(false))
        {
            throw new InputValidationException("code", $"Another product already uses the code {code}.");
        }
    }

    /// <summary>Every list item, HSN code and GST rate must exist and be switched on (a product may keep one that was switched off later).</summary>
    private async Task CheckReferencesAsync(SaveProductRequest r, Product? current, List<ProductOption> currentOptions, CancellationToken cancellationToken)
    {
        var keep = currentOptions.Select(o => o.MasterItemId).ToHashSet();
        var currentHsn = current?.HsnCodeId;
        var currentRate = current?.TaxRateId;
        await CheckItemAsync(r.CategoryId, MasterList.ProductCategory, current?.CategoryId, "categoryId", "Choose the category.", cancellationToken).ConfigureAwait(false);
        if (r.ModelId is { } modelId)
        {
            await CheckItemAsync(modelId, MasterList.ProductModel, current?.ModelId, "modelId", "Choose the model.", cancellationToken).ConfigureAwait(false);
        }

        await CheckItemAsync(r.UnitId, MasterList.Unit, current?.UnitId, "unitId", "Choose the unit.", cancellationToken).ConfigureAwait(false);
        foreach (var id in (r.FinishIds ?? []).Distinct())
        {
            await CheckItemAsync(id, MasterList.Finish, keep.Contains(id) ? id : null, "finishIds", "Choose finishes from the list.", cancellationToken).ConfigureAwait(false);
        }

        foreach (var id in (r.ColourIds ?? []).Distinct())
        {
            await CheckItemAsync(id, MasterList.Colour, keep.Contains(id) ? id : null, "colourIds", "Choose colours from the list.", cancellationToken).ConfigureAwait(false);
        }

        if (!await db.HsnCodes.AnyAsync(h => h.Id == r.HsnCodeId && (h.IsActive || h.Id == currentHsn), cancellationToken).ConfigureAwait(false))
        {
            throw new InputValidationException("hsnCodeId", "Choose the HSN code.");
        }

        if (!await db.TaxRates.AnyAsync(t => t.Id == r.TaxRateId && (t.IsActive || t.Id == currentRate), cancellationToken).ConfigureAwait(false))
        {
            throw new InputValidationException("taxRateId", "Choose the GST rate.");
        }
    }

    private async Task CheckItemAsync(long id, MasterList list, long? currentId, string field, string message, CancellationToken cancellationToken)
    {
        if (!await db.MasterItems.AnyAsync(m => m.Id == id && m.List == list && (m.IsActive || m.Id == currentId), cancellationToken).ConfigureAwait(false))
        {
            throw new InputValidationException(field, message);
        }
    }

    private async Task<ProductDto> ToDtoAsync(EffectivePermissions me, Product p, CancellationToken cancellationToken)
    {
        var options = await db.ProductOptions.AsNoTracking().Where(o => o.ProductId == p.Id).Select(o => o.MasterItemId).ToListAsync(cancellationToken).ConfigureAwait(false);
        long?[] wanted = [p.CategoryId, p.ModelId, p.UnitId];
        var ids = wanted.OfType<long>().Concat(options).ToList();
        var items = await db.MasterItems.AsNoTracking().Where(m => ids.Contains(m.Id))
            .Select(m => new { m.Id, m.List, m.Name }).ToListAsync(cancellationToken).ConfigureAwait(false);
        string NameOf(long id) => items.Where(m => m.Id == id).Select(m => m.Name).FirstOrDefault() ?? string.Empty;
        var hsn = await db.HsnCodes.AsNoTracking().Where(h => h.Id == p.HsnCodeId).Select(h => h.Code).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        var gst = await db.TaxRates.AsNoTracking().Where(t => t.Id == p.TaxRateId).Select(t => t.Name).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        var variants = await db.ProductVariants.AsNoTracking().Where(v => v.ProductId == p.Id).OrderBy(v => v.Id)
            .Select(v => new VariantDto(v.Id, v.Label, v.LengthMm, v.WidthMm, v.HeightMm, v.SalePrice, v.CostPrice, v.IsActive))
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var photo = await db.Attachments.AsNoTracking()
            .Where(a => a.RecordType == Product.RecordKey && a.RecordId == p.Id && a.ContentType.StartsWith("image/"))
            .OrderBy(a => a.Id == p.MainPhotoId ? 0 : 1).ThenBy(a => a.Id).Select(a => (long?)a.Id).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        return new ProductDto(
            p.Id, p.Code, p.Name, p.CategoryId, NameOf(p.CategoryId), p.ModelId, p.ModelId is { } m ? NameOf(m) : null,
            p.UnitId, NameOf(p.UnitId), p.HsnCodeId, hsn ?? string.Empty, p.TaxRateId, gst ?? string.Empty, p.Description,
            [.. items.Where(m => m.List == MasterList.Finish && options.Contains(m.Id)).Select(m => m.Id)],
            [.. items.Where(m => m.List == MasterList.Colour && options.Contains(m.Id)).Select(m => m.Id)],
            photo, p.IsActive, me.Can(Permissions.Products, PermissionActions.Edit), p.Version, variants);
    }
}

/// <summary>Products have photos (Attachments) and an Activity timeline (task 1.1 page kit).</summary>
internal sealed class ProductRecordType(AppDbContext db) : IRecordType
{
    public string Key => Product.RecordKey;

    public string ScreenKey => Permissions.Products;

    public async Task<bool> IsVisibleAsync(long id, CancellationToken cancellationToken) =>
        await db.Products.AnyAsync(p => p.Id == id, cancellationToken).ConfigureAwait(false);
}

/// <summary>Top-bar search: products by code, name, category or model.</summary>
internal sealed class ProductSearchProvider(AppDbContext db, ICurrentPermissions permissions, ITextSearch search) : IGlobalSearchProvider
{
    public string Group => "Products";

    public int Order => 30;

    public async Task<IReadOnlyList<SearchHitDto>> SearchAsync(string term, int take, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        if (!me.Can(Permissions.Products, PermissionActions.View))
        {
            return [];
        }

        var items = db.MasterItems.AsNoTracking();
        var rows = await search.Apply(db.Products.AsNoTracking().Where(p => p.IsActive), term, p => p.Code, p => p.Name,
                p => items.Where(m => m.Id == p.CategoryId).Select(m => m.Name).FirstOrDefault(),
                p => items.Where(m => m.Id == p.ModelId).Select(m => m.Name).FirstOrDefault())
            .OrderBy(p => p.Name).Take(take)
            .Select(p => new { p.Id, p.Code, p.Name, Category = items.Where(m => m.Id == p.CategoryId).Select(m => m.Name).FirstOrDefault() })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        return [.. rows.Select(r => new SearchHitDto(r.Name, $"{r.Code} · {r.Category}", $"/products/{r.Id}"))];
    }
}

/// <summary>A category, model, unit, finish or colour used by a product (even a switched-off one) cannot be deleted.</summary>
internal sealed class ProductsUseListItems(AppDbContext db) : IUsageCheck<MasterItem>
{
    public async Task<IReadOnlySet<long>> FindUsedAsync(IReadOnlyCollection<long> ids, CancellationToken cancellationToken)
    {
        var products = db.Products.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking();
        long?[] wanted = [.. ids.Select(id => (long?)id)];
        var direct = await products.Where(p => ids.Contains(p.CategoryId) || ids.Contains(p.UnitId) || wanted.Contains(p.ModelId))
            .Select(p => new { p.CategoryId, p.UnitId, p.ModelId }).ToListAsync(cancellationToken).ConfigureAwait(false);
        var options = await db.ProductOptions.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking()
            .Where(o => ids.Contains(o.MasterItemId)).Select(o => o.MasterItemId).Distinct().ToListAsync(cancellationToken).ConfigureAwait(false);
        var used = new HashSet<long>(options);
        foreach (var p in direct)
        {
            used.Add(p.CategoryId);
            used.Add(p.UnitId);
            if (p.ModelId is { } m)
            {
                used.Add(m);
            }
        }

        used.IntersectWith(ids);
        return used;
    }
}

/// <summary>A GST rate chosen on a product keeps its percentage (add a new rate instead).</summary>
internal sealed class ProductsUseTaxRates(AppDbContext db) : IUsageCheck<TaxRate>
{
    public async Task<IReadOnlySet<long>> FindUsedAsync(IReadOnlyCollection<long> ids, CancellationToken cancellationToken) =>
        (await db.Products.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking()
            .Where(p => ids.Contains(p.TaxRateId)).Select(p => p.TaxRateId).Distinct()
            .ToListAsync(cancellationToken).ConfigureAwait(false)).ToHashSet();
}

/// <summary>An HSN code chosen on a product cannot be deleted, only switched off.</summary>
internal sealed class ProductsUseHsnCodes(AppDbContext db) : IUsageCheck<HsnCode>
{
    public async Task<IReadOnlySet<long>> FindUsedAsync(IReadOnlyCollection<long> ids, CancellationToken cancellationToken) =>
        (await db.Products.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking()
            .Where(p => ids.Contains(p.HsnCodeId)).Select(p => p.HsnCodeId).Distinct()
            .ToListAsync(cancellationToken).ConfigureAwait(false)).ToHashSet();
}
