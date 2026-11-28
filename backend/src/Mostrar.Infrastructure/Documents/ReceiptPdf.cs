using Mostrar.Domain.Workflow;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace Mostrar.Infrastructure.Documents;

/// <summary>Everything the receipt PDF shows, already formatted (built by <c>Sales.ReceiptService</c>).</summary>
internal sealed record ReceiptPrint(
    PrintBlock Seller,
    byte[]? Logo,
    LogoPosition LogoPosition,
    byte[]? Signature,
    string Number,
    string Date,
    bool IsCancelled,
    PrintBlock Party,
    IReadOnlyList<(string Label, string Value)> Details,
    string Amount,
    string AmountInWords,
    string? FooterText);

/// <summary>The receipt (task 2.1): A5 landscape, half an A4 sheet. Header like the quotation, details, amount, signature.</summary>
internal static class ReceiptPdf
{
    public static byte[] Render(ReceiptPrint m)
    {
        ArgumentNullException.ThrowIfNull(m);
        Pdf.EnsureReady();
        return Document.Create(doc => doc.Page(page =>
        {
            page.Size(PageSizes.A5.Landscape());
            page.Margin(10, Unit.Millimetre);
            page.DefaultTextStyle(s => s.FontFamily(Pdf.Sans).FontSize(9.5f).FontColor(Pdf.Ink).LineHeight(1.3f));

            if (m.IsCancelled)
            {
                page.Background().AlignCenter().AlignMiddle().Rotate(-25)
                    .Text("CANCELLED").FontFamily(Pdf.Display).FontSize(70).FontColor(Pdf.GoldSoft);
            }

            page.Header().Element(c => Header(c, m));
            page.Content().Element(c => Body(c, m));
            page.Footer().AlignCenter().Text(m.FooterText ?? string.Empty).FontSize(7).FontColor(Pdf.Ink3);
        }))
        .WithMetadata(new DocumentMetadata { Title = $"Receipt {m.Number}", Author = m.Seller.Title, Creator = "Mostrar ERP" })
        .GeneratePdf();
    }

    private static void Header(IContainer container, ReceiptPrint m)
    {
        container.BorderBottom(0.6f).BorderColor(Pdf.GoldLine).PaddingBottom(4, Unit.Millimetre).Row(row =>
        {
            row.RelativeItem(1.6f).Column(col =>
            {
                if (m.Logo is not null)
                {
                    col.Item().Height(10, Unit.Millimetre).AlignLeft().Image(m.Logo).FitHeight();
                    col.Item().Height(1.5f, Unit.Millimetre);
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
                col.Item().AlignRight().Text("Receipt").FontFamily(Pdf.Display).FontSize(22).LineHeight(1);
                col.Item().PaddingTop(2, Unit.Millimetre).AlignRight().Text(m.Number).FontFamily(Pdf.Mono).FontSize(9);
                col.Item().AlignRight().Text(m.Date).FontSize(8.5f).FontColor(Pdf.Ink2);
            });
        });
    }

    private static void Body(IContainer container, ReceiptPrint m)
    {
        container.PaddingTop(5, Unit.Millimetre).Column(col =>
        {
            col.Item().Row(row =>
            {
                row.Spacing(6, Unit.Millimetre);
                row.RelativeItem(1.2f).Column(c =>
                {
                    c.Item().Element(Label).Text("RECEIVED FROM");
                    c.Item().Text(m.Party.Title).FontSize(10).SemiBold();
                    foreach (var line in m.Party.Lines)
                    {
                        c.Item().Text(line).FontSize(8.5f).FontColor(Pdf.Ink2);
                    }
                });
                row.RelativeItem().Column(c =>
                {
                    c.Item().Element(Label).Text("DETAILS");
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

            col.Item().PaddingTop(5, Unit.Millimetre).BorderTop(0.6f).BorderBottom(0.6f).BorderColor(Pdf.Ink)
                .PaddingVertical(2.5f, Unit.Millimetre).Row(r =>
                {
                    r.RelativeItem().Text("Amount received").FontFamily(Pdf.Display).FontSize(13);
                    r.AutoItem().Text(m.Amount).FontFamily(Pdf.Display, Pdf.Sans).FontSize(13);
                });
            col.Item().PaddingTop(2, Unit.Millimetre).Text(t =>
            {
                t.Span("Amount in words: ").FontSize(8.5f).FontColor(Pdf.Ink2);
                t.Span(m.AmountInWords).FontSize(8.5f).Medium();
            });

            col.Item().PaddingTop(10, Unit.Millimetre).AlignRight().Width(60, Unit.Millimetre).Column(sign =>
            {
                if (m.Signature is not null)
                {
                    sign.Item().AlignCenter().Height(12, Unit.Millimetre).Image(m.Signature).FitHeight();
                }

                sign.Item().PaddingHorizontal(5, Unit.Millimetre).BorderTop(0.6f).BorderColor(Pdf.Ink3);
                sign.Item().PaddingTop(1, Unit.Millimetre).AlignCenter().Text($"For {m.Seller.Title}").FontSize(8).FontColor(Pdf.Ink2);
            });
        });
    }

    private static IContainer Label(IContainer container) =>
        container.PaddingBottom(1.2f, Unit.Millimetre).DefaultTextStyle(s => s.FontFamily(Pdf.Mono).FontSize(6.5f).LetterSpacing(0.1f).FontColor(Pdf.Ink3));
}
