using System.Globalization;
using System.Security;
using System.Text;
using System.Text.RegularExpressions;
using Mostrar.Application.Design;
using Mostrar.Domain.Design;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;
using static Mostrar.Domain.Design.DesignLayout;

namespace Mostrar.Infrastructure.Documents;

/// <summary>Everything the shop design sheets show (built by <c>Design.ShopDesignSheets</c>).</summary>
internal sealed record ShopDesignPrint(
    ShopDesignDto Design, ShopDesignOptionsDto Options, string Company, byte[]? Logo, IReadOnlyList<byte[]> Snapshots,
    IReadOnlyDictionary<long, byte[]> PropPhotos, string Date, LengthUnit Unit = LengthUnit.Mm);

/// <summary>
/// The shop design sheets (task D.8, docs/06 §8): wall elevation and prop layout on A3 landscape, the customer's design
/// sheet on A4 portrait. Drawings are SVG made here in mm (vector, so they stay sharp when printed), with the layout maths
/// of <see cref="DesignLayout"/> so walls and props stand where the screen shows them. No sheet shows a price.
/// </summary>
internal static partial class ShopDesignPdf
{
    private const string GlassFill = "#eaf0f4";
    private const string GlassLine = "#9aaebd";
    private const string MirrorFill = "#d5dde3";
    private const string LightLine = "#e0a82e";
    private const int FreeGapMm = 400;

    public static byte[] Render(ShopDesignPrint m, ShopDesignSheet sheet)
    {
        ArgumentNullException.ThrowIfNull(m);
        Pdf.EnsureReady();
        var title = sheet switch
        {
            ShopDesignSheet.WallElevation => m.Design.IsCounter ? "Front view" : "Wall elevation",
            ShopDesignSheet.PropLayout => "Prop layout",
            _ => "Design sheet",
        };
        var d = new Data(m);
        return Document.Create(doc => doc.Page(page =>
        {
            var a3 = sheet != ShopDesignSheet.DesignSheet;
            page.Size(a3 ? PageSizes.A3.Landscape() : PageSizes.A4);
            page.Margin(12, Unit.Millimetre);
            page.DefaultTextStyle(s => s.FontFamily(Pdf.Sans).FontSize(9).FontColor(Pdf.Ink).LineHeight(1.25f));
            page.Header().Element(c => Header(c, m, title, d.ThemeName));
            page.Content().PaddingTop(5, Unit.Millimetre).Element(c =>
            {
                switch (sheet)
                {
                    case ShopDesignSheet.WallElevation:
                        WallElevation(c, d);
                        break;
                    case ShopDesignSheet.PropLayout:
                        PropLayout(c, d);
                        break;
                    default:
                        DesignSheet(c, d);
                        break;
                }
            });
            page.Footer().Element(c => Footer(c, m));
        }))
        .WithMetadata(new DocumentMetadata { Title = $"{title} {m.Design.Number} Rev {m.Design.Revision}", Author = m.Company, Creator = "Mostrar ERP" })
        .GeneratePdf();
    }

    // ---------------------------------------------------------------- page frame

    private static void Header(IContainer container, ShopDesignPrint m, string title, string? theme)
    {
        var x = m.Design;
        container.BorderBottom(0.6f).BorderColor(Pdf.GoldLine).PaddingBottom(3, Unit.Millimetre).Row(row =>
        {
            row.RelativeItem().Column(col =>
            {
                if (m.Logo is not null)
                {
                    col.Item().Height(9, Unit.Millimetre).AlignLeft().Image(m.Logo).FitHeight();
                }
                else
                {
                    col.Item().Text(m.Company).FontFamily(Pdf.Display).FontSize(15);
                }

                col.Item().PaddingTop(1.5f, Unit.Millimetre).Text(Join(" · ", x.PartyName, x.Showroom, x.FloorName)).FontSize(9.5f).SemiBold();
            });
            row.RelativeItem().AlignRight().Column(col =>
            {
                col.Item().AlignRight().Text(title).FontFamily(Pdf.Display).FontSize(19).LineHeight(1);
                col.Item().PaddingTop(1.5f, Unit.Millimetre).AlignRight()
                    .Text($"{x.Number} · Rev {x.Revision} · {m.Date}").FontFamily(Pdf.Mono).FontSize(8.5f);
                if (theme is not null)
                {
                    col.Item().AlignRight().Text("Theme: " + theme).FontSize(8.5f).FontColor(Pdf.Gold);
                }
            });
        });
    }

    private static void Footer(IContainer container, ShopDesignPrint m) =>
        container.PaddingTop(2, Unit.Millimetre).Row(row =>
        {
            row.RelativeItem().Text($"Sizes in {LengthUnits.Name(m.Unit)}. " + m.Company).FontSize(7).FontColor(Pdf.Ink3);
            row.AutoItem().Text(t =>
            {
                t.DefaultTextStyle(s => s.FontSize(7).FontColor(Pdf.Ink3));
                t.Span("Page ");
                t.CurrentPageNumber();
                t.Span(" of ");
                t.TotalPages();
            });
        });

    private static IContainer Heading(IContainer container) =>
        container.PaddingBottom(1.5f, Unit.Millimetre).DefaultTextStyle(s => s.FontFamily(Pdf.Display).FontSize(12));

    // ---------------------------------------------------------------- sheets

    /// <summary>Task K.2: a counter designed on its own has no walls or room: its sheets show the unit itself from the front, filling the page.</summary>
    private static void FrontView(ColumnDescriptor col, Data d, float heightMm, bool sizes)
    {
        foreach (var u in d.Print.Design.FreeUnits)
        {
            col.Item().Element(Heading).Text($"{u.Name.ToUpperInvariant()} · {Len(u.WidthMm, d.Print.Unit)} × {Len(u.HeightMm, d.Print.Unit)} × {Len(u.DepthMm, d.Print.Unit)} {LengthUnits.Name(d.Print.Unit)}");
            if (u.FromFloorMm is { } up)
            {
                col.Item().PaddingBottom(1.5f, Unit.Millimetre).Text($"Hangs {Len(up, d.Print.Unit)} {LengthUnits.Name(d.Print.Unit)} above the floor").FontColor(Pdf.Ink2);
            }

            col.Item().Height(heightMm, Unit.Millimetre).AlignCenter().Svg(d.Strip(u.WidthMm, u.HeightMm + (u.FromFloorMm ?? 0), [], [(u, 0)], elevation: sizes)).FitArea();
        }
    }

    private static void WallElevation(IContainer container, Data d) => container.Column(col =>
    {
        if (d.Print.Design.IsCounter)
        {
            FrontView(col, d, 205, sizes: true);
            return;
        }

        var walls = d.Walls.Where(w => w.LengthMm > 0 && w.HeightMm > 0).ToList();
        if (walls.Count == 0)
        {
            col.Item().Text("Add the walls to print the elevation.").FontColor(Pdf.Ink3);
            return;
        }

        foreach (var wall in walls)
        {
            col.Item().ShowEntire().PaddingBottom(6, Unit.Millimetre).Column(strip =>
            {
                strip.Item().Element(Heading).Text($"{wall.Name.ToUpperInvariant()} ELEVATION · {Len(wall.LengthMm, d.Print.Unit)} {LengthUnits.Name(d.Print.Unit)}");
                strip.Item().Svg(d.Strip(wall.LengthMm, wall.HeightMm, wall.Openings, [.. wall.Units.Select(u => (u, u.FromLeftMm))], elevation: true, finish: wall));
            });
        }
    });

