namespace Mostrar.Domain.Design;

/// <summary>
/// The layout maths the printed sheets need (task D.8). The screen does the same in the browser
/// (frontend/src/features/site-designer: plan/plan.ts, plan/units.ts, scene/elevation.ts, scene/geometry.ts, props/props.ts);
/// keep both in step. Everything is in mm; plan axes are screen axes (x to the right, y down).
/// </summary>
public static class DesignLayout
{
    public const int Panel = 18;
    public const int Glass = 6;
    public const int Shelf = 12;
    public const int Board = 20;
    public const int RailDepth = 16;

    public readonly record struct Point(double X, double Y);

    /// <summary>A level of a unit: x across the width from the unit's centre, z to the front, y = mm from the floor.</summary>
    /// <param name="Slope">Task D.15: the deck's slope or steps (null = flat); boards on a tilted deck share it.</param>
    /// <param name="Arm2">Task D.17: on an L counter, arm 2's area of the same level (X0–Z1 is arm 1's).</param>
    /// <param name="Hang">Task E.7: a Dikko board's row: its props hang on the rails in one line against the back.</param>
    /// <param name="BaseNo">Task E.8c: the top of the unit's base (or sub-base) number n; 0 = not a base.</param>
    /// <param name="Turned">Task K.3: the top of a turned base: X0–Z1 is the area before the turn, about this point.</param>
    /// <param name="Curve">Task K.2b: the shaped opening the level is in (mm from the floor): what stands on it stays under it; null = straight sides and top.</param>
    public sealed record Level(int ShelfNo, int BoardNo, double X0, double X1, double Z0, double Z1, double Y, double Clear, DeckSlope? Slope = null, ArmArea? Arm2 = null,
        bool Hang = false, int BaseNo = 0, Turn? Turned = null, IReadOnlyList<Point>? Curve = null)
    {
        public bool Matches(int shelf, int board, int onBase = 0) => onBase > 0 ? BaseNo == onBase : BaseNo == 0 && (board > 0 ? BoardNo == board : BoardNo == 0 && ShelfNo == shelf);
    }

    /// <summary>Task K.3: a turn of whole degrees about a point of the unit's frame, clockwise seen from above (as <see cref="FreeUnitCorners"/>).</summary>
    public readonly record struct Turn(double X, double Z, int Degrees)
    {
        public (double X, double Z) Apply(double x, double z) => Rotate(x, z, Degrees);

        public (double X, double Z) Undo(double x, double z) => Rotate(x, z, -Degrees);

        private (double X, double Z) Rotate(double x, double z, int degrees)
        {
            var (sin, cos) = Math.SinCos(degrees * Math.PI / 180);
            return (X + ((x - X) * cos) - ((z - Z) * sin), Z + ((x - X) * sin) + ((z - Z) * cos));
        }
    }

    /// <summary>
    /// Task D.17: arm 2 of an L counter: x and z ranges in the unit's frame. Its props face outwards: <see cref="Facing"/> -1 =
    /// to the left (-x), +1 = to the right.
    /// </summary>
    public sealed record ArmArea(double X0, double X1, double Z0, double Z1, int Facing);

    /// <summary>
    /// Task E.7 (props.ts Spacing): the spacing across a level; each null = automatic. Typed margins: the props run from margin to
    /// margin; a typed gap: the group is centred between the margins.
    /// </summary>
    public sealed record Spacing(int? LeftMm, int? RightMm, int? GapMm)
    {
        public bool IsSet => LeftMm is not null || RightMm is not null || GapMm is not null;
    }

    /// <param name="FromFloorMm">Task D.11: a hanging unit's height above the floor (0 = stands on it); every level is that much higher.</param>
    /// <param name="Shape">Task D.11: a hexagon's levels are only as wide as the hexagon at their height.</param>
    public sealed record UnitShape(int WidthMm, int HeightMm, int DepthMm, int BaseHeightMm, int GlassHeightMm, IReadOnlyList<int> ShelfHeights,
        int BoardCount, int? BoardLengthMm, int? BoardWidthMm, int FromFloorMm = 0, UnitTopShape Shape = UnitTopShape.Flat,
        DeckStyle Deck = DeckStyle.Flat, int DeckSteps = ShopUnit.DefaultDeckSteps, int DeckRiseMm = ShopUnit.DefaultDeckRiseMm,
        int Arm1DepthMm = ShopUnit.DefaultArmMm, int Arm2DepthMm = ShopUnit.DefaultArmMm, CornerSide Corner = CornerSide.Left,
        int RailGapMm = 0, int NichesAcross = 1, int NichesDown = 1, IReadOnlyList<LevelLook>? Looks = null,
        IReadOnlyList<NicheMerge>? Merges = null);

    /// <summary>Task K.2: what a level's own look (<see cref="ShopShelfLook"/>) changes for what stands on it.</summary>
    public sealed record LevelLook(int Shelf, bool HasPanel, int? DepthMm);

    /// <summary>Task K.2 (BACK_PANEL_MM on the screen): how much of a level's depth its standing panel takes at the back.</summary>
    public const int BackPanelMm = 30;

    /// <summary>
    /// Task D.15: a deck rising from <see cref="Front"/> (z, its height 0) to <see cref="Back"/> (z, <see cref="Rise"/> mm higher):
    /// a straight slope (<see cref="Steps"/> 0) or that many even steps, the front step already one step up.
    /// </summary>
    public sealed record DeckSlope(double Front, double Back, double Rise, int Steps);

    /// <summary>How far above the level's own height the surface is at z (props.ts riseAt).</summary>
    public static double RiseAt(Level level, double z)
    {
        ArgumentNullException.ThrowIfNull(level);
        if (level.Slope is not { } s || s.Front <= s.Back)
        {
            return 0;
        }

        var t = Math.Clamp((s.Front - z) / (s.Front - s.Back), 0, 1);
        return s.Steps > 1 ? s.Rise * Math.Min(s.Steps, Math.Floor(t * s.Steps) + 1) / s.Steps : s.Rise * t;
    }

    /// <summary>Task D.15: the deck's slope, or null when it is flat (a hexagon's deck always is).</summary>
    public static DeckSlope? SlopeOf(UnitShape u, GlassStyle glass, double front, double back) =>
        u is null || u.Deck == DeckStyle.Flat || (IsWallType(glass) && u.Shape == UnitTopShape.Hexagon) || HasOutline(u, glass)
            ? null
            : new(front, back, u.DeckRiseMm, u.Deck == DeckStyle.Stepped ? u.DeckSteps : 0);

    public enum ChainKind
    {
        Unit,
        Pillar,
        Gap,
    }

    public readonly record struct ChainStep(ChainKind Kind, int From, int To);

    /// <summary>Corner points from the first corner: start of wall 1, end of wall 1, …, end of the last wall (plan.ts tracePlan).</summary>
    /// <summary>
    /// Task D.18 (same as geometry.ts panelGrid): a fluted or panelled stretch as columns × rows of even size, the columns
    /// as close to the chosen width as fit; flutes are one row, panels about twice as tall as wide.
    /// </summary>
    public static (int Columns, int Rows) PanelGrid(WallPanelStyle style, int widthMm, int heightMm, int sizeMm) =>
        sizeMm <= 0 || widthMm <= 0 ? (0, 0)
            : (Math.Max(1, (int)Math.Round(widthMm / (double)sizeMm)), style == WallPanelStyle.Panelled ? Math.Max(1, (int)Math.Round(heightMm / (2.0 * sizeMm))) : 1);

    public static IReadOnlyList<Point> TracePlan(IEnumerable<(int LengthMm, int CornerDegrees)> walls)
    {
        ArgumentNullException.ThrowIfNull(walls);
        List<Point> points = [new(0, 0)];
        double heading = 0, x = 0, y = 0;
        foreach (var (length, corner) in walls)
        {
            var rad = heading * Math.PI / 180;
            x += Math.Max(0, length) * Math.Cos(rad);
            y += Math.Max(0, length) * Math.Sin(rad);
            points.Add(new(Math.Round(x, 3) + 0, Math.Round(y, 3) + 0));
            heading += 180 - corner;
        }

        return points;
    }

    public static Point Along(Point a, Point b, double distance)
    {
        var length = Math.Sqrt(((b.X - a.X) * (b.X - a.X)) + ((b.Y - a.Y) * (b.Y - a.Y)));
        if (length == 0)
        {
            return a;
        }

        var t = distance / length;
        return new(a.X + ((b.X - a.X) * t), a.Y + ((b.Y - a.Y) * t));
    }

