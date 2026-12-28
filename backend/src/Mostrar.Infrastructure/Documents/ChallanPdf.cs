using System.Globalization;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace Mostrar.Infrastructure.Documents;

/// <summary>A job card on the challan with what is on it: "Counter set · 120 × 45 × 90 · Navy velvet", "2 Nos".</summary>
internal sealed record ChallanPrintJob(string Number, string Title, IReadOnlyList<(string Text, string Quantity, byte[]? Photo)> Components);

/// <summary>Everything the delivery challan PDF shows, already formatted (built by <c>Dispatch.ChallanDocuments</c>). No prices.</summary>
internal sealed record ChallanPrint(
    PrintBlock Seller,
    byte[]? Logo,
    byte[]? Signature,
    string Number,
    PrintBlock Customer,
    PrintBlock? DeliverTo,
    IReadOnlyList<(string Label, string Value)> Details,
    IReadOnlyList<ChallanPrintJob> Jobs,
    IReadOnlyList<(int Box, string Contents)> Packages,
    string? Terms,
    string? FooterText,
    string Printed);

/// <summary>
/// The delivery challan (task 5.1, spec §9): A4 in the house style of the job card: seller, customer and delivery address, the
/// challan details with transport, the job cards sent, the boxes, and signature lines for the receiver and for us.
/// </summary>
internal static class ChallanPdf
{
    private static readonly string[] JobHeads = ["#", "JOB CARD", "WHAT IS SENT", "QTY"];
    private static readonly string[] BoxHeads = ["BOX", "CONTENTS"];

    public static byte[] Render(ChallanPrint m)
    {
        ArgumentNullException.ThrowIfNull(m);
        Pdf.EnsureReady();
        return Document.Create(doc => doc.Page(page =>
        {
            page.Size(PageSizes.A4);
            page.Margin(14, Unit.Millimetre);
            page.DefaultTextStyle(s => s.FontFamily(Pdf.Sans).FontSize(9.5f).FontColor(Pdf.Ink).LineHeight(1.3f));

            page.Header().Element(c => Header(c, m));
            page.Content().Element(c => Body(c, m));
            page.Footer().Row(row =>
            {
                row.RelativeItem().Text(string.Join(" · ", new[] { m.FooterText, "Printed " + m.Printed }.Where(s => !string.IsNullOrWhiteSpace(s))))
                    .FontSize(7).FontColor(Pdf.Ink3);
                row.AutoItem().Text(t =>
                {
                    t.DefaultTextStyle(s => s.FontSize(7).FontColor(Pdf.Ink3));
                    t.Span("Page ");
                    t.CurrentPageNumber();
                    t.Span(" of ");
                    t.TotalPages();
                });
            });
        }))
        .WithMetadata(new DocumentMetadata { Title = $"Delivery challan {m.Number}", Author = m.Seller.Title, Creator = "Mostrar ERP" })
        .GeneratePdf();
    }

    private static void Header(IContainer container, ChallanPrint m)
    {
        container.BorderBottom(0.6f).BorderColor(Pdf.GoldLine).PaddingBottom(4, Unit.Millimetre).Row(row =>
        {
            row.RelativeItem(1.6f).Column(col =>
            {
                if (m.Logo is not null)
                {
                    col.Item().Height(12, Unit.Millimetre).AlignLeft().Image(m.Logo).FitHeight();
                }
                else
                {
                    col.Item().Text(m.Seller.Title).FontFamily(Pdf.Display).FontSize(16);
                }

                foreach (var line in m.Seller.Lines)
                {
                    col.Item().Text(line).FontSize(7.5f).FontColor(Pdf.Ink2);
                }
            });
            row.ConstantItem(8, Unit.Millimetre);
            row.RelativeItem().AlignRight().Column(col =>
            {
                col.Item().AlignRight().Text("Delivery challan").FontFamily(Pdf.Display).FontSize(24).LineHeight(1);
                col.Item().PaddingTop(2, Unit.Millimetre).AlignRight().Text(m.Number).FontFamily(Pdf.Mono).FontSize(9.5f);
                col.Item().PaddingTop(1.5f, Unit.Millimetre).AlignRight().Text("NOT FOR SALE · NO PRICES").FontFamily(Pdf.Mono).FontSize(7).LetterSpacing(0.1f).FontColor(Pdf.Gold);
            });
        });
    }