    private static void PropLayout(IContainer container, Data d) => container.Column(col =>
    {
        if (d.Print.Design.IsCounter)
        {
            FrontView(col, d, 205, sizes: false);
        }
        else
        {
            col.Item().Element(Heading).Text("FLOOR PLAN");
            col.Item().Height(205, Unit.Millimetre).Svg(d.FloorPlan()).FitArea();
        }

        foreach (var wall in d.Walls.Where(w => w.Units.Count > 0 && w.LengthMm > 0 && w.HeightMm > 0))
        {
            col.Item().ShowEntire().PaddingTop(6, Unit.Millimetre).Column(strip =>
            {
                strip.Item().Element(Heading).Text($"{wall.Name.ToUpperInvariant()} · {Len(wall.LengthMm, d.Print.Unit)} {LengthUnits.Name(d.Print.Unit)}");
                strip.Item().Svg(d.Strip(wall.LengthMm, wall.HeightMm, wall.Openings, [.. wall.Units.Select(u => (u, u.FromLeftMm))], elevation: false));
            });
        }

        // Counters and islands side by side, as many rows as they need.
        var rows = d.Print.Design.IsCounter ? [] : d.FreeRows();
        for (var i = 0; i < rows.Count; i++)
        {
            var row = rows[i];
            var first = i == 0;
            col.Item().ShowEntire().PaddingTop(6, Unit.Millimetre).Column(strip =>
            {
                if (first)
                {
                    strip.Item().Element(Heading).Text("COUNTERS AND ISLANDS");
                }

                strip.Item().Svg(d.Strip(row.Length, row.Height, [], row.Units, elevation: false));
            });
        }

        var key = d.ProductKey();
        if (key.Count > 0)
        {
            col.Item().ShowEntire().PaddingTop(6, Unit.Millimetre).BorderTop(0.6f).BorderColor(Pdf.Line).PaddingTop(3, Unit.Millimetre).Column(k =>
            {
                k.Item().Element(Heading).Text("PRODUCT KEY");
                k.Item().Table(t =>
                {
                    t.ColumnsDefinition(c =>
                    {
                        c.RelativeColumn();
                        c.RelativeColumn();
                        c.RelativeColumn();
                    });
                    foreach (var (type, codes) in key)
                    {
                        t.Cell().PaddingVertical(1, Unit.Millimetre).PaddingRight(4, Unit.Millimetre).Text(text =>
                        {
                            text.Span(type).SemiBold();
                            text.Span("  " + codes).FontFamily(Pdf.Mono).FontSize(8).FontColor(Pdf.Ink2);
                        });
                    }
                });
                k.Item().PaddingTop(2, Unit.Millimetre).Text("Props are drawn as outlines at their real size.").FontSize(7.5f).FontColor(Pdf.Ink3);
            });
        }
    });

    private static void DesignSheet(IContainer container, Data d) => container.Column(col =>
    {
        var x = d.Print.Design;
        col.Item().PaddingTop(8, Unit.Millimetre).Column(cover =>
        {
            cover.Item().Text(x.IsShared ? x.FloorName : x.PartyName).FontFamily(Pdf.Display).FontSize(26); // task K.4: a ready-made counter has no customer
            if (!x.IsShared)
            {
                cover.Item().Text(Join(" · ", x.Showroom, x.FloorName)).FontSize(13).FontColor(Pdf.Ink2);
            }

            cover.Item().PaddingTop(6, Unit.Millimetre).Table(t =>
            {
                t.ColumnsDefinition(c =>
                {
                    c.ConstantColumn(35, Unit.Millimetre);
                    c.RelativeColumn();
                });
                void Detail(string label, string? value)
                {
                    if (value is null)
                    {
                        return;
                    }

                    t.Cell().PaddingVertical(1, Unit.Millimetre).Text(label).FontColor(Pdf.Ink2);
                    t.Cell().PaddingVertical(1, Unit.Millimetre).Text(value);
                }

                Detail("Design", $"{x.Number} · Revision {x.Revision}");
                Detail("Date", d.Print.Date);
                Detail("Salesperson", x.AssignedTo);
                Detail("Theme", d.ThemeName);
            });
        });

        foreach (var snapshot in d.Print.Snapshots)
        {
            col.Item().ShowEntire().PaddingTop(6, Unit.Millimetre).Height(115, Unit.Millimetre).AlignCenter().Image(snapshot).FitArea();
        }

        col.Item().PageBreak();
        if (x.IsCounter)
        {
            FrontView(col, d, 150, sizes: true);
        }
        else
        {
            col.Item().Element(Heading).Text("FLOOR PLAN");
            col.Item().Height(150, Unit.Millimetre).Svg(d.FloorPlan()).FitArea();
        }

        var totals = d.PropTotals();
        col.Item().PaddingTop(8, Unit.Millimetre).Element(Heading).Text(totals.Any(r => r.Prop.StartsWith("Standing backdrop", StringComparison.Ordinal)) ? "PROPS, BASES, TRAYS AND BACKDROPS" : "PROPS, BASES AND TRAYS");
        if (totals.Count == 0)
        {
            col.Item().Text("No props, bases or trays placed yet.").FontColor(Pdf.Ink3);
            return;
        }

        col.Item().Table(t =>
        {
            t.ColumnsDefinition(c =>
            {
                c.ConstantColumn(8, Unit.Millimetre);
                c.RelativeColumn(2);
                c.RelativeColumn(1.4f);
                c.ConstantColumn(18, Unit.Millimetre);
            });
            t.Header(h =>
            {
                string[] heads = ["#", "PROP", "COLOURS", "QTY"];
                for (var i = 0; i < heads.Length; i++)
                {
                    var cell = h.Cell().Background(Pdf.Sunken).BorderTop(0.6f).BorderBottom(0.6f).BorderColor(Pdf.LineStrong).Padding(2, Unit.Millimetre);
                    (i == 3 ? cell.AlignRight() : cell).Text(heads[i]).FontFamily(Pdf.Mono).FontSize(6.5f).Medium().LetterSpacing(0.06f).FontColor(Pdf.Ink2);
                }
            });
            for (var i = 0; i < totals.Count; i++)
            {
                var (prop, colours, count, variantId) = totals[i];
                Cell(t).Text((i + 1).ToString(CultureInfo.InvariantCulture)).FontColor(Pdf.Ink3);
                Cell(t).Row(row =>
                {
                    Pdf.Photo(row, variantId is { } v ? d.Print.PropPhotos.GetValueOrDefault(v) : null);
                    row.RelativeItem().Text(prop);
                });
                Cell(t).Text(colours).FontColor(Pdf.Ink2);
                Cell(t).AlignRight().Text(Pdf.Quantity(count));
            }

            t.Cell().ColumnSpan(3).PaddingVertical(2, Unit.Millimetre).PaddingHorizontal(2, Unit.Millimetre).Text("Total props").SemiBold();
            t.Cell().PaddingVertical(2, Unit.Millimetre).PaddingHorizontal(2, Unit.Millimetre).AlignRight().Text(Pdf.Quantity(totals.Sum(r => r.Count))).SemiBold();
        });

        static IContainer Cell(TableDescriptor table) =>
            table.Cell().BorderBottom(0.5f).BorderColor(Pdf.Line).PaddingVertical(1.8f, Unit.Millimetre).PaddingHorizontal(2, Unit.Millimetre);
    });

    // ---------------------------------------------------------------- data and drawings

    private sealed record FreeRow(int Length, int Height, IReadOnlyList<(ShopUnitDto Unit, int FromLeftMm)> Units);

    private sealed class Data
    {
        public Data(ShopDesignPrint print)
        {
            Print = print;
            Walls = print.Design.Walls;
            ThemeName = print.Options.Themes.FirstOrDefault(t => t.Id == print.Design.ThemeId)?.Name;
            var allUnits = Walls.SelectMany(w => w.Units).Concat(print.Design.FreeUnits).ToList();
            var lengths = Walls.Select(w => w.LengthMm).Concat(FreeRowsRaw(print.Design.FreeUnits, int.MaxValue).Select(r => r.Length)).DefaultIfEmpty(1000);
            var heights = Walls.Select(w => w.HeightMm).Concat(allUnits.Select(u => u.HeightMm + (print.Design.IsCounter ? u.FromFloorMm ?? 0 : 0))).DefaultIfEmpty(1000);
            MaxLength = lengths.Max();

            // One scale for every strip: each SVG is as wide as the longest wall, so all fill the page width alike.
            // Tall, short walls widen the span so no strip is taller than a page.
            // A counter on its own (task K.2) has a drawing just as wide as itself.
            var span = print.Design.IsCounter ? MaxLength : Math.Max(MaxLength, heights.Max() * 2.4);
            Fs = Math.Max(40, Math.Max(span, heights.Max()) / 150);
            PadLeft = Fs * 3;
            Span = span + PadLeft + (Fs * 2);
        }

