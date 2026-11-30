using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Sales;
using Mostrar.Domain.Organisation;
using Mostrar.Domain.Sales;
using Mostrar.Domain.Workflow;
using Mostrar.Infrastructure.Documents;
using Mostrar.Infrastructure.Persistence;
using QRCoder;
using static Mostrar.Infrastructure.Sales.QuotationDocuments;

namespace Mostrar.Infrastructure.Sales;

/// <summary>Loads and formats what the tax invoice PDF shows (task 4.1), laid out like docs/samples/invoice.pdf.</summary>
internal static class InvoiceDocuments
{
    public static async Task<InvoiceFile> RenderAsync(AppDbContext db, Invoice inv, InvoiceDto dto, InvoiceCopy copy, CancellationToken cancellationToken)
    {
        var (company, seller, billTo, images) = await PartiesAsync(db, inv.CompanyId, inv.BranchId, inv.CustomerId, cancellationToken).ConfigureAwait(false);
        var bank = await db.BankAccounts.AsNoTracking().FirstOrDefaultAsync(a => a.IsPrintDefault, cancellationToken).ConfigureAwait(false);
        var layout = await db.PrintLayouts.AsNoTracking().FirstOrDefaultAsync(p => p.Document == PrintDocument.TaxInvoice, cancellationToken).ConfigureAwait(false)
            ?? new PrintLayout(inv.CompanyId, PrintDocument.TaxInvoice);
        var showroom = inv.ShowroomId is { } showroomId
            ? await db.CustomerShowrooms.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(s => s.Id == showroomId)
                .Select(s => new { s.Name, s.AddressLine1, s.AddressLine2, s.City, s.PinCode, s.StateCode }).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
            : null;

        // Task 5.1: the order's dispatched challans.
        var challans = await db.DeliveryChallans.AsNoTracking().Where(c => c.SalesOrderId == inv.SalesOrderId && c.Status != Domain.Dispatch.ChallanStatus.Ready)
            .OrderBy(c => c.Id).Select(c => c.Number).ToListAsync(cancellationToken).ConfigureAwait(false);
        var inter = dto.Totals.IsInterState;
        var (totals, hsn) = TaxBlocks(inter, dto.Lines.Select(l => (l.HsnCode, l.GstPercent, l.Taxable, l.Gst)).ToList(), dto.Totals.RoundOff);

        var live = dto.Status is not ("Draft" or "Cancelled");
        byte[]? qr = null;
        if (live && dto.Balance > 0 && bank?.UpiId is { } upi)
        {
            var pay = $"upi://pay?pa={Uri.EscapeDataString(upi)}&pn={Uri.EscapeDataString(company.Name)}&am={dto.Balance.ToString("0.00", System.Globalization.CultureInfo.InvariantCulture)}&cu=INR&tn={Uri.EscapeDataString("Invoice " + dto.Number)}";
            using var data = QRCodeGenerator.GenerateQrCode(pay, QRCodeGenerator.ECCLevel.M);
            qr = new PngByteQRCode(data).GetGraphic(8);
        }

        var print = new InvoicePrint(
            seller,
            images.GetValueOrDefault(CompanyImageKind.Logo),
            layout.ShowSignature ? images.GetValueOrDefault(CompanyImageKind.Signature) : null,
            dto.Number ?? "Draft",
            dto.Status switch { "Draft" => InvoiceMark.Draft, "Cancelled" => InvoiceMark.Cancelled, _ => InvoiceMark.None },
            $"Due {Pdf.Date(dto.DueDate)}",
            copy switch { InvoiceCopy.Duplicate => "DUPLICATE FOR TRANSPORTER", InvoiceCopy.Triplicate => "TRIPLICATE FOR SUPPLIER", _ => "ORIGINAL FOR RECIPIENT" },
            billTo,
            showroom is null ? null : new PrintBlock(showroom.Name, [Join(", ", showroom.AddressLine1, showroom.AddressLine2), CityLine(showroom.City, showroom.PinCode, showroom.StateCode)]),
            [
                ("Invoice date", Pdf.Date(dto.InvoiceDate)),
                ("Sales order", dto.OrderNumber),
                .. challans.Count == 0 ? Array.Empty<(string, string)>() : [("Challan", string.Join(", ", challans))],
                ("Place of supply", StateLabel(dto.PlaceOfSupply)),
                ("Reverse charge", "No"),
            ],
            inter ? "IGST" : "CGST + SGST",
            [.. dto.Lines.Select(l => new InvoicePrintLine(l.Description, l.Details, l.HsnCode ?? string.Empty,
                Pdf.Quantity(l.Quantity) + (l.Unit is null ? string.Empty : " " + l.Unit), Pdf.Money(l.Rate),
                l.DiscountPercent == 0 ? "—" : Pdf.Percent(l.DiscountPercent), Pdf.Money(l.Taxable), Pdf.Money(l.Gst), Pdf.Percent(l.GstPercent), Pdf.Money(l.Amount)))],
            inter,
            hsn,
            Pdf.Money(dto.Totals.Taxable),
            Pdf.Money(dto.Lines.Sum(l => l.Gst)),
            totals,
            "₹" + Pdf.Money(dto.Totals.GrandTotal),
            [
                .. dto.Advances.Select(a => new PrintTotal($"Advance received {a.ReceiptNumber} · {Short(a.ReceiptDate)}", "− " + Pdf.Money(a.Amount))),
                .. dto.Payments.Where(p => p.Amount > 0).Select(p => new PrintTotal(
                    $"{p.Kind switch { "Payment" => "Paid", "Credit" => "Credit used", _ => "Credit note" }} {p.Number} · {Short(p.Date)}", "− " + Pdf.Money(p.Amount))),
            ],
            dto.Advances.Count > 0 || dto.Payments.Any(p => p.Amount > 0) ? "₹" + Pdf.Money(dto.Balance) : null,
            dto.Totals.AmountInWords,
            layout.ShowBankDetails && bank is not null
                ? [$"{company.Name} · {Join(", ", bank.BankName, bank.BranchName)}", $"A/c {bank.AccountNumber} · IFSC {bank.Ifsc}",
                    .. bank.UpiId is null ? Array.Empty<string>() : [$"UPI {bank.UpiId}" + (qr is null ? string.Empty : $" · scan the QR to pay ₹{Pdf.Money(dto.Balance)}")]]
                : [],
            qr,
            layout.Footer,
            company.Website?.Replace("https://", string.Empty, StringComparison.OrdinalIgnoreCase).Replace("http://", string.Empty, StringComparison.OrdinalIgnoreCase).TrimEnd('/'));

        // Duplicate and Triplicate get their own name, so a second download does not replace the original (role test, 30 Nov 2026).
        var fileName = (dto.Number ?? $"Draft-invoice-{dto.Id}").Replace('/', '-') + (copy == InvoiceCopy.Original ? string.Empty : $"-{copy}") + ".pdf";
        return new InvoiceFile(InvoicePdf.Render(print), fileName);
    }

