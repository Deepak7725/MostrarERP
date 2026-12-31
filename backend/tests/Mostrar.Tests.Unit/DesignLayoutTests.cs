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
    public void A_shelf_look_makes_its_level_shallower_and_a_standing_panel_moves_its_back_forward()
    {
        // Task K.2 (the same numbers as the screen's own test).
        var unit = new UnitShape(1490, 2225, 600, 750, 1200, [400, 800], 0, null, null);
        (int, double, double)[] Depths(UnitShape u, GlassStyle glass) => [.. Levels(u, glass).Select(l => (l.ShelfNo, l.Z0, l.Z1))];
        Assert.Equal([(0, -282d, 294d), (1, -262d, 280d), (2, -262d, 280d)], Depths(unit, GlassStyle.Front));
        Assert.Equal([(0, -282d, 294d), (1, -262d, 138d), (2, -232d, 280d)],
            Depths(unit with { Looks = [new(1, false, 400), new(2, true, null)] }, GlassStyle.Front));
        // Both on one shelf: the depth is measured from where the back was; a depth past the shelf's front changes nothing.
        Assert.Equal([(0, -252d, 294d), (1, -232d, 138d), (2, -262d, 280d)],
            Depths(unit with { Looks = [new(0, true, null), new(1, true, 400), new(2, false, 600)] }, GlassStyle.Front));

        // A glass counter follows the same rule; boards stay where they are, and bases stand in the middle of what is left.
        var counter = new UnitShape(2000, 1050, 500, 900, 150, [], 2, 500, 400, Looks: [new(0, true, null)]);
        Assert.Equal([(0, -214d, 244d), (0, -200d, 200d), (0, -200d, 200d)], Depths(counter, GlassStyle.Box));
        Assert.Equal(15, BaseTiers(counter, GlassStyle.Box, [new BaseSize(0, 300, 200, 50, 1, 40)]).Single().Z);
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
        Assert.Equal([new Cell(-540, -30, 60, 570), new Cell(30, 540, 60, 570, 1), new Cell(-540, -30, 630, 1140, 2), new Cell(30, 540, 630, 1140, 3)], cells);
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

    /// <summary>Task K.5: joined openings are one box, each box is a level with its own number, and bad joins are named.</summary>
    [Fact]
    public void Joined_niche_boxes_are_levels_of_their_own()
    {
        var niche = new UnitShape(1200, 1200, 450, 0, 1200, [], 0, null, null, FromFloorMm: 900, NichesAcross: 2, NichesDown: 2);
        Assert.Equal(4, Levels(niche with { Merges = [] }, GlassStyle.Front).Count);
        var joined = niche with { Merges = [new(0, 0, 1, 2)] };
        Assert.Equal([(0, -540d, 540d, 960d, 510d), (2, -540d, -30d, 1530d, 510d), (3, 30d, 540d, 1530d, 510d)],
            Levels(joined, GlassStyle.Front).Select(l => (l.ShelfNo, l.X0, l.X1, l.Y, l.Clear)).ToArray());
        Assert.Equal((570 * 2) - 60d, Levels(niche with { Merges = [new(0, 1, 2, 1)] }, GlassStyle.Front).Single(l => l.ShelfNo == 1).Clear);

        Assert.Null(NicheMerge.Problem([new(0, 0, 1, 2), new(1, 0, 1, 2)], 1, 2, 2));
        Assert.Contains("overlaps", NicheMerge.Problem([new(0, 0, 1, 2), new(0, 1, 2, 1)], 1, 2, 2), StringComparison.Ordinal);
        foreach (var bad in new NicheMerge[] { new(0, 0, 1, 1), new(1, 0, 2, 1), new(0, 1, 1, 2), new(-1, 0, 2, 1), new(0, 0, 0, 3), new(int.MaxValue, 0, 2, 2) })
        {
            Assert.NotNull(NicheMerge.Problem([bad], 0, 2, 2));
        }

        Assert.Equal("FromLeftMm", ShelfProblem(joined, GlassStyle.Front, [new(0, 300, 200, 50, 1, 40, 900)], 0)?.Property); // box 0 is checked like the others
        Assert.Null(ShelfProblem(joined, GlassStyle.Front, [new(0, 800, 200, 50, 1, 40)], 0));
    }

    /// <summary>Task K.3: turned and raised things take their true place; what stands on a turned base turns with it.</summary>
    [Fact]
    public void Things_arranged_by_hand()
    {
        var showcase = Showcase with { ShelfHeights = [400, 800] };
        var shelf = Levels(showcase, GlassStyle.Front).Single(l => l.ShelfNo == 1);
        var depth = shelf.Z1 - shelf.Z0;
        BaseSize b = new(0, 400, 200, 50, 1, 40, FromLeftMm: 100, Shelf: 1, FromFrontMm: 0, TurnDegrees: 90, RaiseMm: 100);
        var tier = BaseTiers(showcase, GlassStyle.Front, [b]).Single();
        Assert.Equal((shelf.X0 + 300, shelf.Z1 - 100, shelf.Y + 100, 90), (tier.X, tier.Z, tier.Bottom, tier.TurnDegrees));

        // Turned a quarter its 400 mm go front to back, 100 mm past the front; further back it fits; raised too high it does not.
        Assert.Equal("FromLeftMm", ShelfProblem(showcase, GlassStyle.Front, [b], 0)?.Property);
        b = b with { FromFrontMm = 100 };
        Assert.True(depth >= 400);
        Assert.Null(ShelfProblem(showcase, GlassStyle.Front, [b], 0));
        Assert.Equal("HeightMm", ShelfProblem(showcase, GlassStyle.Front, [b with { RaiseMm = 350 }], 0)?.Property);
        // Side by side the footprints count, not the widths in a row: 400 + 200 mm across where the turned one takes 200.
        Assert.Null(ShelfProblem(showcase, GlassStyle.Front, [b, new(0, 200, 200, 50, 1, 40, 400, 1)], 1));
        Assert.Equal("FromLeftMm", ShelfProblem(showcase, GlassStyle.Front, [b, new(0, 200, 200, 50, 1, 40, 300, 1)], 1)?.Property);
        // On the deck only what uses the new fields is checked.
        Assert.Null(ShelfProblem(showcase, GlassStyle.Front, [new(0, 9000, 200, 50, 1, 40)], 0));
        Assert.Equal("FromLeftMm", ShelfProblem(showcase, GlassStyle.Front, [new(0, 9000, 200, 50, 1, 40, RaiseMm: 10)], 0)?.Property);

        // Its top: 50 + 100 mm less room; a row of two on it runs front to back.
        var top = Levels(showcase, GlassStyle.Front, [b]).Single(l => l.BaseNo == 1);
        Assert.Equal(shelf.Clear - 150, top.Clear);
        var two = Arrange(top, 100, 100, 2);
        Assert.Equal(two[0].X, two[1].X);
        Assert.NotEqual(two[0].Z, two[1].Z);
        // A sub-base turns with it.
        var sub = BaseTiers(showcase, GlassStyle.Front, [b, new(1, 100, 100, 20, 1, 40, 0, TurnDegrees: 300)])[1];
        Assert.Equal((Math.Round(top.Turned!.Value.X), 30), (Math.Round(sub.X), sub.TurnDegrees));

        // Pieces: a turned one at the edge, one too tall on its step, one in place.
        PiecePlace at = new((int)shelf.X0 + 60, 0, 0, 50);
        Assert.Null(PieceProblem(shelf, 100, 100, 200, at));
        Assert.Contains("past the edge", PieceProblem(shelf, 100, 100, 200, at with { Turn = 45 }), StringComparison.Ordinal);
        Assert.Contains("Too tall", PieceProblem(shelf, 100, 100, 200, at with { RaiseMm = 300 }), StringComparison.Ordinal);
        var row = Levels(showcase with { RailGapMm = 50 }, GlassStyle.Front).First(l => l.Hang);
        Assert.Contains("hangs", PieceProblem(row, 100, 100, 200, at), StringComparison.Ordinal);
        Assert.Null(PieceProblem(row, 100, 100, 200, at with { X = 0, Turn = 90, RaiseMm = 0 }));
    }

    /// <summary>Task K.2b: a shaped niche has less room at its sides, and a round one a raised, narrower floor (geometry.ts nicheBody, overlaps.ts).</summary>
    [Fact]
    public void What_stands_in_a_curved_niche_stays_under_the_curve()
    {
        var flat = new UnitShape(600, 600, 450, 0, 600, [], 0, null, null, FromFloorMm: 900, Merges: []);
        Level In(UnitTopShape shape) => Levels(flat with { Shape = shape }, GlassStyle.Front).Single();
        (double, double, double) Room(UnitTopShape shape) => (Math.Round(In(shape).X1, 2), Math.Round(In(shape).Y, 2), Math.Round(In(shape).Clear, 2));
        Assert.Equal((282, 902, 580), Room(UnitTopShape.Flat));
        Assert.Equal((282, 902, 540), Room(UnitTopShape.RoundArch)); // to the crown, 40 mm under the top
        Assert.Equal((169.2, 974.4, 507.6), Room(UnitTopShape.Circle)); // on a floor a fifth of the radius up
        Assert.Equal(Room(UnitTopShape.Circle), Room(UnitTopShape.Pill));
        Assert.Equal((248.16, 934.92, 547.08), Room(UnitTopShape.RoundedRectangle));

        // Tall in the middle fits; the same at the side, turned or on a step, pokes through.
        string? Piece(UnitTopShape shape, int height, PiecePlace at) => PieceProblem(In(shape), 100, 100, height, at);
        Assert.Null(Piece(UnitTopShape.RoundArch, 400, new(0, 0, 45, 100)));
        Assert.Contains("curve", Piece(UnitTopShape.RoundArch, 400, new(150, 0, 0, 100)), StringComparison.Ordinal);
        Assert.Null(Piece(UnitTopShape.Flat, 400, new(150, 0, 0, 100)));
        Assert.Contains("curve", Piece(UnitTopShape.RoundArch, 400, new(-200, 0, 45)), StringComparison.Ordinal);
        Assert.Null(Piece(UnitTopShape.RoundArch, 300, new(-200, 0, 45)));
        Assert.Null(Piece(UnitTopShape.RoundArch, 200, new(232, 0, 90))); // against the straight side
        Assert.Contains("past the edge", Piece(UnitTopShape.Circle, 50, new(130, 0, 90)), StringComparison.Ordinal);
        Assert.Contains("curve", Piece(UnitTopShape.Hexagon, 570, new(0, 0, 45)), StringComparison.Ordinal); // its floor is the bottom panel
        Assert.Null(Piece(UnitTopShape.Hexagon, 450, new(0, 0, 45)));

        // Bases placed by hand and what stands on them; a plain base is never refused, as on every deck.
        var arch = flat with { Shape = UnitTopShape.RoundArch };
        BaseSize b = new(0, 200, 200, 300, 1, 40, FromLeftMm: 0, FromFrontMm: 0);
        Assert.Contains("curve", ShelfProblem(arch, GlassStyle.Front, [b with { RaiseMm = 100 }], 0)?.Message, StringComparison.Ordinal);
        Assert.Null(ShelfProblem(arch, GlassStyle.Front, [b with { FromLeftMm = 182, RaiseMm = 100 }], 0));
        Assert.Null(ShelfProblem(arch, GlassStyle.Front, [b with { FromFrontMm = null, HeightMm = 500 }], 0));
        BaseSize low = b with { HeightMm = 100 };
        Assert.Null(ShelfProblem(arch, GlassStyle.Front, [low], 0));
        Assert.Contains("curve", ShelfProblem(arch, GlassStyle.Front, [low, new(1, 100, 100, 250, 1, 40, FromLeftMm: 0)], 0)?.Message, StringComparison.Ordinal);
        var top = Levels(arch, GlassStyle.Front, [low]).Single(l => l.BaseNo == 1);
        Assert.Contains("curve", PieceProblem(top, 100, 100, 250, new(-232, 100, 90)), StringComparison.Ordinal);
        Assert.Null(PieceProblem(top, 100, 100, 250, new(-132, 100, 90)));

        // A niche case's boxes are straight: each box's own sides and top count, joined or split again.
        var split = flat with { WidthMm = 1200, HeightMm = 1200, GlassHeightMm = 1200, NichesAcross = 2, NichesDown = 2, Merges = [] };
        Level Box(NicheMerge? joined, int no) => Levels(joined is { } m ? split with { Merges = [m] } : split, GlassStyle.Front).Single(l => l.ShelfNo == no);
        Assert.Null(PieceProblem(Box(new(0, 0, 1, 2), 0), 800, 100, 400, new(0, 0, 0, 100)));
        Assert.NotNull(PieceProblem(Box(null, 0), 800, 100, 400, new(0, 0, 0, 100)));
        Assert.Null(PieceProblem(Box(new(0, 0, 2, 1), 0), 100, 100, 900, new(-285, 0, 0, 100)));
        Assert.Contains("Too tall", PieceProblem(Box(null, 0), 100, 100, 900, new(-285, 0, 0, 100)), StringComparison.Ordinal);
    }

    /// <summary>A niche of a shop made before the counters (Merges null) is laid out as it always was: these are the numbers of the release before task K.2b.</summary>
    [Theory]
    [InlineData(UnitTopShape.Flat, 282, 902)]
    [InlineData(UnitTopShape.RoundArch, 282, 902)]
    [InlineData(UnitTopShape.Circle, 282, 902)]
    [InlineData(UnitTopShape.Hexagon, 141, 918)]
    public void An_older_niche_keeps_its_layout(UnitTopShape shape, double half, double y)
    {
        var level = Assert.Single(Levels(new UnitShape(600, 600, 450, 0, 600, [], 0, null, null, FromFloorMm: 900, Shape: shape), GlassStyle.Front));
        Assert.Equal((-half, half, y, 598, null), (level.X0, level.X1, level.Y, level.Clear, level.Curve));
        if (shape == UnitTopShape.Circle)
        {
            Assert.Equal([(-141, 6), (141, 6)], Arrange(level, 200, 150, 2));
            Assert.Null(PieceProblem(level, 200, 150, 300, new(-150, 6, 0, 100)));
        }
    }

    /// <summary>Task K.6: room for one unit after another, clear of what is there, the doorway and the corners.</summary>
    [Fact]
    public void Places_units_in_a_room()
    {
        (int, int)[] room = [(4000, 90), (3000, 90), (4000, 90), (3000, 90)];
        var placer = new RoomPlacer(room);
        placer.TakeOnWall(0, 1000, 900, RoomPlacer.DoorwayMm); // a door
        Assert.Equal((0, 0), placer.OnWall(1000, 600));
        Assert.Equal((0, 1900), placer.OnWall(1000, 600));
        Assert.Equal((0, 2900), placer.OnWall(1000, 600));
        // The next wall starts where the first one's last unit ends.
        Assert.Equal((1, 600), placer.OnWall(1000, 600));
        Assert.Null(placer.OnWall(4100, 600));
        Assert.Equal((2000, 1500), new RoomPlacer(room).OnFloor(1000, 600));
        // A second counter keeps an aisle while there is one; a full room has no place.
        var small = new RoomPlacer(room);
        Assert.NotNull(small.OnFloor(3000, 2000));
        Assert.Null(small.OnFloor(3000, 2000));
        // No walls yet: beside each other.
        var open = new RoomPlacer([]);
        Assert.NotEqual(open.OnFloor(1000, 600), open.OnFloor(1000, 600));
    }
}