        public ShopDesignPrint Print { get; }

        public IReadOnlyList<ShopWallDto> Walls { get; }

        public string? ThemeName { get; }

        private int MaxLength { get; }

        private double Span { get; }

        private double Fs { get; }

        private double PadLeft { get; }

        private GlassStyle GlassOf(ShopUnitDto u) =>
            Enum.TryParse<GlassStyle>(Print.Options.UnitTypes.FirstOrDefault(t => t.Id == u.UnitTypeId)?.Glass, out var g) ? g : GlassStyle.Front;

        private DesignPropDto? Prop(long id) => Print.Options.Props.FirstOrDefault(p => p.Id == id);

        private string TypeName(long id) => Print.Options.PropTypes.FirstOrDefault(t => t.Id == id)?.Name ?? "Props";

        private static UnitShape Shape(ShopUnitDto u) =>
            new(u.WidthMm, u.HeightMm, u.DepthMm, u.BaseHeightMm, u.GlassHeightMm, u.ShelfHeights, u.BoardCount, u.BoardLengthMm, u.BoardWidthMm,
                u.FromFloorMm ?? 0, Enum.Parse<UnitTopShape>(u.TopShape), Enum.Parse<DeckStyle>(u.DeckStyle), u.DeckSteps, u.DeckRiseMm,
                u.Arm1DepthMm, u.Arm2DepthMm, Enum.Parse<CornerSide>(u.CornerSide), u.RailGapMm, u.NichesAcross, u.NichesDown,
                [.. (u.ShelfLooks ?? []).Select(l => new LevelLook(l.Shelf, l.BackPanel != nameof(BackPanel.None), l.DepthMm))],
                u.NicheMerges?.Select(m => new NicheMerge(m.Row, m.Column, m.Rows, m.Columns)).ToList());

        public List<FreeRow> FreeRows() => FreeRowsRaw(Print.Design.FreeUnits, MaxLength);

        private static List<FreeRow> FreeRowsRaw(IReadOnlyList<ShopUnitDto> units, int maxLength)
        {
            List<FreeRow> rows = [];
            List<(ShopUnitDto, int)> current = [];
            var at = 0;
            foreach (var u in units)
            {
                if (current.Count > 0 && at + u.WidthMm > maxLength)
                {
                    rows.Add(new(at - FreeGapMm, current.Max(c => c.Item1.HeightMm), current));
                    (current, at) = ([], 0);
                }

                current.Add((u, at));
                at += u.WidthMm + FreeGapMm;
            }

            if (current.Count > 0)
            {
                rows.Add(new(at - FreeGapMm, current.Max(c => c.Item1.HeightMm), current));
            }

            return rows;
        }

        /// <summary>
        /// One wall (or a row of counters) from the front, to the common scale. The elevation adds section names, base and glass
        /// heights and the dimension chain; the prop layout adds the props as outlines and a label under each unit.
        /// </summary>
        public string Strip(int lengthMm, int heightMm, IReadOnlyList<ShopOpeningDto> openings, IReadOnlyList<(ShopUnitDto Unit, int FromLeftMm)> units, bool elevation, ShopWallDto? finish = null)
        {
            var fs = Fs;
            var above = units.Select(u => OpenPanelTop(u.Unit) - heightMm).Append(0).Max(); // task K.2: room for a panel on an open deck
            var top = (fs * 3.4) + above;
            var floor = top + heightMm;
            var bottom = floor + (elevation ? fs * 5.6 : fs * 5.4);
            double Y(double up) => floor - up;
            var svg = new SvgWriter(-PadLeft, 0, Span, bottom, fs);

            var hangs = Print.Design.IsCounter ? units[0].Unit.FromFloorMm ?? 0 : 0; // a niche on the wall: its own height and the one below it, apart
            if (elevation)
            {
                svg.Rect(0, top, lengthMm, heightMm - hangs, "none", Pdf.LineStrong, fs * 0.06);
            }

            if (finish is not null)
            {
                Finish(svg, finish, Y);
            }

            foreach (var o in openings)
            {
                var oTop = o.HeightMm is { } h ? o.FromFloorMm + h : heightMm;
                var entrance = o.Type == nameof(OpeningType.Entrance);
                svg.Rect(o.FromLeftMm, Y(oTop), o.WidthMm, oTop - o.FromFloorMm, Pdf.Sunken, entrance ? Pdf.Gold : Pdf.Ink3, fs * 0.05, dashed: true);
                var cx = o.FromLeftMm + (o.WidthMm / 2.0);
                var cy = Y((o.FromFloorMm + oTop) / 2.0);
                if (entrance)
                {
                    svg.Text(cx, cy, "ENTRANCE", Pdf.Gold, Fit(fs * 1.1, "ENTRANCE", o.WidthMm), bold: true);
                    var a = fs * 0.6;
                    svg.Polygon([new(cx - a, cy + (fs * 0.6)), new(cx + a, cy + (fs * 0.6)), new(cx, cy + (fs * 1.5))], Pdf.Gold);
                }
                else
                {
                    var label = (o.Name ?? o.Type).ToUpperInvariant();
                    svg.Text(cx, cy, label, Pdf.Ink3, Fit(fs * 0.8, label, o.WidthMm));
                }
            }

            foreach (var (u, left) in units)
            {
                DrawUnit(svg, u, left, Y, elevation);
            }

            svg.Line(-PadLeft * 0.6, floor, lengthMm + (fs * 1.5), floor, Pdf.Ink, fs * 0.1);

            if (elevation)
            {
                Sections(svg, units, top - above);
                Chain(svg, lengthMm, units, floor);
                svg.Text(-fs * 1.6, top + ((heightMm - hangs) / 2.0), Len(heightMm - hangs, Print.Unit), Pdf.Ink, fs * 0.85, rotate: true, mono: true);
            }

            if (hangs > 0)
            {
                var text = Len(hangs, Print.Unit);
                svg.Line(0, floor, 0, Y(hangs), Pdf.Ink3, fs * 0.03);
                svg.Text(-fs * 1.6, Y(hangs / 2.0), text, Pdf.Ink, Fit(fs * 0.85, text, hangs), rotate: true, mono: true);
            }

            return svg.ToString();
        }

        /// <summary>Task D.18: a fluted or panelled stretch, full wall height (the false ceiling was dropped in D.20).</summary>
        private void Finish(SvgWriter svg, ShopWallDto wall, Func<double, double> y)
        {
            var top = (double)wall.HeightMm;
            if (!Enum.TryParse<WallPanelStyle>(wall.PanelStyle, out var style) || style == WallPanelStyle.None)
            {
                return;
            }

            var (cols, rows) = PanelGrid(style, wall.PanelWidthMm, (int)top, wall.PanelSizeMm);
            var (w, h) = (wall.PanelWidthMm / (double)cols, top / rows);
            svg.Rect(wall.PanelFromLeftMm, y(top), wall.PanelWidthMm, top, "none", Pdf.Ink3, Fs * 0.05);
            for (var c = 0; c < cols; c++)
            {
                var x = wall.PanelFromLeftMm + (c * w);
                if (style == WallPanelStyle.Fluted)
                {
                    svg.Line(x + (w / 2), y(0), x + (w / 2), y(top), Pdf.Line, Fs * 0.04);
                    svg.Line(x, y(0), x, y(top), Pdf.Ink3, Fs * 0.04);
                    continue;
                }

                for (var r = 0; r < rows; r++)
                {
                    var inset = Math.Min(w, h) * 0.12;
                    svg.Rect(x + inset, y((r + 1) * h) + inset, w - (inset * 2), h - (inset * 2), "none", Pdf.Ink3, Fs * 0.04);
                }
            }
        }

        /// <summary>Task D.14: gap round each drawer front, and how far a light strip sits under its shelf (mm).</summary>
        private const int DrawerGap = 8;
        private const int LightBelow = 12;

