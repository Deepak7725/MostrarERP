using System.Globalization;
using Mostrar.Domain.Common;

namespace Mostrar.Domain.Design;

/// <summary>
/// Shop design statuses (docs/06 §4). Draft and Superseded (task D.2), Shown to customer (task D.6, marked by hand and
/// locked: a change needs a new revision), Quoted (task D.7, set when a quotation is made from it, also locked). Changes
/// asked and Approved were not built (decided 27 Nov 2026: the quotation's own answer covers them). Keys match
/// <c>Workflow.Statuses</c> (Shop design). Stored as a number.
/// </summary>
public enum ShopDesignStatus
{
    Draft = 1,
    Superseded = 2,
    ShownToCustomer = 3,
    Quoted = 4,
}

/// <summary>
/// The shape of a wall unit's display opening. Task D.10: flat, or an arch across its width. Task D.11 (2 Dec 2026): a
/// rounded rectangle, pill or circle cut out of a front panel, or a hexagon (a true six-sided box). Stored as a number;
/// travels as its name.
/// </summary>
public enum UnitTopShape
{
    Flat = 0,
    RoundArch = 1,
    ShallowArch = 2,
    RoundedRectangle = 3,
    Pill = 4,
    Circle = 5,
    Hexagon = 6,

    /// <summary>Task D.16: an oval outline seen from above, for free-standing counters only.</summary>
    Oval = 7,

    /// <summary>
    /// Task D.17: an L seen from above, for free-standing counters only: arm 1 runs the width along the front, arm 2 the depth
    /// on the <see cref="CornerSide"/>.
    /// </summary>
    LShape = 8,
}

/// <summary>Task D.17: the side of an L counter where arm 2 runs back from arm 1. Stored as a number; travels as its name.</summary>
public enum CornerSide
{
    Left = 0,
    Right = 1,
}

/// <summary>
/// Task D.15: the display floor of a unit: flat, tilted (rising to the back like a tray towards the customer) or stepped
/// (risers rising to the back). Stored as a number; travels as its name.
/// </summary>
public enum DeckStyle
{
    Flat = 0,
    Tilted = 1,
    Stepped = 2,
}

/// <summary>Task D.18: a finish over a stretch of wall: plain, fluted (upright ribs) or panelled (raised panels). Stored as a number; travels as its name.</summary>
public enum WallPanelStyle
{
    None = 0,
    Fluted = 1,
    Panelled = 2,
}

/// <summary>
/// Task K.3: where one piece stands: its centre in mm in the unit's own frame (x across from the unit's centre, z to the front),
/// turned whole degrees (clockwise from above), on a step this many mm high (0 = none).
/// </summary>
public readonly record struct PiecePlace(int X, int Z, int Turn = 0, int RaiseMm = 0)
{
    public const int MaxRaiseMm = 1000;

    public bool IsArranged => Turn != 0 || RaiseMm != 0;

    /// <summary>"x,z;x,z…", one per piece; a turned or raised piece is "x,z,turn,raise" (before task K.3 there were only the first two).</summary>
    internal static string? Write(IReadOnlyList<PiecePlace>? places, int count)
    {
        if (places is null)
        {
            return null;
        }

        if (places.Count != count || places.Any(p => Math.Abs(p.X) > DesignRules.MaxMm || Math.Abs(p.Z) > DesignRules.MaxMm || p.Turn is < 0 or > 359 || p.RaiseMm is < 0 or > MaxRaiseMm))
        {
            throw new ArgumentException("Give one position in mm for every piece.", nameof(places));
        }

        return string.Join(';', places.Select(p => p.IsArranged
            ? string.Create(CultureInfo.InvariantCulture, $"{p.X},{p.Z},{p.Turn},{p.RaiseMm}")
            : string.Create(CultureInfo.InvariantCulture, $"{p.X},{p.Z}")));
    }

    internal static IReadOnlyList<PiecePlace>? Read(string? text) => text is null
        ? null
        : [.. text.Split(';', StringSplitOptions.RemoveEmptyEntries).Select(p => Array.ConvertAll(p.Split(','), n => int.Parse(n, CultureInfo.InvariantCulture)))
            .Select(n => n.Length > 2 ? new PiecePlace(n[0], n[1], n[2], n[3]) : new PiecePlace(n[0], n[1]))];
}

/// <summary>
/// Task K.5: niche openings joined into one box: <see cref="Rows"/> × <see cref="Columns"/> of them from the bottom-left one
/// (row 0 = the lowest, column 0 = the left).
/// </summary>
public readonly record struct NicheMerge(int Row, int Column, int Rows, int Columns)
{
    public bool Covers(int row, int column) => row >= Row && row < Row + Rows && column >= Column && column < Column + Columns;

    /// <summary>Why the joined box at <paramref name="index"/> cannot be; null = it can.</summary>
    public static string? Problem(IReadOnlyList<NicheMerge> merges, int index, int across, int down)
    {
        ArgumentNullException.ThrowIfNull(merges);
        var m = merges[index];
        // Each part on its own first, so a huge number cannot overflow the sum.
        if (m.Row < 0 || m.Column < 0 || m.Rows is < 1 or > ShopUnit.MaxNiches || m.Columns is < 1 or > ShopUnit.MaxNiches || m.Rows * m.Columns < 2
            || m.Row > down - m.Rows || m.Column > across - m.Columns)
        {
            return "Join two or more boxes inside the case.";
        }

        return merges.Take(index).Any(o => m.Row < o.Row + o.Rows && o.Row < m.Row + m.Rows && m.Column < o.Column + o.Columns && o.Column < m.Column + m.Columns)
            ? "This joined box overlaps another one."
            : null;
    }
}

/// <summary>What an opening on a wall is (docs/06 §4). Stored as a number; travels as its name.</summary>
public enum OpeningType
{
    Door = 1,
    Entrance = 2,
    Window = 3,
    Pillar = 4,
    Gap = 5,
    Other = 6,
}

/// <summary>
/// A shop design: one floor of a lead's or customer's shop (docs/06 §3–4, task D.2). Decided 26 Nov 2026 with the owner:
/// the walls go all the way round the room (the shop front is a wall too, with the Entrance as an opening); each wall
/// has the corner angle to the next one as seen from inside (90 = normal corner); "New revision" copies the walls and
/// openings into the next letter under the same number and marks this one Superseded (locked).
/// </summary>
public class ShopDesign : BranchEntity, IAssignable
{
    public const string RecordKey = "shop-design";
    public const int NumberMaxLength = 30;
    public const int RevisionMaxLength = 3;
    public const int FloorNameMaxLength = 60;
    public const int NotesMaxLength = 2000;
    public const int MaxWalls = 60;

    /// <summary>From Settings → Numbering (SD/0001). Every revision keeps the same number.</summary>
    public string Number { get; private set; } = string.Empty;

    /// <summary>A, B, C… (see <c>QuotationDesign.LetterFor</c>).</summary>
    public string Revision { get; private set; } = string.Empty;

    /// <summary>Made for a customer (<see cref="LeadId"/> null) or a lead; once that lead becomes a customer both are set (<see cref="LinkCustomer"/>).</summary>
    /// <remarks>Task K.4: neither on a counter in the shared list.</remarks>
    public long? CustomerId { get; private set; }

    public long? LeadId { get; private set; }

    /// <summary>Task K.4: a ready-made counter in the shared list: nobody's yet, seen by everyone who may see site designs; copied for a customer.</summary>
    public bool IsShared => CustomerId is null && LeadId is null;

    public const string SharedHasNoCustomer = "This counter has no customer yet. Copy it for a customer first.";

    /// <summary>The customer's showroom (customers only).</summary>
    public long? ShowroomId { get; private set; }

    public string FloorName { get; private set; } = string.Empty;

    /// <summary>The salesperson. The Own data scope uses it.</summary>
    public long? AssignedToId { get; private set; }

    public string? Notes { get; private set; }

    /// <summary>Task F.33: the editor's own key for a new design, so a Save repeated after its answer got lost does not make a second one.</summary>
    public Guid? ClientKey { get; private set; }

    /// <summary>
    /// Task K.2: one counter designed on its own (Mostrar's visit, 31 Dec 2026): no walls and exactly one free unit (the service
    /// checks). Chosen when the design is made; it never changes and every revision keeps it.
    /// </summary>
    public bool IsCounter { get; private set; }

