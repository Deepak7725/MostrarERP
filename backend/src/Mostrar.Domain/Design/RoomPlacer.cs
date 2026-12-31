using static Mostrar.Domain.Design.DesignLayout;

namespace Mostrar.Domain.Design;

/// <summary>
/// Task K.6: finds room in a shop for one unit after another: wall units side by side along the walls, counters on the floor
/// nearest the middle. Everything found is taken for the next one. Heights are left out: nothing is put above or below another
/// thing. (The editor's own search is units.ts freeOnWall and freeSpot.)
/// </summary>
public sealed class RoomPlacer
{
    /// <summary>Kept free in front of a door, entrance or gap, and round a counter while there is room for it.</summary>
    public const int DoorwayMm = 900;

    public const int AisleMm = 700;

    private readonly IReadOnlyList<Point> points;
    private readonly List<Point[]> taken = [];

    public RoomPlacer(IEnumerable<(int LengthMm, int CornerDegrees)> walls) => points = TracePlan(walls);

    /// <summary>A new room grows until every counter has its aisle; in a room that is there a counter may stand close.</summary>
    public bool AlwaysAisle { get; init; }

    public int WallCount => points.Count - 1;

    /// <summary>A stretch of wall that is in use, this deep into the room.</summary>
    public void TakeOnWall(int wall, int fromLeftMm, int widthMm, int depthMm) =>
        taken.Add(WallUnitCorners(points[wall], points[wall + 1], fromLeftMm, widthMm, depthMm));

    /// <summary>A free-standing unit, as its box (a round or L counter too).</summary>
    public void TakeFree(int xMm, int yMm, int widthMm, int depthMm, int rotationDegrees) =>
        taken.Add(FreeUnitCorners(xMm, yMm, widthMm, depthMm, rotationDegrees));

    /// <summary>The first free place on a wall, wall by wall from the left; null = none.</summary>
    public (int Wall, int FromLeftMm)? OnWall(int widthMm, int depthMm)
    {
        for (var i = 0; i < WallCount; i++)
        {
            var (a, b) = (points[i], points[i + 1]);
            var length = Math.Sqrt(((b.X - a.X) * (b.X - a.X)) + ((b.Y - a.Y) * (b.Y - a.Y)));
            var last = (int)Math.Floor(length + 0.5) - widthMm;
            if (last < 0)
            {
                continue;
            }

            // Right after something that is there, else every 100 mm.
            var ends = taken.SelectMany(t => t).Select(p => (int)Math.Ceiling((((p.X - a.X) * (b.X - a.X)) + ((p.Y - a.Y) * (b.Y - a.Y))) / length - 0.01));
            foreach (var from in ends.Concat(Enumerable.Range(0, (last / 100) + 1).Select(k => k * 100)).Where(f => f >= 0 && f <= last).Distinct().Order())
            {
                var corners = WallUnitCorners(a, b, from, widthMm, depthMm);
                if (IsFree(corners, exceptWall: i))
                {
                    taken.Add(corners);
                    return (i, from);
                }
            }
        }

        return null;
    }

    /// <summary>
    /// The free place on the floor nearest the middle, with an aisle round it when there is one; null = none.
    /// shortcut: looks every 100 mm (coarser in a room over 10 m), so it may miss a gap with less to spare; use a finer step if that is reported.
    /// </summary>
    public (int XMm, int YMm)? OnFloor(int widthMm, int depthMm)
    {
        var known = points.Concat(taken.SelectMany(t => t)).ToList();
        var pad = WallCount < 3 ? widthMm + depthMm + (2 * AisleMm) : 0; // no room yet: beside what is there
        var (x0, x1, y0, y1) = (known.Min(p => p.X) - pad, known.Max(p => p.X) + pad, known.Min(p => p.Y) - pad, known.Max(p => p.Y) + pad);
        var step = Math.Max(100, (int)(Math.Max(x1 - x0, y1 - y0) / 100));
        var (cx, cy) = ((int)((x0 + x1) / 2), (int)((y0 + y1) / 2));
        var (across, down) = ((int)((x1 - x0) / 2 / step), (int)((y1 - y0) / 2 / step));
        var spots = Enumerable.Range(-across, (2 * across) + 1).SelectMany(i => Enumerable.Range(-down, (2 * down) + 1).Select(k => (X: i * step, Y: k * step)))
            .OrderBy(s => ((long)s.X * s.X) + ((long)s.Y * s.Y)).ToList();
        foreach (var aisle in AlwaysAisle ? [AisleMm] : new[] { AisleMm, 0 })
        {
            foreach (var (dx, dy) in spots)
            {
                if (IsFree(FreeUnitCorners(cx + dx, cy + dy, widthMm + (2 * aisle), depthMm + (2 * aisle), 0)))
                {
                    TakeFree(cx + dx, cy + dy, widthMm, depthMm, 0);
                    return (cx + dx, cy + dy);
                }
            }
        }

        return null;
    }

    private bool IsFree(Point[] shape, int exceptWall = -1)
    {
        var (x0, x1, y0, y1) = (shape.Min(p => p.X), shape.Max(p => p.X), shape.Min(p => p.Y), shape.Max(p => p.Y));
        bool Hits(IReadOnlyList<Point> other) =>
            other.Min(p => p.X) < x1 && other.Max(p => p.X) > x0 - 1 && other.Min(p => p.Y) < y1 && other.Max(p => p.Y) > y0 - 1 && Overlap(shape, other);
        return InShop((x0 + x1) / 2, (y0 + y1) / 2)
            && !taken.Any(Hits)
            && !Enumerable.Range(0, WallCount).Any(i => i != exceptWall && Hits([points[i], points[i + 1]]));
    }

    /// <summary>One or two walls have no inside yet: the room side of each of them counts, as units.ts inShop.</summary>
    private bool InShop(double x, double y) => WallCount >= 3
        ? InRoom(x, y)
        : Enumerable.Range(0, WallCount).All(i =>
        {
            var (a, o) = (points[i], Outward(points[i], points[i + 1]));
            return ((x - a.X) * o.X) + ((y - a.Y) * o.Y) < 0;
        });

    /// <summary>Same as plan.ts inRoom; walls that do not meet yet are closed with a straight line.</summary>
    private bool InRoom(double x, double y)
    {
        var inside = false;
        for (var i = 0; i < points.Count; i++)
        {
            var (a, b) = (points[i], points[(i + 1) % points.Count]);
            inside ^= (a.Y > y) != (b.Y > y) && x < ((b.X - a.X) * (y - a.Y) / (b.Y - a.Y)) + a.X;
        }

        return inside;
    }
}