        private void DrawUnit(SvgWriter svg, ShopUnitDto u, int left, Func<double, double> floorY, bool elevation)
        {
            var fs = Fs;
            var (w, h, b) = (u.WidthMm, u.HeightMm, Math.Min(u.BaseHeightMm, u.HeightMm));
            var glass = GlassOf(u);
            var g = Math.Max(0, Math.Min(u.GlassHeightMm, h - b));
            var centre = left + (w / 2.0);
            var shape = Shape(u);
            var lift = shape.FromFloorMm;
            double y(double up) => floorY(up + lift); // task D.11: a hanging unit is drawn that much higher
            var hexagon = IsWallType(glass) && shape.Shape == UnitTopShape.Hexagon;
            string Outline(IEnumerable<Point> points) =>
                "M" + string.Join(" L", points.Select(p => $"{SvgWriter.N(centre + p.X)},{SvgWriter.N(y(p.Y))}")) + " Z";

            if (hexagon)
            {
                svg.Path(Outline(Hexagon(w / 2.0, 0, h)), "#ffffff", Pdf.Ink, fs * 0.07);
                if (u.MirrorBack)
                {
                    svg.Path(Outline(HexagonInner(shape)), MirrorFill, "none", 0);
                }
            }
            else
            {
                svg.Rect(left, y(h), w, h, "#ffffff", Pdf.Ink, fs * 0.07);
                if (b > 0)
                {
                    svg.Rect(left, y(b), w, b, Pdf.Sunken, Pdf.Ink, fs * 0.05);
                }

                if (g > 0 && NicheCells(shape, glass).Count == 0)
                {
                    var inset = IsWallType(glass) ? Panel : Glass;
                    svg.Rect(left + inset, y(b + g), w - (2 * inset), g, GlassFill, GlassLine, fs * 0.03);
                }

                if (u.MirrorBack && Opening(shape, glass) is { } m)
                {
                    // Task D.14: a mirror back, marked with two short diagonal glints in its top-left corner.
                    svg.Rect(centre + m.X0, y(m.Y1), m.X1 - m.X0, m.Y1 - m.Y0, MirrorFill, "none", 0);
                    var k = Math.Min(m.X1 - m.X0, m.Y1 - m.Y0) * 0.2;
                    foreach (var shift in new[] { 0.3, 0.9 })
                    {
                        svg.Line(centre + m.X0 + (k * shift), y(m.Y1 - (k * (shift + 0.9))), centre + m.X0 + (k * (shift + 0.9)), y(m.Y1 - (k * shift)), GlassLine, fs * 0.05);
                    }
                }

                if (u.DrawerCount > 0 && b >= ShopUnit.MinDrawerBaseMm)
                {
                    // Task D.14: drawers in one row across the base, each with a handle near its top.
                    var dw = (double)w / u.DrawerCount;
                    for (var i = 0; i < u.DrawerCount; i++)
                    {
                        var x0 = left + (i * dw);
                        svg.Rect(x0 + DrawerGap, y(b - DrawerGap), dw - (2 * DrawerGap), b - (2 * DrawerGap), "none", Pdf.Ink2, fs * 0.04);
                        var hw = Math.Min(120, dw * 0.4);
                        svg.Line(x0 + ((dw - hw) / 2), y(b - Math.Min(50, b * 0.3)), x0 + ((dw + hw) / 2), y(b - Math.Min(50, b * 0.3)), Pdf.Ink, fs * 0.1);
                    }
                }
            }

            if (Levels(shape, glass) is [{ Slope: { } slope }, ..])
            {
                // Task D.15: the deck seen from the front: a tilted tray as one band, steps as risers (tallest at the back drawn first).
                var inner = InnerWidth(shape, glass);
                for (var i = Math.Max(1, slope.Steps); i >= 1; i--)
                {
                    var rise = slope.Rise * i / Math.Max(1, slope.Steps);
                    svg.Rect(centre - (inner / 2.0), y(b + rise), inner, rise, Pdf.GoldSoft, Pdf.GoldLine, fs * 0.04);
                }
            }

            void StandingPanels()
            {
                foreach (var look in u.ShelfLooks ?? [])
                {
                    if (Levels(shape, glass).FirstOrDefault(l => l.Matches(look.Shelf, 0)) is { } level)
                    {
                        StandingPanel(svg, look.BackPanel, centre + level.X0, level.X1 - level.X0, level.Y, double.IsFinite(level.Clear) ? level.Clear : OpenAirMm, floorY);
                    }
                }
            }

            if (NicheCells(shape, glass).Count == 0)
            {
                StandingPanels();
            }

            // Task K.2: the strip above level n lights it: under shelf n + 1, or along the top for the highest level.
            bool Lit(int level) => u.ShelfLooks?.FirstOrDefault(l => l.Shelf == level)?.Lit ?? u.LitShelves;
            var shelves = u.ShelfHeights.Where(s => s > 0 && b + s < h).ToList();
            foreach (var (i, s) in shelves.Index())
            {
                var half = hexagon ? HexagonHalfWidthAt(shape, b + s) : w / 2.0;
                svg.Line(centre - half, y(b + s), centre + half, y(b + s), Pdf.Ink2, fs * 0.04, dashed: true);
                if (Lit(i))
                {
                    // Task D.14: the light strip just under the shelf.
                    svg.Line(centre - half + Panel, y(b + s - LightBelow), centre + half - Panel, y(b + s - LightBelow), LightLine, fs * 0.08);
                }
            }

            var boxes = shape.Merges is null ? [] : NicheCells(shape, glass);
            if (boxes.Count == 0 && Lit(shelves.Count) && !hexagon && (Opening(shape, glass)?.Y1 ?? (g > 0 ? b + g : (double?)null)) is { } lightTop)
            {
                svg.Line(left + Panel, y(lightTop - LightBelow), left + w - Panel, y(lightTop - LightBelow), LightLine, fs * 0.08);
            }

            // Task E.6: Dikko rails as thin lines across the back; a niche panel's frame filled round its openings (glass in each).
            foreach (var r in RailHeights(shape, glass))
            {
                svg.Line(left + Panel, y(r), left + w - Panel, y(r), Pdf.Ink2, fs * 0.05);
            }

            if (NicheCells(shape, glass) is { Count: > 0 } cells)
            {
                string Box(double x0, double x1, double y0, double y1) =>
                    $"M{SvgWriter.N(x0)},{SvgWriter.N(y(y0))} L{SvgWriter.N(x1)},{SvgWriter.N(y(y0))} L{SvgWriter.N(x1)},{SvgWriter.N(y(y1))} L{SvgWriter.N(x0)},{SvgWriter.N(y(y1))} Z ";
                svg.Path(Box(left, left + w, b, h) + string.Concat(cells.Select(c => Box(centre + c.X0, centre + c.X1, c.Y0, c.Y1))), Pdf.Line, Pdf.Ink2, fs * 0.04, evenOdd: true);
                foreach (var c in cells.Where(_ => g > 0))
                {
                    svg.Rect(centre + c.X0, y(c.Y1), c.X1 - c.X0, c.Y1 - c.Y0, GlassFill, GlassLine, fs * 0.03);
                }

                StandingPanels(); // on top of the openings, which are filled just above
                foreach (var c in boxes.Where(c => Lit(c.Box))) // task K.5: each box has its own light
                {
                    svg.Line(centre + c.X0, y(c.Y1 - LightBelow), centre + c.X1, y(c.Y1 - LightBelow), LightLine, fs * 0.08);
                }
            }

            if (hexagon)
            {
                svg.Path(Outline(HexagonInner(shape)), "none", Pdf.GoldLine, ArchTrim);
            }
            else if (Hole(shape, glass) is { Count: > 0 } hole && Opening(shape, glass) is { } o)
            {
                // Task D.11: the front panel around the hole filled, gold trim along the hole.
                var frame = $"M{SvgWriter.N(centre + o.X0)},{SvgWriter.N(y(o.Y0))} L{SvgWriter.N(centre + o.X1)},{SvgWriter.N(y(o.Y0))} L{SvgWriter.N(centre + o.X1)},{SvgWriter.N(y(o.Y1))} L{SvgWriter.N(centre + o.X0)},{SvgWriter.N(y(o.Y1))} Z ";
                svg.Path(frame + Outline(hole), Pdf.Line, "none", 0, evenOdd: true);
                svg.Path(Outline(hole), "none", Pdf.GoldLine, ArchTrim);
            }

            if (Arch(shape, glass, Enum.Parse<UnitTopShape>(u.TopShape)) is { } arch)
            {
                // Corners above the curve filled, gold trim along it (task D.10).
                var (x0, x1, ys, r) = (left + Panel, left + w - Panel, y(arch.Spring), arch.Radius);
                svg.Path($"M{SvgWriter.N(x0)},{SvgWriter.N(y(arch.Top))} L{SvgWriter.N(x0)},{SvgWriter.N(ys)} A{SvgWriter.N(r)},{SvgWriter.N(r)} 0 0 1 {SvgWriter.N(x1)},{SvgWriter.N(ys)} L{SvgWriter.N(x1)},{SvgWriter.N(y(arch.Top))} Z", Pdf.Line, "none", 0);
                svg.Path($"M{SvgWriter.N(x0)},{SvgWriter.N(ys)} A{SvgWriter.N(r)},{SvgWriter.N(r)} 0 0 1 {SvgWriter.N(x1)},{SvgWriter.N(ys)}", "none", Pdf.GoldLine, ArchTrim);
            }

            var (bl, bw) = (u.BoardLengthMm ?? 0, u.BoardWidthMm ?? 0);
            foreach (var c in BoardCentres(shape, glass))
            {
                if (IsWallType(glass))
                {
                    svg.Rect(centre + c - (bl / 2.0), y(b + bw), bl, bw, Pdf.GoldSoft, Pdf.GoldLine, fs * 0.04);
                }
                else
                {
                    svg.Rect(centre + c - (bl / 2.0), y(b + 2 + Board), bl, Board, Pdf.GoldSoft, Pdf.GoldLine, fs * 0.04);
                }
            }

            // Task E.8a: bases and sub-bases seen from the front, one block per tier (level heights include the lift).
            var bases = (u.Bases ?? []).Select(x => new BaseSize(x.OnBase, x.WidthMm, x.DepthMm, x.HeightMm, x.Tiers, x.StepMm, x.FromLeftMm, x.Shelf,
                x.FromFrontMm, x.TurnDegrees, x.RaiseMm)).ToList();
            // Task K.3: the step under a raised thing, as wide as it.
            void Step(double x, double width, double bottom, int raise)
            {
                if (raise > 0)
                {
                    svg.Rect(centre + x - (width / 2), floorY(bottom + raise), width, raise, Pdf.Sunken, Pdf.GoldLine, fs * 0.04);
                }
            }

            var tiers = BaseTiers(shape, glass, bases);
            foreach (var t in bases.Any(b => b.IsFreelyPlaced) ? [.. tiers.OrderBy(t => t.Bottom).ThenBy(t => t.Z)] : tiers)
            {
                var wide = HalfFootprint(t.WidthMm, t.DepthMm, t.TurnDegrees).X * 2;
                if (t.WidthMm == bases[t.BaseNo - 1].WidthMm)
                {
                    Step(t.X, wide, t.Bottom - bases[t.BaseNo - 1].RaiseMm, bases[t.BaseNo - 1].RaiseMm);
                }

                svg.Rect(centre + t.X - (wide / 2), floorY(t.Bottom + t.HeightMm), wide, t.HeightMm, Pdf.GoldSoft, Pdf.GoldLine, fs * 0.04);
            }

            // Task E.9: trays seen from the front (back rows first). 21 Dec 2026: a standing tray is drawn as tall as it stands; a
            // group with From left is packed from there; trays may lie on a base's top.
            var trayLevels = Levels(shape, glass, bases);
            var trays = (u.Trays ?? []).SelectMany(t => trayLevels.FirstOrDefault(l => l.Matches(t.Shelf, 0, t.OnBase)) is { } level
                    ? (t.Positions?.Select(q => (q.X, q.Z, q.Turn, q.RaiseMm, t.HeightMm))
                        ?? TrayPlaces(level, t.WidthMm, t.DepthMm, t.HeightMm, t.Standing, t.FromLeftMm, t.Count, t.FromFrontMm).Select(q => (q.X, q.Z, Turn: level.Turned?.Degrees ?? 0, RaiseMm: 0, q.HeightMm)))
                        .Select(q => (q.X, q.Z, level.Y, q.HeightMm, q.RaiseMm, W: HalfFootprint(t.WidthMm, t.DepthMm, q.Turn).X * 2))
                    : []).OrderBy(q => q.Z).ToList();
            foreach (var (x, _, ly, th, raise, tw) in trays)
            {
                Step(x, tw, ly, raise);
                svg.Rect(centre + x - (tw / 2), floorY(ly + raise + th), tw, th, Pdf.GoldSoft, Pdf.GoldLine, fs * 0.04);
            }

            if (u.PillarAfterMm > 0)
            {
                svg.Rect(left + w, floorY(h), u.PillarAfterMm, h, Pdf.Line, Pdf.Ink2, fs * 0.04);
            }

            // The props as outlines, back rows first so the front ones cover them. The elevation leaves them out (they have their own
            // sheet), but a counter on its own shows them with its sizes (task K.2).
            var levels = Levels(shape, glass, bases);
            var pieces = elevation && !Print.Design.IsCounter ? [] : u.Placements.SelectMany(p =>
            {
                var prop = Prop(p.PropId);
                var level = levels.FirstOrDefault(l => l.Matches(p.Shelf, p.Board, p.OnBase));
                if (prop is null || level is null)
                {
                    return [];
                }

                var at = p.Positions?.Select(q => new PiecePlace(q.X, q.Z, q.Turn, q.RaiseMm))
                    ?? Arrange(level, prop.LengthMm, prop.WidthMm, p.Quantity, new(p.MarginLeftMm, p.MarginRightMm, p.GapMm)).Select(q => new PiecePlace(q.X, q.Z, level.Turned?.Degrees ?? 0));
                // Task D.17: the front view shows an L counter's arm 1 only.
                return at.Where(q => level.Arm2 is null || q.Z >= level.Z0)
                    .Select(q => (q.X, q.Z, Raise: q.RaiseMm, Y: level.Y + RiseAt(level, q.Z) + q.RaiseMm, W: HalfFootprint(prop.LengthMm ?? 100, prop.WidthMm ?? 100, q.Turn).X * 2, H: prop.HeightMm ?? 100));
            }).OrderBy(q => q.Z).ToList();
            foreach (var q in pieces)
            {
                Step(q.X, q.W, q.Y - q.Raise, q.Raise);
                svg.Rect(centre + q.X - (q.W / 2.0), floorY(q.Y + q.H), q.W, q.H, "#ffffff", Pdf.Ink2, fs * 0.035); // level heights already include the lift
            }

            var code = u.Code ?? u.Name;
            if (elevation)
            {
                if (!Print.Design.IsCounter)
                {
                    svg.Text(centre, y(h) + (fs * 1.1), code, Pdf.Ink3, Fit(fs * 0.75, code, w), mono: true);
                }

                if (b > 0)
                {
                    svg.Text(left + (fs * 0.8), y(b / 2.0), Len(b, Print.Unit), Pdf.Ink2, Math.Min(fs * 0.7, b * 0.5), rotate: true, mono: true);
                }

                if (g > 0)
                {
                    svg.Text(left + (fs * 0.8), y(b + (g / 2.0)), Len(g, Print.Unit), Pdf.Ink2, fs * 0.7, rotate: true, mono: true);
                }

                if (!Print.Design.IsCounter) // its height already stands beside it, as the wall's does
                {
                    svg.Text(left + w - (fs * 0.8), y(h / 2.0), Len(h, Print.Unit), Pdf.Ink, fs * 0.7, rotate: true, mono: true);
                }

                return;
            }

            svg.Text(centre, floorY(pieces.Select(q => q.Y + q.H).Append(h + lift).Append(OpenPanelTop(u)).Max()) - (fs * 0.6), code, Pdf.Gold, Fit(fs * 1.05, code, w), bold: true, mono: true);
            var lines = PropLabel(u);
            for (var i = 0; i < lines.Count; i++)
            {
                svg.Text(centre, floorY(0) + (fs * (1.3 + (i * 1.1))), lines[i], i == 0 ? Pdf.Ink : Pdf.Ink2, Fit(fs * 0.8, lines[i], w + u.PillarAfterMm), bold: i == 0);
            }
        }

