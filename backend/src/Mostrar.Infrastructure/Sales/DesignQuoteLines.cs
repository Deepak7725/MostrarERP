using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Mostrar.Domain.Design;
using Mostrar.Domain.Masters;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Infrastructure.Sales;

/// <summary>
/// A quotation line counted from a shop design (task D.7). A prop line has <see cref="VariantId"/> (rate, unit and GST
/// come from the catalogue); a backdrop line has <see cref="UnitId"/> and <see cref="Rate"/> from the backdrop library.
/// </summary>
internal sealed record DesignLine(long? VariantId, string Description, decimal Quantity, long? UnitId, decimal Rate);

/// <summary>
/// Counts a shop design into quotation lines (docs/06 §7, decided 27 Nov 2026 with the owner):
/// props grouped by catalogue size + body colour + metal colour (a blank colour is the theme's), colours named in the
/// line text; one line per backdrop (a unit's own, else the theme's): per piece = units using it, per sq ft = width ×
/// (height − base) of those units, lump sum = 1. Cabinets, glass and lighting are never priced.
/// The fingerprint is a hash of what was counted (ids and counts, not names or rates), so renaming a colour or changing
/// a price does not show "Design changed".
/// </summary>
internal static class DesignQuoteLines
{
    private const decimal SqMmPerSqFt = 92_903.04m;

    public static async Task<(List<DesignLine> Lines, string Fingerprint)> CountAsync(AppDbContext db, ShopDesign design, CancellationToken cancellationToken)
    {
        var wallOrder = await db.ShopWalls.AsNoTracking().Where(w => w.ShopDesignId == design.Id)
            .ToDictionaryAsync(w => w.Id, w => w.SortOrder, cancellationToken).ConfigureAwait(false);
        var units = (await db.ShopUnits.AsNoTracking().Where(u => u.ShopDesignId == design.Id).ToListAsync(cancellationToken).ConfigureAwait(false))
            .OrderBy(u => u.ShopWallId is { } w ? wallOrder.GetValueOrDefault(w) : int.MaxValue).ThenBy(u => u.SortOrder).ThenBy(u => u.Id)
            .ToList();
        var unitIds = units.Select(u => u.Id).ToList();
        var placements = await db.ShopPlacements.AsNoTracking().Where(p => unitIds.Contains(p.ShopUnitId))
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var theme = design.ThemeId is { } themeId
            ? await db.DesignThemes.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(t => t.Id == themeId)
                .Select(t => new { t.PropBodyId, t.PropMetalId, t.BackdropId }).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
            : null;

        var propIds = placements.Select(p => p.PropId).Distinct().ToList();
        var props = await (
                from p in db.DesignProps.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking()
                join v in db.ProductVariants.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking() on p.VariantId equals v.Id
                join pr in db.Products.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking() on v.ProductId equals pr.Id
                where propIds.Contains(p.Id)
                select new { p.Id, p.VariantId, Name = pr.Name + ", " + v.Label })
            .ToDictionaryAsync(p => p.Id, cancellationToken).ConfigureAwait(false);
        var colours = await db.PaletteColours.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking()
            .ToDictionaryAsync(c => c.Id, c => c.Name, cancellationToken).ConfigureAwait(false);

        var lines = new List<DesignLine>();
        var keys = new List<string>();

        // Props, in the order they first appear (wall units first, then free-standing; by placement order).
        var order = units.Select((u, i) => (u.Id, i)).ToDictionary(x => x.Id, x => x.i);
        var groups = placements
            .OrderBy(p => order[p.ShopUnitId]).ThenBy(p => p.SortOrder)
            .Select(p => (Prop: props[p.PropId], Body: p.BodyColourId ?? theme?.PropBodyId, Metal: p.MetalColourId ?? theme?.PropMetalId, p.Quantity))
            .GroupBy(p => (p.Prop.VariantId, p.Body, p.Metal));
        foreach (var g in groups)
        {
            var name = g.First().Prop.Name;
            var parts = new List<string>();
            if (g.Key.Body is { } body && colours.TryGetValue(body, out var bodyName))
            {
                parts.Add($"body {bodyName}");
            }

            if (g.Key.Metal is { } metal && colours.TryGetValue(metal, out var metalName))
            {
                parts.Add($"metal {metalName}");
            }

            var count = g.Sum(p => p.Quantity);
            lines.Add(new DesignLine(g.Key.VariantId, parts.Count == 0 ? name : $"{name} – {string.Join(", ", parts)}", count, null, 0m));
            keys.Add(Invariant($"p:{g.Key.VariantId}|{g.Key.Body}|{g.Key.Metal}|{count}"));
        }

        // Backdrops.
        var withBackdrop = units.Select(u => (Unit: u, BackdropId: u.BackdropId ?? theme?.BackdropId)).Where(x => x.BackdropId is not null).ToList();
        if (withBackdrop.Count > 0)
        {
            var backdropIds = withBackdrop.Select(x => x.BackdropId!.Value).Distinct().ToList();
            var backdrops = await db.Backdrops.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(b => backdropIds.Contains(b.Id))
                .ToDictionaryAsync(b => b.Id, cancellationToken).ConfigureAwait(false);
            var unitItems = await db.MasterItems.AsNoTracking().Where(m => m.List == MasterList.Unit && m.IsActive).OrderBy(m => m.SortOrder)
                .Select(m => new { m.Id, m.Code }).ToListAsync(cancellationToken).ConfigureAwait(false);
            long? UnitFor(string code) => (unitItems.FirstOrDefault(m => string.Equals(m.Code, code, StringComparison.OrdinalIgnoreCase)) ?? unitItems.FirstOrDefault())?.Id;

            foreach (var g in withBackdrop.GroupBy(x => x.BackdropId!.Value))
            {
                var b = backdrops[g.Key];
                var unitCount = g.Count();
                var (quantity, unitCode, detail) = b.Pricing switch
                {
                    BackdropPricing.PerSqFt => SqFt(g.Sum(x => (decimal)x.Unit.WidthMm * Math.Max(0, x.Unit.HeightMm - x.Unit.BaseHeightMm)), unitCount),
                    BackdropPricing.LumpSum => (1m, "NOS", $"lump sum, {Units(unitCount)}"),
                    _ => (unitCount, "NOS", "per piece"),
                };
                lines.Add(new DesignLine(null, $"Backdrop: {b.Name} ({detail})", quantity, UnitFor(unitCode), b.Rate));
                keys.Add(Invariant($"b:{g.Key}|{(int)b.Pricing}|{quantity}"));
            }
        }

        keys.Sort(StringComparer.Ordinal);
        var hash = SHA256.HashData(Encoding.UTF8.GetBytes(string.Join('\n', keys)));
        return (lines, Convert.ToHexString(hash));
    }

    private static (decimal, string, string) SqFt(decimal squareMm, int unitCount)
    {
        // At least 0.01 so a line is never 0 (a unit with no height above the base still has a backdrop picked).
        var sqft = Math.Max(0.01m, Math.Round(squareMm / SqMmPerSqFt, 2, MidpointRounding.AwayFromZero));
        return (sqft, "SQFT", $"per sq ft, {Units(unitCount)}");
    }

    private static string Units(int count) => count == 1 ? "1 unit" : $"{count} units";

    private static string Invariant(FormattableString text) => text.ToString(CultureInfo.InvariantCulture);
}
