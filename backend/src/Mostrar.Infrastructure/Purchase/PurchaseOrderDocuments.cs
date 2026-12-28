using Microsoft.EntityFrameworkCore;
using Mostrar.Application;
using Mostrar.Application.Authorization;
using Mostrar.Application.Errors;
using Mostrar.Application.Purchase;
using Mostrar.Domain.Organisation;
using Mostrar.Domain.Purchase;
using Mostrar.Domain.Tax;
using Mostrar.Domain.Workflow;
using Mostrar.Infrastructure.Documents;
using Mostrar.Infrastructure.Persistence;
using static Mostrar.Infrastructure.Sales.QuotationDocuments;

namespace Mostrar.Infrastructure.Purchase;

/// <summary>
/// Purchase order PDF and the Send box texts (task 3.2). The PDF uses the quotation's layout with other words. Decided 28 Nov 2026:
/// WhatsApp opens with the text (no public link: the supplier is outside), the person attaches the downloaded PDF; both need
/// See cost, as the PDF shows rates and the total.
/// </summary>
internal sealed class PurchaseOrderDocuments(AppDbContext db, ICurrentPermissions permissions, Application.Files.IFileStore files, Files.DocumentCopies copies) : IPurchaseOrderDocuments
{
    public async Task<PurchaseOrderFile> PdfAsync(long id, CancellationToken cancellationToken)
    {
        var po = await VisibleAsync(id, cancellationToken).ConfigureAwait(false);
        var supplier = await db.Suppliers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().FirstAsync(s => s.Id == po.SupplierId, cancellationToken).ConfigureAwait(false);
        var lines = await db.PurchaseOrderLines.AsNoTracking().Where(l => l.PurchaseOrderId == po.Id).OrderBy(l => l.SortOrder).ToListAsync(cancellationToken).ConfigureAwait(false);
        var materialIds = lines.Select(l => l.MaterialId).ToList();
        var materials = await db.Materials.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(m => materialIds.Contains(m.Id))
            .ToDictionaryAsync(m => m.Id, m => new { m.Code, m.Name }, cancellationToken).ConfigureAwait(false);
        var photos = await ItemPhotos.ForMaterialsAsync(db, files, materialIds, cancellationToken).ConfigureAwait(false);
        var unitIds = lines.Select(l => l.UnitId).Distinct().ToList();
        var units = await db.MasterItems.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(m => unitIds.Contains(m.Id))
            .ToDictionaryAsync(m => m.Id, m => m.Name, cancellationToken).ConfigureAwait(false);
        var company = await db.Companies.AsNoTracking().FirstAsync(c => c.Id == po.CompanyId, cancellationToken).ConfigureAwait(false);
        var branchGstin = await db.Branches.AsNoTracking().Where(b => b.Id == po.BranchId).Select(b => b.Gstin).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        var images = await db.CompanyImages.AsNoTracking().ToDictionaryAsync(i => i.Kind, i => i.Data, cancellationToken).ConfigureAwait(false);
        var layout = await db.PrintLayouts.AsNoTracking().FirstOrDefaultAsync(p => p.Document == PrintDocument.PurchaseOrder, cancellationToken).ConfigureAwait(false)
            ?? new PrintLayout(po.CompanyId, PrintDocument.PurchaseOrder);

        var seller = new PrintBlock(company.Name,
        [
            .. new[]
            {
                Join(", ", company.AddressLine1, company.AddressLine2),
                company.City is null ? null : CityLine(company.City, company.PinCode, company.StateCode),
                Join(" · ", company.Phone, company.Email, (branchGstin ?? company.Gstin) is { } gstin ? "GSTIN " + gstin : null),
            }.OfType<string>().Where(s => s.Length > 0),
        ]);
        List<string> supplierLines = [];
        AddIfAny(supplierLines, supplier.ContactPerson is null ? null : "Attn: " + supplier.ContactPerson);
        AddIfAny(supplierLines, Join(", ", supplier.AddressLine1, supplier.AddressLine2));
        AddIfAny(supplierLines, CityLine(supplier.City, supplier.PinCode, supplier.StateCode));
        AddIfAny(supplierLines, Join(" · ", Pdf.Phone(supplier.Mobile), supplier.Gstin is null ? null : "GSTIN " + supplier.Gstin));

        List<PrintTotal> totals = [new("Taxable value", Pdf.Money(po.Taxable))];
        foreach (var rate in lines.GroupBy(l => l.GstPercent).OrderBy(g => g.Key))
        {
            if (po.SupplierStateCode != po.OurStateCode)
            {
                AddTax(totals, $"IGST {Pdf.Percent(rate.Key)}", rate.Sum(l => l.Igst));
            }
            else
            {
                AddTax(totals, $"CGST {Pdf.Percent(rate.Key / 2)}", rate.Sum(l => l.Cgst));
                AddTax(totals, $"SGST {Pdf.Percent(rate.Key / 2)}", rate.Sum(l => l.Sgst));
            }
        }

        totals.Add(new("Round off", Pdf.Money(po.RoundOff)));

        List<(string Label, string Value)> details = [("Date", Pdf.Date(po.PoDate))];
        if (po.ExpectedDate is { } expected)
        {
            details.Add(("Expected", Pdf.Date(expected)));
        }

        details.Add(("Deliver to", StateLabel(po.OurStateCode)));
        if (supplier.PaymentTermsDays is { } days)
        {
            details.Add(("Payment terms", days == 0 ? "Immediate" : $"{days} days"));
        }

        var print = new QuotationPrint(
            seller,
            images.GetValueOrDefault(CompanyImageKind.Logo),
            layout.Logo,
            layout.ShowSignature ? images.GetValueOrDefault(CompanyImageKind.Signature) : null,
            po.Number,
            string.Empty,
            po.Status is PurchaseOrderStatus.Draft or PurchaseOrderStatus.PendingApproval,
            new PrintBlock(supplier.Name, supplierLines),
            null,
            details,
            [.. lines.Select(l =>
            {
                var m = materials[l.MaterialId];
                var unit = units.GetValueOrDefault(l.UnitId);
                return new PrintLine(m.Name, m.Code, l.HsnCode, Pdf.Quantity(l.Quantity) + (unit is null ? string.Empty : " " + unit),
                    Pdf.Money(l.Rate), Pdf.Percent(l.GstPercent), Pdf.Money(l.Taxable), photos.GetValueOrDefault(l.MaterialId));
            })],
            totals,
            "₹" + Pdf.Money(po.GrandTotal),
            null,
            AmountInWords.Rupees(po.GrandTotal),
            [.. (po.Terms ?? layout.Terms ?? string.Empty).Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)],
            null,
            layout.Footer,
            company.Website?.Replace("https://", string.Empty, StringComparison.OrdinalIgnoreCase).Replace("http://", string.Empty, StringComparison.OrdinalIgnoreCase).TrimEnd('/'),
            new PrintWords("Purchase order", po.ExpectedDate is { } d ? $"Expected by {Pdf.Date(d)}" : string.Empty, "Supplier", "GST", "Supplier acknowledgement (sign & seal)"));

