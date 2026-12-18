using System.Globalization;
using System.Text.RegularExpressions;
using Mostrar.Domain.Common;

namespace Mostrar.Domain.Design;

// The Site designer's libraries (docs/06 §5 and §10, task D.1): colour palette, themes, unit types, backdrops, props and
// extra charges. All sizes are whole mm. Decided 25 Nov 2026: one "Design library" page; no textures, no backdrop tinting.

/// <summary>How a palette colour looks in 3D (shine, roughness, see-through). Stored as a number.</summary>
public enum MaterialType
{
    Velvet = 1,
    Suede = 2,
    Leatherette = 3,
    Metal = 4,
    Acrylic = 5,
    Glass = 6,
    Wood = 7,
    Paint = 8,
    Marble = 9,
    Fabric = 10,
    Other = 11,
}

/// <summary>The surfaces a palette colour may be picked for (one or more).</summary>
[Flags]
public enum DesignSurface
{
    None = 0,
    Prop = 1,
    Backdrop = 2,
    Board = 4,
    Cabinet = 8,
    Wall = 16,
    Floor = 32,
    Ceiling = 64,
}

internal static partial class DesignRules
{
    public const int MaxMm = 100_000;

    /// <summary>"#rrggbb" in capitals; throws otherwise.</summary>
    public static string Hex(string? value, string paramName)
    {
        var hex = (value ?? string.Empty).Trim().ToUpperInvariant();
        return HexPattern().IsMatch(hex) ? hex : throw new ArgumentException("Enter a colour such as #1F2A44.", paramName);
    }

    public static int Mm(int value, int min, string paramName) =>
        value < min || value > MaxMm ? throw new ArgumentException($"Enter {min} to {MaxMm:N0} mm.", paramName) : value;

    /// <summary>Task D.11: a hanging unit's height above the floor, up to the tallest wall; null = stands on the floor.</summary>
    /// <summary>Task E.6: Dikko rails 0 (none) or 20–300 mm apart; niche openings 1–6 across and down (1 × 1 = one plain opening).</summary>
    public static void RailsAndNiches(int railGapMm, int nichesAcross, int nichesDown)
    {
        if (railGapMm != 0 && railGapMm is < ShopUnit.MinRailGapMm or > ShopUnit.MaxRailGapMm)
        {
            throw new ArgumentException($"Enter 0 (no rails) or {ShopUnit.MinRailGapMm} to {ShopUnit.MaxRailGapMm} mm between rails.", nameof(railGapMm));
        }

        if (nichesAcross is < 1 or > ShopUnit.MaxNiches || nichesDown is < 1 or > ShopUnit.MaxNiches)
        {
            throw new ArgumentException($"Enter 1 to {ShopUnit.MaxNiches} openings across and down.", nichesAcross is < 1 or > ShopUnit.MaxNiches ? nameof(nichesAcross) : nameof(nichesDown));
        }
    }

    /// <summary>Task E.8a: a base's sizes; its top tier keeps at least <see cref="ShopBase.MinSizeMm"/> each way.</summary>
    public static void Base(int widthMm, int depthMm, int heightMm, int tiers, int stepMm)
    {
        var size = $"Enter {ShopBase.MinSizeMm} to {ShopBase.MaxSizeMm:N0} mm.";
        if (widthMm is < ShopBase.MinSizeMm or > ShopBase.MaxSizeMm)
        {
            throw new ArgumentException(size, nameof(widthMm));
        }

        if (depthMm is < ShopBase.MinSizeMm or > ShopBase.MaxSizeMm)
        {
            throw new ArgumentException(size, nameof(depthMm));
        }

        if (heightMm is < ShopBase.MinHeightMm or > ShopBase.MaxHeightMm)
        {
            throw new ArgumentException($"Enter {ShopBase.MinHeightMm} to {ShopBase.MaxHeightMm:N0} mm.", nameof(heightMm));
        }

        if (tiers is < 1 or > ShopBase.MaxTiers || heightMm / tiers < 1)
        {
            throw new ArgumentException($"Enter 1 to {ShopBase.MaxTiers} tiers.", nameof(tiers));
        }

        if (stepMm is < ShopBase.MinStepMm or > ShopBase.MaxStepMm)
        {
            throw new ArgumentException($"Enter {ShopBase.MinStepMm} to {ShopBase.MaxStepMm} mm.", nameof(stepMm));
        }

        if (Math.Min(widthMm, depthMm) - (2 * stepMm * (tiers - 1)) < ShopBase.MinSizeMm)
        {
            throw new ArgumentException(ShopBase.TopTooSmall, nameof(stepMm));
        }
    }

