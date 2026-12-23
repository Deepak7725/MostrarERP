using Mostrar.Domain.Design;
using static Mostrar.Domain.Design.DesignLayout;

namespace Mostrar.Tests.Unit;

/// <summary>
/// Task D.8: the printed sheets use a server copy of the screen's layout maths. These cases are the same as the screen's
/// own tests (frontend site-designer props.test.ts, plan.test.ts), so the PDF puts walls and props where the screen does.
/// </summary>
public class DesignLayoutTests
{
    private static readonly UnitShape Showcase = new(1200, 2100, 600, 900, 900, [450], 0, null, null);

    [Fact]
    public void Finds_the_deck_and_shelves_as_the_screen_does()
    {
        var levels = Levels(Showcase, GlassStyle.Front);
        Assert.Equal(new Level(0, 0, -582, 582, -282, 294, 902, 442), levels[0]);
        Assert.Equal(new Level(1, 0, -580, 580, -262, 280, 1356, 444), levels[1]);
    }

    [Fact]
    public void Boards_on_a_counter_are_levels_lying_on_the_deck()
    {
        var counter = Showcase with { GlassHeightMm = 300, ShelfHeights = [], BoardCount = 2, BoardLengthMm = 500, BoardWidthMm = 400 };
        var levels = Levels(counter, GlassStyle.Box);
        Assert.Equal([0, 1, 2], levels.Select(l => l.BoardNo));
        Assert.Equal(-531.3, levels[1].X0, 0.1);
        Assert.Equal(-31.3, levels[1].X1, 0.1);
        Assert.Equal((-200d, 200d, 922d, 278d), (levels[1].Z0, levels[1].Z1, levels[1].Y, levels[1].Clear));
    }

    [Fact]
    public void A_stepped_deck_puts_one_row_on_each_step_and_a_tilted_one_rises_to_the_back()
    {
        // Task D.15 (same case as props.test.ts): deck z -282 (back) to 294 (front), 120 mm rise.
        var stepped = Levels(Showcase with { Deck = DeckStyle.Stepped, DeckSteps = 3, DeckRiseMm = 120 }, GlassStyle.Front)[0];
        Assert.Equal(442 - 120, stepped.Clear);
        var pieces = Arrange(stepped, 200, 120, 6);
        Assert.Equal([40d, 40, 80, 80, 120, 120], pieces.Select(p => RiseAt(stepped, p.Z)));

        var tilted = Levels(Showcase with { Deck = DeckStyle.Tilted, DeckRiseMm = 120 }, GlassStyle.Front)[0];
        Assert.Equal((0d, 60d, 120d), (RiseAt(tilted, 294), RiseAt(tilted, 6), RiseAt(tilted, -282)));
        Assert.Equal(0, RiseAt(Levels(Showcase, GlassStyle.Front)[0], -282)); // flat
    }

    [Fact]
    public void Spreads_pieces_evenly_front_row_first()
    {
        var pieces = Arrange(Levels(Showcase, GlassStyle.Front)[1], 200, 120, 7);
        Assert.Equal(7, pieces.Count);
        Assert.Equal(4, pieces.Count(p => p.Z == pieces[0].Z));
        Assert.True(pieces[0].Z > pieces[6].Z);
        Assert.Equal([-435, -145, 145, 435], pieces.Take(4).Select(p => p.X));
    }

    [Fact]
    public void Traces_the_CMR_rectangle_and_an_L_shape()
    {
        var rectangle = TracePlan([(18760, 90), (6200, 90), (18760, 90), (6200, 90)]);
        Assert.Equal(new Point(18760, 0), rectangle[1]);
        Assert.Equal(new Point(18760, 6200), rectangle[2]);
        Assert.Equal(new Point(0, 0), rectangle[4]);

        var corners = WallUnitCorners(rectangle[0], rectangle[1], 100, 1490, 600);
        Assert.Equal([new(100, 0), new(1590, 0), new(1590, 600), new(100, 600)], corners);
    }

    [Fact]
    public void The_dimension_chain_adds_up_to_the_wall()
    {
        var chain = DimensionChain(5000, [(100, 1490, 42), (1632, 1490, 0)]);
        Assert.Equal(
            [new(ChainKind.Gap, 0, 100), new(ChainKind.Unit, 100, 1590), new(ChainKind.Pillar, 1590, 1632), new(ChainKind.Unit, 1632, 3122), new(ChainKind.Gap, 3122, 5000)],
            chain);
    }

