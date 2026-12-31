using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Mostrar.Domain.Design;
using Mostrar.Domain.Masters;
using Mostrar.Infrastructure.Design;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Infrastructure.Sales;

/// <summary>
/// A quotation line counted from a shop design (task D.7). A prop line has <see cref="VariantId"/> (rate, unit and GST
/// come from the catalogue); a backdrop line has <see cref="UnitId"/> and <see cref="Rate"/> from the backdrop library.
/// </summary>
/// <param name="HsnCodeId">Task F.9: the base, tray or backdrop type's HSN/SAC code, when it has an active one.</param>
internal sealed record DesignLine(long? VariantId, string Description, decimal Quantity, long? UnitId, decimal Rate, long? HsnCodeId = null);

/// <summary>
/// Counts a shop design into quotation lines (docs/06 §7, decided 27 Nov 2026 with the owner):
/// props grouped by catalogue size + body colour + metal colour (a blank colour is the theme's), colours named in the
/// line text; bases grouped by type, size, colour, print and price (task E.8b); one line per backdrop (a unit's own, else the theme's): per piece = units using it, per sq ft = width ×
/// (height − base) of those units, lump sum = 1. Cabinets, glass and lighting are never priced.
/// Task K.2: a level with a picture of its own counts for that picture: one piece, or inner width × the level's opening height
/// per sq ft. That area is taken off the unit's own backdrop, and a unit whose levels all have a picture of their own is not
/// counted for its backdrop at all (it cannot be seen). A level given the same picture as its unit is simply part of the unit.
/// Standing panels: one line per kind (arch, three arches, fluted), one piece per level that has it, at rate 0: the library holds no
/// price for them, so it is typed on the quotation, or "Give these free" is ticked when the order is made (task J.1).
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
                .Select(t => new { t.PropBodyId, t.PropMetalId, t.BackdropId, t.BoardId }).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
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

        // Bases (task E.8b): the same base type, size, colour, print and price = one line; a blank colour is the theme's board.
        var unitItems = await db.MasterItems.AsNoTracking().Where(m => m.List == MasterList.Unit && m.IsActive).OrderBy(m => m.SortOrder)
            .Select(m => new { m.Id, m.Code }).ToListAsync(cancellationToken).ConfigureAwait(false);
        long? UnitFor(string code) => (unitItems.FirstOrDefault(m => string.Equals(m.Code, code, StringComparison.OrdinalIgnoreCase)) ?? unitItems.FirstOrDefault())?.Id;
        var activeHsn = (await db.HsnCodes.AsNoTracking().Where(h => h.IsActive).Select(h => (long?)h.Id).ToListAsync(cancellationToken).ConfigureAwait(false)).ToHashSet();
        var bases = (await db.ShopBases.AsNoTracking().Where(b => unitIds.Contains(b.ShopUnitId)).ToListAsync(cancellationToken).ConfigureAwait(false))
            .OrderBy(b => order[b.ShopUnitId]).ThenBy(b => b.SortOrder).ToList();
        if (bases.Count > 0)
        {
            var typeIds = bases.Select(b => b.BaseTypeId).OfType<long>().Distinct().ToList();
            var typeNames = await db.BaseTypes.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(t => typeIds.Contains(t.Id))
                .ToDictionaryAsync(t => t.Id, t => t.Name, cancellationToken).ConfigureAwait(false);
            var typeHsn = await db.BaseTypes.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(t => typeIds.Contains(t.Id))
                .Where(t => activeHsn.Contains(t.HsnCodeId)).ToDictionaryAsync(t => t.Id, t => t.HsnCodeId, cancellationToken).ConfigureAwait(false);
            var printIds = bases.Select(b => b.PrintBackdropId).OfType<long>().Distinct().ToList();
            var prints = await db.Backdrops.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(b => printIds.Contains(b.Id))
                .ToDictionaryAsync(b => b.Id, b => b.Name, cancellationToken).ConfigureAwait(false);
            var boardColour = theme?.BoardId;
            foreach (var g in bases.GroupBy(b => (b.BaseTypeId, b.Shape, b.WidthMm, b.DepthMm, b.HeightMm, b.Tiers, b.StepMm, Colour: b.ColourId ?? boardColour, b.PrintBackdropId, b.PrintOn, b.Rate)))
            {
                var k = g.Key;
                var parts = new List<string> { Invariant($"{ShapeName(k.Shape)} {k.WidthMm} × {k.DepthMm} × {k.HeightMm} mm") };
                if (k.Tiers > 1)
                {
                    parts.Add(Invariant($"{k.Tiers} tiers"));
                }

                if (k.Colour is { } c && colours.TryGetValue(c, out var colourName))
                {
                    parts.Add(colourName);
                }

                if (k.PrintBackdropId is { } pr && prints.TryGetValue(pr, out var printName))
                {
                    parts.Add($"printed {PrintName(k.PrintOn)}: {printName}");
                }

                var name = k.BaseTypeId is { } t && typeNames.TryGetValue(t, out var typeName) ? typeName : "Base";
                lines.Add(new DesignLine(null, $"Base: {name} – {string.Join(", ", parts)}", g.Count(), UnitFor("NOS"), k.Rate, k.BaseTypeId is { } h ? typeHsn.GetValueOrDefault(h) : null));
                keys.Add(Invariant($"s:{k.BaseTypeId}|{k.Shape}|{k.WidthMm}|{k.DepthMm}|{k.HeightMm}|{k.Tiers}|{k.StepMm}|{k.Colour}|{k.PrintBackdropId}|{k.PrintOn}|{k.Rate}|{g.Count()}"));
            }
        }

        // Trays (task E.9): the same tray type, size, pads, colours and price = one line; pads are priced in the tray.
        var trays = (await db.ShopTrays.AsNoTracking().Where(t => unitIds.Contains(t.ShopUnitId)).ToListAsync(cancellationToken).ConfigureAwait(false))
            .OrderBy(t => order[t.ShopUnitId]).ThenBy(t => t.SortOrder).ToList();
        if (trays.Count > 0)
        {
            var typeIds = trays.Select(t => t.TrayTypeId).OfType<long>().Distinct().ToList();
            var typeNames = await db.TrayTypes.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(t => typeIds.Contains(t.Id))
                .ToDictionaryAsync(t => t.Id, t => t.Name, cancellationToken).ConfigureAwait(false);
            var typeHsn = await db.TrayTypes.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(t => typeIds.Contains(t.Id))
                .Where(t => activeHsn.Contains(t.HsnCodeId)).ToDictionaryAsync(t => t.Id, t => t.HsnCodeId, cancellationToken).ConfigureAwait(false);
            foreach (var g in trays.GroupBy(t => (t.TrayTypeId, t.PadType, t.WidthMm, t.DepthMm, t.HeightMm, t.Rows, t.Columns,
                Colour: t.ColourId ?? theme?.BoardId, Pads: t.PadColourId ?? theme?.PropBodyId, t.Rate)))
            {
                var k = g.Key;
                var parts = new List<string> { Invariant($"{k.Rows} × {k.Columns} {PadName(k.PadType)}s"), Invariant($"{k.WidthMm} × {k.DepthMm} × {k.HeightMm} mm") };
                if (k.Colour is { } c && colours.TryGetValue(c, out var colourName))
                {
                    parts.Add(colourName);
                }

                if (k.Pads is { } pc && colours.TryGetValue(pc, out var padName))
                {
                    parts.Add($"pads {padName}");
                }

                var count = g.Sum(t => t.Count);
                var name = k.TrayTypeId is { } t && typeNames.TryGetValue(t, out var typeName) ? typeName : "Tray";
                lines.Add(new DesignLine(null, $"Tray: {name} – {string.Join(", ", parts)}", count, UnitFor("NOS"), k.Rate, k.TrayTypeId is { } h ? typeHsn.GetValueOrDefault(h) : null));
                keys.Add(Invariant($"t:{k.TrayTypeId}|{k.PadType}|{k.WidthMm}|{k.DepthMm}|{k.HeightMm}|{k.Rows}|{k.Columns}|False|{k.Colour}|{k.Pads}|{k.Rate}|{count}"));
            }
        }

        // Standing panels (task K.2).
        var looks = await db.ShopShelfLooks.AsNoTracking().Where(l => unitIds.Contains(l.ShopUnitId)).ToListAsync(cancellationToken).ConfigureAwait(false);
        foreach (var g in looks.Where(l => l.BackPanel != BackPanel.None).GroupBy(l => l.BackPanel).OrderBy(g => g.Key))
        {
            lines.Add(new DesignLine(null, $"Standing backdrop: {PanelName(g.Key)}", g.Count(), UnitFor("NOS"), 0m));
            keys.Add(Invariant($"k:{(int)g.Key}|{g.Count()}"));
        }

        // Backdrops: units, then levels with a picture of their own.
        var glassOf = await db.UnitTypes.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking()
            .ToDictionaryAsync(t => t.Id, t => t.Glass, cancellationToken).ConfigureAwait(false);
        var withBackdrop = units.SelectMany(u => BackdropAreas(u, u.BackdropId ?? theme?.BackdropId, glassOf[u.UnitTypeId], looks.Where(l => l.ShopUnitId == u.Id && l.BackdropId is not null))).ToList();
        if (withBackdrop.Count > 0)
        {
            var backdropIds = withBackdrop.Select(x => x.BackdropId).Distinct().ToList();
            var backdrops = await db.Backdrops.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(b => backdropIds.Contains(b.Id))
                .ToDictionaryAsync(b => b.Id, cancellationToken).ConfigureAwait(false);
            foreach (var g in withBackdrop.GroupBy(x => x.BackdropId))
            {
                var b = backdrops[g.Key];
                var unitCount = g.Count();
                var where = Where(g.Count(x => !x.IsLevel), g.Count(x => x.IsLevel));
                var (quantity, unitCode, detail) = b.Pricing switch
                {
                    BackdropPricing.PerSqFt => SqFt(g.Sum(x => x.SquareMm), where),
                    BackdropPricing.LumpSum => (1m, "NOS", $"lump sum, {where}"),
                    _ => (unitCount, "NOS", "per piece"),
                };
                lines.Add(new DesignLine(null, $"Backdrop: {b.Name} ({detail})", quantity, UnitFor(unitCode), b.Rate, activeHsn.Contains(b.HsnCodeId) ? b.HsnCodeId : null));
                keys.Add(Invariant($"b:{g.Key}|{(int)b.Pricing}|{quantity}"));
            }
        }

        keys.Sort(StringComparer.Ordinal);
        var hash = SHA256.HashData(Encoding.UTF8.GetBytes(string.Join('\n', keys)));
        return (lines, Convert.ToHexString(hash));
    }

    private static (decimal, string, string) SqFt(decimal squareMm, string where)
    {
        // At least 0.01 so a line is never 0 (a unit with no height above the base still has a backdrop picked).
        var sqft = Math.Max(0.01m, Math.Round(squareMm / SqMmPerSqFt, 2, MidpointRounding.AwayFromZero));
        return (sqft, "SQFT", $"per sq ft, {where}");
    }

    private static string ShapeName(BaseShape shape) => shape == BaseShape.Rounded ? "Rounded corners" : shape.ToString();

    private static string PrintName(BasePrint on) => on switch
    {
        BasePrint.Top => "on the top",
        BasePrint.Sides => "on the sides",
        _ => "top and sides",
    };

    private static string PadName(PadType pad) => pad switch
    {
        PadType.RingSlot => "ring slot",
        PadType.EarringPad => "earring pad",
        _ => "pendant pad",
    };

    internal static string PanelName(BackPanel panel) => panel switch
    {
        BackPanel.ThreeArches => "Three arches",
        BackPanel.Fluted => "Fluted panel",
        _ => "Arch",
    };

    /// <summary>The pictures behind one unit with the area each covers: its levels' own (task K.2) and, where any of it still shows, the unit's.</summary>
    private static IEnumerable<(long BackdropId, decimal SquareMm, bool IsLevel)> BackdropAreas(ShopUnit unit, long? unitBackdropId, GlassStyle glass, IEnumerable<ShopShelfLook> looks)
    {
        var shape = ShopDesignService.ShapeOf(unit);
        var levels = DesignLayout.Levels(shape, glass).Where(l => l.BoardNo == 0).ToList();
        // A type turned into a glass counter in the Design library has no back for a level's picture (and no top to measure to).
        var own = looks.Where(l => l.BackdropId != unitBackdropId && DesignLayout.IsWallType(glass))
            .Join(levels, l => l.Shelf, v => v.ShelfNo, (l, v) => (BackdropId: l.BackdropId!.Value, Level: v)).OrderBy(x => x.Level.ShelfNo)
            .Select(x => (x.BackdropId, SquareMm: (decimal)((shape.Merges is null ? DesignLayout.InnerWidth(shape, glass) : x.Level.X1 - x.Level.X0) * // task K.5: a box is as wide as itself
                 Math.Max(0, x.Level.Clear + (x.Level.Slope?.Rise ?? 0))), IsLevel: true)).ToList();
        var whole = (decimal)unit.WidthMm * Math.Max(0, unit.HeightMm - unit.BaseHeightMm);
        return unitBackdropId is { } id && (own.Count == 0 || own.Count < levels.Count)
            ? own.Prepend((id, Math.Max(0, whole - own.Sum(x => x.SquareMm)), false))
            : own;
    }

    private static string Where(int units, int levels) => string.Join(", ", new[]
    {
        units == 0 ? null : units == 1 ? "1 unit" : $"{units} units",
        levels == 0 ? null : levels == 1 ? "1 shelf" : $"{levels} shelves",
    }.OfType<string>());

    private static string Invariant(FormattableString text) => text.ToString(CultureInfo.InvariantCulture);
}