    /// <summary>Task E.9: a tray's sizes and its rows × columns of pads.</summary>
    public static void Tray(PadType padType, int widthMm, int depthMm, int heightMm, int rows, int columns)
    {
        if (!Enum.IsDefined(padType))
        {
            throw new ArgumentException("Choose the pad type.", nameof(padType));
        }

        var size = $"Enter {ShopTray.MinSizeMm} to {ShopTray.MaxSizeMm:N0} mm.";
        if (widthMm is < ShopTray.MinSizeMm or > ShopTray.MaxSizeMm)
        {
            throw new ArgumentException(size, nameof(widthMm));
        }

        if (depthMm is < ShopTray.MinSizeMm or > ShopTray.MaxSizeMm)
        {
            throw new ArgumentException(size, nameof(depthMm));
        }

        if (heightMm is < ShopTray.MinHeightMm or > ShopTray.MaxHeightMm)
        {
            throw new ArgumentException($"Enter {ShopTray.MinHeightMm} to {ShopTray.MaxHeightMm} mm.", nameof(heightMm));
        }

        if (rows is < 1 or > ShopTray.MaxPads)
        {
            throw new ArgumentException($"Enter 1 to {ShopTray.MaxPads} rows.", nameof(rows));
        }

        if (columns is < 1 or > ShopTray.MaxPads)
        {
            throw new ArgumentException($"Enter 1 to {ShopTray.MaxPads} columns.", nameof(columns));
        }
    }

    public static int? FromFloor(int? value, string paramName) =>
        value is null or (>= 1 and <= ShopWall.MaxHeightMm)
            ? value
            : throw new ArgumentException($"Enter 1 to {ShopWall.MaxHeightMm:N0} mm above the floor.", paramName);

    /// <summary>Task D.14: 0 to <see cref="ShopUnit.MaxDrawers"/> drawers, drawn on a base of at least <see cref="ShopUnit.MinDrawerBaseMm"/>.</summary>
    public static int Drawers(int count, int baseHeightMm, string paramName) =>
        count < 0 || count > ShopUnit.MaxDrawers
            ? throw new ArgumentException($"Enter 0 to {ShopUnit.MaxDrawers} drawers.", paramName)
            : count > 0 && baseHeightMm < ShopUnit.MinDrawerBaseMm
                ? throw new ArgumentException($"Drawers need a base of at least {ShopUnit.MinDrawerBaseMm} mm.", paramName)
                : count;

    /// <summary>
    /// Task D.15: a tilted or stepped deck rises to the back by riseMm (below the unit's top); a stepped one has 2 to 4 steps.
    /// Steps and rise are kept on a flat deck too (they are the starting values when it is switched).
    /// </summary>
    public static void Deck(DeckStyle deckStyle, int deckSteps, int deckRiseMm, int heightMm, int baseHeightMm)
    {
        if (!Enum.IsDefined(deckStyle))
        {
            throw new ArgumentException("Choose the deck.", nameof(deckStyle));
        }

        if (deckSteps is < ShopUnit.MinDeckSteps or > ShopUnit.MaxDeckSteps)
        {
            throw new ArgumentException($"Enter {ShopUnit.MinDeckSteps} to {ShopUnit.MaxDeckSteps} steps.", nameof(deckSteps));
        }

        if (deckRiseMm is < ShopUnit.MinDeckRiseMm or > ShopUnit.MaxDeckRiseMm)
        {
            throw new ArgumentException($"Enter {ShopUnit.MinDeckRiseMm} to {ShopUnit.MaxDeckRiseMm} mm.", nameof(deckRiseMm));
        }

        if (deckStyle != DeckStyle.Flat && deckRiseMm >= heightMm - baseHeightMm)
        {
            throw new ArgumentException("The deck would rise above the top of the unit.", nameof(deckRiseMm));
        }
    }

    /// <summary>
    /// Task D.17: an L counter's arm depths are <see cref="ShopUnit.MinArmMm"/> to <see cref="ShopUnit.MaxArmMm"/>; on an L,
    /// arm 1 (along the front) must be shallower than the depth and arm 2 narrower than the width. Kept on other shapes too.
    /// </summary>
    public static void Arms(UnitTopShape shape, int arm1DepthMm, int arm2DepthMm, CornerSide side, int widthMm, int depthMm)
    {
        if (!Enum.IsDefined(side))
        {
            throw new ArgumentException("Choose the corner side.", nameof(side));
        }

        foreach (var (arm, name) in new[] { (arm1DepthMm, nameof(arm1DepthMm)), (arm2DepthMm, nameof(arm2DepthMm)) })
        {
            if (arm is < ShopUnit.MinArmMm or > ShopUnit.MaxArmMm)
            {
                throw new ArgumentException($"Enter {ShopUnit.MinArmMm} to {ShopUnit.MaxArmMm} mm.", name);
            }
        }

        if (shape == UnitTopShape.LShape && arm1DepthMm >= depthMm)
        {
            throw new ArgumentException(ShopUnit.ArmTooDeep, nameof(arm1DepthMm));
        }

        if (shape == UnitTopShape.LShape && arm2DepthMm >= widthMm)
        {
            throw new ArgumentException(ShopUnit.ArmTooDeep, nameof(arm2DepthMm));
        }
    }