        /// <summary>Task K.2 (region.ts OPEN_AIR_MM): the opening counted above an open deck with no glass or lid over it.</summary>
        private const double OpenAirMm = 400;

        /// <summary>A standing panel is 90% as high as its opening (region.ts panelShapes).</summary>
        private const double PanelShare = 0.9;

        /// <summary>How high the panels standing in the open air reach above the floor; 0 = none.</summary>
        private double OpenPanelTop(ShopUnitDto u) => Levels(Shape(u), GlassOf(u))
            .Where(l => !double.IsFinite(l.Clear) && l.BoardNo == 0 && (u.ShelfLooks ?? []).Any(k => k.Shelf == l.ShelfNo && k.BackPanel != nameof(BackPanel.None)))
            .Select(l => l.Y + (OpenAirMm * PanelShare)).DefaultIfEmpty(0).Max();

        /// <summary>
        /// Task K.2: the panel standing against the back of a level, drawn simply: one arch, three arches or a row of upright lines.
        /// shortcut: the sheets show the kind of panel, not its exact size or colour; copy the screen's sizes if Mostrar cuts panels from this sheet.
        /// </summary>
        private void StandingPanel(SvgWriter svg, string panel, double left, double width, double bottom, double clear, Func<double, double> y)
        {
            var height = clear * PanelShare;
            var (count, each) = panel switch
            {
                nameof(BackPanel.Arch) => (1, Math.Min(width * 0.6, height * 1.2)),
                nameof(BackPanel.ThreeArches) => (3, Math.Min(width * 0.28, height * 0.8)),
                nameof(BackPanel.Fluted) => ((int)Math.Clamp(width / 50, 8, 60), 0),
                _ => (0, 0d),
            };
            if (count == 0 || height <= 0 || width <= 0)
            {
                return;
            }

            if (panel == nameof(BackPanel.Fluted))
            {
                svg.Rect(left, y(bottom + height), width, height, Pdf.GoldSoft, Pdf.GoldLine, Fs * 0.04);
                for (var i = 1; i < count; i++)
                {
                    var x = left + (width * i / count);
                    svg.Line(x, y(bottom), x, y(bottom + height), Pdf.GoldLine, Fs * 0.03);
                }

                return;
            }

            for (var i = 0; i < count; i++)
            {
                var x0 = left + (width * (i + 0.5) / count) - (each / 2);
                var r = Math.Min(each / 2, height);
                string N(double v) => SvgWriter.N(v);
                svg.Path($"M{N(x0)},{N(y(bottom))} L{N(x0)},{N(y(bottom + height - r))} A{N(each / 2)},{N(r)} 0 0 1 {N(x0 + each)},{N(y(bottom + height - r))} L{N(x0 + each)},{N(y(bottom))} Z",
                    Pdf.GoldSoft, Pdf.GoldLine, Fs * 0.05);
            }
        }

