using System.Globalization;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace Mostrar.Infrastructure.Documents;

internal enum InvoiceMark
{
    None,
    Draft,
    Cancelled,
}

internal sealed record InvoicePrintLine(
    string Title, string? Sub, string Hsn, string Quantity, string Rate, string Discount, string Taxable, string Gst, string GstRate, string Amount, byte[]? Photo = null);

/// <summary>One row of the HSN summary. <see cref="Rate"/> and <see cref="Tax"/> are IGST, or each of CGST and SGST.</summary>
internal sealed record HsnRow(string Hsn, string Rate, string Taxable, string Tax);

/// <summary>Everything the tax invoice PDF shows, already formatted (built by <c>Sales.InvoiceDocuments</c>).</summary>
internal sealed record InvoicePrint(
    PrintBlock Seller,
    byte[]? Logo,
    byte[]? Signature,
    string Number,
    InvoiceMark Mark,
    string DueLine,
    string CopyLabel,
    PrintBlock BillTo,
    PrintBlock? ShipTo,
    IReadOnlyList<(string Label, string Value)> Details,
    string GstHead,
    IReadOnlyList<InvoicePrintLine> Lines,
    bool InterState,
    IReadOnlyList<HsnRow> Hsn,
    string HsnTaxable,
    string HsnTax,
    IReadOnlyList<PrintTotal> Totals,
    string GrandTotal,
    IReadOnlyList<PrintTotal> Advances,
    string? BalanceDue,
    string AmountInWords,
    IReadOnlyList<string> PayTo,
    byte[]? UpiQr,
    string? FooterText,
    string? Website,
    string Title = "Tax invoice",
    string DocumentWord = "invoice");

/// <summary>
/// The GST tax invoice PDF (task 4.1), laid out like docs/samples/invoice.pdf: A4, seller with GSTIN and PAN, bill to / ship
/// to / details, items with GST, amount in words, HSN-wise summary, totals with advance and balance due, pay-to block with a
/// UPI QR for the balance, declaration and signature.
/// </summary>
internal static class InvoicePdf
{
    public static byte[] Render(InvoicePrint m)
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

            if (m.Mark != InvoiceMark.None)
            {
                page.Background().AlignCenter().AlignMiddle().Rotate(-35)
                    .Text(m.Mark == InvoiceMark.Draft ? "DRAFT" : "CANCELLED").FontFamily(Pdf.Display).FontSize(m.Mark == InvoiceMark.Draft ? 120 : 90).FontColor(Pdf.GoldSoft);
            }