        var file = new PurchaseOrderFile(QuotationPdf.Render(print), po.Number.Replace('/', '-') + ".pdf");
        await copies.KeepAsync(file.Content, file.FileName, Files.DocumentCopies.PurchaseOrders).ConfigureAwait(false);
        return file;
    }

    public async Task<PurchaseOrderShareDto> ShareAsync(long id, CancellationToken cancellationToken)
    {
        var po = await VisibleAsync(id, cancellationToken).ConfigureAwait(false);
        var supplier = await db.Suppliers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(s => s.Id == po.SupplierId)
            .Select(s => new { s.Name, s.ContactPerson, s.Mobile, s.Email }).FirstAsync(cancellationToken).ConfigureAwait(false);
        var company = await db.Companies.AsNoTracking().Where(c => c.Id == po.CompanyId).Select(c => c.Name).FirstAsync(cancellationToken).ConfigureAwait(false);

        var expected = po.ExpectedDate is { } d ? $" We would like the goods by {Pdf.Date(d)}." : string.Empty;
        var body = $"Hello {supplier.ContactPerson ?? supplier.Name},\n\nPlease find our purchase order {po.Number} dated {Pdf.Date(po.PoDate)} for ₹{Pdf.Money(po.GrandTotal)}.{expected}\nPlease confirm that you have received it.\n\nThank you,\n{company}";
        return new PurchaseOrderShareDto(supplier.Mobile, supplier.Email, body, $"Purchase order {po.Number} from {company}", body);
    }

    private async Task<PurchaseOrder> VisibleAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        if (!me.CanSeeCost)
        {
            throw new BusinessRuleException("The purchase order shows rates and totals, so it needs the \"See cost\" right.");
        }

        return await db.PurchaseOrders.WithinScope(me, Permissions.PurchaseOrders).AsNoTracking().SingleOrDefaultAsync(p => p.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That purchase order was not found.");
    }
}