    /// <summary>The size rules a unit type and a unit share: base below the top, base + glass within the unit, shelves low to high.</summary>
    public static void UnitSizes(int widthMm, int heightMm, int depthMm, int baseHeightMm, int glassHeightMm, IReadOnlyList<int> shelfHeights, int maxShelves)
    {
        ArgumentNullException.ThrowIfNull(shelfHeights);
        Mm(widthMm, 1, nameof(widthMm));
        Mm(heightMm, 1, nameof(heightMm));
        Mm(depthMm, 1, nameof(depthMm));
        if (baseHeightMm < 0 || baseHeightMm >= heightMm)
        {
            throw new ArgumentException("The base must be lower than the unit.", nameof(baseHeightMm));
        }

        if (glassHeightMm < 0 || baseHeightMm + glassHeightMm > heightMm)
        {
            throw new ArgumentException("Base and glass together cannot be taller than the unit.", nameof(glassHeightMm));
        }

        if (shelfHeights.Count > maxShelves)
        {
            throw new ArgumentException($"At most {maxShelves} shelves.", nameof(shelfHeights));
        }

        for (var i = 0; i < shelfHeights.Count; i++)
        {
            if (shelfHeights[i] < 1 || shelfHeights[i] >= heightMm - baseHeightMm || (i > 0 && shelfHeights[i] <= shelfHeights[i - 1]))
            {
                throw new ArgumentException("Shelf heights go from low to high, above the base and below the top.", nameof(shelfHeights));
            }
        }
    }

    [GeneratedRegex("^#[0-9A-F]{6}$", RegexOptions.CultureInvariant)]
    private static partial Regex HexPattern();
}

/// <summary>One swatch of the shared colour and material palette (docs/06 §5.5). Free hex picking is not allowed in a design.</summary>
public class PaletteColour : CompanyEntity
{
    public const int NameMaxLength = 60;
    public const int CodeMaxLength = 20;

    public string Name { get; private set; } = string.Empty;

    public string? Code { get; private set; }

    public MaterialType Material { get; private set; }

    /// <summary>"#RRGGBB".</summary>
    public string Hex { get; private set; } = string.Empty;

    public DesignSurface UsedFor { get; private set; }

    /// <summary>Optional Finishes or Colours list item, so a quotation line names the same finish.</summary>
    public long? CatalogueOptionId { get; private set; }

    public bool IsActive { get; private set; } = true;

    private PaletteColour()
    {
    }

    public PaletteColour(long companyId, string name, string? code, MaterialType material, string hex, DesignSurface usedFor, long? catalogueOptionId)
    {
        CompanyId = companyId;
        Update(name, code, material, hex, usedFor, catalogueOptionId);
    }

    public void Update(string name, string? code, MaterialType material, string hex, DesignSurface usedFor, long? catalogueOptionId)
    {
        if (!Enum.IsDefined(material))
        {
            throw new ArgumentException("Choose the material.", nameof(material));
        }

        if (usedFor == DesignSurface.None || (usedFor & ~AllSurfaces) != 0)
        {
            throw new ArgumentException("Tick at least one surface it may be used for.", nameof(usedFor));
        }

        Name = TextRules.Required(name, NameMaxLength, nameof(name));
        Code = TextRules.Optional(code, CodeMaxLength)?.ToUpperInvariant();
        Material = material;
        Hex = DesignRules.Hex(hex, nameof(hex));
        UsedFor = usedFor;
        CatalogueOptionId = catalogueOptionId;
    }

    public void SetActive(bool isActive) => IsActive = isActive;

    public const DesignSurface AllSurfaces = DesignSurface.Prop | DesignSurface.Backdrop | DesignSurface.Board | DesignSurface.Cabinet
        | DesignSurface.Wall | DesignSurface.Floor | DesignSurface.Ceiling;
}

/// <summary>A theme's palette picks (docs/06 §5.4). Each slot only takes colours allowed for its surface.</summary>
public enum ThemeSlot
{
    PropBody = 1,
    PropMetal = 2,
    BackPanel = 3,
    Board = 4,
    Cabinet = 5,
    Shelf = 6,
    Pillar = 7,
    GlassTint = 8,
    Wall = 9,
    Floor = 10,
    Ceiling = 11,
}

/// <summary>A named set of palette picks for a whole floor; every pick is optional (decided 25 Nov 2026).</summary>
public class DesignTheme : CompanyEntity
{
    public const int NameMaxLength = 60;

    public string Name { get; private set; } = string.Empty;

    public long? PropBodyId { get; private set; }

    public long? PropMetalId { get; private set; }

    public long? BackPanelId { get; private set; }

    public long? BoardId { get; private set; }

    public long? CabinetId { get; private set; }

    public long? ShelfId { get; private set; }

    public long? PillarId { get; private set; }

    public long? GlassTintId { get; private set; }

    public long? WallId { get; private set; }

    public long? FloorId { get; private set; }

    public long? CeilingId { get; private set; }

    /// <summary>The default backdrop (from the backdrop library).</summary>
    public long? BackdropId { get; private set; }

    public bool IsActive { get; private set; } = true;

    private DesignTheme()
    {
    }