    /// <summary>
    /// Task K.6 (owner, 31 Dec 2026): a shop made by joining counters keeps their blue, cream and gold where no colour or theme is
    /// chosen. Set when it is made; it never changes and every revision keeps it. Off for every other shop.
    /// </summary>
    public bool CounterLook { get; private set; }

    public ShopDesignStatus Status { get; private set; } = ShopDesignStatus.Draft;

    public const int DefaultWallThicknessMm = 230;
    public const int MaxWallThicknessMm = 1000;

    /// <summary>The floor's theme (task D.4); blank = neutral colours. A new design starts with the first theme (the screen picks it).</summary>
    public long? ThemeId { get; private set; }

    /// <summary>Shop surfaces (palette colours); blank = the theme's.</summary>
    public long? FloorColourId { get; private set; }

    public long? CeilingColourId { get; private set; }

    public long? WallColourId { get; private set; }

    /// <summary>One thickness for every wall, for drawing only (decided 27 Nov 2026: 230 mm, a 9-inch brick wall).</summary>
    public int WallThicknessMm { get; private set; } = DefaultWallThicknessMm;

    /// <summary>Task D.19: two-colour tile checks of this size; 0 = a plain floor.</summary>
    public int FloorTileMm { get; private set; }

    /// <summary>Task D.19: a band this wide along the walls, in the second floor colour; 0 = none.</summary>
    public int FloorBorderMm { get; private set; }

    /// <summary>Task D.19: a round inlay this wide in the middle of the room, in the second floor colour; 0 = none.</summary>
    public int FloorInlayMm { get; private set; }

    /// <summary>Task D.19: the second floor colour (palette) for the checks, border and inlay; needed when any of them is on.</summary>
    public long? FloorAccentColourId { get; private set; }

    public const int MinFloorTileMm = 200;
    public const int MaxFloorTileMm = 2000;
    public const int MinFloorBorderMm = 50;
    public const int MaxFloorBorderMm = 3000;
    public const int MinFloorInlayMm = 300;
    public const int MaxFloorInlayMm = 10000;

    /// <summary>
    /// Task E.10: a plan PDF (made a picture in the browser) or photo, drawn faintly under the editor's 2D plan to trace walls from.
    /// Never shown in 3D, on the design page, on PDF sheets or on the customer's link. Revisions share the same file.
    /// </summary>
    public string? PlanPictureKey { get; private set; }

    public string? PlanPictureType { get; private set; }

    /// <summary>Task E.10: mm on the floor per picture pixel; 0 = the scale is not set yet.</summary>
    public decimal PlanPictureMmPerPx { get; private set; }

    /// <summary>Task E.10: where the picture's top-left corner sits on the plan, in mm.</summary>
    public int PlanPictureXMm { get; private set; }

    public int PlanPictureYMm { get; private set; }

    /// <summary>Task E.10: how far the picture is turned on the plan, degrees clockwise on screen.</summary>
    public decimal PlanPictureAngle { get; private set; }

    /// <summary>Task E.10: the Show plan picture switch.</summary>
    public bool PlanPictureShown { get; private set; }

    public const decimal MaxPlanPictureMmPerPx = 1000m;
    public const int MaxPlanPictureOffsetMm = 10_000_000;

    private ShopDesign()
    {
    }

    public ShopDesign(long? customerId, long? leadId, Guid? clientKey = null, bool isCounter = false, bool counterLook = false)
    {
        if (customerId is > 0 ? leadId is > 0 : leadId is not > 0 && !isCounter)
        {
            throw new ArgumentException("Choose a customer or a lead.", nameof(customerId));
        }

        CustomerId = customerId;
        LeadId = leadId;
        ClientKey = clientKey;
        IsCounter = isCounter;
        CounterLook = counterLook;
    }

    public bool IsEditable => Status == ShopDesignStatus.Draft;

    /// <summary>A new revision can be made from the working revision, shown or not.</summary>
    public bool CanRevise => !IsShared && Status is ShopDesignStatus.Draft or ShopDesignStatus.ShownToCustomer or ShopDesignStatus.Quoted;

    /// <summary>Task K.4: a Draft made for the wrong customer or lead goes to the right one (the service checks that it was never quoted or revised).</summary>
    public void ChangeParty(long? customerId, long? leadId)
    {
        EnsureEditable();
        if (IsShared || (customerId is > 0) == (leadId is > 0))
        {
            throw new ArgumentException("Choose a customer or a lead.", nameof(customerId));
        }

        (CustomerId, LeadId, ShowroomId) = (customerId, leadId, null);
    }

    /// <summary>Task F.1: the lead it was made for became this customer; the lead link stays as history. Any status.</summary>
    public void LinkCustomer(long customerId)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(customerId);
        if (LeadId is null || CustomerId is not null)
        {
            throw new InvalidOperationException("Only a lead's record without a customer is linked.");
        }