    /// <summary>
    /// Task D.19 (same as plan.ts insetOutline): the room's outline moved <paramref name="mm"/> into the room, each corner
    /// where the two moved walls meet (a parallel wall pair keeps the corner moved straight in).
    /// </summary>
    public static Point[] InsetOutline(IReadOnlyList<Point> corners, double mm)
    {
        ArgumentNullException.ThrowIfNull(corners);
        var n = corners.Count;
        var result = new Point[n];
        for (var i = 0; i < n; i++)
        {
            var (prev, p, next) = (corners[(i + n - 1) % n], corners[i], corners[(i + 1) % n]);
            var (o1, o2) = (Outward(prev, p), Outward(p, next));
            var sum = new Point(o1.X + o2.X, o1.Y + o2.Y);
            var dot = (sum.X * o1.X) + (sum.Y * o1.Y);
            var k = Math.Abs(dot) < 1e-6 ? 0 : mm / dot;
            result[i] = new(p.X - (sum.X * k), p.Y - (sum.Y * k));
        }

        return result;
    }

    /// <summary>Unit vector out of the room (left of the walking direction).</summary>
    public static Point Outward(Point a, Point b)
    {
        var length = Math.Sqrt(((b.X - a.X) * (b.X - a.X)) + ((b.Y - a.Y) * (b.Y - a.Y)));
        length = length == 0 ? 1 : length;
        return new((b.Y - a.Y) / length, -(b.X - a.X) / length);
    }

    /// <summary>A wall unit on the plan: along the wall from its left end, its depth into the room (units.ts wallUnitCorners).</summary>
    public static Point[] WallUnitCorners(Point a, Point b, int fromLeftMm, int widthMm, int depthMm)
    {
        var o = Outward(a, b);
        var s = Along(a, b, fromLeftMm);
        var e = Along(a, b, fromLeftMm + widthMm);
        var d = new Point(-o.X * depthMm, -o.Y * depthMm);
        return [s, e, new(e.X + d.X, e.Y + d.Y), new(s.X + d.X, s.Y + d.Y)];
    }

    /// <summary>
    /// A free-standing unit: centred on x, y, turned clockwise on the plan (units.ts freeUnitCorners). Task D.16: a counter's
    /// round, oval or hexagon <paramref name="outline"/> gives its true outline; anything else the four corners.
    /// </summary>
    public static Point[] FreeUnitCorners(int xMm, int yMm, int widthMm, int depthMm, int rotationDegrees, UnitTopShape outline = UnitTopShape.Flat,
        int arm1DepthMm = 0, int arm2DepthMm = 0, CornerSide corner = CornerSide.Left)
    {
        var r = rotationDegrees * Math.PI / 180;
        var (cos, sin) = (Math.Cos(r), Math.Sin(r));
        var points = outline == UnitTopShape.LShape ? LOutline(widthMm, depthMm, arm1DepthMm, arm2DepthMm, corner, 0) : Outline(outline, widthMm, depthMm);
        return [.. points.Select(p => new Point(xMm + (p.X * cos) - (p.Y * sin), yMm + (p.X * sin) + (p.Y * cos)))];
    }

    /// <summary>Points on a round or oval outline (units.ts OUTLINE_POINTS): within 1 mm of the curve up to 1,900 mm across.</summary>
    public const int OutlinePoints = 72;

    /// <summary>
    /// Task D.16: a counter's outline seen from above, centred, x across the width and y across the depth (units.ts outlineOf):
    /// an ellipse (round or oval), a hexagon with its points left and right, or a rectangle (any other shape).
    /// </summary>
    public static Point[] Outline(UnitTopShape shape, double widthMm, double depthMm)
    {
        var (a, b) = (widthMm / 2, depthMm / 2);
        return shape switch
        {
            UnitTopShape.Hexagon => [new(a, 0), new(a / 2, b), new(-a / 2, b), new(-a, 0), new(-a / 2, -b), new(a / 2, -b)],
            UnitTopShape.Circle or UnitTopShape.Oval => [.. Enumerable.Range(0, OutlinePoints).Select(i =>
            {
                var t = 2 * Math.PI * i / OutlinePoints;
                return new Point(a * Math.Cos(t), b * Math.Sin(t));
            })],
            _ => [new(-a, -b), new(a, -b), new(a, b), new(-a, b)],
        };
    }

    /// <summary>
    /// Task D.17: an L seen from above, centred, x across the width and y to the front (units.ts lOutline): arm 1 the full width
    /// along the front, arm 2 the full depth on the corner side; every edge moved <paramref name="inset"/> mm inwards.
    /// </summary>
    public static Point[] LOutline(double widthMm, double depthMm, double arm1DepthMm, double arm2DepthMm, CornerSide corner, double inset)
    {
        var (a, b, t) = (widthMm / 2, depthMm / 2, inset);
        var s = corner == CornerSide.Right ? -1 : 1; // the right-hand L is the left one mirrored
        Point[] left =
        [
            new(-a + t, -b + t), new(-a + arm2DepthMm - t, -b + t), new(-a + arm2DepthMm - t, b - arm1DepthMm + t),
            new(a - t, b - arm1DepthMm + t), new(a - t, b - t), new(-a + t, b - t),
        ];
        return [.. left.Select(p => new Point(s * p.X, p.Y))];
    }

    /// <summary>
    /// Task D.17: an L counter's two arms as boxes inside its outline moved <paramref name="inset"/> mm inwards (units.ts lArms):
    /// arm 1 the full width at the front, arm 2 behind it on the corner side, facing that side.
    /// </summary>
    public static ((double X0, double X1, double Z0, double Z1) Arm1, ArmArea Arm2) LArms(UnitShape u, double inset)
    {
        ArgumentNullException.ThrowIfNull(u);
        var (a, b, t) = (u.WidthMm / 2.0, u.DepthMm / 2.0, inset);
        var split = b - u.Arm1DepthMm + t; // where arm 1's inside starts
        var (x0, x1) = (-a + t, -a + u.Arm2DepthMm - t);
        var arm2 = u.Corner == CornerSide.Right ? new ArmArea(-x1, -x0, -b + t, split, 1) : new ArmArea(x0, x1, -b + t, split, -1);
        return ((-a + t, a - t, split, b - t), arm2);
    }

    /// <summary>Task D.16: the outlines a free-standing counter (glass Box or All round) can have (task D.17: and the L).</summary>
    public static bool IsOutline(UnitTopShape shape) => shape is UnitTopShape.Circle or UnitTopShape.Oval or UnitTopShape.Hexagon or UnitTopShape.LShape;

    /// <summary>Task D.16: true for a counter drawn by its round, oval or hexagon outline.</summary>
    public static bool HasOutline(UnitShape u, GlassStyle glass) => u is not null && !IsWallType(glass) && IsOutline(u.Shape);

    /// <summary>
    /// Task D.16: the shape a unit keeps when saved. A counter keeps an outline only while free-standing (else Flat); Oval (task
    /// D.17: and the L) is for counters only.
    /// </summary>
    public static UnitTopShape SavedShape(UnitTopShape shape, GlassStyle glass, bool freeStanding) =>
        IsWallType(glass) ? (shape is UnitTopShape.Oval or UnitTopShape.LShape ? UnitTopShape.Flat : shape) : freeStanding && IsOutline(shape) ? shape : UnitTopShape.Flat;

    /// <summary>
    /// Task D.16: half the width and depth of the largest box inside a counter's outline, inside its glass (props stand in it);
    /// null for a rectangle (units.ts outlineBox).
    /// </summary>
    public static (double X, double Z)? OutlineBox(UnitShape u, GlassStyle glass)
    {
        if (!HasOutline(u, glass) || u.Shape == UnitTopShape.LShape)
        {
            return null; // task D.17: an L's levels are its arms (Levels)
        }

        var (a, b) = ((u.WidthMm / 2.0) - Glass, (u.DepthMm / 2.0) - Glass);
        return u.Shape == UnitTopShape.Hexagon ? (a / 2, b) : (a / Math.Sqrt(2), b / Math.Sqrt(2));
    }

