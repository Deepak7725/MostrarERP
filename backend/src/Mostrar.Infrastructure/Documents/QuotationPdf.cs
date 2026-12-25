using Mostrar.Domain.Workflow;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace Mostrar.Infrastructure.Documents;

/// <summary>A block of text lines with a bold first line (company, customer, showroom).</summary>
internal sealed record PrintBlock(string Title, IReadOnlyList<string> Lines);

/// <summary><see cref="Photo"/>: the product's main photo (task E.2), printed left of the name; null = no picture, no gap.</summary>
internal sealed record PrintLine(string Title, string? Sub, string? Hsn, string Quantity, string Rate, string Discount, string Taxable, byte[]? Photo = null);

internal sealed record PrintTotal(string Label, string Amount);

/// <summary>Everything the quotation PDF shows, already formatted (built by <c>Sales.QuotationDocuments</c>).</summary>
internal sealed record QuotationPrint(
    PrintBlock Seller,
    byte[]? Logo,
    LogoPosition LogoPosition,
    byte[]? Signature,
    string Number,
    string ValidTill,
    bool IsDraft,
    PrintBlock Party,
    PrintBlock? Showroom,
    IReadOnlyList<(string Label, string Value)> Details,
    IReadOnlyList<PrintLine> Lines,
    IReadOnlyList<PrintTotal> Totals,
    string GrandTotal,
    PrintTotal? Advance,
    string AmountInWords,
    IReadOnlyList<string> Terms,
    string? BankLine,
    string? FooterText,
    string? Website,
    PrintWords? Words = null);

/// <summary>
/// The few words that change when the same layout prints another document (the purchase order, task 3.2). Null = quotation.
/// <see cref="Badge"/> empty = no badge under the number.
/// </summary>
internal sealed record PrintWords(string Title, string? Badge, string PartyLabel, string ThirdHead, string AcceptLabel)
{
    public static PrintWords Quotation { get; } = new("Quotation", null, "Quoted to", "DISC", "Customer acceptance (sign & seal)");
}

/// <summary>
/// The quotation PDF (task 1.9), laid out like docs/samples/quotation.pdf until Mostrar sends their own: A4, header with
/// logo (Settings → Templates position) and address, customer / showroom / details, items table, totals with amount in
/// words and terms, signature lines, and a footer with bank details and page numbers.
/// </summary>
internal static class QuotationPdf
{
    public static byte[] Render(QuotationPrint m)
    {
        ArgumentNullException.ThrowIfNull(m);
        Pdf.EnsureReady();
        return Document.Create(doc => doc.Page(page =>
        {
            page.Size(PageSizes.A4);
            page.MarginHorizontal(14, Unit.Millimetre);
            page.MarginTop(14, Unit.Millimetre);
            page.MarginBottom(10, Unit.Millimetre);
            page.DefaultTextStyle(s => s.FontFamily(Pdf.Sans).FontSize(9.5f).FontColor(Pdf.Ink).LineHeight(1.3f));

            if (m.IsDraft)
            {
                page.Background().AlignCenter().AlignMiddle().Rotate(-35)
                    .Text("DRAFT").FontFamily(Pdf.Display).FontSize(120).FontColor(Pdf.GoldSoft);
            }

            page.Header().ShowOnce().Element(c => Header(c, m));
            page.Content().Element(c => Body(c, m));
            page.Footer().Element(c => Footer(c, m));
        }))
        .WithMetadata(new DocumentMetadata { Title = $"{Of(m).Title} {m.Number}", Author = m.Seller.Title, Creator = "Mostrar ERP" })
        .GeneratePdf();
    }

    private static PrintWords Of(QuotationPrint m) => m.Words ?? PrintWords.Quotation;

