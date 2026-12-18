using Microsoft.EntityFrameworkCore;
using Mostrar.Domain.Design;
using Mostrar.Domain.Masters;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Infrastructure.Design;

/// <summary>
/// The Design library's starting rows (decided 25 Nov 2026): our first palette (Mostrar checks it), the six unit types with
/// sizes from the CMR sheets (the Owner checks them), five extra charges at ₹0 with GST 18%, and the nine prop types.
/// Each part is added only while the company has never had any (deleted rows count), so it is safe to call at any time.
/// </summary>
public static class DesignLibraryDefaults
{
    private const DesignSurface PropBoard = DesignSurface.Prop | DesignSurface.Backdrop | DesignSurface.Board;
    private const DesignSurface Joinery = DesignSurface.Cabinet | DesignSurface.Board;
    private const DesignSurface Room = DesignSurface.Wall | DesignSurface.Ceiling | DesignSurface.Cabinet;

    internal static IReadOnlyList<(string Name, MaterialType Material, string Hex, DesignSurface UsedFor)> Palette { get; } =
    [
        ("Navy velvet", MaterialType.Velvet, "#1F2A44", PropBoard),
        ("Maroon velvet", MaterialType.Velvet, "#6B1E2E", PropBoard),
        ("Bottle green velvet", MaterialType.Velvet, "#1E4D3A", PropBoard),
        ("Black velvet", MaterialType.Velvet, "#1A1A1A", PropBoard),
        ("Beige velvet", MaterialType.Velvet, "#D8C3A5", PropBoard),
        ("Ivory suede", MaterialType.Suede, "#EFE6D2", PropBoard),
        ("Beige suede", MaterialType.Suede, "#CDB896", PropBoard),
        ("Grey suede", MaterialType.Suede, "#8E8B87", PropBoard),
        ("Black leatherette", MaterialType.Leatherette, "#222222", PropBoard),
        ("Tan leatherette", MaterialType.Leatherette, "#A0673A", PropBoard),
        ("White leatherette", MaterialType.Leatherette, "#F4F1EA", PropBoard),
        ("Champagne gold", MaterialType.Metal, "#D4B36A", DesignSurface.Prop | Joinery),
        ("Rose gold", MaterialType.Metal, "#C99A86", DesignSurface.Prop | Joinery),
        ("Silver", MaterialType.Metal, "#C0C0C0", DesignSurface.Prop | Joinery),
        ("Antique brass", MaterialType.Metal, "#8C6A3A", DesignSurface.Prop | Joinery),
        ("Clear acrylic", MaterialType.Acrylic, "#E8F1F5", DesignSurface.Prop | Joinery),
        ("Frosted acrylic", MaterialType.Acrylic, "#DCE3E6", DesignSurface.Prop | Joinery),
        ("Black acrylic", MaterialType.Acrylic, "#111111", DesignSurface.Prop | Joinery),
        ("Clear glass", MaterialType.Glass, "#DDEEEE", DesignSurface.Cabinet),
        ("Walnut", MaterialType.Wood, "#5C3A21", Joinery | DesignSurface.Wall | DesignSurface.Floor),
        ("Natural oak", MaterialType.Wood, "#C49A6C", Joinery | DesignSurface.Wall | DesignSurface.Floor),
        ("Warm white", MaterialType.Paint, "#F5F1E8", Room),
        ("Champagne beige", MaterialType.Paint, "#E3D3B8", Room),
        ("Italian white marble", MaterialType.Marble, "#ECE9E4", DesignSurface.Floor | DesignSurface.Wall | DesignSurface.Board),
        ("Black marble", MaterialType.Marble, "#2B2B2B", DesignSurface.Floor | DesignSurface.Wall | DesignSurface.Board),
    ];