    /// <summary>The dimension chain under a wall, left to right: units, the pillar after each, and the gaps (elevation.ts).</summary>
    public static IReadOnlyList<ChainStep> DimensionChain(int lengthMm, IEnumerable<(int FromLeftMm, int WidthMm, int PillarAfterMm)> units)
    {
        ArgumentNullException.ThrowIfNull(units);
        List<ChainStep> steps = [];
        var at = 0;
        foreach (var u in units.OrderBy(u => u.FromLeftMm))
        {
            if (u.FromLeftMm > at)
            {
                steps.Add(new(ChainKind.Gap, at, u.FromLeftMm));
            }

            var end = u.FromLeftMm + u.WidthMm;
            steps.Add(new(ChainKind.Unit, u.FromLeftMm, end));
            at = Math.Max(at, end);
            if (u.PillarAfterMm > 0)
            {
                steps.Add(new(ChainKind.Pillar, end, end + u.PillarAfterMm));
                at = Math.Max(at, end + u.PillarAfterMm);
            }
        }

        if (lengthMm > at)
        {
            steps.Add(new(ChainKind.Gap, at, lengthMm));
        }

        return steps;
    }

    public static bool IsWallType(GlassStyle glass) => glass is GlassStyle.Front or GlassStyle.None;

    /// <summary>Gap kept between the arch's crown and the top of the opening, and the edge trim's width (task D.10).</summary>
    public const int ArchCrown = 40;
    public const int ArchTrim = 20;

    /// <summary>An arched top in mm from the floor: across the inner width, rising from <see cref="Spring"/> by <see cref="Rise"/>.</summary>
    public sealed record ArchShape(double Span, double Spring, double Rise, double Top, double Radius);

    /// <summary>
    /// The arch of a wall-type unit (geometry.ts archOf): a half circle (Round) or a rise of 1/6 of the span (Shallow), lowered so it
    /// stays 50 mm above the top shelf and <see cref="ArchCrown"/> below the opening's top. Null = flat (or too little room for a curve).
    /// </summary>
    public static ArchShape? Arch(UnitShape u, GlassStyle glass, UnitTopShape topShape)
    {
        ArgumentNullException.ThrowIfNull(u);
        if (topShape is not (UnitTopShape.RoundArch or UnitTopShape.ShallowArch) || !IsWallType(glass))
        {
            return null;
        }

        var (h, b) = (u.HeightMm, Math.Min(u.BaseHeightMm, u.HeightMm));
        var g = Math.Max(0, Math.Min(u.GlassHeightMm, h - b));
        double top = g > 0 && h - (b + g) > Panel ? b + g : h - Panel;
        double span = u.WidthMm - (2 * Panel);
        var shelves = u.ShelfHeights.Where(s => s > 0 && b + s < h).ToList();
        double lowest = b + (shelves.Count > 0 ? shelves.Max() + Shelf : 0) + 50;
        var rise = Math.Min(topShape == UnitTopShape.RoundArch ? span / 2 : span / 6, top - ArchCrown - lowest);
        if (span <= 0 || rise < 30)
        {
            return null;
        }

        return new(span, top - ArchCrown - rise, rise, top, ((span * span / 4) + (rise * rise)) / (2 * rise));
    }

    /// <summary>True for the shapes cut out of a front panel (task D.11); arches have their own drawing and hexagons a body.</summary>
    public static bool IsCutOut(UnitTopShape shape) => shape is UnitTopShape.RoundedRectangle or UnitTopShape.Pill or UnitTopShape.Circle;

    /// <summary>Corner radius of a rounded rectangle as a share of its shorter side (decided 2 Dec 2026).</summary>
    public const double RoundedCorner = 0.15;

    /// <summary>
    /// The display opening of a wall-type unit, in mm in the unit's frame (x from the centre, y up from the unit's bottom):
    /// the inner width, from the deck to the top of the glass (or under the top panel), as <see cref="Arch"/> uses it (geometry.ts openingOf).
    /// </summary>
    public static (double X0, double X1, double Y0, double Y1)? Opening(UnitShape u, GlassStyle glass)
    {
        ArgumentNullException.ThrowIfNull(u);
        if (!IsWallType(glass))
        {
            return null;
        }

        var (h, b) = (u.HeightMm, Math.Min(u.BaseHeightMm, u.HeightMm));
        var g = Math.Max(0, Math.Min(u.GlassHeightMm, h - b));
        double top = g > 0 && h - (b + g) > Panel ? b + g : h - Panel;
        double half = (u.WidthMm / 2.0) - Panel;
        return half > 0 && top - b > 0 ? (-half, half, b, top) : null;
    }

    /// <summary>
    /// The hole of a cut-out shape (task D.11) as a polygon, counter-clockwise, in the unit's frame: a rounded rectangle (corners
    /// <see cref="RoundedCorner"/> of the shorter side), a pill (fully round ends on the shorter side) or a circle (the shorter side
    /// across), centred in the opening. Arcs are 8 straight steps a quarter. Empty for other shapes (geometry.ts holeOf).
    /// </summary>
    public static IReadOnlyList<Point> Hole(UnitShape u, GlassStyle glass)
    {
        ArgumentNullException.ThrowIfNull(u);
        if (!IsCutOut(u.Shape) || Opening(u, glass) is not { } o)
        {
            return [];
        }

        var (w, h) = (o.X1 - o.X0, o.Y1 - o.Y0);
        var (cx, cy) = ((o.X0 + o.X1) / 2, (o.Y0 + o.Y1) / 2);
        var shorter = Math.Min(w, h);
        if (u.Shape == UnitTopShape.Circle)
        {
            (w, h) = (shorter, shorter);
        }

        var r = u.Shape == UnitTopShape.RoundedRectangle ? shorter * RoundedCorner : shorter / 2;
        return RoundedBox(cx, cy, w / 2, h / 2, r);
    }

    /// <summary>A rectangle centred on cx, cy with corners rounded by r, counter-clockwise from the right edge.</summary>
    public static IReadOnlyList<Point> RoundedBox(double cx, double cy, double halfW, double halfH, double r, int steps = 8)
    {
        List<Point> points = [];
        var corners = new[] { (halfW - r, halfH - r, 0.0), (-(halfW - r), halfH - r, 90.0), (-(halfW - r), -(halfH - r), 180.0), (halfW - r, -(halfH - r), 270.0) };
        foreach (var (x, y, from) in corners)
        {
            for (var i = 0; i <= steps; i++)
            {
                var a = (from + (90.0 * i / steps)) * Math.PI / 180;
                points.Add(new(Math.Round(cx + x + (r * Math.Cos(a)), 3), Math.Round(cy + y + (r * Math.Sin(a)), 3)));
            }
        }

        return points;
    }

    /// <summary>
    /// A hexagon with flat top and bottom (task D.11), counter-clockwise from the right point: half-width halfW, from y0 to y1
    /// (geometry.ts hexPoints). The unit's body is the outer one (its full width and height); the opening is <see cref="Panel"/> inside it.
    /// </summary>
    public static IReadOnlyList<Point> Hexagon(double halfW, double y0, double y1)
    {
        var mid = (y0 + y1) / 2;
        return [new(halfW, mid), new(halfW / 2, y1), new(-halfW / 2, y1), new(-halfW, mid), new(-halfW / 2, y0), new(halfW / 2, y0)];
    }

    /// <summary>The hexagon's inside, <see cref="Panel"/> in from the body.</summary>
    public static IReadOnlyList<Point> HexagonInner(UnitShape u)
    {
        ArgumentNullException.ThrowIfNull(u);
        return Hexagon((u.WidthMm / 2.0) - Panel, Panel, u.HeightMm - Panel);
    }

    /// <summary>Half the inside width of a hexagon at height y above its bottom (0 outside it).</summary>
    public static double HexagonHalfWidthAt(UnitShape u, double y)
    {
        ArgumentNullException.ThrowIfNull(u);
        var (hw, y0, y1) = ((u.WidthMm / 2.0) - Panel, (double)Panel, u.HeightMm - (double)Panel);
        if (hw <= 0 || y < y0 || y > y1)
        {
            return 0;
        }

        var halfH = (y1 - y0) / 2;
        return hw - (hw / 2 * Math.Abs(y - ((y0 + y1) / 2)) / halfH);
    }