    [Fact]
    public void Arches_fit_above_the_top_shelf()
    {
        var open = Showcase with { ShelfHeights = [] };
        var round = Arch(open, GlassStyle.Front, UnitTopShape.RoundArch)!;
        Assert.Equal((1164, 582, 1800, 1178, 582), (round.Span, round.Rise, round.Top, round.Spring, round.Radius));
        var shallow = Arch(open, GlassStyle.Front, UnitTopShape.ShallowArch)!;
        Assert.Equal((194, 970), (shallow.Rise, Math.Round(shallow.Radius)));

        // A shelf at 450 leaves 1800 - 40 - (900 + 450 + 12 + 50) = 348 mm for the curve.
        Assert.Equal(348, Arch(Showcase, GlassStyle.Front, UnitTopShape.RoundArch)!.Rise);
        Assert.Null(Arch(Showcase, GlassStyle.Front, UnitTopShape.Flat));
        Assert.Null(Arch(open, GlassStyle.Box, UnitTopShape.RoundArch));
    }

    // Task D.11: the same cases as the screen's scene.test.ts "shapes on the wall".
    private static readonly UnitShape Box = new(600, 600, 300, 0, 0, [], 0, null, null, 1200);

    [Fact]
    public void Cut_out_holes_sit_in_the_opening()
    {
        Assert.Equal(new Point(282, 291), Hole(Box with { Shape = UnitTopShape.Circle }, GlassStyle.None)[0]);
        Assert.Equal(new Point(282, 497.4), Hole(Box with { Shape = UnitTopShape.RoundedRectangle }, GlassStyle.None)[0]);
        Assert.Equal(36, Hole(Box with { Shape = UnitTopShape.Pill }, GlassStyle.None).Count);
        Assert.Empty(Hole(Box with { Shape = UnitTopShape.Circle }, GlassStyle.Box));
        Assert.Empty(Hole(Box with { Shape = UnitTopShape.Hexagon }, GlassStyle.None));
    }

    [Fact]
    public void Hanging_and_hexagon_levels()
    {
        Assert.Equal(1202, Levels(Box, GlassStyle.None)[0].Y);
        var hexagon = Levels(Box with { Shape = UnitTopShape.Hexagon }, GlassStyle.None)[0];
        Assert.Equal((-141d, 141d, 1218d), (hexagon.X0, hexagon.X1, hexagon.Y));
        Assert.Equal(282, HexagonHalfWidthAt(Box, 300));
    }
    [Fact]
    public void Round_oval_and_hexagon_counters_have_their_outline()
    {
        // Task D.16: the plan outline (units.ts outlineOf) and the props' area inside the glass.
        var round = FreeUnitCorners(1000, 1000, 1200, 1200, 0, UnitTopShape.Circle);
        Assert.Equal(OutlinePoints, round.Length);
        Assert.Equal(new Point(1600, 1000), round[0]);
        Assert.Equal(6, FreeUnitCorners(0, 0, 1200, 600, 0, UnitTopShape.Hexagon).Length);
        Assert.Equal(4, FreeUnitCorners(0, 0, 1200, 600, 0, UnitTopShape.RoundArch).Length);

        var oval = new UnitShape(1800, 1000, 900, 700, 300, [], 0, null, null, Shape: UnitTopShape.Oval);
        var deck = Levels(oval, GlassStyle.Box)[0];
        Assert.Equal((-632.2, 632.2, -314d, 314d), (Math.Round(deck.X0, 1), Math.Round(deck.X1, 1), Math.Round(deck.Z0, 1), Math.Round(deck.Z1, 1)));
        var hexagon = Levels(oval with { Shape = UnitTopShape.Hexagon }, GlassStyle.Box)[0];
        Assert.Equal((-447d, 447d, -444d), (hexagon.X0, hexagon.X1, hexagon.Z0));
        Assert.Null(SlopeOf(oval with { Deck = DeckStyle.Tilted }, GlassStyle.Box, 400, -400));
    }