    private static void Header(IContainer container, QuotationPrint m)
    {
        container.BorderBottom(0.6f).BorderColor(Pdf.GoldLine).PaddingBottom(6, Unit.Millimetre).Column(col =>
        {
            if (m.LogoPosition == LogoPosition.Centre && m.Logo is not null)
            {
                col.Item().AlignCenter().Height(11, Unit.Millimetre).Image(m.Logo).FitHeight();
                col.Item().Height(3, Unit.Millimetre);
            }

            col.Item().Row(row =>
            {
                if (m.LogoPosition == LogoPosition.Right)
                {
                    row.RelativeItem().Element(c => DocTitle(c, m, alignRight: false));
                    row.ConstantItem(10, Unit.Millimetre);
                    row.RelativeItem(1.6f).Element(c => Brand(c, m, alignRight: true));
                }
                else
                {
                    row.RelativeItem(1.6f).Element(c => Brand(c, m, alignRight: false));
                    row.ConstantItem(10, Unit.Millimetre);
                    row.RelativeItem().Element(c => DocTitle(c, m, alignRight: true));
                }
            });
        });
    }

    private static void Brand(IContainer container, QuotationPrint m, bool alignRight)
    {
        container.Column(col =>
        {
            if (m.LogoPosition != LogoPosition.Centre && m.Logo is not null)
            {
                var logo = col.Item().Height(11, Unit.Millimetre);
                (alignRight ? logo.AlignRight() : logo.AlignLeft()).Image(m.Logo).FitHeight();
                col.Item().Height(2, Unit.Millimetre);
            }

            if (m.Logo is null)
            {
                Aligned(col.Item(), alignRight).Text(m.Seller.Title).FontFamily(Pdf.Display).FontSize(17).LetterSpacing(0.02f);
            }

            foreach (var line in m.Seller.Lines)
            {
                Aligned(col.Item(), alignRight).Text(line).FontSize(7.5f).FontColor(Pdf.Ink2);
            }
        });
    }

    private static void DocTitle(IContainer container, QuotationPrint m, bool alignRight)
    {
        container.Column(col =>
        {
            var words = Of(m);
            Aligned(col.Item(), alignRight).Text(words.Title).FontFamily(Pdf.Display).FontSize(22).LineHeight(1);
            Aligned(col.Item().PaddingTop(2, Unit.Millimetre), alignRight).Text(m.Number).FontFamily(Pdf.Mono).FontSize(9);
            if (words.Badge != string.Empty)
            {
                Aligned(col.Item().PaddingTop(2, Unit.Millimetre), alignRight)
                    .Background(Pdf.GoldSoft).PaddingHorizontal(2, Unit.Millimetre).PaddingVertical(0.6f, Unit.Millimetre)
                    .Text(words.Badge ?? $"Valid till {m.ValidTill}").FontSize(7).Medium().FontColor(Pdf.Gold);
            }
        });
    }

    private static IContainer Aligned(IContainer container, bool right) => right ? container.AlignRight() : container.AlignLeft();