    /// <summary>
    /// Task K.2b (geometry.ts isNiche): one opening without a base, shelves, boards or rails, that hangs or has a shape of its own.
    /// <see cref="UnitShape.Merges"/> null = made before counters could be designed on their own (or straight in a shop): laid out and checked
    /// as before, so an older or quoted design never changes. A list, also an empty one, = made as a counter; its copies keep it.
    /// </summary>
    private static bool IsNiche(UnitShape u, GlassStyle glass) =>
        u.Merges is not null && IsWallType(glass) && u.BaseHeightMm <= 0 && u.WidthMm > 4 * Panel && u.HeightMm > 4 * Panel && (u.Shape != UnitTopShape.Flat || u.FromFloorMm != 0)
        && NicheCells(u, glass).Count == 0 && u.RailGapMm <= 0 && u.BoardCount <= 0 && !u.ShelfHeights.Any(s => s > 0 && s < u.HeightMm);

    /// <summary>
    /// Task K.2b (geometry.ts nicheBody): a niche's opening in the unit's frame, and the height and half width of its floor: its lined
    /// bottom, or in a round one a flat floor a fifth of the corner up. The same straight steps as the screen, so both agree at the edge.
    /// </summary>
    private static (IReadOnlyList<Point> Inner, double FloorY, double FloorHalf) NicheBody(UnitShape u, GlassStyle glass)
    {
        var (w, h) = ((u.WidthMm / 2.0) - Panel, (u.HeightMm / 2.0) - Panel);
        if (IsCutOut(u.Shape))
        {
            var (hw, hh) = u.Shape == UnitTopShape.Circle ? (Math.Min(w, h), Math.Min(w, h)) : (w, h);
            var corner = Math.Min(hw, hh) * (u.Shape == UnitTopShape.RoundedRectangle ? 2 * RoundedCorner : 1);
            return (RoundedBox(0, u.HeightMm / 2.0, hw, hh, corner, 24), (u.HeightMm / 2.0) - hh + (0.2 * corner), hw - (0.4 * corner));
        }

        if (Arch(u, glass, u.Shape) is not { } a)
        {
            return ([new(w, 0), new(w, u.HeightMm - Panel), new(-w, u.HeightMm - Panel), new(-w, 0)], 2, w);
        }

        var from = Math.Asin(Math.Min(1, w / a.Radius));
        return ([new(-w, 0), new(w, 0), .. Enumerable.Range(0, 41).Select(i => from * (1 - (i / 20.0)))
            .Select(t => new Point(a.Radius * Math.Sin(t), a.Spring + a.Rise - a.Radius + (a.Radius * Math.Cos(t))))], 2, w);
    }

    /// <summary>True when something this high (mm from the floor) pokes through the level's curve at its left or right end (1 mm play; overlaps.ts overlapWarnings).</summary>
    private static bool PastCurve(Level level, double x, double half, double top)
    {
        return level.Curve is { } curve && (top > TopAt(x - half) + 1 || top > TopAt(x + half) + 1);

        // How high the opening reaches there (geometry.ts topAt); outside it, nowhere.
        double TopAt(double at) => curve.Select((p, i) => (A: p, B: curve[(i + 1) % curve.Count]))
            .Where(e => Math.Min(e.A.X, e.B.X) <= at && Math.Max(e.A.X, e.B.X) >= at)
            .Select(e => e.A.X == e.B.X ? Math.Max(e.A.Y, e.B.Y) : e.A.Y + ((e.B.Y - e.A.Y) * (at - e.A.X) / (e.B.X - e.A.X)))
            .DefaultIfEmpty(double.NegativeInfinity).Max();
    }

    /// <summary>One niche opening, in mm in the unit's own frame: x from the centre, y up from the unit's bottom.</summary>
    /// <param name="Box">Task K.5: its number, row × openings across + column of its bottom-left opening.</param>
    public readonly record struct Cell(double X0, double X1, double Y0, double Y1, int Box = 0);

    /// <summary>
    /// Task E.6 (geometry.ts nicheCells): a niche panel's openings, row by row from the bottom, left to right; empty unless it is a
    /// flat wall unit with more than one opening. A <see cref="ShopUnit.NicheFrameMm"/> frame runs round and between them above the base.
    /// </summary>
    public static IReadOnlyList<Cell> NicheCells(UnitShape u, GlassStyle glass)
    {
        ArgumentNullException.ThrowIfNull(u);
        var (across, down, f) = (Math.Clamp(u.NichesAcross, 1, ShopUnit.MaxNiches), Math.Clamp(u.NichesDown, 1, ShopUnit.MaxNiches), ShopUnit.NicheFrameMm);
        var b = Math.Min(u.BaseHeightMm, u.HeightMm);
        var (cw, ch) = ((u.WidthMm - ((across + 1.0) * f)) / across, (u.HeightMm - b - ((down + 1.0) * f)) / down);
        if (!IsWallType(glass) || u.Shape != UnitTopShape.Flat || across * down < 2 || cw <= 0 || ch <= 0)
        {
            return [];
        }

        // Task K.5: joined openings are one, with the frames between them; the ones they swallow are gone.
        var merges = u.Merges ?? [];
        return [.. Enumerable.Range(0, down).SelectMany(r => Enumerable.Range(0, across).Select(c => (Row: r, Column: c)))
            .Where(at => !merges.Any(m => m.Covers(at.Row, at.Column) && (m.Row, m.Column) != at))
            .Select(at =>
            {
                var (x0, y0) = ((-u.WidthMm / 2.0) + f + (at.Column * (cw + f)), b + f + (at.Row * (ch + f)));
                var m = merges.FirstOrDefault(m => (m.Row, m.Column) == at, new NicheMerge(at.Row, at.Column, 1, 1));
                return new Cell(x0, x0 + (m.Columns * (cw + f)) - f, y0, y0 + (m.Rows * (ch + f)) - f, (at.Row * across) + at.Column);
            })];
    }

    /// <summary>
    /// Task E.6 (geometry.ts railHeights): a Dikko board's rails across the back panel, mm up from the unit's bottom, every
    /// <see cref="UnitShape.RailGapMm"/> above the deck up to the top of the opening. None on a niche panel or a hexagon.
    /// </summary>
    public static IReadOnlyList<int> RailHeights(UnitShape u, GlassStyle glass)
    {
        ArgumentNullException.ThrowIfNull(u);
        var b = Math.Min(u.BaseHeightMm, u.HeightMm);
        var g = Math.Max(0, Math.Min(u.GlassHeightMm, u.HeightMm - b));
        if (!IsWallType(glass) || u.Shape == UnitTopShape.Hexagon || u.RailGapMm < ShopUnit.MinRailGapMm || NicheCells(u, glass).Count > 0)
        {
            return [];
        }

        var top = (g > 0 ? b + g : u.HeightMm - Panel) - Shelf;
        return [.. Enumerable.Range(1, ShopUnit.MaxRails).Select(k => b + (k * u.RailGapMm)).TakeWhile(y => y < top)];
    }

    public static int InnerWidth(UnitShape u, GlassStyle glass) => u.WidthMm - (2 * (IsWallType(glass) ? Panel : Glass));

    /// <summary>Board centres across the width from the unit's centre, spread evenly (geometry.ts boardCentres).</summary>
    public static IReadOnlyList<double> BoardCentres(UnitShape u, GlassStyle glass)
    {
        ArgumentNullException.ThrowIfNull(u);
        var n = Math.Clamp(u.BoardCount, 0, 20);
        var (l, bw) = (u.BoardLengthMm ?? 0, u.BoardWidthMm ?? 0);
        if (!(n > 0 && l > 0 && bw > 0))
        {
            return [];
        }

        var inner = InnerWidth(u, glass);
        var gap = Math.Max(0, (inner - (n * l)) / (double)(n + 1));
        return [.. Enumerable.Range(0, n).Select(k => (-inner / 2.0) + gap + (l / 2.0) + (k * (l + gap)))];
    }

    /// <summary>Task E.8a: a base's size as the layout needs it (<see cref="ShopBase"/>).</summary>
    /// <param name="FromLeftMm">Task E.8c: moved by hand: mm from the left end of the deck (or its base's top) to its left edge; null = spread evenly.</param>
    /// <param name="Shelf">Task F.36: 0 = the deck, 1… = a shelf (a sub-base has 0: it goes where its base goes).</param>
    /// <param name="FromFrontMm">Task K.3: mm from the front edge of what it stands on to its own front edge; null = in the middle.</param>
    /// <param name="TurnDegrees">Task K.3: turned about its own centre; a sub-base turns with its base as well.</param>
    /// <param name="RaiseMm">Task K.3: standing on a step this high.</param>
    public sealed record BaseSize(int OnBase, int WidthMm, int DepthMm, int HeightMm, int Tiers, int StepMm, int? FromLeftMm = null, int Shelf = 0,
        int? FromFrontMm = null, int TurnDegrees = 0, int RaiseMm = 0)
    {
        /// <summary>Placed front to back or turned by hand: its footprint counts, not its width in a row.</summary>
        public bool IsFreelyPlaced => FromFrontMm is not null || TurnDegrees != 0;
    }