    public DesignTheme(long companyId, string name)
    {
        CompanyId = companyId;
        Rename(name);
    }

    /// <summary>The surface whose colours a slot offers.</summary>
    public static DesignSurface SurfaceOf(ThemeSlot slot) => slot switch
    {
        ThemeSlot.PropBody or ThemeSlot.PropMetal => DesignSurface.Prop,
        ThemeSlot.BackPanel => DesignSurface.Backdrop,
        ThemeSlot.Board => DesignSurface.Board,
        ThemeSlot.Wall => DesignSurface.Wall,
        ThemeSlot.Floor => DesignSurface.Floor,
        ThemeSlot.Ceiling => DesignSurface.Ceiling,
        _ => DesignSurface.Cabinet, // cabinet, shelf, pillar, glass tint
    };

    public void Rename(string name) => Name = TextRules.Required(name, NameMaxLength, nameof(name));

    public long? Get(ThemeSlot slot) => slot switch
    {
        ThemeSlot.PropBody => PropBodyId,
        ThemeSlot.PropMetal => PropMetalId,
        ThemeSlot.BackPanel => BackPanelId,
        ThemeSlot.Board => BoardId,
        ThemeSlot.Cabinet => CabinetId,
        ThemeSlot.Shelf => ShelfId,
        ThemeSlot.Pillar => PillarId,
        ThemeSlot.GlassTint => GlassTintId,
        ThemeSlot.Wall => WallId,
        ThemeSlot.Floor => FloorId,
        ThemeSlot.Ceiling => CeilingId,
        _ => throw new ArgumentOutOfRangeException(nameof(slot)),
    };

    public void Set(ThemeSlot slot, long? colourId)
    {
        switch (slot)
        {
            case ThemeSlot.PropBody: PropBodyId = colourId; break;
            case ThemeSlot.PropMetal: PropMetalId = colourId; break;
            case ThemeSlot.BackPanel: BackPanelId = colourId; break;
            case ThemeSlot.Board: BoardId = colourId; break;
            case ThemeSlot.Cabinet: CabinetId = colourId; break;
            case ThemeSlot.Shelf: ShelfId = colourId; break;
            case ThemeSlot.Pillar: PillarId = colourId; break;
            case ThemeSlot.GlassTint: GlassTintId = colourId; break;
            case ThemeSlot.Wall: WallId = colourId; break;
            case ThemeSlot.Floor: FloorId = colourId; break;
            case ThemeSlot.Ceiling: CeilingId = colourId; break;
            default: throw new ArgumentOutOfRangeException(nameof(slot));
        }
    }

    public void SetBackdrop(long? backdropId) => BackdropId = backdropId;

    public void SetActive(bool isActive) => IsActive = isActive;
}

/// <summary>A kind of unit (wall showcase, niche, counter…) with the starting sizes a new unit gets (docs/06 §10).</summary>
public class UnitType : CompanyEntity
{
    public const int NameMaxLength = 60;
    public const int MaxShelves = 20;

    public string Name { get; private set; } = string.Empty;

    public int WidthMm { get; private set; }

    public int HeightMm { get; private set; }

    public int DepthMm { get; private set; }

    /// <summary>Height of the closed base under the display area.</summary>
    public int BaseHeightMm { get; private set; }

    /// <summary>Height of the glass part; 0 = no glass.</summary>
    public int GlassHeightMm { get; private set; }

    /// <summary>Shelf heights measured from the base, lowest first, as "300,600" (blank = no shelves).</summary>
    public string ShelfHeights { get; private set; } = string.Empty;

    /// <summary>Colour of this unit on the floor plan.</summary>
    public string PlanColour { get; private set; } = string.Empty;

    /// <summary>Where the glass goes in 3D (task D.4).</summary>
    public GlassStyle Glass { get; private set; } = GlassStyle.Front;

    /// <summary>Task D.11: the shape and the "on the wall" height a new unit of this type starts with (null = stands on the floor).</summary>
    public UnitTopShape Shape { get; private set; }

    public int? FromFloorMm { get; private set; }

    /// <summary>Task D.14: what a new unit of this type starts with (see <see cref="ShopUnit.MirrorBack"/>).</summary>
    public bool MirrorBack { get; private set; }

    public bool LitShelves { get; private set; }

    /// <summary>Task D.21: new units start with a top spotlight (see <see cref="ShopUnit.TopSpotlight"/>).</summary>
    public bool TopSpotlight { get; private set; }

    public int DrawerCount { get; private set; }

    /// <summary>Task D.15: the deck a new unit of this type starts with (see <see cref="ShopUnit.DeckStyle"/>).</summary>
    public DeckStyle DeckStyle { get; private set; }

    public int DeckSteps { get; private set; } = ShopUnit.DefaultDeckSteps;

    public int DeckRiseMm { get; private set; } = ShopUnit.DefaultDeckRiseMm;

    /// <summary>Task D.17: the arms a new L counter of this type starts with (see <see cref="ShopUnit.Arm1DepthMm"/>).</summary>
    public int Arm1DepthMm { get; private set; } = ShopUnit.DefaultArmMm;