        /// <summary>
        /// One line per prop ("Necklace bust x 48"), at most three; or "NECKLACE" / "2 boards x 4 props" when every prop stands on
        /// the boards (as on today's sheet).
        /// </summary>
        public List<string> PropLabel(ShopUnitDto u)
        {
            if (u.Placements.Count == 0)
            {
                return [];
            }

            if (u.BoardCount > 0 && u.Placements.All(p => p.Board > 0))
            {
                var total = u.Placements.Sum(p => p.Quantity);
                var types = string.Join(" + ", u.Placements.Select(p => Prop(p.PropId)?.PropTypeId).OfType<long>().Distinct().Select(TypeName)).ToUpperInvariant();
                var each = total % u.BoardCount == 0 ? $"{u.BoardCount} boards x {total / u.BoardCount} props" : $"{u.BoardCount} boards, {total} props";
                return [types.Length > 0 ? types : "PROPS", each];
            }

            var groups = u.Placements.GroupBy(p => p.PropId).Select(g => (Prop: Prop(g.Key), Count: g.Sum(p => p.Quantity))).OrderByDescending(g => g.Count).ToList();
            var sameName = groups.GroupBy(g => g.Prop?.ProductName).Any(g => g.Count() > 1);
            List<string> lines = [.. groups.Take(3).Select(g =>
                $"{(g.Prop is null ? "Prop" : sameName ? $"{g.Prop.ProductName} {g.Prop.VariantLabel}" : g.Prop.ProductName)} x {g.Count}")];
            if (groups.Count > 3)
            {
                lines.Add($"+ {groups.Count - 3} more");
            }

            return lines;
        }

        /// <summary>Section names above the units: neighbours with the same name share one bracket (as on today's sheet).</summary>
        private void Sections(SvgWriter svg, IReadOnlyList<(ShopUnitDto Unit, int FromLeftMm)> units, double top)
        {
            var fs = Fs;
            var sorted = units.OrderBy(u => u.FromLeftMm).ToList();
            for (var i = 0; i < sorted.Count;)
            {
                var j = i;
                while (j + 1 < sorted.Count && string.Equals(sorted[j + 1].Unit.Name, sorted[i].Unit.Name, StringComparison.OrdinalIgnoreCase))
                {
                    j++;
                }

                var (from, to) = (sorted[i].FromLeftMm, sorted[j].FromLeftMm + sorted[j].Unit.WidthMm);
                var y = top - (fs * 0.9);
                svg.Line(from, y, to, y, Pdf.GoldLine, fs * 0.05, dashed: true);
                svg.Line(from, y, from, top, Pdf.GoldLine, fs * 0.05);
                svg.Line(to, y, to, top, Pdf.GoldLine, fs * 0.05);
                var name = sorted[i].Unit.Name.ToUpperInvariant();
                svg.Text((from + to) / 2.0, y - (fs * 0.5), name, Pdf.Ink, Fit(fs * 0.85, name, to - from), bold: true);
                i = j + 1;
            }
        }

        /// <summary>The dimension chain under the floor (units, pillars, gaps) and the wall's length; narrow steps drop to a second row.</summary>
        private void Chain(SvgWriter svg, int lengthMm, IReadOnlyList<(ShopUnitDto Unit, int FromLeftMm)> units, double floor)
        {
            var fs = Fs;
            var chain = DimensionChain(lengthMm, units.Select(u => (u.FromLeftMm, u.Unit.WidthMm, u.Unit.PillarAfterMm)));
            var size = fs * 0.7;
            var low = false;
            foreach (var s in units.Count == 0 || Print.Design.IsCounter ? [] : chain) // a counter's one width is the length below
            {
                svg.Line(s.From, floor + (fs * 0.4), s.From, floor + (fs * 1.7), Pdf.Ink3, fs * 0.03);
                var text = Len(s.To - s.From, Print.Unit);
                var narrow = TextWidth(text, size) > (s.To - s.From) * 0.95;
                low = narrow && !low;
                var colour = s.Kind == ChainKind.Unit ? Pdf.Ink : Pdf.Ink3;
                svg.Text((s.From + s.To) / 2.0, floor + (low ? fs * 2.6 : fs * 1.4), text, colour, size, mono: true);
            }

            svg.Line(lengthMm, floor + (fs * 0.4), lengthMm, floor + (fs * 4.6), Pdf.Ink3, fs * 0.03);
            svg.Line(0, floor + (fs * 0.4), 0, floor + (fs * 4.6), Pdf.Ink3, fs * 0.03);
            svg.Line(0, floor + (fs * 4.3), lengthMm, floor + (fs * 4.3), Pdf.Ink3, fs * 0.03);
            svg.Text(lengthMm / 2.0, floor + (fs * 4.0), Len(lengthMm, Print.Unit), Pdf.Ink, fs * 0.8, mono: true);
        }