    /// <summary>Task E.8a: one tier of a placed base: centre (x across, z to the front, mm in the unit's frame), bottom above the floor, size.</summary>
    /// <param name="TurnDegrees">Task K.3: the block's whole turn about its centre (with its base's).</param>
    public sealed record BaseTier(int BaseNo, double X, double Z, double Bottom, double WidthMm, double DepthMm, double HeightMm, int TurnDegrees = 0);

    /// <summary>
    /// Task E.8a (bases.ts baseTiers): bases spread evenly across the deck, or (task F.36) their shelf, sub-bases across the top tier of their base,
    /// each centred front to back; every tier as its own block, lowest first. Bases wider than the room simply overlap
    /// (the screen warns). A base whose shelf is gone is left out, with its sub-bases.
    /// </summary>
    public static IReadOnlyList<BaseTier> BaseTiers(UnitShape u, GlassStyle glass, IReadOnlyList<BaseSize> bases)
    {
        ArgumentNullException.ThrowIfNull(bases);
        if (bases.Count == 0)
        {
            return [];
        }

        var levels = Levels(u, glass);
        var placed = new (double X, double Z, double Bottom, int Turn)?[bases.Count];
        var tiers = new List<BaseTier>();
        void Spread(int onBase, int shelf, double x0, double x1, double z0, double z1, double floor, Turn turned)
        {
            var mine = Enumerable.Range(0, bases.Count).Where(i => bases[i].OnBase == onBase && (onBase > 0 || bases[i].Shelf == shelf)).ToList();
            var gap = (x1 - x0 - mine.Sum(i => bases[i].WidthMm)) / (mine.Count + 1);
            var at = x0 + gap;
            foreach (var i in mine)
            {
                var b = bases[i];
                var x = (b.FromLeftMm is { } left ? x0 + left : at) + (b.WidthMm / 2.0); // task E.8c: a base moved by hand keeps its place
                var z = b.FromFrontMm is { } front ? z1 - front - (b.DepthMm / 2.0) : (z0 + z1) / 2;
                var (turn, bottom) = ((turned.Degrees + b.TurnDegrees) % 360, floor + b.RaiseMm);
                (x, z) = turned.Degrees == 0 ? (x, z) : turned.Apply(x, z);
                placed[i] = (x, z, bottom, turn);
                at += b.WidthMm + gap;
                var each = b.HeightMm / (double)b.Tiers;
                for (var t = 0; t < b.Tiers; t++)
                {
                    tiers.Add(new(i + 1, x, z, bottom + (t * each), b.WidthMm - (2.0 * b.StepMm * t), b.DepthMm - (2.0 * b.StepMm * t), each, turn));
                }
            }
        }

        foreach (var shelf in bases.Where(b => b.OnBase == 0).Select(b => b.Shelf).Distinct().Order())
        {
            if (BaseLevel(levels, shelf) is { } level)
            {
                Spread(0, shelf, level.X0, level.X1, level.Z0, level.Z1, level.Y, default);
            }
        }

        for (var i = 0; i < bases.Count; i++)
        {
            if (bases[i].OnBase == 0 && placed[i] is { } at)
            {
                var b = bases[i];
                var smaller = 2.0 * b.StepMm * (b.Tiers - 1);
                var (top, deep) = (b.WidthMm - smaller, b.DepthMm - smaller);
                Spread(i + 1, 0, at.X - (top / 2), at.X + (top / 2), at.Z - (deep / 2), at.Z + (deep / 2), at.Bottom + b.HeightMm, new(at.X, at.Z, at.Turn));
            }
        }

        return tiers;
    }

    /// <summary>Task F.36: the flat level a base with this shelf stands on (0 = the deck; never a Dikko board's hanging row); null = gone.</summary>
    private static Level? BaseLevel(IReadOnlyList<Level> levels, int shelf) => levels.FirstOrDefault(l => l.Matches(shelf, 0) && !l.Hang);

    /// <summary>
    /// Task F.36 (bases.ts baseWarnings): why base <paramref name="index"/> (0…) cannot stand on its shelf, with the property at
    /// fault; null = it can, or it stands on the deck or a base (never refused by the server, so older designs keep opening).
    /// </summary>
    public static (string Property, string Message)? ShelfProblem(UnitShape u, GlassStyle glass, IReadOnlyList<BaseSize> bases, int index)
    {
        ArgumentNullException.ThrowIfNull(u);
        ArgumentNullException.ThrowIfNull(bases);
        var b = bases[index];
        var shelf = b.OnBase > 0 ? bases[b.OnBase - 1].Shelf : b.Shelf;
        var deck = shelf == 0 && u.Merges is null; // a niche case's box 0 is a box like the others (task K.5)
        if (deck && !b.IsFreelyPlaced && b.RaiseMm == 0)
        {
            return null;
        }

        if (shelf > 0 && RailHeights(u, glass).Count > 0)
        {
            return b.OnBase > 0 ? null : (nameof(b.Shelf), "A Dikko board's rows cannot hold bases.");
        }

        if (BaseLevel(Levels(u, glass), shelf) is not { } level)
        {
            return b.OnBase > 0 ? null : (nameof(b.Shelf), u.Merges is null ? "Choose the deck or a shelf of this unit." : NoSuchBox); // a sub-base: its base says so
        }

        var feet = BaseTiers(u, glass, bases).GroupBy(t => t.BaseNo).ToDictionary(g => g.Key, g => g.ToList());
        var me = feet[index + 1][0];
        var across = HalfFootprint(me.WidthMm, me.DepthMm, me.TurnDegrees).X;
        if (NicheCells(u, glass) is { Count: > 0 } cells && !cells.Any(c => me.X - across >= c.X0 - 1 && me.X + across <= c.X1 + 1))
        {
            return (nameof(b.FromLeftMm), "Crosses a niche divider: fit it inside one opening.");
        }

        var place = u.Merges is not null ? "this box" : deck ? "the deck" : $"Shelf {shelf}";
        if (b.OnBase > 0)
        {
            var top = feet[b.OnBase][^1];
            if (Freely())
            {
                var area = TopOf(top, 0);
                return me.Bottom + b.HeightMm > level.Y + level.Clear ? (nameof(b.HeightMm), $"{b.HeightMm + b.RaiseMm} mm tall with its step: too tall on base {b.OnBase}.")
                    : FootprintProblem(area, $"the top of base {b.OnBase}") ?? CurveProblem();
            }

            return deck ? null : AcrossProblem(top.X - (top.WidthMm / 2), top.X + (top.WidthMm / 2), $"the top of base {b.OnBase}", "sub-bases");
        }

        var tall = b.RaiseMm + b.HeightMm + bases.Where(s => s.OnBase == index + 1).Select(s => s.HeightMm + s.RaiseMm).DefaultIfEmpty(0).Max();
        return tall > level.Clear ? (nameof(b.HeightMm), $"{tall} mm tall with its sub-bases; {place} has {Math.Floor(level.Clear)} mm free.")
            : deck || Freely() ? FootprintProblem(level, place) ?? CurveProblem()
            : b.DepthMm > level.Z1 - level.Z0 ? (nameof(b.DepthMm), $"Deeper than {place} ({JsRound(level.Z1 - level.Z0)} mm).")
            : AcrossProblem(level.X0, level.X1, place, "bases");

        IEnumerable<int> Here() => Enumerable.Range(0, bases.Count).Where(i => bases[i].OnBase == b.OnBase && bases[i].Shelf == b.Shelf);

        // Task K.3: one of them stands in a row of its own or is turned, so the footprints are compared, not the widths in a row.
        bool Freely() => Here().Any(i => bases[i].IsFreelyPlaced) || (deck && b.RaiseMm > 0);

        (string, string)? FootprintProblem(Level area, string where)
        {
            if (!Inside(area, me.X, me.Z, me.WidthMm, me.DepthMm, me.TurnDegrees))
            {
                return (nameof(b.FromLeftMm), $"Runs past {where}.");
            }

            var next = deck ? -1 : Here().FirstOrDefault(i => i != index && Overlap(Footprint(feet[i + 1][0]), Footprint(me)), -1); // on the deck only the screen compares, as before
            return next < 0 ? null : (nameof(b.FromLeftMm), $"Overlaps {(b.OnBase > 0 ? "sub-base" : "base")} {next + 1}.");
        }

        // Task K.2b: it and its sub-bases (they rise with it) stay under a shaped niche's curve.
        (string, string)? CurveProblem() => Enumerable.Range(0, bases.Count).Where(i => i == index || bases[i].OnBase == index + 1)
            .Any(i => feet[i + 1][0] is var t && PastCurve(level, t.X, HalfFootprint(t.WidthMm, t.DepthMm, t.TurnDegrees).X, t.Bottom + bases[i].HeightMm))
            ? (nameof(b.FromLeftMm), TouchesCurve) : null;

        // Everything beside it on that shelf or base top fits side by side; one moved by hand stays on it and off its neighbours.
        (string, string)? AcrossProblem(double x0, double x1, string where, string what)
        {
            var here = Here().ToList();
            var (need, room) = (here.Sum(i => bases[i].WidthMm), JsRound(x1 - x0));
            if (need > room)
            {
                return (nameof(b.WidthMm), $"The {what} need {need} mm across; {where} has {room} mm.");
            }

            if (me.X - (me.WidthMm / 2) < x0 - 0.5 || me.X + (me.WidthMm / 2) > x1 + 0.5)
            {
                return (nameof(b.FromLeftMm), $"Runs past {where}.");
            }

            var next = here.FirstOrDefault(i => i != index && Math.Abs(feet[i + 1][0].X - me.X) < ((feet[i + 1][0].WidthMm + me.WidthMm) / 2) - 0.5, -1);
            return next < 0 ? null : (nameof(b.FromLeftMm), $"Overlaps {(b.OnBase > 0 ? "sub-base" : "base")} {next + 1}.");
        }
    }