        CustomerId = customerId;
    }

    /// <summary>A quotation was made from this revision (task D.7); from now on a change needs a new revision.</summary>
    public void MarkQuoted()
    {
        if (IsShared)
        {
            throw new ArgumentException(SharedHasNoCustomer, nameof(Status));
        }

        if (Status == ShopDesignStatus.Superseded)
        {
            throw new ArgumentException(LockedMessage, nameof(Status));
        }

        Status = ShopDesignStatus.Quoted;
    }

    /// <summary>The only quotation made from this revision was deleted (decided 3 Dec 2026): it is a Draft again and can change.</summary>
    public void BackToDraft()
    {
        if (Status != ShopDesignStatus.Quoted)
        {
            throw new ArgumentException("Only a Quoted revision goes back to Draft.", nameof(Status));
        }

        Status = ShopDesignStatus.Draft;
    }

    /// <summary>The customer has seen this revision (task D.6); from now on a change needs a new revision.</summary>
    public void MarkShown()
    {
        EnsureEditable();
        if (IsShared)
        {
            throw new ArgumentException(SharedHasNoCustomer, nameof(Status));
        }

        Status = ShopDesignStatus.ShownToCustomer;
    }

    public void SetNumber(string number, string revision)
    {
        if (Number.Length > 0)
        {
            throw new InvalidOperationException("The shop design already has a number.");
        }

        Number = TextRules.Required(number, NumberMaxLength, nameof(number));
        Revision = TextRules.Required(revision, RevisionMaxLength, nameof(revision));
    }

    public void Update(string floorName, long? showroomId, long assignedToId, string? notes)
    {
        EnsureEditable();
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(assignedToId);
        if (showroomId is not null && CustomerId is null)
        {
            throw new ArgumentException("Only a customer's design has a showroom.", nameof(showroomId));
        }

        FloorName = TextRules.Required(floorName, FloorNameMaxLength, nameof(floorName));
        ShowroomId = showroomId;
        AssignedToId = assignedToId;
        Notes = TextRules.Optional(notes, NotesMaxLength);
    }

    /// <summary>Theme, shop surfaces and wall thickness (task D.4). The service checks the picks against the palette.</summary>
    public void SetLook(long? themeId, long? floorColourId, long? ceilingColourId, long? wallColourId, int wallThicknessMm)
    {
        EnsureEditable();
        if (wallThicknessMm is < 1 or > MaxWallThicknessMm)
        {
            throw new ArgumentException($"Enter a wall thickness from 1 to {MaxWallThicknessMm:N0} mm.", nameof(wallThicknessMm));
        }

        (ThemeId, FloorColourId, CeilingColourId, WallColourId, WallThicknessMm) = (themeId, floorColourId, ceilingColourId, wallColourId, wallThicknessMm);
    }

    /// <summary>Task D.19: tile checks, border and centre inlay (drawn only). The service checks the colour against the palette.</summary>
    public void SetFloorPattern(int tileMm, int borderMm, int inlayMm, long? accentColourId)
    {
        EnsureEditable();
        if (tileMm != 0 && tileMm is < MinFloorTileMm or > MaxFloorTileMm)
        {
            throw new ArgumentException($"Enter a tile size from {MinFloorTileMm} to {MaxFloorTileMm:N0} mm, or 0 for a plain floor.", nameof(tileMm));
        }

        if (borderMm != 0 && borderMm is < MinFloorBorderMm or > MaxFloorBorderMm)
        {
            throw new ArgumentException($"Enter a border width from {MinFloorBorderMm} to {MaxFloorBorderMm:N0} mm, or 0 for none.", nameof(borderMm));
        }

        if (inlayMm != 0 && inlayMm is < MinFloorInlayMm or > MaxFloorInlayMm)
        {
            throw new ArgumentException($"Enter an inlay width from {MinFloorInlayMm} to {MaxFloorInlayMm:N0} mm, or 0 for none.", nameof(inlayMm));
        }

        if (accentColourId is null && (tileMm | borderMm | inlayMm) != 0)
        {
            throw new ArgumentException("Choose the second floor colour.", nameof(accentColourId));
        }

        (FloorTileMm, FloorBorderMm, FloorInlayMm, FloorAccentColourId) = (tileMm, borderMm, inlayMm, accentColourId);
    }

    /// <summary>Task E.10: a new plan picture (the file is already stored); its place and scale come with the design's Save.</summary>
    public void SetPlanPicture(string key, string contentType)
    {
        EnsureEditable();
        PlanPictureKey = TextRules.Required(key, Records.Attachment.StorageKeyMaxLength, nameof(key));
        PlanPictureType = TextRules.Required(contentType, 30, nameof(contentType));
    }

    /// <summary>Task E.10: the picture's scale, place, turn and switch (kept even before the file arrives: a new design uploads it after its first save).</summary>
    public void PlacePlanPicture(decimal mmPerPx, int xMm, int yMm, decimal angle, bool shown)
    {
        EnsureEditable();
        if (mmPerPx is < 0 or > MaxPlanPictureMmPerPx)
        {
            throw new ArgumentException("Set the plan picture's scale again.", nameof(mmPerPx));
        }

        if (Math.Abs((long)xMm) > MaxPlanPictureOffsetMm || Math.Abs((long)yMm) > MaxPlanPictureOffsetMm || angle is < -360 or > 360)
        {
            throw new ArgumentException("Line up the plan picture again.", nameof(xMm));
        }

        (PlanPictureMmPerPx, PlanPictureXMm, PlanPictureYMm, PlanPictureAngle, PlanPictureShown) = (Math.Round(mmPerPx, 6), xMm, yMm, Math.Round(angle, 4), shown);
    }

    /// <summary>Task E.10: the design no longer has a plan picture (the file stays: older revisions may still use it).</summary>
    public void RemovePlanPicture()
    {
        EnsureEditable();
        (PlanPictureKey, PlanPictureType, PlanPictureMmPerPx, PlanPictureXMm, PlanPictureYMm, PlanPictureAngle, PlanPictureShown) = (null, null, 0, 0, 0, 0, false);
    }

    /// <summary>A copy of the header as the next revision (a Draft); this one becomes Superseded. Walls are copied by the caller.</summary>
    public ShopDesign NewRevision(string revision)
    {
        if (!CanRevise)
        {
            throw new InvalidOperationException("This revision is superseded. Open the newest revision.");
        }

        // A lead that became a customer has both; a new record takes one, and the lead link stays as history.
        var next = new ShopDesign(CustomerId, CustomerId is null ? LeadId : null, isCounter: IsCounter, counterLook: CounterLook)
        {
            LeadId = LeadId,
            BranchId = BranchId,
            Number = Number,
            Revision = TextRules.Required(revision, RevisionMaxLength, nameof(revision)),
            ShowroomId = ShowroomId,
            FloorName = FloorName,
            AssignedToId = AssignedToId,
            Notes = Notes,
            ThemeId = ThemeId,
            FloorColourId = FloorColourId,
            CeilingColourId = CeilingColourId,
            WallColourId = WallColourId,
            WallThicknessMm = WallThicknessMm,
            FloorTileMm = FloorTileMm,
            FloorBorderMm = FloorBorderMm,
            FloorInlayMm = FloorInlayMm,
            FloorAccentColourId = FloorAccentColourId,
            PlanPictureKey = PlanPictureKey,
            PlanPictureType = PlanPictureType,
            PlanPictureMmPerPx = PlanPictureMmPerPx,
            PlanPictureXMm = PlanPictureXMm,
            PlanPictureYMm = PlanPictureYMm,
            PlanPictureAngle = PlanPictureAngle,
            PlanPictureShown = PlanPictureShown,
        };
        Status = ShopDesignStatus.Superseded;
        return next;
    }

    /// <summary>The newest revision was deleted: the one before it is the working revision again.</summary>
    public void Reopen()
    {
        if (Status != ShopDesignStatus.Superseded)
        {
            throw new ArgumentException("Only a superseded revision can be opened again.", nameof(Status));
        }

        Status = ShopDesignStatus.Draft;
    }

    private void EnsureEditable()
    {
        if (!IsEditable)
        {
            throw new ArgumentException(LockedMessage, nameof(Status));
        }
    }

    public string LockedMessage => Status switch
    {
        ShopDesignStatus.ShownToCustomer => "This revision was shown to the customer and can no longer change. Make a new revision.",
        ShopDesignStatus.Quoted => "This revision is quoted and can no longer change. Make a new revision.",
        _ => "This revision is superseded and can no longer change. Open the newest revision.",
    };
}

/// <summary>A wall of a shop design, in order around the room. Sizes are whole mm.</summary>
public class ShopWall : CompanyEntity
{
    public const int NameMaxLength = 60;
    public const int MaxLengthMm = 100_000;
    public const int MaxHeightMm = 20_000;
    public const int DefaultCorner = 90;
    public const int MaxOpenings = 30;

    public long ShopDesignId { get; private set; }

    public int SortOrder { get; private set; }

    public string Name { get; private set; } = string.Empty;

    public int LengthMm { get; private set; }

    public int HeightMm { get; private set; }

    /// <summary>The corner to the next wall in degrees, seen from inside the room: 90 normal, 270 sticks in, 135 slanted.</summary>
    public int CornerDegrees { get; private set; } = DefaultCorner;

    /// <summary>This wall's finish (palette colour); blank = the shop's wall finish (task D.4).</summary>
    public long? ColourId { get; private set; }

    /// <summary>Task D.18: a fluted or panelled stretch, full wall height, in the wall's finish.</summary>
    public WallPanelStyle PanelStyle { get; private set; }

    public int PanelFromLeftMm { get; private set; }

    public int PanelWidthMm { get; private set; }

    /// <summary>The width of one flute or one panel.</summary>
    public int PanelSizeMm { get; private set; }

    public const int MinPanelSizeMm = 20;
    public const int MaxPanelSizeMm = 3000;

    private ShopWall()
    {
    }

    public ShopWall(long shopDesignId)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(shopDesignId);
        ShopDesignId = shopDesignId;
    }

    public void Set(int sortOrder, string name, int lengthMm, int heightMm, int cornerDegrees)
    {
        if (lengthMm is < 1 or > MaxLengthMm)
        {
            throw new ArgumentException($"Enter a length from 1 to {MaxLengthMm:N0} mm.", nameof(lengthMm));
        }

        if (heightMm is < 1 or > MaxHeightMm)
        {
            throw new ArgumentException($"Enter a height from 1 to {MaxHeightMm:N0} mm.", nameof(heightMm));
        }

        if (cornerDegrees is < 1 or > 359)
        {
            throw new ArgumentException("Enter a corner angle from 1 to 359 degrees.", nameof(cornerDegrees));
        }

        SortOrder = sortOrder;
        Name = TextRules.Required(name, NameMaxLength, nameof(name));
        LengthMm = lengthMm;
        HeightMm = heightMm;
        CornerDegrees = cornerDegrees;
    }

    public void SetColour(long? colourId) => ColourId = colourId;

    /// <summary>Task D.18: the stretch must lie on the wall and hold at least one flute or panel. Call after <see cref="Set"/>.</summary>
    public void SetPanel(WallPanelStyle style, int fromLeftMm, int widthMm, int sizeMm)
    {
        if (style == WallPanelStyle.None)
        {
            (PanelStyle, PanelFromLeftMm, PanelWidthMm, PanelSizeMm) = (style, 0, 0, 0);
            return;
        }

        if (fromLeftMm < 0 || widthMm < 1 || fromLeftMm + widthMm > LengthMm)
        {
            throw new ArgumentException("The fluted or panelled stretch must fit on the wall.", nameof(widthMm));
        }

        if (sizeMm is < MinPanelSizeMm or > MaxPanelSizeMm || sizeMm > widthMm)
        {
            throw new ArgumentException($"Enter a flute or panel width from {MinPanelSizeMm} to {MaxPanelSizeMm:N0} mm, no wider than the stretch.", nameof(sizeMm));
        }

        (PanelStyle, PanelFromLeftMm, PanelWidthMm, PanelSizeMm) = (style, fromLeftMm, widthMm, sizeMm);
    }

    public ShopWall CopyTo(long shopDesignId)
    {
        var copy = new ShopWall(shopDesignId) { ColourId = ColourId, PanelStyle = PanelStyle, PanelFromLeftMm = PanelFromLeftMm, PanelWidthMm = PanelWidthMm, PanelSizeMm = PanelSizeMm };
        copy.Set(SortOrder, Name, LengthMm, HeightMm, CornerDegrees);
        return copy;
    }
}

