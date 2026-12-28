using Mostrar.Application.Production;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace Mostrar.Infrastructure.Documents;

/// <summary>Everything the job card PDF shows, already formatted (built by <c>Production.JobCardService</c>). No prices anywhere.</summary>
internal sealed record JobCardPrint(
    PrintBlock Seller,
    byte[]? Logo,
    string Number,
    string Title,
    string Target,
    PrintBlock Customer,
    IReadOnlyList<(string Label, string Value)> Order,
    byte[]? Design,
    IReadOnlyList<JobCardComponentDto> Components,
    IReadOnlyDictionary<long, byte[]> Photos,
    IReadOnlyList<JobCardStageDto> Stages,
    string? Notes,
    string Printed,
    string? FooterText);

/// <summary>
/// The job card (task 2.3, spec §7): A4 workshop copy in our own design (docs/samples/job-card.pdf): customer, order and design
/// picture, the components table with a Done box, the production stages, a fixed QC checklist, notes and signature lines.
/// </summary>
internal static class JobCardPdf
{
    /// <summary>The same six lines on every card (owner's answer 28 Nov 2026: fixed, not a setting).</summary>
    private static readonly string[] QcChecklist =
    [
        "Sizes as per table", "No glue marks on velvet",
        "Colour matches sample", "Metal parts polished",
        "Sits level on base", "Packed by counter",
    ];

    private static readonly string[] Signers = ["QC passed by", "Packed by", "Owner approval"];
    private static readonly string[] ComponentHeads = ["#", "COMPONENT", "SIZE", "PCS", "MATERIAL", "FINISH", "DONE"];
    private static readonly string[] StageHeads = ["STAGE", "PLANNED DAYS", "STARTED", "DONE", "BY", "NOTE"];