    private const string TouchesCurve = "Touches the curve of the niche: move it to the middle or choose a smaller one.";

    public const string NoSuchBox = "Choose a box of this niche case.";

    /// <summary>Task K.3: half the width and depth a turned footprint takes along the unit's own axes.</summary>
    public static (double X, double Z) HalfFootprint(double widthMm, double depthMm, int turnDegrees)
    {
        var (sin, cos) = Math.SinCos(turnDegrees * Math.PI / 180);
        return (((Math.Abs(cos) * widthMm) + (Math.Abs(sin) * depthMm)) / 2, ((Math.Abs(sin) * widthMm) + (Math.Abs(cos) * depthMm)) / 2);
    }

    /// <summary>Task K.3: true when a footprint centred on x, z and turned stands wholly on the level (1 mm play), or on arm 2 of an L.</summary>
    public static bool Inside(Level level, double x, double z, double widthMm, double depthMm, int turnDegrees)
    {
        ArgumentNullException.ThrowIfNull(level);
        if (level.Turned is { } t)
        {
            (x, z) = t.Undo(x, z);
            turnDegrees -= t.Degrees;
        }

        var (hx, hz) = HalfFootprint(widthMm, depthMm, turnDegrees);
        bool In(double x0, double x1, double z0, double z1) => x - hx >= x0 - 1 && x + hx <= x1 + 1 && z - hz >= z0 - 1 && z + hz <= z1 + 1;
        return In(level.X0, level.X1, level.Z0, level.Z1) || (level.Arm2 is { } a && In(a.X0, a.X1, a.Z0, a.Z1));
    }

    /// <summary>Task K.3: why a piece placed by hand cannot stand there; null = it can. What it bumps into is only shown on the screen, as for every piece.</summary>
    public static string? PieceProblem(Level level, int widthMm, int depthMm, int heightMm, PiecePlace at)
    {
        ArgumentNullException.ThrowIfNull(level);
        return level.Hang && at.RaiseMm > 0 ? "A prop on a Dikko board's row hangs: it cannot stand on a step."
            : at.RaiseMm + heightMm > level.Clear ? $"Too tall here: {at.RaiseMm + heightMm} mm with its step, room for {Math.Max(0, Math.Floor(level.Clear))} mm."
            : !Inside(level, at.X, at.Z, widthMm, depthMm, at.Turn) ? "Stands past the edge of what it stands on."
            : PastCurve(level, at.X, HalfFootprint(widthMm, depthMm, at.Turn).X, level.Y + RiseAt(level, at.Z) + at.RaiseMm + heightMm) ? TouchesCurve
            : null;
    }

    private static Point[] Footprint(BaseTier t)
    {
        var turn = new Turn(t.X, t.Z, t.TurnDegrees);
        return [.. new[] { (-1, -1), (1, -1), (1, 1), (-1, 1) }.Select(k => turn.Apply(t.X + (k.Item1 * t.WidthMm / 2), t.Z + (k.Item2 * t.DepthMm / 2))).Select(p => new Point(p.X, p.Z))];
    }

    /// <summary>True when two convex shapes overlap by more than 1 mm (units.ts shapesOverlap); a wall is a shape of two points.</summary>
    public static bool Overlap(IReadOnlyList<Point> p, IReadOnlyList<Point> q)
    {
        ArgumentNullException.ThrowIfNull(p);
        ArgumentNullException.ThrowIfNull(q);
        foreach (var shape in new[] { p, q })
        {
            for (var i = 0; i < shape.Count; i++)
            {
                var (a, b) = (shape[i], shape[(i + 1) % shape.Count]);
                var (ax, ay) = (a.Y - b.Y, b.X - a.X);
                var length = Math.Sqrt((ax * ax) + (ay * ay));
                length = length == 0 ? 1 : length;
                var (p0, p1) = Span(p, ax / length, ay / length);
                var (q0, q1) = Span(q, ax / length, ay / length);
                if (p1 <= q0 + 1 || q1 <= p0 + 1)
                {
                    return false;
                }
            }
        }

        return true;

        static (double Min, double Max) Span(IReadOnlyList<Point> s, double ax, double ay)
        {
            var (min, max) = (double.PositiveInfinity, double.NegativeInfinity);
            foreach (var pt in s)
            {
                var at = (pt.X * ax) + (pt.Y * ay);
                (min, max) = (Math.Min(min, at), Math.Max(max, at));
            }

            return (min, max);
        }
    }

    /// <summary>The top of a base's highest tier as a level (before its turn).</summary>
    private static Level TopOf(BaseTier t, double clear) => new(0, 0,
        t.X - (t.WidthMm / 2), t.X + (t.WidthMm / 2), t.Z - (t.DepthMm / 2), t.Z + (t.DepthMm / 2), t.Bottom + t.HeightMm,
        clear, BaseNo: t.BaseNo, Turned: t.TurnDegrees == 0 ? null : new Turn(t.X, t.Z, t.TurnDegrees));

    /// <summary>Task F.36: what stands on the top of base <paramref name="onBase"/> (1…) is too tall for the shelf that base is on; null = it fits, or that base is on the deck (only the screen checks there).</summary>
    public static string? TooTallOnShelfBase(UnitShape u, GlassStyle glass, IReadOnlyList<BaseSize> bases, int onBase, int heightMm)
    {
        ArgumentNullException.ThrowIfNull(bases);
        if (onBase == 0)
        {
            return null;
        }

        var b = bases[onBase - 1];
        var shelf = b.OnBase > 0 ? bases[b.OnBase - 1].Shelf : b.Shelf;
        return (shelf > 0 || u.Merges is not null) && Levels(u, glass, bases).FirstOrDefault(l => l.BaseNo == onBase) is { } top && heightMm > top.Clear
            ? $"Too tall for Base {onBase}{(u.Merges is null ? $" on shelf {shelf}" : string.Empty)}: {heightMm} mm, room for {Math.Max(0, Math.Floor(top.Clear))} mm."
            : null;
    }

