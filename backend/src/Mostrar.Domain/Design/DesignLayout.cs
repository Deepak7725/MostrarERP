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

    public readonly record struct Point(double X, double Y);

    /// <summary>A level of a unit: x across the width from the unit's centre, z to the front, y = mm from the floor.</summary>
    public sealed record Level(int ShelfNo, int BoardNo, double X0, double X1, double Z0, double Z1, double Y, double Clear)
    {
        public bool Matches(int shelf, int board) => board > 0 ? BoardNo == board : BoardNo == 0 && ShelfNo == shelf;
    }

    public sealed record UnitShape(int WidthMm, int HeightMm, int DepthMm, int BaseHeightMm, int GlassHeightMm, IReadOnlyList<int> ShelfHeights,
        int BoardCount, int? BoardLengthMm, int? BoardWidthMm);

    public enum ChainKind
    {
        Unit,
        Pillar,
        Gap,
    }

    public readonly record struct ChainStep(ChainKind Kind, int From, int To);

    /// <summary>Corner points from the first corner: start of wall 1, end of wall 1, …, end of the last wall (plan.ts tracePlan).</summary>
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

    /// <summary>A free-standing unit: centred on x, y, turned clockwise on the plan (units.ts freeUnitCorners).</summary>
    public static Point[] FreeUnitCorners(int xMm, int yMm, int widthMm, int depthMm, int rotationDegrees)
    {
        var r = rotationDegrees * Math.PI / 180;
        var (cos, sin) = (Math.Cos(r), Math.Sin(r));
        return [.. new[] { (-1, -1), (1, -1), (1, 1), (-1, 1) }.Select(c =>
        {
            var x = c.Item1 * widthMm / 2.0;
            var y = c.Item2 * depthMm / 2.0;
            return new Point(xMm + (x * cos) - (y * sin), yMm + (x * sin) + (y * cos));
        })];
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
        if (topShape == UnitTopShape.Flat || !IsWallType(glass))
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

    /// <summary>The deck, each shelf, then each board, lowest first (props.ts levelsOf).</summary>
    public static IReadOnlyList<Level> Levels(UnitShape u, GlassStyle glass)
    {
        ArgumentNullException.ThrowIfNull(u);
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

        var deckY = b + 2.0;
        var deck = new Level(0, 0, -inner / 2.0, inner / 2.0,
            wall ? (-d / 2.0) + Panel : (-d / 2.0) + Glass,
            (d / 2.0) - (wall ? (g > 0 && glass == GlassStyle.Front ? Glass : 0) : Glass),
            deckY, 0);
        deck = deck with { Clear = Ceiling(deckY) };
        List<Level> levels = [deck];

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
                levels.Add(new(0, k + 1, x - (bl / 2.0), x + (bl / 2.0), -bd / 2.0, bd / 2.0, y, Ceiling(y)));
            }
        }

        return levels;
    }

    /// <summary>An even arrangement: as few rows as needed (front row first), each spaced evenly across (props.ts arrange).</summary>
    public static IReadOnlyList<(int X, int Z)> Arrange(Level level, int? propLengthMm, int? propWidthMm, int quantity)
    {
        ArgumentNullException.ThrowIfNull(level);
        if (quantity <= 0)
        {
            return [];
        }

        var (l, dd) = (propLengthMm is > 0 ? propLengthMm.Value : 1, propWidthMm is > 0 ? propWidthMm.Value : 1);
        var width = level.X1 - level.X0;
        var depth = level.Z1 - level.Z0;
        var across = Math.Max(0, (int)Math.Floor(width / l));
        var deep = Math.Max(0, (int)Math.Floor(depth / dd));
        var rows = Math.Max(1, Math.Min(Math.Max(1, deep), (int)Math.Ceiling(quantity / (double)Math.Max(1, across))));
        List<(int, int)> output = [];
        for (var r = 0; r < rows; r++)
        {
            var inRow = (quantity / rows) + (r < quantity % rows ? 1 : 0);
            var z = level.Z1 - ((r + 0.5) * depth / rows);
            for (var i = 0; i < inRow; i++)
            {
                output.Add((JsRound(level.X0 + ((i + 0.5) * width / inRow)), JsRound(z)));
            }
        }

        return output;
    }

    /// <summary>Math.round as the browser does it (halves go up), so both sides agree.</summary>
    private static int JsRound(double value) => (int)Math.Floor(value + 0.5);
}