    [Fact]
    public void Niche_panels_and_dikko_rails()
    {
        // Task E.6: the same cases as the screen's (scene.test.ts): a 2 x 2 niche panel framed 60 mm; one prop per opening sits in its middle.
        var niche = new UnitShape(1200, 1200, 450, 0, 1200, [], 0, null, null, FromFloorMm: 900, NichesAcross: 2, NichesDown: 2);
        var cells = NicheCells(niche, GlassStyle.Front);
        Assert.Equal([new Cell(-540, -30, 60, 570), new Cell(30, 540, 60, 570), new Cell(-540, -30, 630, 1140), new Cell(30, 540, 630, 1140)], cells);
        var rows = Levels(niche, GlassStyle.Front);
        Assert.Equal([(0, 960d, 510d), (1, 1530d, 510d)], rows.Select(l => (l.ShelfNo, l.Y, l.Clear)).ToArray());
        Assert.Equal([-285, 285], Arrange(rows[1], 100, 100, 2).Select(p => p.X).ToArray());
        Assert.Empty(NicheCells(niche with { Shape = UnitTopShape.RoundArch }, GlassStyle.Front)); // flat wall units only
        Assert.Empty(NicheCells(niche, GlassStyle.Box));
        Assert.Empty(NicheCells(niche with { NichesAcross = 1, NichesDown = 1 }, GlassStyle.Front));

        // Rails every 50 mm from the deck to the top of the glass (750 + 1200), none on counters or niche panels.
        var dikko = new UnitShape(1490, 2225, 600, 750, 1200, [], 0, null, null, RailGapMm: 50);
        var rails = RailHeights(dikko, GlassStyle.Front);
        Assert.Equal((23, 800, 1900), (rails.Count, rails[0], rails[^1]));
        Assert.Empty(RailHeights(dikko, GlassStyle.Box));
        Assert.Empty(RailHeights(dikko with { RailGapMm = 0 }, GlassStyle.Front));
        Assert.Empty(RailHeights(dikko with { NichesAcross = 2 }, GlassStyle.Front));
    }

    [Fact]
    public void Only_free_standing_counters_keep_an_outline()
    {
        Assert.Equal(UnitTopShape.Oval, SavedShape(UnitTopShape.Oval, GlassStyle.Box, freeStanding: true));
        Assert.Equal(UnitTopShape.Flat, SavedShape(UnitTopShape.Oval, GlassStyle.Box, freeStanding: false));
        Assert.Equal(UnitTopShape.Flat, SavedShape(UnitTopShape.Pill, GlassStyle.AllRound, freeStanding: true));
        Assert.Equal(UnitTopShape.Flat, SavedShape(UnitTopShape.Oval, GlassStyle.Front, freeStanding: true));
        Assert.Equal(UnitTopShape.Circle, SavedShape(UnitTopShape.Circle, GlassStyle.Front, freeStanding: false));
    }

    [Fact]
    public void L_counters_have_two_arms_and_fill_both()
    {
        // Task D.17: the same cases as the screen's (units.test.ts, props.test.ts).
        Assert.Equal(
            [new Point(-1200, -750), new Point(-600, -750), new Point(-600, 150), new Point(1200, 150), new Point(1200, 750), new Point(-1200, 750)],
            FreeUnitCorners(0, 0, 2400, 1500, 0, UnitTopShape.LShape, 600, 600, CornerSide.Left));
        Assert.Equal(new Point(600, -750), FreeUnitCorners(0, 0, 2400, 1500, 0, UnitTopShape.LShape, 600, 600, CornerSide.Right)[1]);

        var ell = new UnitShape(2400, 1200, 1500, 900, 300, [], 0, null, null, Shape: UnitTopShape.LShape, Arm1DepthMm: 600, Arm2DepthMm: 600);
        var deck = Levels(ell, GlassStyle.Box)[0];
        Assert.Equal((-1194d, 1194d, 156d, 744d), (deck.X0, deck.X1, deck.Z0, deck.Z1));
        Assert.Equal(new ArmArea(-1194, -606, -744, 156, -1), deck.Arm2);
        Assert.Equal(new ArmArea(606, 1194, -744, 156, 1), Levels(ell with { Corner = CornerSide.Right }, GlassStyle.Box)[0].Arm2);

        var pieces = Arrange(deck, 200, 150, 10);
        Assert.Equal(10, pieces.Count);
        Assert.Equal(7, pieces.Count(q => q.Z >= deck.Z0));
        Assert.Equal([(-900, -594), (-900, -294), (-900, 6)], pieces.Skip(7));
        Assert.Equal(UnitTopShape.Flat, SavedShape(UnitTopShape.LShape, GlassStyle.Front, freeStanding: true));
        Assert.Equal(UnitTopShape.LShape, SavedShape(UnitTopShape.LShape, GlassStyle.Box, freeStanding: true));
    }

