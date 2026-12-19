using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Mostrar.Application;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Authorization;
using Mostrar.Application.Design;
using Mostrar.Application.Errors;
using Mostrar.Application.Files;
using Mostrar.Application.Sales;
using Mostrar.Domain.Catalogue;
using Mostrar.Domain.Common;
using Mostrar.Domain.Organisation;
using Mostrar.Domain.Sales;
using Mostrar.Domain.Tax;
using Mostrar.Domain.Workflow;
using Mostrar.Infrastructure.Documents;
using Mostrar.Infrastructure.Jobs;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Infrastructure.Sales;

/// <summary>Quotation PDF, the Send box texts and the customer's link (task 1.9). Rules: see <see cref="IQuotationDocuments"/>.</summary>
internal sealed class QuotationDocuments(
    AppDbContext db,
    ICurrentPermissions permissions,
    IClock clock,
    IServiceScopeFactory scopes,
    IFileStore files,
    Files.DocumentCopies copies) : IQuotationDocuments
{
    public async Task<QuotationFile> PdfAsync(long id, CancellationToken cancellationToken)
    {
        var quotation = await VisibleAsync(id, cancellationToken).ConfigureAwait(false);
        var file = await RenderAsync(db, files, quotation, cancellationToken).ConfigureAwait(false);
        await KeepAsync(quotation, file).ConfigureAwait(false);
        return file;
    }

    public async Task<QuotationShareDto> ShareAsync(long id, string apiAddress, string appAddress, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(apiAddress);
        ArgumentNullException.ThrowIfNull(appAddress);
        var q = await VisibleAsync(id, cancellationToken).ConfigureAwait(false);
        var party = await PartyAsync(db, q, cancellationToken).ConfigureAwait(false);
        var companyName = await db.Companies.AsNoTracking().Where(c => c.Id == q.CompanyId).Select(c => c.Name).FirstAsync(cancellationToken).ConfigureAwait(false);
        var template = await db.MessageTemplates.AsNoTracking().FirstOrDefaultAsync(t => t.Kind == MessageKind.QuotationSent, cancellationToken).ConfigureAwait(false);
        var start = MessageTexts.Starting(MessageKind.QuotationSent);
        var link = $"{apiAddress.TrimEnd('/')}/{QuotationLinks.PublicPath}{q.ShareToken}";

        var values = new Dictionary<string, string>(StringComparer.Ordinal)
        {
            ["{CustomerName}"] = party.Block.Title,
            ["{DocNo}"] = DocNo(q),
            ["{Amount}"] = "₹" + Pdf.Money(q.GrandTotal),
            ["{Link}"] = link,
            ["{CompanyName}"] = companyName,
            ["{ValidUntil}"] = Pdf.Date(q.ValidTill),
        };
        string Fill(string text) => values.Aggregate(text, (t, v) => t.Replace(v.Key, v.Value, StringComparison.Ordinal));

        // Made from a shop design (task D.9): the design sheet and the 3D view go below the template text, on the same key.
        var designLines = q.ShopDesignId is null
            ? string.Empty
            : $"\n\nDesign sheet: {DesignLinks.Sheet(apiAddress, q.ShareToken)}\nSee your shop in 3D: {DesignLinks.View(appAddress, q.ShareToken)}";

        return new QuotationShareDto(link, party.Mobile, party.Email,
            Fill(template?.WhatsAppText ?? start.WhatsApp) + designLines, Fill(template?.EmailSubject ?? start.Subject), Fill(template?.EmailBody ?? start.Body) + designLines);
    }

    public async Task<PublicQuotationFile?> PublicPdfAsync(string token, CancellationToken cancellationToken)
    {
        if (token is not { Length: Quotation.ShareTokenLength })
        {
            return null;
        }

        // Nobody is signed in: find the key across companies, then work as that company in a scope of its own (as a job does).
        var found = await db.Quotations.IgnoreQueryFilters([AppDbContext.CompanyFilter]).AsNoTracking()
            .SingleOrDefaultAsync(q => q.ShareToken == token, cancellationToken).ConfigureAwait(false);
        var state = found?.LinkState(IndiaTime.DateOf(clock.UtcNow));
        if (found is null || state == QuotationLinkState.NotSent)
        {
            return null;
        }

        await using var scope = scopes.CreateAsyncScope();
        scope.ServiceProvider.GetRequiredService<JobCompany>().CompanyId = found.CompanyId;
        var companyDb = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var companyName = await companyDb.Companies.AsNoTracking().Where(c => c.Id == found.CompanyId).Select(c => c.Name)
            .FirstAsync(cancellationToken).ConfigureAwait(false);
        var file = state == QuotationLinkState.Open ? await RenderAsync(companyDb, files, found, cancellationToken).ConfigureAwait(false) : null;
        if (file is not null)
        {
            await KeepAsync(found, file).ConfigureAwait(false);
        }

        return new PublicQuotationFile(state!.Value, companyName, file);
    }

    /// <summary>documents/quotations/QT-0002/QT-0002-v2.pdf (task 5.6).</summary>
    private Task KeepAsync(Quotation q, QuotationFile file) =>
        copies.KeepAsync(file.Content, $"{q.Number} v{q.VersionNumber}", Files.DocumentCopies.Quotations, q.Number);

    private async Task<Quotation> VisibleAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        return await db.Quotations.WithinScope(me, Permissions.Quotations).AsNoTracking()
            .SingleOrDefaultAsync(q => q.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That quotation was not found.");
    }

    private static string DocNo(Quotation q) => q.VersionNumber > 1 ? $"{q.Number} v{q.VersionNumber}" : q.Number;

    private sealed record Party(PrintBlock Block, string? Mobile, string? Email);

    private static async Task<Party> PartyAsync(AppDbContext db, Quotation q, CancellationToken cancellationToken)
    {
        if (q.CustomerId is { } customerId)
        {
            var c = await db.Customers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(x => x.Id == customerId)
                .Select(x => new
                {
                    x.BusinessName,
                    x.AddressLine1,
                    x.AddressLine2,
                    x.City,
                    x.PinCode,
                    x.StateCode,
                    x.Gstin,
                    Contact = db.CustomerContacts.Where(k => k.CustomerId == x.Id).OrderByDescending(k => k.IsPrimary).ThenBy(k => k.Id)
                        .Select(k => new { k.Name, k.Role, k.Mobile, k.Email }).FirstOrDefault(),
                })
                .FirstAsync(cancellationToken).ConfigureAwait(false);
            List<string> lines = [];
            if (c.Contact is not null)
            {
                lines.Add("Attn: " + c.Contact.Name + (c.Contact.Role is null ? string.Empty : ", " + c.Contact.Role));
            }

            AddIfAny(lines, Join(", ", c.AddressLine1, c.AddressLine2));
            AddIfAny(lines, CityLine(c.City, c.PinCode, c.StateCode));
            AddIfAny(lines, Join(" · ", Pdf.Phone(c.Contact?.Mobile), c.Gstin is null ? null : "GSTIN\u00A0" + c.Gstin));
            return new Party(new PrintBlock(c.BusinessName, lines), c.Contact?.Mobile, c.Contact?.Email);
        }

        var l = await db.Leads.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(x => x.Id == q.LeadId)
            .Select(x => new { x.BusinessName, x.ContactName, x.Mobile, x.Email, x.City, x.StateCode })
            .FirstAsync(cancellationToken).ConfigureAwait(false);
        List<string> leadLines = [];
        AddIfAny(leadLines, l.ContactName is null ? null : "Attn: " + l.ContactName);
        AddIfAny(leadLines, CityLine(l.City, null, l.StateCode));
        AddIfAny(leadLines, Pdf.Phone(l.Mobile));
        return new Party(new PrintBlock(l.BusinessName, leadLines), l.Mobile, l.Email);
    }

    /// <summary>Loads everything the PDF shows (as the company of <paramref name="db"/>'s current user) and draws it.</summary>
    private static async Task<QuotationFile> RenderAsync(AppDbContext db, IFileStore files, Quotation q, CancellationToken cancellationToken)
    {
        var lines = await db.QuotationLines.AsNoTracking().Where(l => l.QuotationId == q.Id).OrderBy(l => l.SortOrder)
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var itemIds = lines.SelectMany(l => new[] { l.FinishId, l.ColourId, l.UnitId }).OfType<long>().Distinct().ToList();
        var items = await db.MasterItems.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(m => itemIds.Contains(m.Id))
            .ToDictionaryAsync(m => m.Id, m => m.Name, cancellationToken).ConfigureAwait(false);
        var photos = await PhotosAsync(db, files, lines, cancellationToken).ConfigureAwait(false);
        var company = await db.Companies.AsNoTracking().FirstAsync(c => c.Id == q.CompanyId, cancellationToken).ConfigureAwait(false);
        var branchGstin = await db.Branches.AsNoTracking().Where(b => b.Id == q.BranchId).Select(b => b.Gstin)
            .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        var images = await db.CompanyImages.AsNoTracking().ToDictionaryAsync(i => i.Kind, i => i.Data, cancellationToken).ConfigureAwait(false);
        var bank = await db.BankAccounts.AsNoTracking().FirstOrDefaultAsync(a => a.IsPrintDefault, cancellationToken).ConfigureAwait(false);
        var layout = await db.PrintLayouts.AsNoTracking().FirstOrDefaultAsync(p => p.Document == PrintDocument.Quotation, cancellationToken).ConfigureAwait(false)
            ?? new PrintLayout(q.CompanyId, PrintDocument.Quotation);
        var advance = await db.WorkflowSettings.AsNoTracking().Select(w => (decimal?)w.AdvancePercent).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false) ?? 0m;
        var salesperson = await db.Users.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(u => u.Id == q.AssignedToId)
            .Select(u => u.FullName).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        var party = await PartyAsync(db, q, cancellationToken).ConfigureAwait(false);
        // Task 1.10: the approved design revision of this quotation number prints as a "Design Rev B" row.
        var design = await db.QuotationDesigns.AsNoTracking().Where(d => d.QuotationNumber == q.Number && d.Status == DesignStatus.Approved)
            .Select(d => new { d.Revision, d.ApprovedOn }).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        var showroom = q.ShowroomId is { } showroomId
            ? await db.CustomerShowrooms.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(s => s.Id == showroomId)
                .Select(s => new { s.Name, s.AddressLine1, s.AddressLine2, s.City, s.PinCode, s.StateCode })
                .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
            : null;

        var seller = new PrintBlock(company.Name,
        [
            .. new[]
            {
                Join(", ", company.AddressLine1, company.AddressLine2),
                company.City is null ? null : CityLine(company.City, company.PinCode, company.StateCode),
                Join(" · ", company.Phone, company.Email, (branchGstin ?? company.Gstin) is { } gstin ? "GSTIN\u00A0" + gstin : null),
            }.OfType<string>().Where(s => s.Length > 0),
        ]);

        var interState = q.PlaceOfSupply != q.SellerStateCode;
        List<PrintTotal> totals = [new("Gross", Pdf.Money(q.Gross))];
        if (q.Discount != 0)
        {
            totals.Add(new("Discount", "− " + Pdf.Money(q.Discount)));
        }

        totals.Add(new("Taxable value", Pdf.Money(q.Taxable)));
        foreach (var rate in lines.GroupBy(l => l.GstPercent).OrderBy(g => g.Key))
        {
            if (interState)
            {
                AddTax(totals, $"IGST {Pdf.Percent(rate.Key)}", rate.Sum(l => l.Igst));
            }
            else
            {
                AddTax(totals, $"CGST {Pdf.Percent(rate.Key / 2)}", rate.Sum(l => l.Cgst));
                AddTax(totals, $"SGST {Pdf.Percent(rate.Key / 2)}", rate.Sum(l => l.Sgst));
            }
        }

        totals.Add(new("Round off", Pdf.Money(q.RoundOff)));

        var print = new QuotationPrint(
            seller,
            images.GetValueOrDefault(CompanyImageKind.Logo),
            layout.Logo,
            layout.ShowSignature ? images.GetValueOrDefault(CompanyImageKind.Signature) : null,
            $"{q.Number} · v{q.VersionNumber}",
            Pdf.Date(q.ValidTill),
            q.Status is QuotationStatus.Draft or QuotationStatus.PendingApproval,
            party.Block,
            showroom is null
                ? null
                : new PrintBlock(showroom.Name, [Join(", ", showroom.AddressLine1, showroom.AddressLine2), CityLine(showroom.City, showroom.PinCode, showroom.StateCode)]),
            [
                ("Date", Pdf.Date(q.QuoteDate)),
                .. salesperson is null ? Array.Empty<(string, string)>() : [("Salesperson", salesperson)],
                ("Place of supply", StateLabel(q.PlaceOfSupply)),
                .. design is null ? Array.Empty<(string, string)>() : [("Design", $"Rev {design.Revision}" + (design.ApprovedOn is { } on ? $" · approved {Pdf.Date(on)}" : string.Empty))],
            ],
            [.. lines.Select(l => PrintLineOf(l, items, photos))],
            totals,
            "₹" + Pdf.Money(q.GrandTotal),
            advance > 0 ? new PrintTotal($"Advance ({Pdf.Percent(advance)})", Pdf.Money(Math.Round(q.GrandTotal * advance / 100m, 2, MidpointRounding.AwayFromZero))) : null,
            AmountInWords.Rupees(q.GrandTotal),
            [.. (q.Terms ?? layout.Terms ?? string.Empty).Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)],
            layout.ShowBankDetails && bank is not null
                ? $"Bank: {Join(", ", bank.BankName, bank.BranchName)} · A/c {bank.AccountNumber} · IFSC {bank.Ifsc}"
                : null,
            layout.Footer,
            company.Website?.Replace("https://", string.Empty, StringComparison.OrdinalIgnoreCase).Replace("http://", string.Empty, StringComparison.OrdinalIgnoreCase).TrimEnd('/'));

        var fileName = DocNo(q).Replace('/', '-').Replace(' ', '-') + ".pdf";
        return new QuotationFile(QuotationPdf.Render(print), fileName);
    }

    /// <summary>
    /// Task E.2: each catalogue line's product main photo (else its oldest photo, as on the product page), by variant id.
    /// Typed lines, charges and products without a readable photo get none.
    /// </summary>
    private static async Task<Dictionary<long, byte[]>> PhotosAsync(AppDbContext db, IFileStore files, List<QuotationLine> lines, CancellationToken cancellationToken)
    {
        var variantIds = lines.Select(l => l.ProductVariantId).OfType<long>().Distinct().ToList();
        var keys = await (
            from v in db.ProductVariants.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter])
            join p in db.Products.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]) on v.ProductId equals p.Id
            where variantIds.Contains(v.Id)
            select new
            {
                v.Id,
                Key = db.Attachments.Where(a => a.RecordType == Product.RecordKey && a.RecordId == p.Id && a.ContentType.StartsWith("image/"))
                    .OrderBy(a => a.Id == p.MainPhotoId ? 0 : 1).ThenBy(a => a.Id).Select(a => a.StorageKey).FirstOrDefault(),
            }).ToListAsync(cancellationToken).ConfigureAwait(false);

        Dictionary<string, byte[]?> read = [];
        Dictionary<long, byte[]> photos = [];
        foreach (var (variantId, key) in keys.Where(k => k.Key is not null).Select(k => (k.Id, k.Key!)))
        {
            if (!read.TryGetValue(key, out var bytes))
            {
                read[key] = bytes = await Pdf.ImageAsync(files, key, cancellationToken).ConfigureAwait(false);
            }

            if (bytes is not null)
            {
                photos[variantId] = bytes;
            }
        }

        return photos;
    }

    private static PrintLine PrintLineOf(QuotationLine l, Dictionary<long, string> items, Dictionary<long, byte[]> photos)
    {
        var name = l.Description.Split('\n', 2, StringSplitOptions.TrimEntries);
        var extra = Join(" · ", name.Length > 1 ? name[1] : null, SizeText(l.LengthMm, l.WidthMm, l.HeightMm), Item(items, l.FinishId), Item(items, l.ColourId));
        var unit = Item(items, l.UnitId);
        return new PrintLine(
            name[0],
            extra.Length == 0 ? null : extra,
            l.HsnCode,
            Pdf.Quantity(l.Quantity) + (unit is null ? string.Empty : " " + unit),
            Pdf.Money(l.Rate),
            l.DiscountPercent == 0 ? "—" : Pdf.Percent(l.DiscountPercent),
            Pdf.Money(l.Taxable),
            l.ProductVariantId is { } v ? photos.GetValueOrDefault(v) : null);
    }

    private static string? Item(Dictionary<long, string> items, long? id) => id is { } i ? items.GetValueOrDefault(i) : null;

    internal static void AddTax(List<PrintTotal> totals, string label, decimal amount)
    {
        if (amount != 0)
        {
            totals.Add(new(label, Pdf.Money(amount)));
        }
    }

    internal static string StateLabel(string code) => $"{IndianStates.ByCode.GetValueOrDefault(code, code)} ({code})";

    internal static string CityLine(string? city, string? pin, string? stateCode) =>
        Join(", ", Join(" ", city, pin), stateCode is null ? null : IndianStates.ByCode.GetValueOrDefault(stateCode));

    /// <summary>A typed line's own size (task E.11), for example "2000 × 500 × 100 mm"; null when none is given.</summary>
    internal static string? SizeText(int? lengthMm, int? widthMm, int? heightMm)
    {
        var parts = new[] { lengthMm, widthMm, heightMm }.OfType<int>().Select(n => n.ToString(CultureInfo.InvariantCulture)).ToList();
        return parts.Count == 0 ? null : string.Join(" × ", parts) + " mm";
    }

    internal static string Join(string separator, params string?[] parts) =>
        string.Join(separator, parts.Where(p => !string.IsNullOrWhiteSpace(p)));

    internal static void AddIfAny(List<string> lines, string? line)
    {
        if (!string.IsNullOrWhiteSpace(line))
        {
            lines.Add(line);
        }
    }
}