        /// <summary>The whole shop from above: walls, openings (gold), units in their unit type's colour with their codes.</summary>
        public string FloorPlan()
        {
            var points = TracePlan(Walls.Select(w => (w.LengthMm, w.CornerDegrees)));
            var free = Print.Design.FreeUnits.Select(u => (Corners: FreeUnitCorners(u.XMm, u.YMm, u.WidthMm, u.DepthMm, u.RotationDegrees,
                IsWallType(GlassOf(u)) ? UnitTopShape.Flat : Enum.Parse<UnitTopShape>(u.TopShape), u.Arm1DepthMm, u.Arm2DepthMm, Enum.Parse<CornerSide>(u.CornerSide)), Unit: u)).ToList(); // task D.16: a counter's true outline (D.17: or its L)
            var extent = Walls.Count > 0 || free.Count == 0 ? points : [.. free.SelectMany(f => f.Corners)]; // no walls yet: the plan shows the units
            var xs = extent.Select(p => p.X).ToList();
            var ys = extent.Select(p => p.Y).ToList();
            var (minX, minY, maxX, maxY) = (xs.Min(), ys.Min(), xs.Max(), ys.Max());
            var span = Math.Max(Math.Max(maxX - minX, maxY - minY), 1000);
            var font = span / 45;
            var pad = font * 5;
            var svg = new SvgWriter(minX - pad, minY - pad, maxX - minX + (pad * 2), maxY - minY + (pad * 2), font);

            // Task D.19: the floor's border band and centre inlay, shaded under everything else (the tile checks are left out to keep it readable).
            var room = points.Take(Walls.Count).ToArray();
            if (Print.Design.FloorBorderMm > 0 && room.Length >= 3)
            {
                svg.Polygon(room, Pdf.GoldSoft, "none", 0);
                svg.Polygon(InsetOutline(room, Print.Design.FloorBorderMm), "#ffffff", Pdf.GoldLine, font * 0.04);
            }

            if (Print.Design.FloorInlayMm > 0)
            {
                var (cx, cy, r) = ((minX + maxX) / 2.0, (minY + maxY) / 2.0, Print.Design.FloorInlayMm / 2.0);
                svg.Polygon(Enumerable.Range(0, 48).Select(k => new Point(cx + (r * Math.Cos(k * Math.PI / 24)), cy + (r * Math.Sin(k * Math.PI / 24)))),
                    Pdf.GoldSoft, Pdf.GoldLine, font * 0.04);
            }

            List<(Point[] Corners, ShopUnitDto Unit)> placed = [];
            for (var i = 0; i < Walls.Count; i++)
            {
                var (a, b, wall) = (points[i], points[i + 1], Walls[i]);
                placed.AddRange(wall.Units.Select(u => (WallUnitCorners(a, b, u.FromLeftMm, u.WidthMm, u.DepthMm), u)));
            }

            placed.AddRange(free);
            foreach (var (corners, u) in placed)
            {
                var colour = Print.Options.UnitTypes.FirstOrDefault(t => t.Id == u.UnitTypeId)?.PlanColour ?? Pdf.Line;
                svg.Polygon(corners, colour, Pdf.Ink, font * 0.04, opacity: 0.45);
                // Task D.17: an L's label goes in its corner square, between its outer and inner corners (LOutline points 5 and 2).
                var c = u.TopShape == nameof(UnitTopShape.LShape) && corners.Length == 6
                    ? new Point((corners[2].X + corners[5].X) / 2, (corners[2].Y + corners[5].Y) / 2)
                    : new Point(corners.Average(p => p.X), corners.Average(p => p.Y));
                var label = u.Code ?? u.Name;
                svg.Text(c.X, c.Y + (font * 0.2), label, Pdf.Ink, Math.Min(font * 0.55, Math.Max(u.WidthMm, u.DepthMm) / (label.Length * 0.62)), bold: true, mono: true);
            }

            for (var i = 0; i < Walls.Count; i++)
            {
                var (a, b, wall) = (points[i], points[i + 1], Walls[i]);
                svg.Line(a.X, a.Y, b.X, b.Y, Pdf.Ink, font * 0.18);
                foreach (var o in wall.Openings)
                {
                    var s = Along(a, b, o.FromLeftMm);
                    var e = Along(a, b, o.FromLeftMm + o.WidthMm);
                    svg.Line(s.X, s.Y, e.X, e.Y, Pdf.GoldLine, font * 0.4);
                    if (o.Type == nameof(OpeningType.Entrance))
                    {
                        var m = Along(a, b, o.FromLeftMm + (o.WidthMm / 2.0));
                        var outward = Outward(a, b);
                        // Inside the room, so it never sits on the wall's name outside.
                        svg.Text(m.X - (outward.X * font * 1.2), m.Y - (outward.Y * font * 1.2), "ENTRANCE", Pdf.Gold, font * 0.6, bold: true, rotate: Math.Abs(outward.X) > 0.7);
                    }
                }

                var o2 = Outward(a, b);
                var mid = Along(a, b, wall.LengthMm / 2.0);
                var side = Math.Abs(o2.X) > 0.7;
                var gap = side ? font * 0.8 : font * 2.6;
                var anchor = side ? (o2.X < 0 ? "end" : "start") : "middle";
                var at = new Point(mid.X + (o2.X * gap), mid.Y + (o2.Y * gap));
                svg.Text(at.X, at.Y - (font * 0.3), wall.Name, Pdf.Gold, font * 0.85, bold: true, anchor: anchor);
                svg.Text(at.X, at.Y + (font * 0.75), Len(wall.LengthMm, Print.Unit), Pdf.Ink2, font * 0.7, mono: true, anchor: anchor);
            }

            return svg.ToString();
        }

        /// <summary>Prop type → the codes of the units holding it, consecutive codes joined (C12–C28).</summary>
        public IReadOnlyList<(string Type, string Codes)> ProductKey()
        {
            var units = Walls.SelectMany(w => w.Units).Concat(Print.Design.FreeUnits).ToList();
            return [.. units
                .SelectMany(u => u.Placements.Select(p => Prop(p.PropId)?.PropTypeId).OfType<long>().Distinct().Select(t => (Type: t, Unit: u)))
                .GroupBy(x => x.Type)
                .Select(g => (TypeName(g.Key), Ranges(g.Select(x => x.Unit.Code ?? x.Unit.Name).Distinct())))
                .OrderBy(x => x.Item1, StringComparer.OrdinalIgnoreCase)];
        }

        /// <summary>Pieces by prop and colours, most first (the screen's prop count; D.7 makes one quotation line per row).</summary>
        public IReadOnlyList<(string Prop, string Colours, int Count, long? VariantId)> PropTotals()
        {
            string Colour(long? id) => id is { } c ? Print.Options.Colours.FirstOrDefault(x => x.Id == c)?.Name ?? "?" : Theme.ToLowerInvariant();
            return [.. Walls.SelectMany(w => w.Units).Concat(Print.Design.FreeUnits).SelectMany(u => u.Placements)
                .GroupBy(p => (p.PropId, p.BodyColourId, p.MetalColourId))
                .Select(g =>
                {
                    var prop = Prop(g.Key.PropId);
                    var colours = g.Key.BodyColourId is null && g.Key.MetalColourId is null
                        ? $"{Theme} colours"
                        : $"Body {Colour(g.Key.BodyColourId)} · metal {Colour(g.Key.MetalColourId)}";
                    return (prop is null ? "Prop no longer in the library" : $"{prop.ProductName} · {VariantName(prop)}", colours, g.Sum(p => p.Quantity), prop?.VariantId);
                })
                .OrderByDescending(r => r.Item3).ThenBy(r => r.Item1, StringComparer.OrdinalIgnoreCase)
                .Concat(BaseTotals(Colour)) // task E.8b: bases after the props, the way the quotation counts them
                .Concat(TrayTotals(Colour)) // task E.9
                .Concat(PanelTotals())];
        }

        /// <summary>What a blank colour stands for: a counter on its own has no theme.</summary>
        private string Theme => Print.Design.IsCounter ? "Standard" : "Theme";

        /// <summary>A size that only says the prop's height ("H 22.8 cm", "23") reads in the sheet's unit, like every other size on it (props.ts propName).</summary>
        private string VariantName(DesignPropDto prop) =>
            prop.HeightMm is { } high && HeightOnly().Match(prop.VariantLabel) is { Success: true } m
                && double.TryParse(m.Groups[1].Value, CultureInfo.InvariantCulture, out var said) && new[] { 1, 10, 25.4 }.Any(k => Math.Abs((said * k) - high) < 5)
                ? $"H {Len(high, Print.Unit)} {LengthUnits.Name(Print.Unit)}"
                : prop.VariantLabel;