    private static void Body(IContainer container, ChallanPrint m)
    {
        container.PaddingTop(5, Unit.Millimetre).Column(col =>
        {
            col.Item().Row(row =>
            {
                row.Spacing(6, Unit.Millimetre);
                row.RelativeItem().Element(c => Party(c, "CUSTOMER", m.Customer));
                row.RelativeItem().Element(c => Party(c, "DELIVER TO", m.DeliverTo ?? m.Customer));
                row.RelativeItem().Column(c =>
                {
                    c.Item().Element(Label).Text("CHALLAN");
                    foreach (var (label, value) in m.Details)
                    {
                        c.Item().PaddingBottom(0.8f, Unit.Millimetre).Row(r =>
                        {
                            r.AutoItem().Text(label).FontSize(8.5f).FontColor(Pdf.Ink2);
                            r.RelativeItem().AlignRight().Text(value).FontSize(8.5f);
                        });
                    }
                });
            });

            col.Item().PaddingTop(6, Unit.Millimetre).Element(c => Table(c, JobHeads, [7, 32, 0, 26], t =>
            {
                var i = 0;
                foreach (var job in m.Jobs)
                {
                    i++;
                    t.Cell().Element(Cell).Text(i.ToString(CultureInfo.InvariantCulture)).FontColor(Pdf.Ink3);
                    t.Cell().Element(Cell).Text(job.Number).FontFamily(Pdf.Mono).FontSize(8.5f);
                    t.Cell().ColumnSpan(2).Element(Cell).Text(job.Title).SemiBold();
                    foreach (var (text, quantity, photo) in job.Components)
                    {
                        t.Cell().ColumnSpan(2).Element(Cell);
                        t.Cell().Element(Cell).Row(row =>
                        {
                            Pdf.Photo(row, photo);
                            row.RelativeItem().Text(text);
                        });
                        t.Cell().Element(Cell).Text(quantity);
                    }
                }
            }));

            if (m.Packages.Count > 0)
            {
                col.Item().PaddingTop(6, Unit.Millimetre).Element(c => Table(c, BoxHeads, [14, 0], t =>
                {
                    foreach (var (box, contents) in m.Packages)
                    {
                        t.Cell().Element(Cell).Text(box.ToString(CultureInfo.InvariantCulture)).FontFamily(Pdf.Mono);
                        t.Cell().Element(Cell).Text(contents);
                    }
                }));
                col.Item().PaddingTop(1.5f, Unit.Millimetre).AlignRight().Text($"{m.Packages.Count} box{(m.Packages.Count == 1 ? string.Empty : "es")} in all")
                    .FontSize(8.5f).FontColor(Pdf.Ink2);
            }

            Pdf.Closing(col, closing => closing.Column(c =>
            {
                if (!string.IsNullOrWhiteSpace(m.Terms))
                {
                    c.Item().PaddingTop(6, Unit.Millimetre).Element(Label).Text("TERMS");
                    c.Item().Text(m.Terms).FontSize(8).FontColor(Pdf.Ink2);
                }
            }), 16, sign => sign.Row(row =>
            {
                row.Spacing(10, Unit.Millimetre);
                row.RelativeItem().Column(c =>
                {
                    c.Item().Height(14, Unit.Millimetre);
                    c.Item().BorderTop(0.8f).BorderColor(Pdf.Ink2).PaddingTop(1, Unit.Millimetre).Text("Received in good condition: name, sign & date").FontSize(8).FontColor(Pdf.Ink2);
                });
                row.RelativeItem().Column(c =>
                {
                    if (m.Signature is not null)
                    {
                        c.Item().Height(14, Unit.Millimetre).AlignRight().Image(m.Signature).FitHeight();
                    }
                    else
                    {
                        c.Item().Height(14, Unit.Millimetre);
                    }

                    c.Item().BorderTop(0.8f).BorderColor(Pdf.Ink2).PaddingTop(1, Unit.Millimetre).AlignRight().Text($"For {m.Seller.Title}").FontSize(8).FontColor(Pdf.Ink2);
                });
            }));
        });
    }

    private static void Party(IContainer container, string label, PrintBlock block)
    {
        container.Column(c =>
        {
            c.Item().Element(Label).Text(label);
            c.Item().Text(block.Title).FontSize(10.5f).SemiBold();
            foreach (var line in block.Lines)
            {
                c.Item().Text(line).FontSize(8.5f).FontColor(Pdf.Ink2);
            }
        });
    }

    /// <summary>A table with a grey header row; a width of 0 is a relative column, anything else millimetres.</summary>
    private static void Table(IContainer container, string[] heads, int[] widths, Action<TableDescriptor> rows)
    {
        container.Table(t =>
        {
            t.ColumnsDefinition(d =>
            {
                foreach (var w in widths)
                {
                    if (w == 0)
                    {
                        d.RelativeColumn();
                    }
                    else
                    {
                        d.ConstantColumn(w, Unit.Millimetre);
                    }
                }
            });
            t.Header(h =>
            {
                foreach (var head in heads)
                {
                    h.Cell().Background(Pdf.Sunken).BorderBottom(0.6f).BorderColor(Pdf.LineStrong).PaddingVertical(1.8f, Unit.Millimetre).PaddingHorizontal(1, Unit.Millimetre)
                        .Text(head).FontFamily(Pdf.Mono).FontSize(6.5f).LetterSpacing(0.08f).FontColor(Pdf.Ink3);
                }
            });
            rows(t);
        });
    }

    private static IContainer Cell(IContainer x) => x.BorderBottom(0.4f).BorderColor(Pdf.Line).PaddingVertical(1.6f, Unit.Millimetre).PaddingHorizontal(1, Unit.Millimetre);

    private static IContainer Label(IContainer container) =>
        container.PaddingBottom(1.2f, Unit.Millimetre).DefaultTextStyle(s => s.FontFamily(Pdf.Mono).FontSize(6.5f).LetterSpacing(0.1f).FontColor(Pdf.Ink3));
}