    /// <summary>The credit note PDF (task 4.2): the invoice layout with the credited lines, no bank block or QR.</summary>
    public static async Task<CreditNoteFile> RenderCreditNoteAsync(AppDbContext db, CreditNote note, CreditNoteDto dto, DateOnly invoiceDate, CancellationToken cancellationToken)
    {
        var (company, seller, billTo, images) = await PartiesAsync(db, note.CompanyId, note.BranchId, note.CustomerId, cancellationToken).ConfigureAwait(false);
        var layout = await db.PrintLayouts.AsNoTracking().FirstOrDefaultAsync(p => p.Document == PrintDocument.CreditNote, cancellationToken).ConfigureAwait(false)
            ?? new PrintLayout(note.CompanyId, PrintDocument.CreditNote);
        var inter = dto.Totals.IsInterState;
        var (totals, hsn) = TaxBlocks(inter, dto.Lines.Select(l => (l.HsnCode, l.GstPercent, l.Taxable, l.Gst)).ToList(), dto.Totals.RoundOff);
        var print = new InvoicePrint(
            seller,
            images.GetValueOrDefault(CompanyImageKind.Logo),
            layout.ShowSignature ? images.GetValueOrDefault(CompanyImageKind.Signature) : null,
            dto.Number,
            dto.Status == "Cancelled" ? InvoiceMark.Cancelled : InvoiceMark.None,
            $"Against invoice {dto.InvoiceNumber}",
            "ORIGINAL FOR RECIPIENT",
            billTo,
            null,
            [
                ("Credit note date", Pdf.Date(dto.NoteDate)),
                ("Invoice", $"{dto.InvoiceNumber} · {Pdf.Date(invoiceDate)}"),
                ("Place of supply", StateLabel(note.PlaceOfSupply)),
                ("Reason", dto.Reason),
            ],
            inter ? "IGST" : "CGST + SGST",
            [.. dto.Lines.Select(l => new InvoicePrintLine(l.Description, null, l.HsnCode ?? string.Empty,
                Pdf.Quantity(l.Quantity) + (l.Unit is null ? string.Empty : " " + l.Unit), Pdf.Money(l.Rate),
                l.DiscountPercent == 0 ? "—" : Pdf.Percent(l.DiscountPercent), Pdf.Money(l.Taxable), Pdf.Money(l.Gst), Pdf.Percent(l.GstPercent), Pdf.Money(l.Amount)))],
            inter,
            hsn,
            Pdf.Money(dto.Totals.Taxable),
            Pdf.Money(dto.Lines.Sum(l => l.Gst)),
            totals,
            "₹" + Pdf.Money(dto.Totals.GrandTotal),
            [],
            null,
            dto.Totals.AmountInWords,
            [],
            null,
            layout.Footer,
            company.Website?.Replace("https://", string.Empty, StringComparison.OrdinalIgnoreCase).Replace("http://", string.Empty, StringComparison.OrdinalIgnoreCase).TrimEnd('/'),
            "Credit note",
            "credit note");
        return new CreditNoteFile(InvoicePdf.Render(print), dto.Number.Replace('/', '-') + ".pdf");
    }