    /// <summary>
    /// Task E.8c (props.ts levelsOf): the unit's levels, then the top of each base and sub-base (<see cref="Level.BaseNo"/>):
    /// its top tier's box, with the room left above it. shortcut: a round, oval or hexagon top is used as its box; the screen
    /// warns about props past the edge only by that box.
    /// </summary>
    public static IReadOnlyList<Level> Levels(UnitShape u, GlassStyle glass, IReadOnlyList<BaseSize> bases)
    {
        var levels = Levels(u, glass);
        if (bases is not { Count: > 0 } || levels.Count == 0)
        {
            return levels;
        }

        // The room above a top is what is left of the room of the level its base stands on (a sub-base: its base's).
        double Clear(int baseNo, double y)
        {
            var b = bases[baseNo - 1];
            var under = BaseLevel(levels, b.OnBase > 0 ? bases[b.OnBase - 1].Shelf : b.Shelf)!;
            return under.Clear - (y - under.Y);
        }

        var tops = BaseTiers(u, glass, bases).GroupBy(t => t.BaseNo).Select(g => g.Last()).Select(t => TopOf(t, Clear(t.BaseNo, t.Bottom + t.HeightMm)) with { Curve = levels[0].Curve }); // a curved niche has one level
        return [.. levels, .. tops];
    }

    /// <summary>
    /// The deck, each shelf, then each board, lowest first (props.ts levelsOf). Task K.2, for every glass type: a shelf with a
    /// depth of its own ends that far from its back edge, then a standing panel moves the back edge forward. Boards stay as they are.
    /// </summary>
    public static IReadOnlyList<Level> Levels(UnitShape u, GlassStyle glass)
    {
        ArgumentNullException.ThrowIfNull(u);
        var levels = FullLevels(u, glass);
        return u.Looks is not { Count: > 0 } looks ? levels : [.. levels.Select(l =>
        {
            if (l.BoardNo > 0 || looks.FirstOrDefault(x => x.Shelf == l.ShelfNo) is not { } look)
            {
                return l;
            }

            var z1 = look.DepthMm is { } depth ? Math.Min(l.Z1, l.Z0 + depth) : l.Z1;
            return l with { Z0 = look.HasPanel ? Math.Min(z1, l.Z0 + BackPanelMm) : l.Z0, Z1 = z1 };
        })];
    }

    private static IReadOnlyList<Level> FullLevels(UnitShape u, GlassStyle glass)
    {
        var (w, h, d, b) = (u.WidthMm, u.HeightMm, u.DepthMm, Math.Min(u.BaseHeightMm, u.HeightMm));
        if (!(w > 0 && h > 0 && d > 0))
        {
            return [];
        }

        var wall = IsWallType(glass);
        var g = Math.Max(0, Math.Min(u.GlassHeightMm, h - b));
        var inner = InnerWidth(u, glass);
        double top = g > 0 ? b + g : wall ? h - Panel : double.PositiveInfinity;
        var shelfTops = u.ShelfHeights.Where(s => s > 0 && b + s < h).Select(s => (double)(b + s)).ToList();
        double Ceiling(double y) => shelfTops.Select(s => s - (Shelf / 2.0)).Where(s => s > y).Append(top).Min() - y;

        // Task E.6: a niche panel's rows are its levels (row 1 = Deck); a row's props spread across the panel so that one per
        // opening stands in the middle of each. shortcut: no boards in niches; per-opening levels if fewer props than openings matter.
        if (NicheCells(u, glass) is { Count: > 0 } cells)
        {
            var across = Math.Clamp(u.NichesAcross, 1, ShopUnit.MaxNiches);
            var halfRow = (w - ShopUnit.NicheFrameMm) / 2.0;
            var front = (d / 2.0) - (g > 0 ? Glass : 0);
            if (u.Merges is not null)
            {
                // Task K.5: each box is a level of its own.
                return [.. cells.Select(c => new Level(c.Box, 0, c.X0, c.X1, (-d / 2.0) + Panel, front, c.Y0 + u.FromFloorMm, c.Y1 - c.Y0))];
            }

            return [.. cells.Where((_, i) => i % across == 0).Select((c, r) =>
                new Level(r, 0, -halfRow, halfRow, (-d / 2.0) + Panel, front, c.Y0 + u.FromFloorMm, c.Y1 - c.Y0))];
        }

        var deckY = b + 2.0;
        var deck = new Level(0, 0, -inner / 2.0, inner / 2.0,
            wall ? (-d / 2.0) + Panel : (-d / 2.0) + Glass,
            (d / 2.0) - (wall ? (g > 0 && glass == GlassStyle.Front ? Glass : 0) : Glass),
            deckY, 0);
        var slope = SlopeOf(u, glass, deck.Z1, deck.Z0);
        deck = deck with { Clear = Ceiling(deckY) - (slope?.Rise ?? 0), Slope = slope }; // the back of a sloped deck has less room
        List<Level> levels = [deck];

        // Task E.7: on a Dikko board the shelf heights are rows: no shelf, the props hang on the rails against the back.
        if (RailHeights(u, glass).Count > 0)
        {
            for (var i = 0; i < shelfTops.Count; i++)
            {
                levels.Add(new(i + 1, 0, deck.X0, deck.X1, (-d / 2.0) + Panel + RailDepth, deck.Z1, shelfTops[i], (i + 1 < shelfTops.Count ? shelfTops[i + 1] : top) - shelfTops[i], Hang: true)); // no shelf: up to the next row
            }

            shelfTops.Clear();
        }

        for (var i = 0; i < shelfTops.Count; i++)
        {
            var depth = d - (wall ? Panel : 2 * Glass) - 40;
            var zc = wall ? Panel / 2.0 : 0;
            var y = shelfTops[i] + (Shelf / 2.0);
            levels.Add(new(i + 1, 0, -(inner - 4) / 2.0, (inner - 4) / 2.0, zc - (depth / 2.0), zc + (depth / 2.0), y, Ceiling(y)));
        }

        var (bl, bw) = (u.BoardLengthMm ?? 0, u.BoardWidthMm ?? 0);
        var centres = BoardCentres(u, glass);
        for (var k = 0; k < centres.Count; k++)
        {
            var x = centres[k];
            if (wall)
            {
                levels.Add(deck with { BoardNo = k + 1, X0 = x - (bl / 2.0), X1 = x + (bl / 2.0), Z0 = (-d / 2.0) + Panel + Board });
            }
            else
            {
                var bd = Math.Min(bw, d - (2 * Glass));
                var y = deckY + Board;
                levels.Add(new(0, k + 1, x - (bl / 2.0), x + (bl / 2.0), -bd / 2.0, bd / 2.0, y, Ceiling(y) - (slope?.Rise ?? 0), slope));
            }
        }

        // Task D.11: a hexagon's levels are as wide as its inside at their height; a hanging unit's levels sit higher.
        // Task D.16: a round, oval or hexagon counter's levels stay inside its outline.
        var hexagon = wall && u.Shape == UnitTopShape.Hexagon;
        var box = OutlineBox(u, glass) ?? (double.PositiveInfinity, double.PositiveInfinity);
        if (HasOutline(u, glass) && u.Shape == UnitTopShape.LShape)
        {
            return [.. levels.Select(l => InArms(u, l))];
        }

        // Task K.2b: a niche's one level lies on its own floor and ends at its shape (a hexagon keeps its level, but its sides count too).
        var niche = IsNiche(u, glass);
        IReadOnlyList<Point> FromFloor(IReadOnlyList<Point> points) => [.. points.Select(p => p with { Y = p.Y + u.FromFloorMm })];
        if (niche && !hexagon)
        {
            var (opening, floorY, half) = NicheBody(u, glass);
            return [deck with { X0 = -half, X1 = half, Y = floorY + u.FromFloorMm, Clear = opening.Max(p => p.Y) - floorY - (slope?.Rise ?? 0),
                Curve = u.Shape == UnitTopShape.Flat ? null : FromFloor(opening) }];
        }

        var curve = niche ? FromFloor(HexagonInner(u)) : null;
        return [.. levels.Select(l =>
        {
            var y = hexagon ? Math.Max(l.Y, Panel) : l.Y; // a hexagon's deck is its bottom panel
            var half = Math.Min(box.X, hexagon ? HexagonHalfWidthAt(u, y) : double.PositiveInfinity);
            var x0 = Math.Max(l.X0, -half);
            var z0 = Math.Max(l.Z0, -box.Z);
            return l with { X0 = x0, X1 = Math.Max(x0, Math.Min(l.X1, half)), Z0 = z0, Z1 = Math.Max(z0, Math.Min(l.Z1, box.Z)), Y = y + u.FromFloorMm, Curve = curve };
        })];
    }