            page.Header().ShowOnce().Element(c => Header(c, m));
            page.Content().Element(c => Body(c, m));
            page.Footer().Element(c => Footer(c, m));
        }))
        .WithMetadata(new DocumentMetadata { Title = $"{m.Title} {m.Number}", Author = m.Seller.Title, Creator = "Mostrar ERP" })
        .GeneratePdf();
    }

    private static void Header(IContainer container, InvoicePrint m)
    {
        container.BorderBottom(0.6f).BorderColor(Pdf.GoldLine).PaddingBottom(6, Unit.Millimetre).Row(row =>
        {
            row.RelativeItem(1.6f).Column(col =>
            {
                if (m.Logo is not null)
                {
                    col.Item().Height(11, Unit.Millimetre).AlignLeft().Image(m.Logo).FitHeight();
                    col.Item().Height(2, Unit.Millimetre);
                }
                else
                {
                    col.Item().Text(m.Seller.Title).FontFamily(Pdf.Display).FontSize(17).LetterSpacing(0.02f);
                }

                foreach (var line in m.Seller.Lines)
                {
                    col.Item().Text(line).FontSize(7.5f).FontColor(Pdf.Ink2);
                }
            });
            row.ConstantItem(10, Unit.Millimetre);
            row.RelativeItem().Column(col =>
            {
                col.Item().AlignRight().Text(m.Title).FontFamily(Pdf.Display).FontSize(22).LineHeight(1);
                col.Item().PaddingTop(2, Unit.Millimetre).AlignRight().Text(m.Number).FontFamily(Pdf.Mono).FontSize(9);
                col.Item().PaddingTop(2, Unit.Millimetre).AlignRight()
                    .Background(Pdf.GoldSoft).PaddingHorizontal(2, Unit.Millimetre).PaddingVertical(0.6f, Unit.Millimetre)
                    .Text(m.DueLine).FontSize(7).Medium().FontColor(Pdf.Gold);
                col.Item().PaddingTop(1.5f, Unit.Millimetre).AlignRight().Text(m.CopyLabel).FontFamily(Pdf.Mono).FontSize(6.5f).LetterSpacing(0.1f).FontColor(Pdf.Ink3);
            });
        });
    }

    private static void Body(IContainer container, InvoicePrint m)
    {
        container.Column(col =>
        {
            col.Item().PaddingTop(6, Unit.Millimetre).PaddingBottom(5, Unit.Millimetre).Row(row =>
            {
                row.Spacing(6, Unit.Millimetre);
                row.RelativeItem(1.2f).Element(c => QuotationPdf.Block(c, "Bill to", m.BillTo));
                if (m.ShipTo is not null)
                {
                    row.RelativeItem().Element(c => QuotationPdf.Block(c, "Ship to", m.ShipTo));
                }

                row.RelativeItem().Column(details =>
                {
                    details.Item().Element(QuotationPdf.Label).Text("DETAILS");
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

            Pdf.Closing(col, closing => closing.Column(end =>
            {
                end.Item().PaddingTop(5, Unit.Millimetre).Row(row =>
                {
                    row.Spacing(8, Unit.Millimetre);
                    row.RelativeItem().Column(left =>
                    {
                        left.Item().Text(t =>
                        {
                            t.Line("Amount in words").FontSize(8.5f).FontColor(Pdf.Ink2);
                            t.Span(m.AmountInWords).FontSize(8.5f).Medium();
                        });
                        left.Item().PaddingTop(4, Unit.Millimetre).Element(QuotationPdf.Label).Text("HSN SUMMARY");
                        left.Item().Element(c => HsnTable(c, m));
                    });

                    row.ConstantItem(72, Unit.Millimetre).Column(totals =>
                    {
                        foreach (var total in m.Totals)
                        {
                            totals.Item().PaddingVertical(1.2f, Unit.Millimetre).Element(c => QuotationPdf.TotalRow(c, total));
                        }

                        totals.Item().PaddingTop(1.5f, Unit.Millimetre).BorderTop(0.6f).BorderBottom(0.6f).BorderColor(Pdf.Ink)
                            .PaddingVertical(2.5f, Unit.Millimetre).Row(r =>
                            {
                                r.RelativeItem().Text($"{char.ToUpperInvariant(m.DocumentWord[0])}{m.DocumentWord[1..]} total").FontFamily(Pdf.Display).FontSize(13);
                                r.AutoItem().Text(m.GrandTotal).FontFamily(Pdf.Display, Pdf.Sans).FontSize(13);
                            });
                        foreach (var advance in m.Advances)
                        {
                            totals.Item().PaddingTop(1.2f, Unit.Millimetre).Element(c => QuotationPdf.TotalRow(c, advance));
                        }

                        if (m.BalanceDue is not null)
                        {
                            totals.Item().PaddingTop(1.5f, Unit.Millimetre).BorderTop(0.6f).BorderColor(Pdf.Line).PaddingTop(1.5f, Unit.Millimetre).Row(r =>
                            {
                                r.RelativeItem().Text("Balance due").FontSize(10).SemiBold();
                                r.AutoItem().Text(m.BalanceDue).FontSize(10).SemiBold();
                            });
                        }
                    });
                });

                if (m.PayTo.Count > 0)
                {
                    end.Item().PaddingTop(5, Unit.Millimetre).Border(0.6f).BorderColor(Pdf.Line).CornerRadius(2).Padding(3, Unit.Millimetre).Row(row =>
                    {
                        if (m.UpiQr is not null)
                        {
                            row.ConstantItem(24, Unit.Millimetre).Height(24, Unit.Millimetre).Image(m.UpiQr).FitArea();
                            row.ConstantItem(4, Unit.Millimetre);
                        }

                        row.RelativeItem().AlignMiddle().Column(pay =>
                        {
                            pay.Item().Element(QuotationPdf.Label).Text("PAY TO");
                            foreach (var line in m.PayTo)
                            {
                                pay.Item().Text(line).FontSize(8.5f);
                            }
                        });
                    });
                }

                end.Item().PaddingTop(5, Unit.Millimetre).Text($"We declare that this {m.DocumentWord} shows the actual price of the goods and services described and that all particulars are true and correct.")
                    .FontSize(7.5f).FontColor(Pdf.Ink2);
            }), 10, sign => sign.AlignRight().Element(c => QuotationPdf.SignLine(c, m.Signature, $"For {m.Seller.Title} · Authorised signatory")));
        });
    }

    private static void Items(IContainer container, InvoicePrint m)
    {
        container.Table(table =>
        {
            table.ColumnsDefinition(c =>
            {
                c.ConstantColumn(8, Unit.Millimetre);
                c.RelativeColumn();
                c.ConstantColumn(17.5f, Unit.Millimetre); // an 8 digit HSN/SAC code on one line
                c.ConstantColumn(15, Unit.Millimetre);
                c.ConstantColumn(21.5f, Unit.Millimetre);
                c.ConstantColumn(10, Unit.Millimetre);
                c.ConstantColumn(21.5f, Unit.Millimetre); // up to 99,99,999.99
                c.ConstantColumn(18, Unit.Millimetre);
                c.ConstantColumn(21, Unit.Millimetre);
            });

            table.Header(h =>
            {
                string[] heads = ["#", "DESCRIPTION", "HSN/SAC", "QTY", "RATE", "DISC", "TAXABLE", m.GstHead, "AMOUNT"];
                for (var i = 0; i < heads.Length; i++)
                {
                    var cell = h.Cell().Background(Pdf.Sunken).BorderTop(0.6f).BorderBottom(0.6f).BorderColor(Pdf.LineStrong).Padding(1.6f, Unit.Millimetre);
                    (i >= 3 ? cell.AlignRight() : cell).Text(heads[i]).FontFamily(Pdf.Mono).FontSize(6.2f).Medium().LetterSpacing(0.04f).FontColor(Pdf.Ink2);
                }
            });

            for (var i = 0; i < m.Lines.Count; i++)
            {
                var line = m.Lines[i];
                Cell(table).Text((i + 1).ToString(CultureInfo.InvariantCulture)).FontSize(8.5f).FontColor(Pdf.Ink3);
                Cell(table).Row(row =>
                {
                    Pdf.Photo(row, line.Photo, 10); // the name column is narrow here
                    row.RelativeItem().Column(item =>
                    {
                        item.Item().Text(line.Title).FontSize(8.5f);
                        if (line.Sub is not null)
                        {
                            item.Item().PaddingTop(0.5f, Unit.Millimetre).Text(line.Sub).FontSize(7.2f).FontColor(Pdf.Ink3);
                        }
                    });
                });
                Cell(table).Text(line.Hsn).FontFamily(Pdf.Mono).FontSize(8.2f);
                Cell(table).AlignRight().Text(line.Quantity).FontSize(8.5f);
                Cell(table).AlignRight().Text(line.Rate).FontSize(8.5f);
                Cell(table).AlignRight().Text(line.Discount).FontSize(8.5f);
                Cell(table).AlignRight().Text(line.Taxable).FontSize(8.5f);
                Cell(table).AlignRight().Column(g =>
                {
                    g.Item().AlignRight().Text(line.Gst).FontSize(8.5f);
                    g.Item().AlignRight().Text(line.GstRate).FontSize(7.2f).FontColor(Pdf.Ink3);
                });
                Cell(table).AlignRight().Text(line.Amount).FontSize(8.5f).Medium();
            }
        });

        static IContainer Cell(TableDescriptor table) =>
            table.Cell().BorderBottom(0.5f).BorderColor(Pdf.Line).PaddingVertical(2, Unit.Millimetre).PaddingHorizontal(1.6f, Unit.Millimetre);
    }

    private static void HsnTable(IContainer container, InvoicePrint m)
    {
        container.Table(table =>
        {
            var taxColumns = m.InterState ? 1 : 2;
            table.ColumnsDefinition(c =>
            {
                c.RelativeColumn();
                c.RelativeColumn(1.4f);
                for (var i = 0; i < taxColumns; i++)
                {
                    c.RelativeColumn(0.8f);
                    c.RelativeColumn(1.2f);
                }
            });

            table.Header(h =>
            {
                List<string> heads = ["HSN/SAC", "TAXABLE"];
                heads.AddRange(m.InterState ? ["IGST %", "IGST"] : ["CGST %", "CGST", "SGST %", "SGST"]);
                for (var i = 0; i < heads.Count; i++)
                {
                    var cell = h.Cell().BorderBottom(0.6f).BorderColor(Pdf.LineStrong).PaddingVertical(1.2f, Unit.Millimetre).PaddingHorizontal(1.2f, Unit.Millimetre);
                    (i >= 1 ? cell.AlignRight() : cell).Text(heads[i]).FontFamily(Pdf.Mono).FontSize(6).FontColor(Pdf.Ink2);
                }
            });

            foreach (var row in m.Hsn)
            {
                Cell(table).Text(row.Hsn).FontFamily(Pdf.Mono).FontSize(7.8f);
                Cell(table).AlignRight().Text(row.Taxable).FontSize(7.8f);
                for (var i = 0; i < taxColumns; i++)
                {
                    Cell(table).AlignRight().Text(row.Rate).FontSize(7.8f);
                    Cell(table).AlignRight().Text(row.Tax).FontSize(7.8f);
                }
            }

            Cell(table).Text("Total").FontSize(7.8f).SemiBold();
            Cell(table).AlignRight().Text(m.HsnTaxable).FontSize(7.8f).SemiBold();
            if (m.InterState)
            {
                Cell(table);
                Cell(table).AlignRight().Text(m.HsnTax).FontSize(7.8f).SemiBold();
            }
            else
            {
                table.Cell().ColumnSpan(4).BorderBottom(0.5f).BorderColor(Pdf.Line).PaddingVertical(1.2f, Unit.Millimetre).PaddingHorizontal(1.2f, Unit.Millimetre)
                    .AlignRight().Text("Total GST " + m.HsnTax).FontSize(7.8f).SemiBold();
            }
        });

        static IContainer Cell(TableDescriptor table) =>
            table.Cell().BorderBottom(0.5f).BorderColor(Pdf.Line).PaddingVertical(1.2f, Unit.Millimetre).PaddingHorizontal(1.2f, Unit.Millimetre);
    }

    private static void Footer(IContainer container, InvoicePrint m)
    {
        container.PaddingTop(4, Unit.Millimetre).BorderTop(0.6f).BorderColor(Pdf.GoldLine).PaddingTop(3, Unit.Millimetre).Column(col =>
        {
            if (m.FooterText is not null)
            {
                col.Item().PaddingBottom(1.5f, Unit.Millimetre).AlignCenter().Text(m.FooterText).FontSize(7).FontColor(Pdf.Ink3);
            }

            col.Item().Row(row =>
            {
                row.RelativeItem().Text($"This is a computer-generated {m.DocumentWord}").FontSize(7).FontColor(Pdf.Ink3);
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