/// <summary>A door, entrance, window, pillar or gap on a wall. Positions are mm from the wall's left end and from the floor.</summary>
public class ShopOpening : CompanyEntity
{
    public const int NameMaxLength = 60;

    public long ShopWallId { get; private set; }

    public OpeningType Type { get; private set; }

    public string? Name { get; private set; }

    public int FromLeftMm { get; private set; }

    public int WidthMm { get; private set; }

    public int FromFloorMm { get; private set; }

    /// <summary>Null = up to the top of the wall.</summary>
    public int? HeightMm { get; private set; }

    private ShopOpening()
    {
    }

    public ShopOpening(long shopWallId)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(shopWallId);
        ShopWallId = shopWallId;
    }

    /// <summary>Checks the opening against its wall (it must fit inside it).</summary>
    public void Set(OpeningType type, string? name, int fromLeftMm, int widthMm, int fromFloorMm, int? heightMm, int wallLengthMm, int wallHeightMm)
    {
        if (!Enum.IsDefined(type))
        {
            throw new ArgumentException("Choose the type of opening.", nameof(type));
        }

        if (fromLeftMm < 0 || widthMm < 1 || fromLeftMm + widthMm > wallLengthMm)
        {
            throw new ArgumentException($"The opening must fit inside the wall ({wallLengthMm:N0} mm long).", nameof(widthMm));
        }

        if (fromFloorMm < 0 || heightMm is < 1 || (heightMm is { } h ? fromFloorMm + h : fromFloorMm + 1) > wallHeightMm)
        {
            throw new ArgumentException($"The opening must fit below the top of the wall ({wallHeightMm:N0} mm high).", nameof(heightMm));
        }

        Type = type;
        Name = TextRules.Optional(name, NameMaxLength);
        FromLeftMm = fromLeftMm;
        WidthMm = widthMm;
        FromFloorMm = fromFloorMm;
        HeightMm = heightMm;
    }

    /// <summary>True when two openings (left, width, from floor, top in mm) cover some of the same wall, side by side and up and down.</summary>
    public static bool Overlap((int Left, int Width, int Floor, int Top) a, (int Left, int Width, int Floor, int Top) b) =>
        a.Left < b.Left + b.Width && b.Left < a.Left + a.Width && a.Floor < b.Top && b.Floor < a.Top;

    public ShopOpening CopyTo(long shopWallId, int wallLengthMm, int wallHeightMm)
    {
        var copy = new ShopOpening(shopWallId);
        copy.Set(Type, Name, FromLeftMm, WidthMm, FromFloorMm, HeightMm, wallLengthMm, wallHeightMm);
        return copy;
    }
}

/// <summary>
/// A showcase, niche, counter, island or other unit of a shop design (docs/06 §4, task D.3). It stands on a wall
/// (<see cref="ShopWallId"/> + <see cref="FromLeftMm"/>) or free on the floor (<see cref="XMm"/>, <see cref="YMm"/> from the
/// room's first corner, turned by <see cref="RotationDegrees"/>). Decided 26 Nov 2026 with the owner: overlaps and units past
/// the wall end are only warnings (the screen shows them), boards are allowed on any unit; backdrop and finishes per unit come with the theme (task D.4).
/// </summary>
public class ShopUnit : CompanyEntity
{
    public const int NameMaxLength = 60;
    public const int CodeMaxLength = 10;
    public const int MaxPerWall = 100;
    public const int MaxFree = 200;
    public const int MaxBoards = 20;
    public const int MaxPillarMm = 10_000;

    /// <summary>Task D.14: drawers in one row across the base, on a base at least this tall.</summary>
    public const int MaxDrawers = 6;

    public const int MinDrawerBaseMm = 150;

    /// <summary>Task E.6: Dikko rails 20–300 mm apart (new Dikko boards start at 50); niche panels up to 6 × 6 openings, framed 60 mm.</summary>
    public const int MinRailGapMm = 20;

    public const int MaxRailGapMm = 300;

    public const int DefaultRailGapMm = 50;

    public const int MaxNiches = 6;

    /// <summary>Task K.5: the highest number a level can have: a shelf (up to <see cref="UnitType.MaxShelves"/>) or a niche case's box.</summary>
    public const int MaxLevel = (MaxNiches * MaxNiches) - 1;

    public const int NicheFrameMm = 60;

    /// <summary>Task E.6: at most this many rails are drawn (a 10 m tall unit at 20 mm).</summary>
    public const int MaxRails = 500;

    /// <summary>Task D.15: a stepped deck has 2 to 4 steps; a tilted or stepped deck rises 20 to 600 mm to the back.</summary>
    public const int MinDeckSteps = 2;

    public const int MaxDeckSteps = 4;

    public const int DefaultDeckSteps = 3;

    public const int MinDeckRiseMm = 20;

    public const int MaxDeckRiseMm = 600;

    public const int DefaultDeckRiseMm = 60;

    /// <summary>Task D.17: an L counter's arms are 150 mm to 10 m deep, starting at 600 mm.</summary>
    public const int MinArmMm = 150;

    public const int MaxArmMm = 10_000;

    public const int DefaultArmMm = 600;

    public const string ArmTooDeep = "An arm must be narrower than the other arm's length.";

    public long ShopDesignId { get; private set; }

    /// <summary>Null = free-standing.</summary>
    public long? ShopWallId { get; private set; }

    public long UnitTypeId { get; private set; }

    public int SortOrder { get; private set; }

    public string Name { get; private set; } = string.Empty;

    /// <summary>Optional, for example W1, N4, C12 (the screen suggests the next one).</summary>
    public string? Code { get; private set; }

    public int WidthMm { get; private set; }

    public int HeightMm { get; private set; }

    public int DepthMm { get; private set; }

    public int BaseHeightMm { get; private set; }

    /// <summary>0 = no glass.</summary>
    public int GlassHeightMm { get; private set; }

    /// <summary>Measured from the base, lowest first, as "400,800" (blank = no shelves).</summary>
    public string ShelfHeights { get; private set; } = string.Empty;

    /// <summary>Width of the pillar or gap after this unit (wall units).</summary>
    public int PillarAfterMm { get; private set; }

    /// <summary>Wall units: mm from the wall's left end (its start).</summary>
    public int FromLeftMm { get; private set; }

    /// <summary>Free-standing: centre of the unit, mm from the room's first corner (x along the first wall, y into the room).</summary>
    public int XMm { get; private set; }

    public int YMm { get; private set; }

    /// <summary>Free-standing: 0–359, clockwise on the plan.</summary>
    public int RotationDegrees { get; private set; }

    /// <summary>Display boards on the unit (0 = none), each <see cref="BoardLengthMm"/> × <see cref="BoardWidthMm"/>.</summary>
    public int BoardCount { get; private set; }

    public int? BoardLengthMm { get; private set; }

    public int? BoardWidthMm { get; private set; }

    /// <summary>Backdrop picture and finishes (task D.4); each blank = the theme's.</summary>
    public long? BackdropId { get; private set; }

    public long? CabinetColourId { get; private set; }

    public long? ShelfColourId { get; private set; }

    public long? PillarColourId { get; private set; }

    public long? GlassColourId { get; private set; }

    public long? BoardColourId { get; private set; }

    /// <summary>Task D.10: arched tops for wall units only (counters stay flat; the service checks the unit type).</summary>
    public UnitTopShape TopShape { get; private set; }

    /// <summary>
    /// Task D.11: a wall unit hung on the wall this many mm above the floor (nothing drawn under it); null = it stands on the floor.
    /// Task K.2: a niche designed on its own (free, no wall yet) keeps it too.
    /// </summary>
    public int? FromFloorMm { get; private set; }