    public int Arm2DepthMm { get; private set; } = ShopUnit.DefaultArmMm;

    public CornerSide CornerSide { get; private set; }

    /// <summary>Task E.6: new units start with Dikko rails this far apart (0 = none) and this many niche openings.</summary>
    public int RailGapMm { get; private set; }

    public int NichesAcross { get; private set; } = 1;

    public int NichesDown { get; private set; } = 1;

    public bool IsActive { get; private set; } = true;

    private UnitType()
    {
    }

    public UnitType(long companyId, string name, int widthMm, int heightMm, int depthMm, int baseHeightMm, int glassHeightMm, IReadOnlyList<int> shelfHeights, string planColour)
    {
        CompanyId = companyId;
        Update(name, widthMm, heightMm, depthMm, baseHeightMm, glassHeightMm, shelfHeights, planColour);
    }

    public IReadOnlyList<int> Shelves => ParseShelves(ShelfHeights);

    public static IReadOnlyList<int> ParseShelves(string? text) =>
        string.IsNullOrWhiteSpace(text) ? [] : [.. text.Split(',').Select(s => int.Parse(s, CultureInfo.InvariantCulture))];

    public void Update(string name, int widthMm, int heightMm, int depthMm, int baseHeightMm, int glassHeightMm, IReadOnlyList<int> shelfHeights, string planColour)
    {
        DesignRules.UnitSizes(widthMm, heightMm, depthMm, baseHeightMm, glassHeightMm, shelfHeights, MaxShelves);
        Name = TextRules.Required(name, NameMaxLength, nameof(name));
        WidthMm = widthMm;
        HeightMm = heightMm;
        DepthMm = depthMm;
        BaseHeightMm = baseHeightMm;
        GlassHeightMm = glassHeightMm;
        ShelfHeights = string.Join(',', shelfHeights.Select(h => h.ToString(CultureInfo.InvariantCulture)));
        PlanColour = DesignRules.Hex(planColour, nameof(planColour));
    }

    public void SetGlass(GlassStyle glass) =>
        Glass = Enum.IsDefined(glass) ? glass : throw new ArgumentException("Choose where the glass goes.", nameof(glass));

    public void SetStart(UnitTopShape shape, int? fromFloorMm)
    {
        Shape = Enum.IsDefined(shape) ? shape : throw new ArgumentException("Choose the shape.", nameof(shape));
        FromFloorMm = DesignRules.FromFloor(fromFloorMm, nameof(fromFloorMm));
    }

    /// <summary>Task D.14; call after <see cref="Update"/> (drawers need the base height).</summary>
    public void SetFittings(bool mirrorBack, bool litShelves, int drawerCount, bool topSpotlight = false) =>
        (MirrorBack, LitShelves, DrawerCount, TopSpotlight) = (mirrorBack, litShelves, DesignRules.Drawers(drawerCount, BaseHeightMm, nameof(drawerCount)), topSpotlight);

    /// <summary>Task D.15; call after <see cref="Update"/> (the rise must stay below the top).</summary>
    public void SetDeck(DeckStyle style, int steps, int riseMm)
    {
        DesignRules.Deck(style, steps, riseMm, HeightMm, BaseHeightMm);
        (DeckStyle, DeckSteps, DeckRiseMm) = (style, steps, riseMm);
    }

    /// <summary>Task D.17; call after <see cref="Update"/> and <see cref="SetStart"/>.</summary>
    public void SetArms(int arm1DepthMm, int arm2DepthMm, CornerSide side)
    {
        DesignRules.Arms(Shape, arm1DepthMm, arm2DepthMm, side, WidthMm, DepthMm);
        (Arm1DepthMm, Arm2DepthMm, CornerSide) = (arm1DepthMm, arm2DepthMm, side);
    }

    /// <summary>Task E.6.</summary>
    public void SetRailsAndNiches(int railGapMm, int nichesAcross, int nichesDown)
    {
        DesignRules.RailsAndNiches(railGapMm, nichesAcross, nichesDown);
        (RailGapMm, NichesAcross, NichesDown) = (railGapMm, nichesAcross, nichesDown);
    }

    public void SetActive(bool isActive) => IsActive = isActive;
}

/// <summary>
/// Where a unit type's glass goes in 3D (task D.4, decided 27 Nov 2026): wall showcases and niches a front, counters and
/// islands a box on top (front, sides, back and lid), towers glass all round. Glass shows only where the glass height is above 0.
/// Stored as a number; travels as its name.
/// </summary>
public enum GlassStyle
{
    None = 0,
    Front = 1,
    Box = 2,
    AllRound = 3,
}

public enum BackdropSource
{
    Own = 1,

    /// <summary>An idea from Pinterest or elsewhere; watermarked "Design reference" when shared (D.8/D.9).</summary>
    Reference = 2,
}

public enum BackdropPricing
{
    PerPiece = 1,
    PerSqFt = 2,
    LumpSum = 3,
}