    /// <summary>Seller block (branch GSTIN wins), bill-to block and the company images.</summary>
    internal static async Task<(Company Company, PrintBlock Seller, PrintBlock BillTo, Dictionary<CompanyImageKind, byte[]> Images)> PartiesAsync(
        AppDbContext db, long companyId, long? branchId, long customerId, CancellationToken cancellationToken)
    {
        var company = await db.Companies.AsNoTracking().FirstAsync(c => c.Id == companyId, cancellationToken).ConfigureAwait(false);
        var branchGstin = await db.Branches.AsNoTracking().Where(b => b.Id == branchId).Select(b => b.Gstin).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        var images = await db.CompanyImages.AsNoTracking().ToDictionaryAsync(i => i.Kind, i => i.Data, cancellationToken).ConfigureAwait(false);
        var customer = await db.Customers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(c => c.Id == customerId)
            .Select(c => new { c.BusinessName, c.AddressLine1, c.AddressLine2, c.City, c.PinCode, c.StateCode, c.Gstin }).FirstAsync(cancellationToken).ConfigureAwait(false);
        var gstin = branchGstin ?? company.Gstin;
        var seller = new PrintBlock(company.Name,
        [
            .. new[]
            {
                Join(", ", company.AddressLine1, company.AddressLine2),
                company.City is null ? null : Join(", ", Join(" ", company.City, company.PinCode), StateLabel(company.StateCode)),
                Join(" · ", company.Phone, company.Email),
                Join(" · ", gstin is null ? null : "GSTIN " + gstin, company.Pan is null ? null : "PAN " + company.Pan),
            }.OfType<string>().Where(s => s.Length > 0),
        ]);
        List<string> billLines = [];
        AddIfAny(billLines, Join(", ", customer.AddressLine1, customer.AddressLine2));
        AddIfAny(billLines, Join(", ", Join(" ", customer.City, customer.PinCode), customer.StateCode is null ? null : StateLabel(customer.StateCode)));
        AddIfAny(billLines, customer.Gstin is null ? null : "GSTIN " + customer.Gstin);

        return (company, seller, new PrintBlock(customer.BusinessName, billLines), images);
    }

    /// <summary>Taxable value, CGST/SGST or IGST per rate and round off; and the HSN-wise summary.</summary>
    private static (List<PrintTotal> Totals, List<HsnRow> Hsn) TaxBlocks(bool inter, List<(string? HsnCode, decimal GstPercent, decimal Taxable, decimal Gst)> lines, decimal roundOff)
    {
        List<PrintTotal> totals = [new("Taxable value", Pdf.Money(lines.Sum(l => l.Taxable)))];
        foreach (var rate in lines.GroupBy(l => l.GstPercent).OrderBy(g => g.Key))
        {
            var tax = rate.Sum(l => l.Gst);
            if (inter)
            {
                AddTax(totals, $"IGST {Pdf.Percent(rate.Key)}", tax);
            }
            else
            {
                AddTax(totals, $"CGST {Pdf.Percent(rate.Key / 2)}", tax / 2);
                AddTax(totals, $"SGST {Pdf.Percent(rate.Key / 2)}", tax / 2);
            }
        }

        totals.Add(new("Round off", Pdf.Money(roundOff)));
        var hsn = lines.GroupBy(l => (l.HsnCode, l.GstPercent)).OrderBy(g => g.Key.HsnCode, StringComparer.Ordinal).ThenBy(g => g.Key.GstPercent)
            .Select(g => new HsnRow(g.Key.HsnCode ?? "—", Pdf.Percent(inter ? g.Key.GstPercent : g.Key.GstPercent / 2), Pdf.Money(g.Sum(l => l.Taxable)),
                Pdf.Money(inter ? g.Sum(l => l.Gst) : g.Sum(l => l.Gst) / 2)))
            .ToList();
        return (totals, hsn);
    }

    private static string Short(DateOnly date) => date.ToString("dd-MMM", System.Globalization.CultureInfo.InvariantCulture);
}