    /// <summary>Task D.14: a mirror instead of the backdrop on the back panel (a shiny look, not a true reflection).</summary>
    public bool MirrorBack { get; private set; }

    /// <summary>Task D.14: a warm-white strip under each shelf and along the top of the opening.</summary>
    public bool LitShelves { get; private set; }

    /// <summary>Task D.21: one spotlight in the middle of the top of the opening, shining down on the back panel (wall units only).</summary>
    public bool TopSpotlight { get; private set; }

    /// <summary>Task D.14: drawers in one row across the base (0 = none).</summary>
    public int DrawerCount { get; private set; }

    /// <summary>Task E.6: a Dikko board's thin rails across the back panel, this many mm apart (0 = none; wall units only).</summary>
    public int RailGapMm { get; private set; }

    /// <summary>Task E.6: a niche panel's openings across and down, each with its own glass (1 × 1 = one plain opening; flat wall units only).</summary>
    public int NichesAcross { get; private set; } = 1;

    public int NichesDown { get; private set; } = 1;

    /// <summary>
    /// Task K.5: a niche case designed box by box: the joined boxes as "row,column,rows,columns;…" (blank = none joined). Its levels are
    /// then its boxes, numbered row × <see cref="NichesAcross"/> + column. Null = its levels are its rows, as before.
    /// Not null, also on a niche with one opening = made as a counter: its props follow its shape (<c>DesignLayout.IsNiche</c>).
    /// </summary>
    public string? NicheMerges { get; private set; }

    public const int NicheMergesMaxLength = 200; // at most 18 joined boxes of 8 characters

    /// <summary>Task D.15: flat, tilted or stepped deck; a stepped one has <see cref="DeckSteps"/> steps; the back is <see cref="DeckRiseMm"/> higher.</summary>
    public DeckStyle DeckStyle { get; private set; }

    public int DeckSteps { get; private set; } = DefaultDeckSteps;

    public int DeckRiseMm { get; private set; } = DefaultDeckRiseMm;

    /// <summary>Task D.17: an L counter's arm 1 depth (along the front), arm 2 depth (on the corner side) and corner side; kept on other shapes too.</summary>
    public int Arm1DepthMm { get; private set; } = DefaultArmMm;

    public int Arm2DepthMm { get; private set; } = DefaultArmMm;

    public CornerSide CornerSide { get; private set; }

    public UnitFinishes Finishes => new(BackdropId, CabinetColourId, ShelfColourId, PillarColourId, GlassColourId, BoardColourId);

    private ShopUnit()
    {
    }

    public ShopUnit(long shopDesignId)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(shopDesignId);
        ShopDesignId = shopDesignId;
    }

    public IReadOnlyList<int> Shelves => UnitType.ParseShelves(ShelfHeights);

    public bool IsFree => ShopWallId is null;

    public void Set(int sortOrder, long unitTypeId, string name, string? code, int widthMm, int heightMm, int depthMm, int baseHeightMm,
        int glassHeightMm, IReadOnlyList<int> shelfHeights, int pillarAfterMm, int boardCount, int? boardLengthMm, int? boardWidthMm)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(unitTypeId);
        DesignRules.UnitSizes(widthMm, heightMm, depthMm, baseHeightMm, glassHeightMm, shelfHeights, UnitType.MaxShelves);
        if (pillarAfterMm is < 0 or > MaxPillarMm)
        {
            throw new ArgumentException($"Enter a pillar from 0 to {MaxPillarMm:N0} mm.", nameof(pillarAfterMm));
        }

        if (boardCount is < 0 or > MaxBoards)
        {
            throw new ArgumentException($"Enter 0 to {MaxBoards} boards.", nameof(boardCount));
        }

        if (boardCount > 0 && (boardLengthMm is not (>= 1 and <= DesignRules.MaxMm) || boardWidthMm is not (>= 1 and <= DesignRules.MaxMm)))
        {
            throw new ArgumentException("Enter the board size in mm.", nameof(boardLengthMm));
        }

        SortOrder = sortOrder;
        UnitTypeId = unitTypeId;
        Name = TextRules.Required(name, NameMaxLength, nameof(name));
        Code = TextRules.Optional(code, CodeMaxLength);
        WidthMm = widthMm;
        HeightMm = heightMm;
        DepthMm = depthMm;
        BaseHeightMm = baseHeightMm;
        GlassHeightMm = glassHeightMm;
        ShelfHeights = string.Join(',', shelfHeights.Select(h => h.ToString(CultureInfo.InvariantCulture)));
        PillarAfterMm = pillarAfterMm;
        BoardCount = boardCount;
        BoardLengthMm = boardCount > 0 ? boardLengthMm : null;
        BoardWidthMm = boardCount > 0 ? boardWidthMm : null;
    }

    /// <summary>On a wall. A unit may run past the wall end (the screen warns); it may not start before the wall.</summary>
    public void PlaceOnWall(long shopWallId, int fromLeftMm)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(shopWallId);
        if (fromLeftMm is < 0 or > DesignRules.MaxMm)
        {
            throw new ArgumentException("Enter the mm from the wall's left end.", nameof(fromLeftMm));
        }

        (ShopWallId, FromLeftMm, XMm, YMm, RotationDegrees) = (shopWallId, fromLeftMm, 0, 0, 0);
    }

    /// <summary>Free on the floor; the angle is kept between 0 and 359.</summary>
    public void PlaceFree(int xMm, int yMm, int rotationDegrees)
    {
        if (Math.Abs(xMm) > DesignRules.MaxMm || Math.Abs(yMm) > DesignRules.MaxMm)
        {
            throw new ArgumentException($"Keep the position within {DesignRules.MaxMm:N0} mm of the first corner.", nameof(xMm));
        }

        (ShopWallId, FromLeftMm, XMm, YMm, RotationDegrees, FromFloorMm) = (null, 0, xMm, yMm, ((rotationDegrees % 360) + 360) % 360, null);
    }

    /// <summary>The service checks each pick against the palette and the backdrop library.</summary>
    public void SetFinishes(UnitFinishes finishes) =>
        (BackdropId, CabinetColourId, ShelfColourId, PillarColourId, GlassColourId, BoardColourId) =
            (finishes.BackdropId, finishes.CabinetColourId, finishes.ShelfColourId, finishes.PillarColourId, finishes.GlassColourId, finishes.BoardColourId);

    public void SetTopShape(UnitTopShape shape) =>
        TopShape = Enum.IsDefined(shape) ? shape : throw new ArgumentException("Choose the shape.", nameof(shape));

    /// <summary>Task D.14; call after <see cref="Set"/> (drawers need the base height).</summary>
    public void SetFittings(bool mirrorBack, bool litShelves, int drawerCount, bool topSpotlight = false) =>
        (MirrorBack, LitShelves, DrawerCount, TopSpotlight) = (mirrorBack, litShelves, DesignRules.Drawers(drawerCount, BaseHeightMm, nameof(drawerCount)), topSpotlight);

    /// <summary>Task E.6 (the service drops them on units that cannot have them).</summary>
    public void SetRailsAndNiches(int railGapMm, int nichesAcross, int nichesDown)
    {
        DesignRules.RailsAndNiches(railGapMm, nichesAcross, nichesDown);
        (RailGapMm, NichesAcross, NichesDown) = (railGapMm, nichesAcross, nichesDown);
    }

    public IReadOnlyList<NicheMerge>? MergeList => NicheMerges is null
        ? null
        : [.. NicheMerges.Split(';', StringSplitOptions.RemoveEmptyEntries).Select(m => Array.ConvertAll(m.Split(','), n => int.Parse(n, CultureInfo.InvariantCulture)))
            .Select(n => new NicheMerge(n[0], n[1], n[2], n[3]))];

    /// <summary>Task K.5; call after <see cref="SetRailsAndNiches"/>. Null = levels are rows; a list (also an empty one) = box by box.</summary>
    public void SetNicheMerges(IReadOnlyList<NicheMerge>? merges)
    {
        for (var i = 0; i < merges?.Count; i++)
        {
            if (NicheMerge.Problem(merges, i, NichesAcross, NichesDown) is { } why)
            {
                throw new ArgumentException(why, nameof(merges));
            }
        }

        NicheMerges = merges is null
            ? null
            : string.Join(';', merges.OrderBy(m => m.Row).ThenBy(m => m.Column).Select(m => string.Create(CultureInfo.InvariantCulture, $"{m.Row},{m.Column},{m.Rows},{m.Columns}")));
    }

    /// <summary>Hang a wall unit (task D.11); null = it stands on the floor. The service leaves it out for glass counters.</summary>
    public void SetFromFloor(int? fromFloorMm) => FromFloorMm = DesignRules.FromFloor(fromFloorMm, nameof(fromFloorMm));

    /// <summary>Task D.15; call after <see cref="Set"/> (needs the height, base and boards). A stepped deck has no room for boards.</summary>
    public void SetDeck(DeckStyle deckStyle, int steps, int riseMm)
    {
        DesignRules.Deck(deckStyle, steps, riseMm, HeightMm, BaseHeightMm);
        if (deckStyle == DeckStyle.Stepped && BoardCount > 0)
        {
            throw new ArgumentException("A stepped deck has no room for boards: set the boards to 0.", nameof(deckStyle));
        }

        (DeckStyle, DeckSteps, DeckRiseMm) = (deckStyle, steps, riseMm);
    }

    /// <summary>Task D.17; call after <see cref="Set"/> and <see cref="SetTopShape"/> (an L's arms must be narrower than the other arm's length).</summary>
    public void SetArms(int arm1DepthMm, int arm2DepthMm, CornerSide side)
    {
        DesignRules.Arms(TopShape, arm1DepthMm, arm2DepthMm, side, WidthMm, DepthMm);
        (Arm1DepthMm, Arm2DepthMm, CornerSide) = (arm1DepthMm, arm2DepthMm, side);
    }

    public ShopUnit CopyTo(long shopDesignId, long? shopWallId)
    {
        var copy = new ShopUnit(shopDesignId);
        copy.Set(SortOrder, UnitTypeId, Name, Code, WidthMm, HeightMm, DepthMm, BaseHeightMm, GlassHeightMm, Shelves, PillarAfterMm, BoardCount, BoardLengthMm, BoardWidthMm);
        copy.SetFinishes(Finishes);
        copy.SetTopShape(TopShape);
        copy.SetFittings(MirrorBack, LitShelves, DrawerCount, TopSpotlight);
        copy.SetDeck(DeckStyle, DeckSteps, DeckRiseMm);
        copy.SetArms(Arm1DepthMm, Arm2DepthMm, CornerSide);
        copy.SetRailsAndNiches(RailGapMm, NichesAcross, NichesDown);
        copy.SetNicheMerges(MergeList);
        if (shopWallId is { } wallId)
        {
            copy.PlaceOnWall(wallId, FromLeftMm);
        }
        else
        {
            copy.PlaceFree(XMm, YMm, RotationDegrees);
        }

        copy.SetFromFloor(FromFloorMm);
        return copy;
    }

    /// <summary>Task K.6: a counter's copy in a shop: its place in the list, the counter's name and a code of its own.</summary>
    public void SetLabel(int sortOrder, string name, string code) =>
        (SortOrder, Name, Code) = (sortOrder, TextRules.Required(name, NameMaxLength, nameof(name)), TextRules.Optional(code, CodeMaxLength));
}