/// <summary>A backdrop picture for the back of a unit (docs/06 §5.3). Salespeople may add them.</summary>
public class Backdrop : CompanyEntity
{
    public const int NameMaxLength = 100;
    public const int TagsMaxLength = 200;
    public const int LinkMaxLength = 500;
    public const decimal MaxRate = 99_999_999m;

    public string Name { get; private set; } = string.Empty;

    public string? Tags { get; private set; }

    /// <summary>File store key of the picture (JPG, PNG or WebP, shrunk to 2048 px by the browser).</summary>
    public string ImageKey { get; private set; } = string.Empty;

    public string ImageType { get; private set; } = string.Empty;

    /// <summary>Repeat every W × H mm; both blank = stretch to the unit.</summary>
    public int? RepeatWidthMm { get; private set; }

    public int? RepeatHeightMm { get; private set; }

    public BackdropSource Source { get; private set; }

    public string? SourceLink { get; private set; }

    public BackdropPricing Pricing { get; private set; }

    /// <summary>Default rate for the pricing method; 0 = priced by hand on the quotation.</summary>
    public decimal Rate { get; private set; }

    public bool IsActive { get; private set; } = true;

    /// <summary>Task F.9: the HSN/SAC code its quotation lines bring (optional; inactive codes are left out).</summary>
    public long? HsnCodeId { get; private set; }

    public void SetHsn(long? hsnCodeId) => HsnCodeId = hsnCodeId;

    private Backdrop()
    {
    }

    public Backdrop(string name, string? tags, int? repeatWidthMm, int? repeatHeightMm, BackdropSource source, string? sourceLink, BackdropPricing pricing, decimal rate)
    {
        Update(name, tags, repeatWidthMm, repeatHeightMm, source, sourceLink, pricing, rate);
    }

    public void Update(string name, string? tags, int? repeatWidthMm, int? repeatHeightMm, BackdropSource source, string? sourceLink, BackdropPricing pricing, decimal rate)
    {
        if (repeatWidthMm is null != repeatHeightMm is null)
        {
            throw new ArgumentException("Enter both repeat sizes, or neither to stretch the picture.", nameof(repeatWidthMm));
        }

        if (repeatWidthMm is { } w)
        {
            DesignRules.Mm(w, 1, nameof(repeatWidthMm));
            DesignRules.Mm(repeatHeightMm!.Value, 1, nameof(repeatHeightMm));
        }

        if (!Enum.IsDefined(source) || !Enum.IsDefined(pricing))
        {
            throw new ArgumentException("Choose the source and the pricing method.", nameof(source));
        }

        if (rate < 0m || rate > MaxRate || decimal.Round(rate, 2) != rate)
        {
            throw new ArgumentException("Enter a rate from 0 with at most two decimals.", nameof(rate));
        }

        var link = TextRules.Optional(sourceLink, LinkMaxLength);
        if (link is not null && !(Uri.TryCreate(link, UriKind.Absolute, out var uri) && (uri.Scheme == Uri.UriSchemeHttps || uri.Scheme == Uri.UriSchemeHttp)))
        {
            throw new ArgumentException("Paste a web address starting with https://.", nameof(sourceLink));
        }

        Name = TextRules.Required(name, NameMaxLength, nameof(name));
        Tags = TextRules.Optional(tags, TagsMaxLength);
        RepeatWidthMm = repeatWidthMm;
        RepeatHeightMm = repeatHeightMm;
        Source = source;
        SourceLink = link;
        Pricing = pricing;
        Rate = rate;
    }

    public void SetImage(string key, string contentType)
    {
        ImageKey = TextRules.Required(key, Records.Attachment.StorageKeyMaxLength, nameof(key));
        ImageType = TextRules.Required(contentType, 30, nameof(contentType));
    }

    public void SetActive(bool isActive) => IsActive = isActive;
}

public enum PropSource
{
    /// <summary>No model yet: a grey block of the real size in the design; the library shows "Needs 3D model" (changed in D.1b).</summary>
    PhotoCard = 1,

    /// <summary>A .glb file uploaded by the Owner.</summary>
    Uploaded = 2,

    // 3 was "Builder": the prop builder was dropped on 26 Nov 2026 (docs/06 §5.2); never reuse it.
}

/// <summary>
/// The 3D part of a catalogue size (docs/06 §5.1). Its real size is the size's length × width × height in mm
/// (decided 25 Nov 2026), so a size without all three cannot be a prop. One prop per size.
/// </summary>
public class DesignProp : CompanyEntity
{
    public const int MaxDefaultPerUnit = 999;

    public long VariantId { get; private set; }

    /// <summary>A "Prop types" list item (Necklace, Earring…), used for auto-fill and the product key.</summary>
    public long PropTypeId { get; private set; }

    /// <summary>The suggested count for auto-fill (blank = none).</summary>
    public int? DefaultPerUnit { get; private set; }

    public PropSource Source { get; private set; } = PropSource.PhotoCard;

    public string? ModelKey { get; private set; }

    public long? ModelBytes { get; private set; }