    /// <summary>
    /// Width × height × depth, base, glass, shelves (mm), plan colour, where the glass goes (decided 27 Nov 2026, task D.4).
    /// Task E.6 (owner's sketch, 17 Dec 2026): Mostrar's main types with their usual sizes. Wall showcase from the CMR sheet;
    /// task E.7: the Dikko board starts with 3 rows of necks (150, 500, 850 mm above the deck, on its 50 mm rails); counter 200 × 50 cm; drawer unit 3 × 65 × 50 cm (a 50 mm top on its 850 mm drawer base), made to stand behind the counter.
    /// Task F.6 (owner, 18 Dec 2026): five main types, one of each (a niche is one opening, a niche case 2 × 2); the drawer unit and high tower start switched off.
    /// </summary>
    internal static IReadOnlyList<DefaultUnitType> UnitTypes { get; } =
    [
        new("Wall showcase", 1490, 2225, 600, 750, 1200, [400, 800], "#C9A227", GlassStyle.Front),
        new("Dikko board", 1490, 2225, 600, 750, 1200, [150, 500, 850], "#B08D57", GlassStyle.Front) { RailGapMm = ShopUnit.DefaultRailGapMm },
        new("Counter", 2000, 1050, 500, 900, 150, [], "#8C5B0D", GlassStyle.Box),
        new("Niche", 600, 600, 450, 0, 600, [], "#7A8FA6", GlassStyle.Front) { FromFloorMm = 900 },
        new("Niche case", 1200, 1200, 450, 0, 1200, [], "#5F7F9A", GlassStyle.Front) { FromFloorMm = 900, NichesAcross = 2, NichesDown = 2 },
        new("Drawer unit", 1950, 900, 500, 850, 0, [], "#6E4A2E", GlassStyle.Box) { Drawers = 3, Active = false },
        new("High tower", 600, 2400, 600, 300, 1800, [450, 900, 1350], "#8E6C8A", GlassStyle.AllRound) { Active = false },
    ];

    /// <summary>Task F.6: the main types are in place once this one exists (deleted rows count), so the one-time switch never repeats.</summary>
    internal const string MainTypesMarker = "Dikko board";

    internal sealed record DefaultUnitType(string Name, int W, int H, int D, int Base, int Glass, int[] Shelves, string Colour, GlassStyle Style)
    {
        public int? FromFloorMm { get; init; }

        public int Drawers { get; init; }

        public int RailGapMm { get; init; }

        public int NichesAcross { get; init; } = 1;

        public int NichesDown { get; init; } = 1;

        public bool Active { get; init; } = true;

        public void ApplyTo(UnitType type)
        {
            type.Update(Name, W, H, D, Base, Glass, Shelves, Colour);
            type.SetGlass(Style);
            type.SetStart(UnitTopShape.Flat, FromFloorMm);
            type.SetFittings(false, false, Drawers);
            type.SetRailsAndNiches(RailGapMm, NichesAcross, NichesDown);
            type.SetActive(Active);
        }
    }

    internal static IReadOnlyList<string> Charges { get; } = ["Design charge", "Transport", "Installation", "Packing", "Site visit"];

    /// <summary>Task E.8b: the one-tap bases (sizes fit Mostrar's usual 200 × 50 cm front counter); prices 0 until the Owner sets them.</summary>
    internal static IReadOnlyList<(string Name, bool Sub, BaseShape Shape, int W, int D, int H, int Tiers)> BaseTypes { get; } =
    [
        ("Counter slab", false, BaseShape.Rounded, 900, 350, 40, 1),
        ("3-tier round", false, BaseShape.Round, 450, 450, 90, 3),
        ("Round riser", false, BaseShape.Round, 250, 250, 60, 1),
        ("Oval riser", false, BaseShape.Oval, 400, 250, 50, 1),
        ("Hexagon riser", false, BaseShape.Hexagon, 300, 260, 80, 1),
        ("Small block", false, BaseShape.Rectangle, 120, 120, 100, 1),
        ("Sub-base block", true, BaseShape.Rectangle, 120, 120, 50, 1),
    ];

    /// <summary>
    /// Task E.9: the one-tap trays (like the ring box and earring tray pictures); a 350 × 250 ring tray fits four in a row on the
    /// usual 200 × 50 cm front counter, under its 150 mm glass. Sizes and prices are the Owner's to change [Confirm with Mostrar].
    /// </summary>
    internal static IReadOnlyList<(string Name, PadType Pad, int W, int D, int H, int Rows, int Columns, bool Lid)> TrayTypes { get; } =
    [
        ("Ring tray 4 × 5", PadType.RingSlot, 350, 250, 40, 4, 5, false),
        ("Ring box with lid 4 × 5", PadType.RingSlot, 350, 250, 50, 4, 5, true),
        ("Earring tray 4 × 3", PadType.EarringPad, 300, 350, 30, 4, 3, false),
        ("Pendant tray 2 × 3", PadType.PendantPad, 300, 250, 30, 2, 3, false),
    ];

    internal static IReadOnlyList<string> PropTypes { get; } = ["Necklace", "Earring", "Jumka", "Kada", "Bracelet", "Bangle", "Ring", "Chain", "Other"];