    [Fact]
    public void Floor_border_is_the_room_moved_in_as_the_screen_does()
    {
        // Task D.19 (plan.test.ts insetOutline): a 4,000 × 3,000 room, and a room with a 120° corner, 300 mm border.
        var box = InsetOutline([new(0, 0), new(4000, 0), new(4000, 3000), new(0, 3000)], 300);
        Assert.Equal([new(300, 300), new(3700, 300), new(3700, 2700), new(300, 2700)], box.Select(p => new Point(Math.Round(p.X), Math.Round(p.Y))));
        var slanted = InsetOutline([.. TracePlan([(4000, 120), (2000, 60), (4000, 120), (2000, 60)]).Take(4)], 300);
        Assert.Equal(300, Math.Round(slanted[1].Y - 0));
    }

    [Fact]
    public void Dikko_rows_hang_on_the_rails_and_follow_the_spacing_as_the_screen_does()
    {
        // Task E.7: same cases as props.test.ts "Dikko board rows".
        var dikko = new UnitShape(1490, 2225, 600, 750, 1200, [150, 500, 850], 0, null, null, RailGapMm: 50);
        var rows = Levels(dikko, GlassStyle.Front).Where(l => l.Hang).ToList();
        Assert.Equal([(1, 900.0, 350.0), (2, 1250.0, 350.0), (3, 1600.0, 350.0)], rows.Select(l => (l.ShelfNo, l.Y, l.Clear)));
        Assert.Equal([(-545, -216), (-182, -216), (182, -216), (545, -216)], Arrange(rows[0], 100, 100, 4));
        Assert.Equal([-180, -60, 60, 180], Arrange(rows[1], 100, 100, 4, new(null, null, 20)).Select(q => q.X));
        Assert.Equal([-627, -209, 209, 627], Arrange(rows[1], 100, 100, 4, new(50, 50, null)).Select(q => q.X));
        Assert.DoesNotContain(Levels(dikko with { RailGapMm = 0 }, GlassStyle.Front), l => l.Hang);
    }

    [Fact]
    public void Bases_spread_across_the_deck_and_sub_bases_across_their_base()
    {
        var counter = Showcase with { GlassHeightMm = 300, ShelfHeights = [] };
        BaseSize[] bases = [new(0, 600, 600, 150, 3, 60), new(1, 120, 120, 80, 1, 40), new(1, 150, 130, 60, 1, 40), new(0, 500, 300, 40, 1, 40)];
        var tiers = BaseTiers(counter, GlassStyle.Box, bases);
        Assert.Equal([1, 1, 1, 4, 2, 3], tiers.Select(t => t.BaseNo));
        Assert.Equal([-264.7, -264.7, -264.7, 314.7, -354.7, -189.7], tiers.Select(t => Math.Round(t.X, 1)));
        Assert.Equal([902d, 952, 1002, 902, 1052, 1052], tiers.Select(t => t.Bottom)); // tiers of 50 on the deck at 902
        Assert.Equal([600d, 480, 360, 500, 120, 150], tiers.Select(t => t.WidthMm));
        Assert.Empty(BaseTiers(counter, GlassStyle.Box, []));
    }

    /// <summary>Task E.8c: same numbers as bases.test.ts "by hand".</summary>
    [Fact]
    public void Bases_moved_by_hand_and_their_tops_are_levels()
    {
        var counter = Showcase with { GlassHeightMm = 300, ShelfHeights = [] };
        BaseSize[] bases = [new(0, 400, 300, 100, 1, 40, FromLeftMm: 0), new(1, 100, 100, 50, 1, 40)];
        Assert.Equal([-394d, -394], BaseTiers(counter, GlassStyle.Box, bases).Select(t => t.X));
        var levels = Levels(counter, GlassStyle.Box, bases);
        var tops = levels.Where(l => l.BaseNo > 0).Select(l => (l.BaseNo, l.X0, l.X1, l.Y, l.Clear));
        Assert.Equal([(1, -594d, -194d, 1002d, 198d), (2, -444d, -344d, 1052d, 148d)], tops);
        Assert.Equal(2, levels.Single(l => l.Matches(0, 0, 2)).BaseNo);
        Assert.Equal(0, levels.Single(l => l.Matches(0, 0)).BaseNo); // the deck, not a base top
    }