    public int? Triangles { get; private set; }

    /// <summary>The model's own size in mm as read from the file (docs/06 §5.2); used for the size warning.</summary>
    public int? ModelLengthMm { get; private set; }

    public int? ModelWidthMm { get; private set; }

    public int? ModelHeightMm { get; private set; }

    public bool IsActive { get; private set; } = true;

    private DesignProp()
    {
    }

    public DesignProp(long variantId, long propTypeId, int? defaultPerUnit)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(variantId);
        VariantId = variantId;
        Update(propTypeId, defaultPerUnit);
    }

    public void Update(long propTypeId, int? defaultPerUnit)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(propTypeId);
        if (defaultPerUnit is < 1 or > MaxDefaultPerUnit)
        {
            throw new ArgumentException($"Enter 1 to {MaxDefaultPerUnit}, or leave it blank.", nameof(defaultPerUnit));
        }

        PropTypeId = propTypeId;
        DefaultPerUnit = defaultPerUnit;
    }

    public void SetModel(string key, long bytes, int triangles, GlbSize size)
    {
        ModelKey = TextRules.Required(key, Records.Attachment.StorageKeyMaxLength, nameof(key));
        ModelBytes = bytes;
        Triangles = triangles;
        ModelLengthMm = size.LengthMm;
        ModelWidthMm = size.WidthMm;
        ModelHeightMm = size.HeightMm;
        Source = PropSource.Uploaded;
    }

    /// <summary>Back to "Needs 3D model" (the old file stays on disk, like removed attachments).</summary>
    public void ClearModel()
    {
        ModelKey = null;
        ModelBytes = null;
        Triangles = null;
        ModelLengthMm = null;
        ModelWidthMm = null;
        ModelHeightMm = null;
        Source = PropSource.PhotoCard;
    }

    /// <summary>
    /// The model is scaled evenly to the catalogue height (decided 26 Nov 2026). If its length or depth is then more
    /// than 10% off the catalogue size, this says so; nothing is stretched. Null when it fits or a size is missing.
    /// </summary>
    public static string? SizeWarning(int? lengthMm, int? widthMm, int? heightMm, int? modelLengthMm, int? modelWidthMm, int? modelHeightMm)
    {
        if (lengthMm is not > 0 || widthMm is not > 0 || heightMm is not > 0 || modelLengthMm is not > 0 || modelWidthMm is not > 0 || modelHeightMm is not > 0)
        {
            return null;
        }

        var scale = (decimal)heightMm.Value / modelHeightMm.Value;
        var length = (int)Math.Round(modelLengthMm.Value * scale, MidpointRounding.AwayFromZero);
        var width = (int)Math.Round(modelWidthMm.Value * scale, MidpointRounding.AwayFromZero);
        return Off(length, lengthMm.Value) || Off(width, widthMm.Value)
            ? string.Create(System.Globalization.CultureInfo.InvariantCulture, $"Size check: at {heightMm} mm high the model is {length} × {width} mm (L × D), but the size is {lengthMm} × {widthMm} mm.")
            : null;

        static bool Off(int model, int catalogue) => Math.Abs(model - catalogue) * 10 > catalogue; // more than 10%
    }

    public void SetActive(bool isActive) => IsActive = isActive;
}

/// <summary>An extra charge the quotation editor offers (docs/06 §7): a default amount or a % of the items, GST and HSN/SAC.</summary>
public class ExtraCharge : CompanyEntity
{
    public const int NameMaxLength = 60;
    public const decimal MaxAmount = 99_999_999m;

    public string Name { get; private set; } = string.Empty;

    /// <summary>A fixed default amount; blank when the charge is a %.</summary>
    public decimal? DefaultAmount { get; private set; }

    /// <summary>A % of the items' taxable value; blank when the charge is an amount.</summary>
    public decimal? DefaultPercent { get; private set; }

    public long TaxRateId { get; private set; }

    public long? HsnCodeId { get; private set; }

    public bool IsActive { get; private set; } = true;

    private ExtraCharge()
    {
    }

    public ExtraCharge(long companyId, string name, decimal? defaultAmount, decimal? defaultPercent, long taxRateId, long? hsnCodeId)
    {
        CompanyId = companyId;
        Update(name, defaultAmount, defaultPercent, taxRateId, hsnCodeId);
    }

    public void Update(string name, decimal? defaultAmount, decimal? defaultPercent, long taxRateId, long? hsnCodeId)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(taxRateId);
        if (defaultAmount is null == defaultPercent is null)
        {
            throw new ArgumentException("Enter either an amount or a %.", nameof(defaultAmount));
        }

        if (defaultAmount is { } a && (a < 0m || a > MaxAmount || decimal.Round(a, 2) != a))
        {
            throw new ArgumentException("Enter an amount from 0 with at most two decimals.", nameof(defaultAmount));
        }

        if (defaultPercent is { } p && (p < 0m || p > 100m || decimal.Round(p, 2) != p))
        {
            throw new ArgumentException("Enter a % from 0 to 100 with at most two decimals.", nameof(defaultPercent));
        }