/// <summary>
/// Props of one kind on one level of a unit (docs/06 §4 Placement, task D.5). Decided 27 Nov 2026 with the owner: a level is
/// the deck (<see cref="Shelf"/> 0), a shelf (1, 2…) or a board (<see cref="Board"/> 1, 2…); one prop kind per level, except
/// single pieces swapped to another prop (their own placement on the same level). Auto = an even arrangement worked out by the
/// screen; Manual = each piece's centre stored in mm in the unit's own frame (x across the width from the unit's centre, z to
/// the front). Props that do not fit, and levels that no longer exist on the unit, are only warnings (the screen shows them).
/// </summary>
public class ShopPlacement : CompanyEntity
{
    public const int MaxQuantity = 500;
    public const int MaxPerUnit = 120; // a niche case has up to 36 boxes (task K.5)
    public const int MaxSpacingMm = 5000;

    public long ShopUnitId { get; private set; }

    public long PropId { get; private set; }

    public int SortOrder { get; private set; }

    /// <summary>0 = the deck (top of the base), 1… = shelf number from the bottom; in a niche case its box (task K.5). 0 when on a board.</summary>
    public int Shelf { get; private set; }

    /// <summary>0 = not on a board, 1… = board number.</summary>
    public int Board { get; private set; }

    public int Quantity { get; private set; }

    /// <summary>Manual: one <see cref="PiecePlace"/> per piece as text; null = Auto.</summary>
    public string? Positions { get; private set; }

    /// <summary>Prop colours (palette); blank = the theme's Prop body / Prop metal.</summary>
    public long? BodyColourId { get; private set; }

    public long? MetalColourId { get; private set; }

    /// <summary>Task E.8c: 0 = not on a base; n = on the top of the unit's base (or sub-base) number n (then on the deck: shelf and board 0).</summary>
    public int OnBase { get; private set; }

    /// <summary>Task E.7: mm from the level's left edge to the first prop; null = automatic.</summary>
    public int? MarginLeftMm { get; private set; }

    /// <summary>Task E.7: mm from the last prop to the level's right edge; null = automatic.</summary>
    public int? MarginRightMm { get; private set; }

    /// <summary>Task E.7: mm between props side by side; null = spread evenly.</summary>
    public int? GapMm { get; private set; }

    private ShopPlacement()
    {
    }

    public ShopPlacement(long shopUnitId)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(shopUnitId);
        ShopUnitId = shopUnitId;
    }

    public void Set(int sortOrder, long propId, int shelf, int board, int quantity, IReadOnlyList<PiecePlace>? positions, long? bodyColourId, long? metalColourId)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(propId);
        if (shelf is < 0 or > ShopUnit.MaxLevel || board is < 0 or > ShopUnit.MaxBoards || (board > 0 && shelf > 0))
        {
            throw new ArgumentException("Choose the deck, a shelf or a board.", nameof(shelf));
        }

        if (quantity is < 1 or > MaxQuantity)
        {
            throw new ArgumentException($"Enter 1 to {MaxQuantity} props.", nameof(quantity));
        }

        Positions = PiecePlace.Write(positions, quantity);
        (SortOrder, PropId, Shelf, Board, Quantity, BodyColourId, MetalColourId) = (sortOrder, propId, shelf, board, quantity, bodyColourId, metalColourId);
    }

    /// <summary>Task E.7: the spacing across the level (Auto layout only); each null = automatic.</summary>
    public void SetSpacing(int? marginLeftMm, int? marginRightMm, int? gapMm)
    {
        if (new[] { marginLeftMm, marginRightMm, gapMm }.Any(v => v is < 0 or > MaxSpacingMm))
        {
            throw new ArgumentException($"Enter 0 to {MaxSpacingMm:N0} mm, or leave it blank.", nameof(gapMm));
        }

        (MarginLeftMm, MarginRightMm, GapMm) = (marginLeftMm, marginRightMm, gapMm);
    }

    /// <summary>Task E.8c: the props stand on the top of base number <paramref name="onBase"/> (0 = not on a base).</summary>
    public void SetOnBase(int onBase)
    {
        if (onBase is < 0 or > ShopBase.MaxPerUnit || (onBase > 0 && (Shelf > 0 || Board > 0)))
        {
            throw new ArgumentException("Choose the deck, a shelf, a board or a base.", nameof(onBase));
        }

        OnBase = onBase;
    }

    public IReadOnlyList<PiecePlace>? PositionList => PiecePlace.Read(Positions);

    public ShopPlacement CopyTo(long shopUnitId)
    {
        var copy = new ShopPlacement(shopUnitId);
        copy.Set(SortOrder, PropId, Shelf, Board, Quantity, PositionList, BodyColourId, MetalColourId);
        copy.SetSpacing(MarginLeftMm, MarginRightMm, GapMm);
        copy.SetOnBase(OnBase);
        return copy;
    }
}

/// <summary>Task E.8a: a base's outline seen from above. Stored as a number; travels as its name.</summary>
public enum BaseShape
{
    Rectangle = 0,
    Rounded = 1,
    Round = 2,
    Oval = 3,
    Hexagon = 4,
}

/// <summary>Task E.8a: where a base carries its printed design (a backdrop picture). Stored as a number; travels as its name.</summary>
public enum BasePrint
{
    None = 0,
    Top = 1,
    Sides = 2,
    TopAndSides = 3,
}