    public static byte[] Render(JobCardPrint m)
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
        .WithMetadata(new DocumentMetadata { Title = $"Job card {m.Number}", Author = m.Seller.Title, Creator = "Mostrar ERP" })
        .GeneratePdf();
    }

    private static void Header(IContainer container, JobCardPrint m)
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

                col.Item().PaddingTop(2, Unit.Millimetre).Text("WORKSHOP COPY · NO PRICES").FontFamily(Pdf.Mono).FontSize(7).LetterSpacing(0.1f).FontColor(Pdf.Gold);
                foreach (var line in m.Seller.Lines.Take(1))
                {
                    col.Item().Text(line).FontSize(7.5f).FontColor(Pdf.Ink2);
                }
            });
            row.ConstantItem(8, Unit.Millimetre);
            row.RelativeItem().AlignRight().Column(col =>
            {
                col.Item().AlignRight().Text("Job card").FontFamily(Pdf.Display).FontSize(26).LineHeight(1);
                col.Item().PaddingTop(2, Unit.Millimetre).AlignRight().Text(m.Number).FontFamily(Pdf.Mono).FontSize(9.5f);
                col.Item().AlignRight().Text(m.Title).FontSize(9).FontColor(Pdf.Ink2);
                col.Item().PaddingTop(1.5f, Unit.Millimetre).AlignRight().Background(Pdf.GoldSoft).PaddingHorizontal(2, Unit.Millimetre).PaddingVertical(0.6f, Unit.Millimetre)
                    .Text("Target " + m.Target).FontFamily(Pdf.Mono).FontSize(8).FontColor(Pdf.Gold);
            });
        });
    }

    private static void Body(IContainer container, JobCardPrint m)
    {
        container.PaddingTop(5, Unit.Millimetre).Column(col =>
        {
            col.Item().Row(row =>
            {
                row.Spacing(6, Unit.Millimetre);
                row.RelativeItem(1.3f).Column(c =>
                {
                    c.Item().Element(Label).Text("CUSTOMER");
                    c.Item().Text(m.Customer.Title).FontSize(11).SemiBold();
                    foreach (var line in m.Customer.Lines)
                    {
                        c.Item().Text(line).FontSize(8.5f).FontColor(Pdf.Ink2);
                    }
                });
                row.RelativeItem().Column(c =>
                {
                    c.Item().Element(Label).Text("ORDER");
                    foreach (var (label, value) in m.Order)
                    {
                        c.Item().PaddingBottom(0.8f, Unit.Millimetre).Row(r =>
                        {
                            r.AutoItem().Text(label).FontSize(8.5f).FontColor(Pdf.Ink2);
                            r.RelativeItem().AlignRight().Text(value).FontSize(8.5f);
                        });
                    }
                });
                row.RelativeItem().Column(c =>
                {
                    c.Item().Element(Label).Text("DESIGN REFERENCE");
                    c.Item().Height(32, Unit.Millimetre).Border(0.6f).BorderColor(Pdf.LineStrong).Background(Pdf.Sunken).Padding(1, Unit.Millimetre)
                        .AlignCenter().AlignMiddle().Element(box =>
                        {
                            if (m.Design is not null)
                            {
                                box.Image(m.Design).FitArea();
                            }
                            else
                            {
                                box.Text("No design picture").FontSize(8).FontColor(Pdf.Ink3);
                            }
                        });
                });
            });

            col.Item().PaddingTop(5, Unit.Millimetre).Element(c => Components(c, m));

            col.Item().PaddingTop(6, Unit.Millimetre).ShowEntire().Column(c =>
            {
                c.Item().PaddingBottom(1.5f, Unit.Millimetre).Text("Production stages").FontFamily(Pdf.Display).FontSize(13);
                c.Item().Element(x => Stages(x, m));
            });

            Pdf.Closing(col, closing => closing.PaddingTop(6, Unit.Millimetre).Row(row =>
            {
                row.Spacing(5, Unit.Millimetre);
                row.RelativeItem(1.15f).Border(0.6f).BorderColor(Pdf.Line).Padding(3, Unit.Millimetre).Column(c =>
                {
                    c.Item().Element(Label).Text("QC CHECKLIST");
                    c.Item().Table(t =>
                    {
                        t.ColumnsDefinition(d => { d.RelativeColumn(); d.RelativeColumn(); });
                        foreach (var item in QcChecklist)
                        {
                            t.Cell().PaddingBottom(1, Unit.Millimetre).Row(r =>
                            {
                                r.ConstantItem(3.4f, Unit.Millimetre).Height(3.4f, Unit.Millimetre).Border(0.6f).BorderColor(Pdf.Ink3);
                                r.ConstantItem(1.5f, Unit.Millimetre);
                                r.RelativeItem().Text(item).FontSize(8.5f);
                            });
                        }
                    });
                });
                row.RelativeItem().Border(0.6f).BorderColor(Pdf.Line).Padding(3, Unit.Millimetre).MinHeight(22, Unit.Millimetre).Column(c =>
                {
                    c.Item().Element(Label).Text("NOTES");
                    if (!string.IsNullOrWhiteSpace(m.Notes))
                    {
                        c.Item().Text(m.Notes).FontSize(8.5f).FontColor(Pdf.Ink2);
                    }
                });
            }), 14, sign => sign.Row(row =>
            {
                row.Spacing(8, Unit.Millimetre);
                foreach (var who in Signers)
                {
                    row.RelativeItem().BorderTop(0.8f).BorderColor(Pdf.Ink2).PaddingTop(1, Unit.Millimetre).AlignCenter().Text(who).FontSize(8).FontColor(Pdf.Ink2);
                }
            }));
        });
    }

    private static void Components(IContainer container, JobCardPrint m)
    {
        container.Table(t =>
        {
            t.ColumnsDefinition(d =>
            {
                d.ConstantColumn(7, Unit.Millimetre);
                d.RelativeColumn(2.6f);
                d.RelativeColumn(2.2f);
                d.ConstantColumn(10, Unit.Millimetre);
                d.RelativeColumn(1.8f);
                d.RelativeColumn(1.8f);
                d.ConstantColumn(11, Unit.Millimetre);
            });

            t.Header(h =>
            {
                foreach (var head in ComponentHeads)
                {
                    h.Cell().Background(Pdf.Sunken).BorderBottom(0.6f).BorderColor(Pdf.LineStrong).PaddingVertical(1.8f, Unit.Millimetre).PaddingHorizontal(1, Unit.Millimetre)
                        .Text(head).FontFamily(Pdf.Mono).FontSize(6.5f).LetterSpacing(0.08f).FontColor(Pdf.Ink3);
                }
            });

            var i = 0;
            foreach (var c in m.Components)
            {
                i++;
                IContainer Cell(IContainer x) => x.BorderBottom(0.4f).BorderColor(Pdf.Line).PaddingVertical(1.6f, Unit.Millimetre).PaddingHorizontal(1, Unit.Millimetre);
                t.Cell().Element(Cell).Text(i.ToString(System.Globalization.CultureInfo.InvariantCulture)).FontColor(Pdf.Ink3);
                t.Cell().Element(Cell).Row(row =>
                {
                    Pdf.Photo(row, c.OrderLineId is { } line ? m.Photos.GetValueOrDefault(line) : null, 10); // the name column is narrow here
                    row.RelativeItem().Column(x =>
                    {
                        x.Item().Text(c.Name);
                        if (!string.IsNullOrWhiteSpace(c.Notes))
                        {
                            x.Item().Text(c.Notes).FontSize(7.5f).FontColor(Pdf.Ink3);
                        }
                    });
                });
                t.Cell().Element(Cell).Text(c.Size ?? string.Empty).FontFamily(Pdf.Mono).FontSize(8.5f);
                t.Cell().Element(Cell).AlignRight().Text(c.Quantity.ToString(System.Globalization.CultureInfo.InvariantCulture));
                t.Cell().Element(Cell).Text(c.Material ?? string.Empty);
                t.Cell().Element(Cell).Text(c.Finish ?? string.Empty);
                t.Cell().Element(Cell).AlignCenter().AlignMiddle().Width(3.6f, Unit.Millimetre).Height(3.6f, Unit.Millimetre).Border(0.6f).BorderColor(Pdf.Ink3);
            }
        });
    }

    private static void Stages(IContainer container, JobCardPrint m)
    {
        container.Table(t =>
        {
            t.ColumnsDefinition(d =>
            {
                d.RelativeColumn(2.4f);
                d.RelativeColumn(1.2f);
                d.RelativeColumn(1.1f);
                d.RelativeColumn(1.1f);
                d.RelativeColumn(1.4f);
                d.RelativeColumn(1.6f);
            });
            t.Header(h =>
            {
                foreach (var head in StageHeads)
                {
                    h.Cell().Background(Pdf.Sunken).BorderBottom(0.6f).BorderColor(Pdf.LineStrong).PaddingVertical(1.8f, Unit.Millimetre).PaddingHorizontal(1, Unit.Millimetre)
                        .Text(head).FontFamily(Pdf.Mono).FontSize(6.5f).LetterSpacing(0.08f).FontColor(Pdf.Ink3);
                }
            });

            foreach (var s in m.Stages)
            {
                IContainer Cell(IContainer x) => x.BorderBottom(0.4f).BorderColor(Pdf.Line).PaddingVertical(1.6f, Unit.Millimetre).PaddingHorizontal(1, Unit.Millimetre);
                t.Cell().Element(Cell).Text(s.Name);
                t.Cell().Element(Cell).Text(Pdf.Quantity(s.PlannedDays));
                t.Cell().Element(Cell).Text(string.Empty);
                t.Cell().Element(Cell).Text(string.Empty);
                t.Cell().Element(Cell).Text(string.Empty);
                t.Cell().Element(Cell).Text(string.Empty);
            }
        });
    }

    private static IContainer Label(IContainer container) =>
        container.PaddingBottom(1.2f, Unit.Millimetre).DefaultTextStyle(s => s.FontFamily(Pdf.Mono).FontSize(6.5f).LetterSpacing(0.1f).FontColor(Pdf.Ink3));
}