    public static async Task EnsureAsync(AppDbContext db, CancellationToken cancellationToken, long? companyId = null)
    {
        ArgumentNullException.ThrowIfNull(db);
        var company = companyId ?? db.CurrentCompanyId ?? throw new InvalidOperationException("The design library needs a company.");
        static IQueryable<T> All<T>(IQueryable<T> rows) where T : class => rows.IgnoreQueryFilters();

        var hasColours = await All(db.PaletteColours).AnyAsync(c => c.CompanyId == company, cancellationToken).ConfigureAwait(false);
        var hasUnits = await All(db.UnitTypes).AnyAsync(u => u.CompanyId == company, cancellationToken).ConfigureAwait(false);
        var hasMainTypes = await All(db.UnitTypes).AnyAsync(u => u.CompanyId == company && u.Name == MainTypesMarker, cancellationToken).ConfigureAwait(false);
        var hasCharges = await All(db.ExtraCharges).AnyAsync(c => c.CompanyId == company, cancellationToken).ConfigureAwait(false);
        var hasPropTypes = await All(db.MasterItems).AnyAsync(i => i.CompanyId == company && i.List == MasterList.PropType, cancellationToken).ConfigureAwait(false);
        var hasBaseTypes = await All(db.BaseTypes).AnyAsync(b => b.CompanyId == company, cancellationToken).ConfigureAwait(false);
        var hasTrayTypes = await All(db.TrayTypes).AnyAsync(t => t.CompanyId == company, cancellationToken).ConfigureAwait(false);
        if (hasColours && hasMainTypes && hasCharges && hasPropTypes && hasBaseTypes && hasTrayTypes)
        {
            return;
        }

        if (!hasColours)
        {
            db.PaletteColours.AddRange(Palette.Select(p => new PaletteColour(company, p.Name, null, p.Material, p.Hex, p.UsedFor, null)));
        }

        if (!hasUnits)
        {
            db.UnitTypes.AddRange(UnitTypes.Select(u =>
            {
                var type = new UnitType(company, u.Name, u.W, u.H, u.D, u.Base, u.Glass, u.Shelves, u.Colour);
                u.ApplyTo(type);
                return type;
            }));
        }
        else if (!hasMainTypes)
        {
            // Task F.6, once per older company (live): the main types reuse a row of the same name or are added; every other type is switched off.
            // Old designs keep their own unit sizes, so they still open and draw.
            var existing = await All(db.UnitTypes).Where(u => u.CompanyId == company && !u.IsDeleted).ToListAsync(cancellationToken).ConfigureAwait(false);
            foreach (var u in UnitTypes)
            {
                var type = existing.FirstOrDefault(t => string.Equals(t.Name, u.Name, StringComparison.OrdinalIgnoreCase));
                if (type is null)
                {
                    type = new UnitType(company, u.Name, u.W, u.H, u.D, u.Base, u.Glass, u.Shelves, u.Colour);
                    db.UnitTypes.Add(type);
                }

                u.ApplyTo(type);
            }

            foreach (var other in existing.Where(t => !UnitTypes.Any(u => string.Equals(t.Name, u.Name, StringComparison.OrdinalIgnoreCase))))
            {
                other.SetActive(false);
            }
        }

        if (!hasCharges)
        {
            // GST 18% on services; any active rate if 18% is missing; no charges if the company has no rates at all.
            var rates = await All(db.TaxRates).Where(r => r.CompanyId == company && r.IsActive && !r.IsDeleted)
                .OrderByDescending(r => r.RatePercent == 18m).ThenByDescending(r => r.RatePercent)
                .Select(r => (long?)r.Id).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
            if (rates is { } rateId)
            {
                db.ExtraCharges.AddRange(Charges.Select(c => new ExtraCharge(company, c, 0m, null, rateId, null)));
            }
        }

        if (!hasBaseTypes)
        {
            db.BaseTypes.AddRange(BaseTypes.Select(b => new BaseType(company, b.Name, b.Sub, b.Shape, b.W, b.D, b.H, b.Tiers, ShopBase.DefaultStepMm, 0m)));
        }

        if (!hasTrayTypes)
        {
            db.TrayTypes.AddRange(TrayTypes.Select(t => new TrayType(company, t.Name, t.Pad, t.W, t.D, t.H, t.Rows, t.Columns, t.Lid, 0m)));
        }

        if (!hasPropTypes)
        {
            db.MasterItems.AddRange(PropTypes.Select((p, i) => new MasterItem(company, MasterList.PropType, p, null, i + 1)));
        }

        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
    }
}