    /// <summary>Task F.36: same numbers as bases.test.ts "on a shelf".</summary>
    [Fact]
    public void Bases_on_a_shelf_stand_there_with_its_room_and_leave_the_deck_as_it_was()
    {
        var showcase = Showcase with { ShelfHeights = [400, 800] };
        BaseSize deckBase = new(0, 300, 200, 100, 1, 40);
        var alone = BaseTiers(showcase, GlassStyle.Front, [deckBase]);
        BaseSize[] bases = [deckBase, new(0, 400, 200, 60, 1, 40, Shelf: 1), new(2, 100, 100, 50, 1, 40), new(0, 100, 100, 50, 1, 40, Shelf: 5), new(4, 50, 50, 50, 1, 40)];
        var tiers = BaseTiers(showcase, GlassStyle.Front, bases);
        Assert.Equal(alone[0], tiers[0]); // a base on a shelf takes no room on the deck
        Assert.Equal([1, 2, 3], tiers.Select(t => t.BaseNo)); // shelf 5 is gone: base 4 and its sub-base are left out
        var levels = Levels(showcase, GlassStyle.Front, bases);
        var shelf = levels.Single(l => l.Matches(1, 0));
        Assert.Equal((shelf.Y, (shelf.Z0 + shelf.Z1) / 2), (tiers[1].Bottom, tiers[1].Z));
        var top = levels.Single(l => l.BaseNo == 2);
        Assert.Equal((shelf.Y + 60, shelf.Clear - 60), (top.Y, top.Clear));
        Assert.Equal(shelf.Clear - 110, levels.Single(l => l.BaseNo == 3).Clear);
        Assert.Equal("Shelf", ShelfProblem(showcase, GlassStyle.Front, bases, 3)?.Property);
        Assert.Null(ShelfProblem(showcase, GlassStyle.Front, bases, 1));
        Assert.Equal("HeightMm", ShelfProblem(showcase, GlassStyle.Front, [new(0, 400, 200, 350, 1, 40, Shelf: 1), new(1, 100, 100, 50, 1, 40)], 0)?.Property);
        Assert.Equal("WidthMm", ShelfProblem(showcase, GlassStyle.Front, [new(0, 800, 200, 50, 1, 40, Shelf: 1), new(0, 800, 200, 50, 1, 40, Shelf: 1)], 0)?.Property);
        Assert.Equal("FromLeftMm", ShelfProblem(showcase, GlassStyle.Front, [new(0, 200, 200, 50, 1, 40, 0, 1), new(0, 200, 200, 50, 1, 40, 100, 1)], 1)?.Property);
        Assert.Equal("Shelf", ShelfProblem(showcase with { RailGapMm = 50 }, GlassStyle.Front, [bases[1]], 0)?.Property);
        Assert.Empty(BaseTiers(showcase with { RailGapMm = 50 }, GlassStyle.Front, [bases[1]]));
    }

    /// <summary>Task F.36, review: the same rules as bases.ts baseWarnings and overlaps.ts for sub-bases, niche dividers and a rail gap left on a niche panel.</summary>
    [Fact]
    public void Sub_bases_and_niche_openings_are_checked_on_a_shelf()
    {
        var showcase = Showcase with { ShelfHeights = [400, 800] };
        BaseSize parent = new(0, 400, 200, 60, 1, 40, Shelf: 1);
        Assert.Equal("WidthMm", ShelfProblem(showcase, GlassStyle.Front, [parent, new(1, 500, 100, 50, 1, 40)], 1)?.Property);
        Assert.Equal("FromLeftMm", ShelfProblem(showcase, GlassStyle.Front, [parent, new(1, 100, 100, 50, 1, 40, 350)], 1)?.Property);
        Assert.Equal("FromLeftMm", ShelfProblem(showcase, GlassStyle.Front, [parent, new(1, 100, 100, 50, 1, 40, 0), new(1, 100, 100, 50, 1, 40, 50)], 2)?.Property);
        Assert.Null(ShelfProblem(showcase, GlassStyle.Front, [parent, new(1, 100, 100, 50, 1, 40, 0), new(1, 100, 100, 50, 1, 40, 200)], 2));
        Assert.Null(ShelfProblem(showcase, GlassStyle.Front, [parent with { Shelf = 0 }, new(1, 500, 100, 50, 1, 40)], 1)); // the deck is not checked, so old designs open and save

        var niches = Showcase with { BaseHeightMm = 300, GlassHeightMm = 0, ShelfHeights = [], NichesAcross = 2, NichesDown = 3, RailGapMm = 50 };
        Assert.Null(ShelfProblem(niches, GlassStyle.Front, [parent with { WidthMm = 300, FromLeftMm = 100 }], 0)); // no rails on a niche panel
        Assert.Equal("FromLeftMm", ShelfProblem(niches, GlassStyle.Front, [parent with { WidthMm = 300 }], 0)?.Property); // spread = across the divider
    }
}