    private static void Body(IContainer container, QuotationPrint m)
    {
        container.Column(col =>
        {
            col.Item().PaddingTop(6, Unit.Millimetre).PaddingBottom(5, Unit.Millimetre).Row(row =>
            {
                row.Spacing(6, Unit.Millimetre);
                row.RelativeItem(1.2f).Element(c => Block(c, Of(m).PartyLabel, m.Party));
                if (m.Showroom is not null)
                {
                    row.RelativeItem().Element(c => Block(c, "Showroom", m.Showroom));
                }

                row.RelativeItem().Column(details =>
                {
                    details.Item().Element(Label).Text("DETAILS");
                    foreach (var (label, value) in m.Details)
                    {
                        details.Item().PaddingBottom(0.8f, Unit.Millimetre).Row(r =>
                        {
                            r.AutoItem().Text(label).FontSize(8.5f).FontColor(Pdf.Ink2);
                            r.RelativeItem().AlignRight().Text(value).FontSize(8.5f);
                        });
                    }
                });
            });

            col.Item().Element(c => Items(c, m));

            Pdf.Closing(col, closing => closing.PaddingTop(5, Unit.Millimetre).Row(row =>
            {
                row.Spacing(8, Unit.Millimetre);
                row.RelativeItem().Column(left =>
                {
                    left.Item().Text(t =>
                    {
                        t.Line("Amount in words").FontSize(8.5f).FontColor(Pdf.Ink2);
                        t.Span(m.AmountInWords).FontSize(8.5f).Medium();
                    });
                    if (m.Terms.Count > 0)
                    {
                        left.Item().PaddingTop(4, Unit.Millimetre).Border(0.6f).BorderColor(Pdf.Line).CornerRadius(2)
                            .PaddingVertical(3, Unit.Millimetre).PaddingHorizontal(3.5f, Unit.Millimetre).Column(terms =>
                            {
                                terms.Item().Element(Label).Text("TERMS");
                                for (var i = 0; i < m.Terms.Count; i++)
                                {
                                    var number = i + 1;
                                    terms.Item().PaddingBottom(0.6f, Unit.Millimetre).Row(r =>
                                    {
                                        r.ConstantItem(4, Unit.Millimetre).Text($"{number}.").FontSize(7.8f).FontColor(Pdf.Ink2);
                                        r.RelativeItem().Text(m.Terms[i]).FontSize(7.8f).FontColor(Pdf.Ink2);
                                    });
                                }
                            });
                    }
                });

                row.ConstantItem(70, Unit.Millimetre).Column(totals =>
                {
                    foreach (var total in m.Totals)
                    {
                        totals.Item().PaddingVertical(1.2f, Unit.Millimetre).Element(c => TotalRow(c, total));
                    }

                    totals.Item().PaddingTop(1.5f, Unit.Millimetre).BorderTop(0.6f).BorderBottom(0.6f).BorderColor(Pdf.Ink)
                        .PaddingVertical(2.5f, Unit.Millimetre).Row(r =>
                        {
                            r.RelativeItem().Text("Total").FontFamily(Pdf.Display).FontSize(13);
                            r.AutoItem().Text(m.GrandTotal).FontFamily(Pdf.Display, Pdf.Sans).FontSize(13);
                        });
                    if (m.Advance is not null)
                    {
                        totals.Item().PaddingTop(2, Unit.Millimetre).PaddingVertical(1.2f, Unit.Millimetre).Element(c => TotalRow(c, m.Advance));
                    }
                });
            }), 14, sign => sign.Row(row =>
            {
                row.RelativeItem().AlignBottom().Element(c => SignLine(c, null, Of(m).AcceptLabel));
                row.RelativeItem().AlignBottom().AlignRight().Element(c => SignLine(c, m.Signature, $"For {m.Seller.Title} · Authorised signatory"));
            }));
        });
    }

    internal static void Block(IContainer container, string label, PrintBlock block)
    {
        container.Column(col =>
        {
            col.Item().Element(Label).Text(label.ToUpperInvariant());
            col.Item().Text(block.Title).FontSize(10).SemiBold();
            foreach (var line in block.Lines)
            {
                col.Item().Text(line).FontSize(8.5f).FontColor(Pdf.Ink2);
            }
        });
    }

    internal static IContainer Label(IContainer container) =>
        container.PaddingBottom(1.2f, Unit.Millimetre).DefaultTextStyle(s => s.FontFamily(Pdf.Mono).FontSize(6.5f).LetterSpacing(0.1f).FontColor(Pdf.Ink3));