/// <summary>
/// Task E.8a (owner, 17 Dec 2026, shop-visit points 4 and 13): a base on a unit's flat deck, or a sub-base on one of those
/// bases (<see cref="OnBase"/>, one level only). One shape, <see cref="Tiers"/> steps (1 = a plain block; each tier
/// <see cref="StepMm"/> smaller all round than the one below, all tiers equally tall), a palette colour (blank = the
/// theme's board colour) and an optional printed design. Bases are spread evenly across the deck and sub-bases across
/// the top of their base, unless moved by hand (task E.8c, <see cref="FromLeftMm"/>).
/// </summary>
public class ShopBase : CompanyEntity
{
    public const int MaxPerUnit = 40;
    public const int MinSizeMm = 20;
    public const int MaxSizeMm = 3000;
    public const int MinHeightMm = 10;
    public const int MaxHeightMm = 1000;
    public const int MaxTiers = 5;
    public const int MinStepMm = 10;
    public const int MaxStepMm = 500;
    public const int DefaultStepMm = 40;

    public const string TopTooSmall = "The top tier would be too small: use fewer tiers or a smaller step.";

    /// <summary>
    /// Why a unit's deck cannot hold bases (null = it can): they need it flat (its shelves always are, task F.36). Since the 21 Dec 2026 shop visits bases, trays,
    /// props and boards share a level (the screen checks that nothing overlaps).
    /// </summary>
    public static string? NotAllowedOn(DeckStyle deck) => deck != DeckStyle.Flat ? "Bases need a flat deck." : null;

    public long ShopUnitId { get; private set; }

    public int SortOrder { get; private set; }

    /// <summary>0 = stands on the deck or a shelf (<see cref="Shelf"/>); n = stands on the unit's base number n (never itself a sub-base).</summary>
    public int OnBase { get; private set; }

    public BaseShape Shape { get; private set; }

    public int WidthMm { get; private set; }

    /// <summary>A round base is as deep as it is wide.</summary>
    public int DepthMm { get; private set; }

    public int HeightMm { get; private set; }

    public int Tiers { get; private set; } = 1;

    public int StepMm { get; private set; } = DefaultStepMm;

    public long? ColourId { get; private set; }

    /// <summary>The printed design's picture (backdrop library); null when <see cref="PrintOn"/> is None.</summary>
    public long? PrintBackdropId { get; private set; }

    public BasePrint PrintOn { get; private set; }

    /// <summary>The Design library base type it was picked from (blank on bases made before task E.8b): names the quotation line.</summary>
    public long? BaseTypeId { get; private set; }

    /// <summary>The selling price of one base, ₹ (starts from the base type's price; the quotation line's rate).</summary>
    public decimal Rate { get; private set; }

    /// <summary>
    /// Task E.8c: moved by hand: mm from the left end of what it stands on (the deck, or its base's top tier) to its own left
    /// edge; null = spread evenly. A sub-base moves with its base.
    /// </summary>
    public int? FromLeftMm { get; private set; }

    /// <summary>Task F.36: 0 = the deck, 1… = shelf number from the bottom, like trays. A sub-base has 0: it goes where its base goes.</summary>
    public int Shelf { get; private set; }

    /// <summary>Task K.3: mm from the front edge of what it stands on to its own front edge; null = in the middle.</summary>
    public int? FromFrontMm { get; private set; }

    /// <summary>Task K.3: 0–359, clockwise from above, about its own centre.</summary>
    public int TurnDegrees { get; private set; }

    /// <summary>Task K.3: standing on a step this many mm high (drawn, not priced).</summary>
    public int RaiseMm { get; private set; }

    private ShopBase()
    {
    }

    public ShopBase(long shopUnitId)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(shopUnitId);
        ShopUnitId = shopUnitId;
    }

    public void Set(int sortOrder, int onBase, BaseShape shape, int widthMm, int depthMm, int heightMm, int tiers, int stepMm, long? colourId, long? printBackdropId, BasePrint printOn)
    {
        if (!Enum.IsDefined(shape))
        {
            throw new ArgumentException("Choose the shape.", nameof(shape));
        }

        if (!Enum.IsDefined(printOn))
        {
            throw new ArgumentException("Choose where the design is printed.", nameof(printOn));
        }

        if (onBase < 0 || onBase >= sortOrder)
        {
            throw new ArgumentException("A sub-base stands on a base listed before it.", nameof(onBase));
        }

        depthMm = shape == BaseShape.Round ? widthMm : depthMm;
        DesignRules.Base(widthMm, depthMm, heightMm, tiers, stepMm);
        if (printOn != BasePrint.None && printBackdropId is null)
        {
            throw new ArgumentException("Choose the printed design.", nameof(printBackdropId));
        }

        (SortOrder, OnBase, Shape, WidthMm, DepthMm, HeightMm, Tiers, StepMm, ColourId) = (sortOrder, onBase, shape, widthMm, depthMm, heightMm, tiers, stepMm, colourId);
        (PrintBackdropId, PrintOn) = printOn == BasePrint.None ? (null, BasePrint.None) : (printBackdropId, printOn);
    }

    public void SetPrice(long? baseTypeId, decimal rate)
    {
        BaseType.CheckRate(rate);
        (BaseTypeId, Rate) = (baseTypeId, rate);
    }

    /// <summary>Task F.36: the deck or a shelf; task E.8c: moved by hand (<see cref="FromLeftMm"/>), null = spread evenly.</summary>
    public void SetPosition(int shelf, int? fromLeftMm)
    {
        if (shelf is < 0 or > ShopUnit.MaxLevel || (shelf > 0 && OnBase > 0))
        {
            throw new ArgumentException("Choose the deck, a shelf or a base.", nameof(shelf));
        }

        if (fromLeftMm is < 0 or > DesignRules.MaxMm)
        {
            throw new ArgumentException("Enter the mm from the left end.", nameof(fromLeftMm));
        }

        (Shelf, FromLeftMm) = (shelf, fromLeftMm);
    }

    /// <summary>Task K.3: arranged by hand.</summary>
    public void SetArrangement(int? fromFrontMm, int turnDegrees, int raiseMm)
    {
        if (fromFrontMm is < 0 or > DesignRules.MaxMm || turnDegrees is < 0 or > 359 || raiseMm is < 0 or > PiecePlace.MaxRaiseMm)
        {
            throw new ArgumentException("Place the base again.", nameof(fromFrontMm));
        }

        (FromFrontMm, TurnDegrees, RaiseMm) = (fromFrontMm, turnDegrees, raiseMm);
    }

    public ShopBase CopyTo(long shopUnitId)
    {
        var copy = new ShopBase(shopUnitId);
        copy.Set(SortOrder, OnBase, Shape, WidthMm, DepthMm, HeightMm, Tiers, StepMm, ColourId, PrintBackdropId, PrintOn);
        copy.SetPrice(BaseTypeId, Rate);
        copy.SetPosition(Shelf, FromLeftMm);
        copy.SetArrangement(FromFrontMm, TurnDegrees, RaiseMm);
        return copy;
    }
}

/// <summary>Task E.9: what a tray's pads hold. Stored as a number; travels as its name.</summary>
public enum PadType
{
    RingSlot = 0,
    EarringPad = 1,
    PendantPad = 2,
}

/// <summary>
/// Task E.9 (owner, 18 Dec 2026, shop-visit points 7 and 12): a group of identical trays (ring box, earring tray…) on a unit's
/// deck or one shelf, laid out evenly like Auto props (a grid, front row first). Each tray has rows × columns of pads, a tray
/// and a pad colour (blank = the theme's board / prop body colour). Since 21 Dec 2026 trays have no lid and may lie flat on
/// the top of a base or sub-base (<see cref="OnBase"/>).
/// </summary>
public class ShopTray : CompanyEntity
{
    public const int MaxPerUnit = 40;
    public const int MaxCount = 50;
    public const int MinSizeMm = 50;
    public const int MaxSizeMm = 1500;
    public const int MinHeightMm = 10;
    public const int MaxHeightMm = 200;
    public const int MaxPads = 12;

    /// <summary>Why a unit's deck cannot hold trays (null = it can): like bases, they need a flat deck.</summary>
    public static string? NotOnDeck(DeckStyle deck) => deck != DeckStyle.Flat ? "Trays need a flat deck." : null;