        /// <summary>Standing panels (task K.2), one row per kind, the way the quotation counts them.</summary>
        private IEnumerable<(string Prop, string Colours, int Count, long? VariantId)> PanelTotals() =>
            Walls.SelectMany(w => w.Units).Concat(Print.Design.FreeUnits).SelectMany(u => u.ShelfLooks ?? [])
                .Select(l => Enum.Parse<BackPanel>(l.BackPanel)).Where(p => p != BackPanel.None)
                .GroupBy(p => p).OrderBy(g => g.Key)
                .Select(g => ($"Standing backdrop: {Sales.DesignQuoteLines.PanelName(g.Key)}", "", g.Count(), (long?)null));

        private IEnumerable<(string Prop, string Colours, int Count, long? VariantId)> TrayTotals(Func<long?, string> colour) =>
            Walls.SelectMany(w => w.Units).Concat(Print.Design.FreeUnits).SelectMany(u => u.Trays ?? [])
                .GroupBy(t => (t.PadType, t.WidthMm, t.DepthMm, t.HeightMm, t.Rows, t.Columns, t.ColourId, t.PadColourId))
                .Select(g => (
                    string.Create(CultureInfo.InvariantCulture, $"Tray · {g.Key.Rows} × {g.Key.Columns} {PadName(g.Key.PadType)}, {g.Key.WidthMm} × {g.Key.DepthMm} × {g.Key.HeightMm} mm"),
                    g.Key.ColourId is null && g.Key.PadColourId is null ? $"{Theme} colours" : $"Tray {colour(g.Key.ColourId)} · pads {colour(g.Key.PadColourId)}",
                    g.Sum(t => t.Count),
                    (long?)null));

        private static string PadName(string pad) => pad switch
        {
            "RingSlot" => "ring slots",
            "EarringPad" => "earring pads",
            _ => "pendant pads",
        };

        private IEnumerable<(string Prop, string Colours, int Count, long? VariantId)> BaseTotals(Func<long?, string> colour) =>
            Walls.SelectMany(w => w.Units).Concat(Print.Design.FreeUnits).SelectMany(u => u.Bases ?? [])
                .GroupBy(b => (b.Shape, b.WidthMm, b.DepthMm, b.HeightMm, b.Tiers, b.ColourId))
                .Select(g => (
                    string.Create(CultureInfo.InvariantCulture, $"Base · {(g.Key.Shape == "Rounded" ? "Rounded corners" : g.Key.Shape)} {g.Key.WidthMm} × {g.Key.DepthMm} × {g.Key.HeightMm} mm{(g.Key.Tiers > 1 ? $", {g.Key.Tiers} tiers" : "")}"),
                    g.Key.ColourId is null ? $"{Theme} colour" : colour(g.Key.ColourId),
                    g.Count(),
                    (long?)null));
    }

    /// <summary>"C12–C28, W4, W5": runs of three or more consecutive codes with the same letters are joined.</summary>
    internal static string Ranges(IEnumerable<string> codes)
    {
        var parsed = codes.Select(c => (Code: c, M: CodePattern().Match(c)))
            .Select(x => (x.Code, Prefix: x.M.Success ? x.M.Groups[1].Value : x.Code, No: x.M.Success ? int.Parse(x.M.Groups[2].Value, CultureInfo.InvariantCulture) : -1))
            .OrderBy(x => x.Prefix, StringComparer.OrdinalIgnoreCase).ThenBy(x => x.No).ToList();
        List<string> output = [];
        for (var i = 0; i < parsed.Count;)
        {
            var j = i;
            while (parsed[i].No >= 0 && j + 1 < parsed.Count && parsed[j + 1].Prefix == parsed[i].Prefix && parsed[j + 1].No == parsed[j].No + 1)
            {
                j++;
            }

            if (j - i >= 2)
            {
                output.Add($"{parsed[i].Code}–{parsed[j].Code}");
            }
            else
            {
                output.AddRange(parsed.Skip(i).Take(j - i + 1).Select(x => x.Code));
            }

            i = j + 1;
        }

        return string.Join(", ", output);
    }

    [GeneratedRegex(@"^([A-Za-z]*)(\d+)$")]
    private static partial Regex CodePattern();

    [GeneratedRegex(@"^\s*(?:h\s*)?([\d.]+)\s*(?:mm|cm|inch|in|"")?\s*$", RegexOptions.IgnoreCase)]
    private static partial Regex HeightOnly();

    /// <summary>A length (whole mm in) as text in the sheet's unit, without the unit name.</summary>
    private static string Len(double mm, LengthUnit unit) => Pdf.Quantity(LengthUnits.Convert(mm, unit));

    private static string Join(string separator, params string?[] parts) => string.Join(separator, parts.Where(p => !string.IsNullOrWhiteSpace(p)));

    /// <summary>A rough text width (Plex is about 0.58 em a character), to shrink labels that would run past their unit.</summary>
    private static double TextWidth(string text, double size) => text.Length * size * 0.58;

    private static double Fit(double size, string text, double width) => Math.Max(size * 0.45, Math.Min(size, width * 0.96 / Math.Max(1, text.Length * 0.58)));

    /// <summary>A small SVG builder in mm.</summary>
    private sealed class SvgWriter
    {
        private readonly StringBuilder sb = new();
        private readonly double dash;

        public SvgWriter(double x, double y, double width, double height, double fontSize)
        {
            dash = fontSize * 0.3;
            sb.Append(CultureInfo.InvariantCulture, $"<svg xmlns='http://www.w3.org/2000/svg' viewBox='{N(x)} {N(y)} {N(width)} {N(height)}'>");
        }

        public void Rect(double x, double y, double w, double h, string fill, string stroke, double width, bool dashed = false)
        {
            if (w <= 0 || h <= 0)
            {
                return;
            }

            sb.Append(CultureInfo.InvariantCulture, $"<rect x='{N(x)}' y='{N(y)}' width='{N(w)}' height='{N(h)}' fill='{fill}' stroke='{stroke}' stroke-width='{N(width)}'{Dash(dashed)}/>");
        }

        public void Line(double x1, double y1, double x2, double y2, string stroke, double width, bool dashed = false) =>
            sb.Append(CultureInfo.InvariantCulture, $"<line x1='{N(x1)}' y1='{N(y1)}' x2='{N(x2)}' y2='{N(y2)}' stroke='{stroke}' stroke-width='{N(width)}'{Dash(dashed)}/>");

        public void Path(string d, string fill, string stroke, double width, bool evenOdd = false) =>
            sb.Append(CultureInfo.InvariantCulture, $"<path d='{d}' fill='{fill}'{(evenOdd ? " fill-rule='evenodd'" : string.Empty)} stroke='{stroke}' stroke-width='{N(width)}'/>");

        public void Polygon(IEnumerable<Point> points, string fill, string? stroke = null, double width = 0, double opacity = 1) =>
            sb.Append(CultureInfo.InvariantCulture,
                $"<polygon points='{string.Join(' ', points.Select(p => $"{N(p.X)},{N(p.Y)}"))}' fill='{fill}' fill-opacity='{N(opacity)}' stroke='{stroke ?? "none"}' stroke-width='{N(width)}'/>");

        public void Text(double x, double y, string text, string fill, double size, bool bold = false, bool mono = false, bool rotate = false, string anchor = "middle")
        {
            var family = mono ? Pdf.Mono : Pdf.Sans;
            var turn = rotate ? $" transform='rotate(-90 {N(x)} {N(y)})'" : string.Empty;
            sb.Append(CultureInfo.InvariantCulture,
                $"<text x='{N(x)}' y='{N(y + (size * 0.35))}' font-family='{family}' font-size='{N(size)}'{(bold && !mono ? " font-weight='600'" : string.Empty)} fill='{fill}' text-anchor='{anchor}'{turn}>{SecurityElement.Escape(text)}</text>");
        }

        public override string ToString() => sb + "</svg>";

        private string Dash(bool dashed) => dashed ? $" stroke-dasharray='{N(dash)} {N(dash * 0.7)}'" : string.Empty;

        public static string N(double value) => value.ToString("0.##", CultureInfo.InvariantCulture);
    }
}