    private static void Items(IContainer container, QuotationPrint m)
    {
        container.Table(table =>
        {
            table.ColumnsDefinition(c =>
            {
                c.ConstantColumn(10, Unit.Millimetre);
                c.RelativeColumn();
                c.ConstantColumn(19.5f, Unit.Millimetre); // an 8 digit HSN/SAC code on one line
                c.ConstantColumn(18, Unit.Millimetre);
                c.ConstantColumn(22, Unit.Millimetre);
                c.ConstantColumn(12, Unit.Millimetre);
                c.ConstantColumn(24, Unit.Millimetre);
            });

            table.Header(h =>
            {
                string[] heads = ["#", "ITEM", "HSN", "QTY", "RATE", Of(m).ThirdHead, "TAXABLE"];
                for (var i = 0; i < heads.Length; i++)
                {
                    var cell = h.Cell().Background(Pdf.Sunken).BorderTop(0.6f).BorderBottom(0.6f).BorderColor(Pdf.LineStrong)
                        .Padding(2, Unit.Millimetre);
                    (i >= 3 ? cell.AlignRight() : cell).Text(heads[i]).FontFamily(Pdf.Mono).FontSize(6.5f).Medium().LetterSpacing(0.06f).FontColor(Pdf.Ink2);
                }
            });

            for (var i = 0; i < m.Lines.Count; i++)
            {
                var line = m.Lines[i];
                Cell(table).Text((i + 1).ToString(System.Globalization.CultureInfo.InvariantCulture)).FontSize(8.8f).FontColor(Pdf.Ink3);
                Cell(table).Row(row =>
                {
                    if (line.Photo is not null)
                    {
                        row.ConstantItem(12, Unit.Millimetre).Height(12, Unit.Millimetre).AlignCenter().AlignMiddle().Image(line.Photo).FitArea();
                        row.ConstantItem(2.5f, Unit.Millimetre);
                    }

                    row.RelativeItem().Column(item =>
                    {
                        item.Item().Text(line.Title).FontSize(8.8f);
                        if (line.Sub is not null)
                        {
                            item.Item().PaddingTop(0.5f, Unit.Millimetre).Text(line.Sub).FontSize(7.5f).FontColor(Pdf.Ink3);
                        }
                    });
                });
                Cell(table).Text(line.Hsn ?? string.Empty).FontFamily(Pdf.Mono).FontSize(8.8f);
                Cell(table).AlignRight().Text(line.Quantity).FontSize(8.8f);
                Cell(table).AlignRight().Text(line.Rate).FontSize(8.8f);
                Cell(table).AlignRight().Text(line.Discount).FontSize(8.8f);
                Cell(table).AlignRight().Text(line.Taxable).FontSize(8.8f);
            }
        });

        static IContainer Cell(TableDescriptor table) =>
            table.Cell().BorderBottom(0.5f).BorderColor(Pdf.Line).PaddingVertical(2.2f, Unit.Millimetre).PaddingHorizontal(2, Unit.Millimetre);
    }

    internal static void TotalRow(IContainer container, PrintTotal total) =>
        container.Row(r =>
        {
            r.RelativeItem().Text(total.Label).FontSize(9).FontColor(Pdf.Ink2);
            r.AutoItem().Text(total.Amount).FontSize(9);
        });

    internal static void SignLine(IContainer container, byte[]? signature, string text)
    {
        container.Width(60, Unit.Millimetre).Column(col =>
        {
            if (signature is not null)
            {
                col.Item().AlignCenter().Height(14, Unit.Millimetre).Image(signature).FitHeight();
            }

            col.Item().PaddingHorizontal(5, Unit.Millimetre).BorderTop(0.6f).BorderColor(Pdf.Ink3);
            col.Item().PaddingTop(1, Unit.Millimetre).AlignCenter().Text(text).FontSize(8).FontColor(Pdf.Ink2);
        });
    }

    private static void Footer(IContainer container, QuotationPrint m)
    {
        container.PaddingTop(4, Unit.Millimetre).BorderTop(0.6f).BorderColor(Pdf.GoldLine).PaddingTop(3, Unit.Millimetre).Column(col =>
        {
            if (m.FooterText is not null)
            {
                col.Item().PaddingBottom(1.5f, Unit.Millimetre).AlignCenter().Text(m.FooterText).FontSize(7).FontColor(Pdf.Ink3);
            }

            col.Item().Row(row =>
            {
                row.RelativeItem().Text(m.BankLine ?? string.Empty).FontSize(7).FontColor(Pdf.Ink3);
                row.AutoItem().Text(t =>
                {
                    t.DefaultTextStyle(s => s.FontSize(7).FontColor(Pdf.Ink3));
                    if (m.Website is not null)
                    {
                        t.Span($"{m.Website} · ");
                    }

                    t.Span("Page ");
                    t.CurrentPageNumber();
                    t.Span(" of ");
                    t.TotalPages();
                });
            });
        });
    }
}