    /// <summary>
    /// Task D.17: a level of an L counter: the deck and shelves (shelves 20 mm in from the glass) cover both arms; boards lie
    /// across arm 1, in its middle.
    /// </summary>
    private static Level InArms(UnitShape u, Level l)
    {
        if (l.BoardNo > 0)
        {
            var zc = (u.DepthMm / 2.0) - (u.Arm1DepthMm / 2.0);
            var half = Math.Min(l.Z1 - l.Z0, u.Arm1DepthMm - (2 * Glass)) / 2;
            return l with { Z0 = zc - half, Z1 = zc + half };
        }

        var (arm1, arm2) = LArms(u, l.ShelfNo > 0 ? Glass + 20 : Glass);
        return l with { X0 = arm1.X0, X1 = arm1.X1, Z0 = arm1.Z0, Z1 = arm1.Z1, Arm2 = arm2 };
    }

    /// <summary>
    /// An even arrangement: as few rows as needed (front row first), each spaced evenly across (props.ts arrange). Task D.17: on
    /// an L, the pieces are shared between the arms by how many fit in each; arm 2's rows run along it from its outer side.
    /// </summary>
    public static IReadOnlyList<(int X, int Z)> Arrange(Level level, int? propLengthMm, int? propWidthMm, int quantity, Spacing? spacing = null)
    {
        ArgumentNullException.ThrowIfNull(level);
        if (quantity <= 0)
        {
            return [];
        }

        if (level.Turned is { } turn)
        {
            // Task K.3: laid out on the base as if it was not turned, then turned with it.
            return [.. Arrange(level with { Turned = null }, propLengthMm, propWidthMm, quantity, spacing).Select(q => turn.Apply(q.X, q.Z)).Select(q => (JsRound(q.X), JsRound(q.Z)))];
        }

        if (level.Arm2 is not { } arm)
        {
            return ArrangeIn(level, propLengthMm, propWidthMm, quantity, spacing);
        }

        // Arm 2 seen as a level of its own: across = along the arm (z), to the front = towards its outer side.
        var turned = new Level(0, 0, arm.Z0, arm.Z1, arm.Facing < 0 ? -arm.X1 : arm.X0, arm.Facing < 0 ? -arm.X0 : arm.X1, level.Y, level.Clear);
        var (fit1, fit2) = (Fits(level, propLengthMm, propWidthMm), Fits(turned, propLengthMm, propWidthMm));
        var (area1, area2) = ((level.X1 - level.X0) * (level.Z1 - level.Z0), (arm.X1 - arm.X0) * (arm.Z1 - arm.Z0));
        var share = fit1 + fit2 > 0 ? fit1 / (double)(fit1 + fit2) : area1 + area2 > 0 ? area1 / (area1 + area2) : 1;
        var first = JsRound(quantity * share);
        return [.. ArrangeIn(level with { Arm2 = null }, propLengthMm, propWidthMm, first),
            .. ArrangeIn(turned, propLengthMm, propWidthMm, quantity - first).Select(q => (arm.Facing * q.Z, q.X))];
    }

    /// <summary>Task D.17: how many pieces fit side by side and in rows on one area (props.ts grid).</summary>
    private static int Fits(Level level, int? propLengthMm, int? propWidthMm)
    {
        var (l, dd) = (propLengthMm is > 0 ? propLengthMm.Value : 1, propWidthMm is > 0 ? propWidthMm.Value : 1);
        return Math.Max(0, (int)Math.Floor((level.X1 - level.X0) / l)) * Math.Max(0, (int)Math.Floor((level.Z1 - level.Z0) / dd));
    }

    private static List<(int X, int Z)> ArrangeIn(Level level, int? propLengthMm, int? propWidthMm, int quantity, Spacing? spacing = null)
    {
        if (quantity <= 0)
        {
            return [];
        }

        var (l, dd) = (propLengthMm is > 0 ? propLengthMm.Value : 1, propWidthMm is > 0 ? propWidthMm.Value : 1);
        var spaced = spacing is { IsSet: true };
        var x0 = level.X0 + (spacing?.LeftMm ?? 0);
        var width = Math.Max(0, level.X1 - (spacing?.RightMm ?? 0) - x0);
        var depth = level.Z1 - level.Z0;
        var gap = spacing?.GapMm ?? 0;
        var across = Math.Max(0, (int)Math.Floor((width + gap) / (l + gap)));
        var deep = Math.Max(0, (int)Math.Floor(depth / dd));
        if (level.Hang)
        {
            // Task E.7: one line on the rails, pressed to the back.
            return [.. Across(x0, width, l, spacing, quantity, spaced).Select(x => (x, JsRound(level.Z0 + (dd / 2.0))))];
        }

        var rows = level.Slope is { Steps: > 1 } s
            ? Math.Min(s.Steps, quantity) // task D.15: one row on each step
            : Math.Max(1, Math.Min(Math.Max(1, deep), (int)Math.Ceiling(quantity / (double)Math.Max(1, across))));
        List<(int X, int Z)> output = [];
        for (var r = 0; r < rows; r++)
        {
            var inRow = (quantity / rows) + (r < quantity % rows ? 1 : 0);
            var z = level.Z1 - ((r + 0.5) * depth / rows);
            output.AddRange(Across(x0, width, l, spacing, inRow, spaced).Select(x => (x, JsRound(z))));
        }

        return output;
    }

    /// <summary>
    /// Task E.7 (props.ts across): the x of each of n props in a row from x0, width wide. No spacing typed: evenly, with half a
    /// gap at each end (as before); a gap typed: that gap, the group centred; margins only: from margin to margin.
    /// </summary>
    private static IEnumerable<int> Across(double x0, double width, int length, Spacing? spacing, int n, bool spaced)
    {
        if (!spaced || n == 1)
        {
            return Enumerable.Range(0, n).Select(i => JsRound(x0 + ((i + 0.5) * width / n)));
        }

        if (spacing!.GapMm is { } gap)
        {
            var start = x0 + ((width - ((n * length) + ((n - 1) * gap))) / 2);
            return Enumerable.Range(0, n).Select(i => JsRound(start + (length / 2.0) + (i * (length + gap))));
        }

        return Enumerable.Range(0, n).Select(i => JsRound(x0 + (length / 2.0) + (i * (width - length) / (n - 1))));
    }

    /// <summary>21 Dec 2026 (trays.ts): a standing tray leans back this far from upright against the back panel.</summary>
    public const double TrayLeanDegrees = 15;

    /// <summary>A standing tray's (depth front to back, height) in mm: it stands on its front edge, leaning back (trays.ts standingSize).</summary>
    public static (int DepthMm, int HeightMm) StandingSize(int depthMm, int heightMm)
    {
        var t = TrayLeanDegrees * Math.PI / 180;
        return (JsRound((heightMm * Math.Cos(t)) + (depthMm * Math.Sin(t))), JsRound((depthMm * Math.Cos(t)) + (heightMm * Math.Sin(t))));
    }

    /// <summary>
    /// Task E.9 + 21 Dec 2026 (trays.ts trayPlaces): where each tray of a group stands on its level (centre x, z) and how tall it
    /// is drawn. Flat trays are laid out like Auto props; standing ones in one line against the back. With From left the group
    /// is packed side by side from there; with From front (task F.14) its rows are packed going back from there.
    /// </summary>
    public static IReadOnlyList<(int X, int Z, int HeightMm)> TrayPlaces(Level level, int widthMm, int depthMm, int heightMm, bool standing, int? fromLeftMm, int count, int? fromFrontMm = null)
    {
        ArgumentNullException.ThrowIfNull(level);
        var (d, h) = standing ? StandingSize(depthMm, heightMm) : (depthMm, heightMm);
        var area = standing ? level with { Hang = true, Arm2 = null } : level;
        var across = Math.Max(1, Math.Min(count, (int)Math.Floor((level.X1 - level.X0) / widthMm)));
        if (fromLeftMm is { } from)
        {
            var x0 = level.X0 + from;
            across = Math.Max(1, Math.Min(count, (int)Math.Floor((level.X1 - x0) / widthMm)));
            area = area with { X0 = x0, X1 = x0 + (across * widthMm), Arm2 = null };
        }

        if (fromFrontMm is { } front && !standing)
        {
            // Task F.14: rows packed going back from From front.
            var z1 = level.Z1 - front;
            area = area with { Z1 = z1, Z0 = z1 - ((int)Math.Ceiling(count / (double)across) * d), Arm2 = null };
        }

        return [.. Arrange(area, widthMm, d, count).Select(q => (q.X, q.Z, h))];
    }

    /// <summary>Math.round as the browser does it (halves go up), so both sides agree.</summary>
    private static int JsRound(double value) => (int)Math.Floor(value + 0.5);
}
