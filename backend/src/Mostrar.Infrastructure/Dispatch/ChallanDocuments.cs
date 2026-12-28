using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Dispatch;
using Mostrar.Application.Files;
using Mostrar.Domain.Common;
using Mostrar.Domain.Dispatch;
using Mostrar.Domain.Organisation;
using Mostrar.Domain.Workflow;
using Mostrar.Infrastructure.Documents;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Sales;
using static Mostrar.Infrastructure.Sales.QuotationDocuments;

namespace Mostrar.Infrastructure.Dispatch;

/// <summary>Loads and formats what the delivery challan PDF shows (task 5.1). No prices.</summary>
internal static class ChallanDocuments
{
    public static async Task<ChallanFile> RenderAsync(AppDbContext db, IFileStore files, DeliveryChallan challan, ChallanDto dto, DateTime nowUtc, CancellationToken cancellationToken)
    {
        var (company, seller, billTo, _, images) = await InvoiceDocuments.PartiesAsync(db, challan.CompanyId, challan.BranchId, challan.CustomerId, cancellationToken).ConfigureAwait(false);
        var layout = await db.PrintLayouts.AsNoTracking().FirstOrDefaultAsync(p => p.Document == PrintDocument.DeliveryChallan, cancellationToken).ConfigureAwait(false)
            ?? new PrintLayout(challan.CompanyId, PrintDocument.DeliveryChallan);
        var showroom = challan.ShowroomId is { } showroomId
            ? await db.CustomerShowrooms.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(s => s.Id == showroomId)
                .Select(s => new { s.Name, s.AddressLine1, s.AddressLine2, s.City, s.PinCode, s.StateCode, s.ContactName, s.ContactMobile })
                .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
            : null;
        List<string> shipLines = [];
        if (showroom is not null)
        {
            AddIfAny(shipLines, Join(", ", showroom.AddressLine1, showroom.AddressLine2));
            AddIfAny(shipLines, CityLine(showroom.City, showroom.PinCode, showroom.StateCode));
            AddIfAny(shipLines, Join(" · ", showroom.ContactName, showroom.ContactMobile is null ? null : Pdf.Phone(showroom.ContactMobile)));
        }

        List<(string, string)> details =
        [
            ("Challan date", Pdf.Date(dto.ChallanDate)),
            ("Sales order", dto.OrderNumber),
        ];
        void Add(string label, string? value)
        {
            if (!string.IsNullOrWhiteSpace(value))
            {
                details.Add((label, value));
            }
        }

        Add("Transporter", dto.Transporter);
        Add("Vehicle no.", dto.VehicleNumber);
        Add("LR no.", dto.LrNumber);
        Add("Driver", dto.DriverPhone is null ? null : Pdf.Phone(dto.DriverPhone));
        Add("Dispatched", dto.DispatchedOn is { } sent ? Pdf.Date(sent) : null);

        var photos = await ItemPhotos.ForOrderLinesAsync(db, files, dto.Jobs.SelectMany(j => j.Components).Select(c => c.OrderLineId), cancellationToken).ConfigureAwait(false);
        var print = new ChallanPrint(
            seller,
            images.GetValueOrDefault(CompanyImageKind.Logo),
            layout.ShowSignature ? images.GetValueOrDefault(CompanyImageKind.Signature) : null,
            dto.Number,
            billTo,
            showroom is null ? null : new PrintBlock(showroom.Name, shipLines),
            details,
            [.. dto.Jobs.Select(j => new ChallanPrintJob(j.Number, j.Title,
                [.. j.Components.Select(c => (Join(" · ", c.Name, c.Size, c.Finish), Join(" ", Pdf.Quantity(c.Quantity), c.Unit), c.OrderLineId is { } line ? photos.GetValueOrDefault(line) : null))]))],
            [.. dto.Packages.Select(p => (p.BoxNumber, p.Contents))],
            layout.Terms,
            layout.Footer,
            (nowUtc + IndiaTime.Offset).ToString("dd-MMM-yyyy HH:mm", System.Globalization.CultureInfo.InvariantCulture));
        return new ChallanFile(ChallanPdf.Render(print), dto.Number.Replace('/', '-') + ".pdf");
    }
}
