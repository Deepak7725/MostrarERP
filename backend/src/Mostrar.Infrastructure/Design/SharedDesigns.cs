using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Design;
using Mostrar.Domain.Common;
using Mostrar.Domain.Organisation;
using Mostrar.Domain.Sales;
using Mostrar.Infrastructure.Jobs;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Infrastructure.Design;

/// <summary>The customer's design links (task D.9). Rules: see <see cref="ISharedDesigns"/>.</summary>
internal sealed class SharedDesigns(AppDbContext db, IClock clock, IServiceScopeFactory scopes) : ISharedDesigns
{
    private sealed record Link(QuotationLinkState State, long CompanyId, long DesignId, DateOnly ValidTill);

    public async Task<SharedLinkResult<SharedDesignDto>?> ViewAsync(string token, CancellationToken cancellationToken)
    {
        var link = await FindAsync(token, cancellationToken).ConfigureAwait(false);
        if (link is null)
        {
            return null;
        }

        return await InCompanyAsync(link, async (sp, companyName) =>
        {
            if (link.State != QuotationLinkState.Open)
            {
                return new SharedLinkResult<SharedDesignDto>(link.State, companyName, null);
            }

            var d = await sp.GetRequiredService<IShopDesignService>().GetForLinkAsync(link.DesignId, cancellationToken).ConfigureAwait(false);
            var lib = await sp.GetRequiredService<IDesignLibraryService>().GetAsync(cancellationToken).ConfigureAwait(false);
            var logo = await sp.GetRequiredService<AppDbContext>().CompanyImages.AsNoTracking().Where(i => i.Kind == CompanyImageKind.Logo)
                .Select(i => new { i.ContentType, i.Data }).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);

            var phone = await sp.GetRequiredService<AppDbContext>().Companies.AsNoTracking().Where(c => c.Id == link.CompanyId).Select(c => c.Phone)
                .FirstAsync(cancellationToken).ConfigureAwait(false);

            // Only what this design uses leaves the server: its theme, its backdrops, its props.
            var units = d.Walls.SelectMany(w => w.Units).Concat(d.FreeUnits).ToList();
            var themes = lib.Themes.Where(t => t.Id == d.ThemeId).ToList();
            var backdropIds = units.Select(u => u.BackdropId)
                .Concat(units.SelectMany(u => u.Bases ?? []).Select(b => b.PrintBackdropId)).Concat(units.SelectMany(u => u.ShelfLooks ?? []).Select(l => l.BackdropId))
                .Concat(themes.Select(t => t.BackdropId)).OfType<long>().ToHashSet();
            var propIds = units.SelectMany(u => u.Placements).Select(p => p.PropId).ToHashSet();

            var dto = new SharedDesignDto(
                companyName,
                logo is null ? null : $"data:{logo.ContentType};base64,{Convert.ToBase64String(logo.Data)}",
                d.PartyName, d.Showroom, d.FloorName, d.Number, d.Revision, link.ValidTill,
                d.ThemeId, d.FloorColourId, d.CeilingColourId, d.WallColourId, d.WallThicknessMm,
                [.. d.Walls.Select(w => w with { Units = [.. w.Units.Select(NoPrices)] })], [.. d.FreeUnits.Select(NoPrices)], lib.UnitTypes, lib.Colours, themes,
                [.. lib.Backdrops.Where(b => backdropIds.Contains(b.Id))
                    .Select(b => new SharedBackdropDto(b.Id, b.Name, b.RepeatWidthMm, b.RepeatHeightMm, b.IsActive, b.Version))],
                [.. lib.Props.Where(p => propIds.Contains(p.Id))],
                lib.Walk.EyeHeightMm,
                d.FloorTileMm, d.FloorBorderMm, d.FloorInlayMm, d.FloorAccentColourId,
                string.IsNullOrWhiteSpace(phone) ? null : phone, d.IsCounter, d.CounterLook);
            return new SharedLinkResult<SharedDesignDto>(link.State, companyName, dto);
        }).ConfigureAwait(false);
    }

    /// <summary>Task F.50: our base and tray prices stay with us (a price of 0 is left out of the JSON).</summary>
    private static ShopUnitDto NoPrices(ShopUnitDto unit) => unit with
    {
        Bases = unit.Bases?.Select(b => b with { Rate = 0m }).ToList(),
        Trays = unit.Trays?.Select(t => t with { Rate = 0m }).ToList(),
    };

    public async Task<SharedLinkResult<ShopDesignSheetFile>?> DesignSheetAsync(string token, CancellationToken cancellationToken)
    {
        var link = await FindAsync(token, cancellationToken).ConfigureAwait(false);
        if (link is null)
        {
            return null;
        }

        return await InCompanyAsync(link, async (sp, companyName) => new SharedLinkResult<ShopDesignSheetFile>(link.State, companyName,
            link.State == QuotationLinkState.Open
                ? await sp.GetRequiredService<IShopDesignSheets>().CustomerSheetAsync(link.DesignId, cancellationToken).ConfigureAwait(false)
                : null)).ConfigureAwait(false);
    }

    public async Task<DesignFileContent?> BackdropImageAsync(string token, long backdropId, CancellationToken cancellationToken)
    {
        var link = await FindAsync(token, cancellationToken).ConfigureAwait(false);
        if (link?.State != QuotationLinkState.Open)
        {
            return null;
        }

        return await InCompanyAsync(link, async (sp, _) =>
        {
            var companyDb = sp.GetRequiredService<AppDbContext>();
            var themeIds = companyDb.ShopDesigns.Where(d => d.Id == link.DesignId).Select(d => d.ThemeId);
            var used = await companyDb.ShopUnits.AnyAsync(u => u.ShopDesignId == link.DesignId && u.BackdropId == backdropId, cancellationToken).ConfigureAwait(false)
                || await companyDb.ShopBases.AnyAsync(b => b.PrintBackdropId == backdropId
                    && companyDb.ShopUnits.Any(u => u.Id == b.ShopUnitId && u.ShopDesignId == link.DesignId), cancellationToken).ConfigureAwait(false) // task E.8a
                || await companyDb.ShopShelfLooks.AnyAsync(l => l.BackdropId == backdropId
                    && companyDb.ShopUnits.Any(u => u.Id == l.ShopUnitId && u.ShopDesignId == link.DesignId), cancellationToken).ConfigureAwait(false) // task K.2
                || await companyDb.DesignThemes.AnyAsync(t => t.BackdropId == backdropId && themeIds.Contains(t.Id), cancellationToken).ConfigureAwait(false);
            return used ? await sp.GetRequiredService<IDesignLibraryService>().OpenBackdropImageAsync(backdropId, cancellationToken).ConfigureAwait(false) : null;
        }).ConfigureAwait(false);
    }

    public async Task<DesignFileContent?> ModelAsync(string token, long propId, CancellationToken cancellationToken)
    {
        var link = await FindAsync(token, cancellationToken).ConfigureAwait(false);
        if (link?.State != QuotationLinkState.Open)
        {
            return null;
        }

        return await InCompanyAsync(link, async (sp, _) =>
        {
            var companyDb = sp.GetRequiredService<AppDbContext>();
            var unitIds = companyDb.ShopUnits.Where(u => u.ShopDesignId == link.DesignId).Select(u => u.Id);
            var used = await companyDb.ShopPlacements.AnyAsync(p => p.PropId == propId && unitIds.Contains(p.ShopUnitId), cancellationToken).ConfigureAwait(false)
                && await companyDb.DesignProps.AnyAsync(p => p.Id == propId && p.ModelKey != null, cancellationToken).ConfigureAwait(false);
            return used ? await sp.GetRequiredService<IDesignLibraryService>().OpenModelAsync(propId, cancellationToken).ConfigureAwait(false) : null;
        }).ConfigureAwait(false);
    }

    /// <summary>Nobody is signed in: find the key across companies (as the quotation PDF link does).</summary>
    private async Task<Link?> FindAsync(string token, CancellationToken cancellationToken)
    {
        if (token is not { Length: Quotation.ShareTokenLength })
        {
            return null;
        }

        var found = await db.Quotations.IgnoreQueryFilters([AppDbContext.CompanyFilter]).AsNoTracking()
            .SingleOrDefaultAsync(q => q.ShareToken == token, cancellationToken).ConfigureAwait(false);
        var state = found?.LinkState(IndiaTime.DateOf(clock.UtcNow));
        return found?.ShopDesignId is { } designId && state is { } s && s != QuotationLinkState.NotSent
            ? new Link(s, found.CompanyId, designId, found.ValidTill)
            : null;
    }

    /// <summary>Works as the link's company in a scope of its own (as a background job does).</summary>
    private async Task<T> InCompanyAsync<T>(Link link, Func<IServiceProvider, string, Task<T>> work)
    {
        await using var scope = scopes.CreateAsyncScope();
        scope.ServiceProvider.GetRequiredService<JobCompany>().CompanyId = link.CompanyId;
        var companyName = await scope.ServiceProvider.GetRequiredService<AppDbContext>().Companies.AsNoTracking()
            .Where(c => c.Id == link.CompanyId).Select(c => c.Name).FirstAsync().ConfigureAwait(false);
        return await work(scope.ServiceProvider, companyName).ConfigureAwait(false);
    }
}