    public const string FlatOnBase = "Trays on a base lie flat: choose Flat.";
    public const string NeedsBackPanel = "Standing trays lean on a back panel: choose Flat on a counter.";

    public long ShopUnitId { get; private set; }

    public int SortOrder { get; private set; }

    /// <summary>0 = the deck, 1… = shelf number from the bottom.</summary>
    public int Shelf { get; private set; }

    public int Count { get; private set; } = 1;

    public PadType PadType { get; private set; }

    public int WidthMm { get; private set; }

    public int DepthMm { get; private set; }

    public int HeightMm { get; private set; }

    public int Rows { get; private set; } = 1;

    public int Columns { get; private set; } = 1;

    /// <summary>21 Dec 2026: on the top of the unit's base or sub-base number n (shelf 0); 0 = the deck or a shelf.</summary>
    public int OnBase { get; private set; }

    /// <summary>Palette (Board colours); blank = the theme's board colour.</summary>
    public long? ColourId { get; private set; }

    /// <summary>Palette (Prop colours); blank = the theme's prop body colour.</summary>
    public long? PadColourId { get; private set; }

    /// <summary>The Design library tray type it was picked from: names the quotation line.</summary>
    public long? TrayTypeId { get; private set; }

    /// <summary>The selling price of one tray with its pads, ₹ (starts from the tray type's price).</summary>
    public decimal Rate { get; private set; }

    /// <summary>21 Dec 2026: stood on its front edge against the back panel, leaning back 15° (false = lying flat).</summary>
    public bool Standing { get; private set; }

    /// <summary>21 Dec 2026: mm from the level's left end to the group's left edge (packed side by side); null = spread across the level.</summary>
    public int? FromLeftMm { get; private set; }

    /// <summary>Task F.14: mm from the level's front edge to the group's front edge (rows packed going back); null = the middle, as before. Flat trays only.</summary>
    public int? FromFrontMm { get; private set; }

    /// <summary>Task K.3: arranged by hand: one <see cref="PiecePlace"/> per tray as text; null = laid out as a group. Flat trays only.</summary>
    public string? Positions { get; private set; }

    public IReadOnlyList<PiecePlace>? PositionList => PiecePlace.Read(Positions);

    public const string StandingAgainstBack = "Standing trays stand against the back: leave the positions blank.";

    private ShopTray()
    {
    }

    public ShopTray(long shopUnitId)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(shopUnitId);
        ShopUnitId = shopUnitId;
    }

    public void Set(int sortOrder, int shelf, int count, PadType padType, int widthMm, int depthMm, int heightMm, int rows, int columns, int onBase, long? colourId, long? padColourId)
    {
        if (shelf is < 0 or > ShopUnit.MaxLevel)
        {
            throw new ArgumentException("Choose the deck or a shelf.", nameof(shelf));
        }

        if (count is < 1 or > MaxCount)
        {
            throw new ArgumentException($"Enter 1 to {MaxCount} trays.", nameof(count));
        }

        if (onBase is < 0 or > ShopBase.MaxPerUnit || (onBase > 0 && shelf > 0))
        {
            throw new ArgumentException("Choose the deck, a shelf or a base.", nameof(onBase));
        }

        DesignRules.Tray(padType, widthMm, depthMm, heightMm, rows, columns);
        (SortOrder, Shelf, Count, PadType, WidthMm, DepthMm, HeightMm, Rows, Columns, OnBase, ColourId, PadColourId) =
            (sortOrder, shelf, count, padType, widthMm, depthMm, heightMm, rows, columns, onBase, colourId, padColourId);
    }

    public void SetPrice(long? trayTypeId, decimal rate)
    {
        BaseType.CheckRate(rate);
        (TrayTypeId, Rate) = (trayTypeId, rate);
    }

    public void SetPlace(bool standing, int? fromLeftMm, int? fromFrontMm = null)
    {
        if (standing && OnBase > 0)
        {
            throw new ArgumentException(FlatOnBase, nameof(standing));
        }

        if (fromLeftMm is < 0 or > DesignRules.MaxMm)
        {
            throw new ArgumentException("Enter the mm from the left end.", nameof(fromLeftMm));
        }

        if (fromFrontMm is < 0 or > DesignRules.MaxMm || (standing && fromFrontMm is not null))
        {
            throw new ArgumentException(standing ? "Standing trays stand against the back: leave From front blank." : "Enter the mm from the front edge.", nameof(fromFrontMm));
        }

        (Standing, FromLeftMm, FromFrontMm) = (standing, fromLeftMm, fromFrontMm);
    }

    /// <summary>Task K.3; call after <see cref="Set"/> and <see cref="SetPlace"/>.</summary>
    public void SetPositions(IReadOnlyList<PiecePlace>? positions) =>
        Positions = Standing && positions is not null ? throw new ArgumentException(StandingAgainstBack, nameof(positions)) : PiecePlace.Write(positions, Count);

    public ShopTray CopyTo(long shopUnitId)
    {
        var copy = new ShopTray(shopUnitId);
        copy.Set(SortOrder, Shelf, Count, PadType, WidthMm, DepthMm, HeightMm, Rows, Columns, OnBase, ColourId, PadColourId);
        copy.SetPrice(TrayTypeId, Rate);
        copy.SetPlace(Standing, FromLeftMm, FromFrontMm);
        copy.SetPositions(PositionList);
        return copy;
    }
}

/// <summary>Task K.2: the panel standing against the back of one level (the website planner's backdrops). Stored as a number; travels as its name.</summary>
public enum BackPanel
{
    None = 0,
    Arch = 1,
    ThreeArches = 2,
    Fluted = 3,
}

/// <summary>
/// Task K.2 (Mostrar's visit, 31 Dec 2026): one level's own look on a unit: the deck (<see cref="Shelf"/> 0) or a shelf
/// (1…, from the bottom). At most one per level; each blank = as the whole unit, and a look with nothing of its own is not kept.
/// </summary>
public class ShopShelfLook : CompanyEntity
{
    public const int MinDepthMm = 50;

    public long ShopUnitId { get; private set; }

    public int Shelf { get; private set; }

    public BackPanel BackPanel { get; private set; }

    /// <summary>Palette (Backdrop colours): the back behind this level and its standing panel; null = the unit's.</summary>
    public long? BackColourId { get; private set; }

    /// <summary>A picture behind this level instead of the unit's backdrop (wall-type units only; the service checks); null = the unit's.</summary>
    public long? BackdropId { get; private set; }

    /// <summary>The light strip above this level; null = as <see cref="ShopUnit.LitShelves"/>.</summary>
    public bool? Lit { get; private set; }

    /// <summary>How deep this shelf is, from its back edge (shelves only); null = the full depth.</summary>
    public int? DepthMm { get; private set; }

    private ShopShelfLook()
    {
    }

    public ShopShelfLook(long shopUnitId)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(shopUnitId);
        ShopUnitId = shopUnitId;
    }

    public void Set(int shelf, BackPanel backPanel, long? backColourId, long? backdropId, bool? lit, int? depthMm)
    {
        if (shelf is < 0 or > ShopUnit.MaxLevel)
        {
            throw new ArgumentException("Choose the deck or a shelf.", nameof(shelf));
        }

        if (!Enum.IsDefined(backPanel))
        {
            throw new ArgumentException("Choose the standing backdrop.", nameof(backPanel));
        }

        if (depthMm is < MinDepthMm or > DesignRules.MaxMm || (depthMm is not null && shelf == 0))
        {
            throw new ArgumentException(shelf == 0 ? "Only a shelf has a depth of its own." : $"Enter a shelf depth from {MinDepthMm} mm.", nameof(depthMm));
        }

        (Shelf, BackPanel, BackColourId, BackdropId, Lit, DepthMm) = (shelf, backPanel, backColourId, backdropId, lit, depthMm);
    }

    public ShopShelfLook CopyTo(long shopUnitId)
    {
        var copy = new ShopShelfLook(shopUnitId);
        copy.Set(Shelf, BackPanel, BackColourId, BackdropId, Lit, DepthMm);
        return copy;
    }
}

/// <summary>A unit's backdrop and finishes (task D.4); each blank = the theme's.</summary>
public readonly record struct UnitFinishes(long? BackdropId, long? CabinetColourId, long? ShelfColourId, long? PillarColourId, long? GlassColourId, long? BoardColourId);