        Name = TextRules.Required(name, NameMaxLength, nameof(name));
        DefaultAmount = defaultAmount;
        DefaultPercent = defaultPercent;
        TaxRateId = taxRateId;
        HsnCodeId = hsnCodeId;
    }

    public void SetActive(bool isActive) => IsActive = isActive;
}

/// <summary>
/// A base the Site designer offers in one tap (task E.8b, docs/06 §5): its usual shape and size and its selling price.
/// A sub-base type is offered by "Add sub-base". Designs copy the size and price, so changing a type changes no design.
/// </summary>
public class BaseType : CompanyEntity
{
    public const int NameMaxLength = 60;

    public string Name { get; private set; } = string.Empty;

    public bool IsSubBase { get; private set; }

    public BaseShape Shape { get; private set; }

    public int WidthMm { get; private set; }

    public int DepthMm { get; private set; }

    public int HeightMm { get; private set; }

    public int Tiers { get; private set; } = 1;

    public int StepMm { get; private set; } = ShopBase.DefaultStepMm;

    /// <summary>Selling price of one, ₹ (0 until the Owner sets it).</summary>
    public decimal Rate { get; private set; }

    public bool IsActive { get; private set; } = true;

    /// <summary>Task F.9: the HSN/SAC code its quotation lines bring (optional; inactive codes are left out).</summary>
    public long? HsnCodeId { get; private set; }

    public void SetHsn(long? hsnCodeId) => HsnCodeId = hsnCodeId;

    private BaseType()
    {
    }

    public BaseType(long companyId, string name, bool isSubBase, BaseShape shape, int widthMm, int depthMm, int heightMm, int tiers, int stepMm, decimal rate)
    {
        CompanyId = companyId;
        Update(name, isSubBase, shape, widthMm, depthMm, heightMm, tiers, stepMm, rate);
    }

    public void Update(string name, bool isSubBase, BaseShape shape, int widthMm, int depthMm, int heightMm, int tiers, int stepMm, decimal rate)
    {
        if (!Enum.IsDefined(shape))
        {
            throw new ArgumentException("Choose the shape.", nameof(shape));
        }

        depthMm = shape == BaseShape.Round ? widthMm : depthMm;
        DesignRules.Base(widthMm, depthMm, heightMm, tiers, stepMm);
        CheckRate(rate);
        Name = TextRules.Required(name, NameMaxLength, nameof(name));
        (IsSubBase, Shape, WidthMm, DepthMm, HeightMm, Tiers, StepMm, Rate) = (isSubBase, shape, widthMm, depthMm, heightMm, tiers, tiers > 1 ? stepMm : ShopBase.DefaultStepMm, rate);
    }

    public void SetActive(bool isActive) => IsActive = isActive;

    public static void CheckRate(decimal rate)
    {
        if (rate < 0m || rate > ExtraCharge.MaxAmount || decimal.Round(rate, 2) != rate)
        {
            throw new ArgumentException("Enter a price from 0 with at most two decimals.", nameof(rate));
        }
    }
}

/// <summary>Task E.9: an Owner-managed tray (ring box, earring tray…) with its price; designs copy the sizes and price.</summary>
public class TrayType : CompanyEntity
{
    public const int NameMaxLength = 60;

    public string Name { get; private set; } = string.Empty;

    public PadType PadType { get; private set; }

    public int WidthMm { get; private set; }

    public int DepthMm { get; private set; }

    public int HeightMm { get; private set; }

    public int Rows { get; private set; } = 1;

    public int Columns { get; private set; } = 1;

    public bool HasLid { get; private set; }

    /// <summary>Selling price of one tray with its pads, ₹ (0 until the Owner sets it).</summary>
    public decimal Rate { get; private set; }

    public bool IsActive { get; private set; } = true;

    /// <summary>Task F.9: the HSN/SAC code its quotation lines bring (optional; inactive codes are left out).</summary>
    public long? HsnCodeId { get; private set; }

    public void SetHsn(long? hsnCodeId) => HsnCodeId = hsnCodeId;

    private TrayType()
    {
    }

    public TrayType(long companyId, string name, PadType padType, int widthMm, int depthMm, int heightMm, int rows, int columns, bool hasLid, decimal rate)
    {
        CompanyId = companyId;
        Update(name, padType, widthMm, depthMm, heightMm, rows, columns, hasLid, rate);
    }

    public void Update(string name, PadType padType, int widthMm, int depthMm, int heightMm, int rows, int columns, bool hasLid, decimal rate)
    {
        DesignRules.Tray(padType, widthMm, depthMm, heightMm, rows, columns);
        BaseType.CheckRate(rate);
        Name = TextRules.Required(name, NameMaxLength, nameof(name));
        (PadType, WidthMm, DepthMm, HeightMm, Rows, Columns, HasLid, Rate) = (padType, widthMm, depthMm, heightMm, rows, columns, hasLid, rate);
    }

    public void SetActive(bool isActive) => IsActive = isActive;
}
