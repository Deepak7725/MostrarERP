using ClosedXML.Excel;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Authorization;
using Mostrar.Application.Errors;
using Mostrar.Application.Exporting;
using Mostrar.Application.Import;
using Mostrar.Application.Numbering;
using Mostrar.Domain.Catalogue;
using Mostrar.Domain.Common;
using Mostrar.Domain.Crm;
using Mostrar.Domain.Inventory;
using Mostrar.Domain.Masters;
using Mostrar.Domain.Numbering;
using Mostrar.Domain.Organisation;
using Mostrar.Domain.Tax;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Infrastructure.Import;

/// <summary>
/// Reads an Excel file and adds its rows, all or nothing. The whole run happens inside one transaction: a check run (or any
/// error) rolls it back, an import with no errors commits it. Rows go through the same domain rules as the screens.
/// </summary>
internal sealed class DataImportService(
    AppDbContext db,
    ICurrentUser currentUser,
    ICurrentPermissions permissions,
    INumberingService numbering,
    IClock clock) : IDataImportService
{
    private const string AddedNote = "Added by data import";

    private static readonly ImportColumn[] CustomerColumns =
    [
        new("Business name", true, "The customer's name. Must be new."),
        new("GSTIN", false, "15 characters. The state is read from it. A GSTIN already in the ERP is refused."),
        new("PAN", false, "Left blank, it is read from the GSTIN."),
        new("Address line 1", true, "Billing address."),
        new("Address line 2", false, ""),
        new("City", true, ""),
        new("PIN code", false, "6 digits."),
        new("State", false, "State name or 2-digit GST code. Needed when there is no GSTIN."),
        new("Salesperson", false, "A user's name or email. Blank means you."),
        new("Payment terms (days)", false, "0 to 365. Blank means 0 (on delivery)."),
        new("Contact name", true, "The main contact."),
        new("Contact role", false, "For example Owner."),
        new("Mobile", true, "10 digits."),
        new("Email", false, ""),
        new("Notes", false, ""),
    ];

    private static readonly ImportColumn[] ProductColumns =
    [
        new("Product code", true, "Must be new. Rows with the same code are sizes of one product."),
        new("Product name", true, "Same on every row of a product."),
        new("Category", true, "A new category is added to the list."),
        new("Model", false, "A new model is added to the list."),
        new("Unit", true, "Must already be in Settings → Lists → Units (name or code)."),
        new("HSN code", true, "4, 6 or 8 digits. A new HSN code is added."),
        new("GST %", true, "Must be an active rate in Settings → Tax, for example 18."),
        new("Description", false, ""),
        new("Size label", false, "Blank means Standard."),
        new("Length (cm)", false, ""),
        new("Width (cm)", false, ""),
        new("Height (cm)", false, ""),
        new("Sale price", true, "Rupees per unit, before GST."),
        new("Cost price", false, "Kept only when you have the See cost right."),
    ];

    private static readonly ImportColumn[] MaterialColumns =
    [
        new("Material code", true, "Must be new."),
        new("Material name", true, ""),
        new("Category", true, "A new category is added to the list."),
        new("Unit", true, "Must already be in Settings → Lists → Units (name or code)."),
        new("Minimum stock", false, "The Low stock alert level."),
        new("Reorder quantity", false, ""),
        new("HSN code", false, "4, 6 or 8 digits. A new HSN code is added."),
        new("GST %", false, "Must be an active rate in Settings → Tax."),
    ];

    private static readonly ImportColumn[] StockColumns =
    [
        new("Material code", true, "A material already in the ERP with no stock lines yet."),
        new("Date", true, "The stock-taking date, for example 31-Oct-2026. Not in the future."),
        new("Quantity", true, "More than 0."),
        new("Rate", true, "Cost per unit in rupees."),
    ];

    private static ImportColumn[] ColumnsOf(ImportKind kind) => kind switch
    {
        ImportKind.Customers => CustomerColumns,
        ImportKind.Products => ProductColumns,
        ImportKind.Materials => MaterialColumns,
        ImportKind.OpeningStock => StockColumns,
        _ => throw new NotFoundException("That import is not available."),
    };

    public ExportFile Template(ImportKind kind)
    {
        var columns = ColumnsOf(kind);
        using var workbook = new XLWorkbook();
        var data = workbook.Worksheets.Add(ImportSheet.DataSheet);
        for (var c = 0; c < columns.Length; c++)
        {
            data.Cell(1, c + 1).Value = columns[c].Required ? columns[c].Heading + " *" : columns[c].Heading;
            data.Column(c + 1).Width = Math.Max(14, columns[c].Heading.Length + 6);
            data.Column(c + 1).Style.NumberFormat.Format = "@"; // typed as text: no lost zeros in PIN codes, HSN codes or mobile numbers
        }

        data.Row(1).Style.Font.Bold = true;
        data.Row(1).Style.Fill.BackgroundColor = XLColor.FromArgb(0xEE, 0xEA, 0xE0);
        data.SheetView.FreezeRows(1);

        var notes = workbook.Worksheets.Add("Notes");
        notes.Cell(1, 1).Value = "Column";
        notes.Cell(1, 2).Value = "Needed?";
        notes.Cell(1, 3).Value = "What to write";
        notes.Row(1).Style.Font.Bold = true;
        for (var c = 0; c < columns.Length; c++)
        {
            notes.Cell(c + 2, 1).Value = columns[c].Heading;
            notes.Cell(c + 2, 2).Value = columns[c].Required ? "Yes" : "No";
            notes.Cell(c + 2, 3).Value = columns[c].Help;
        }

        var last = columns.Length + 3;
        notes.Cell(last, 1).Value = "Fill the Data sheet from row 2. Keep the column names in row 1. Up to 2,000 rows. " +
            "One mistake stops the whole file, so nothing is half imported; fix the rows in the report and upload again.";
        notes.Columns().AdjustToContents(1, columns.Length + 1);

        using var stream = new MemoryStream();
        workbook.SaveAs(stream);
        return new ExportFile($"Import template - {kind}.xlsx", stream.ToArray());
    }

    public async Task<ImportReportDto> RunAsync(ImportKind kind, Stream file, bool save, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(file);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var errors = new List<ImportErrorDto>();
        var notes = new List<string>();
        var sheet = ImportSheet.Open(file, ColumnsOf(kind), errors);
        if (sheet is null || errors.Count > 0)
        {
            return new(kind, sheet?.Rows.Count ?? 0, 0, false, notes, errors);
        }

        if (sheet.Rows.Count == 0)
        {
            errors.Add(new(0, "File", "The Data sheet has no rows."));
            return new(kind, 0, 0, false, notes, errors);
        }

        await using var tx = await db.Database.BeginTransactionAsync(cancellationToken).ConfigureAwait(false);
        var created = kind switch
        {
            ImportKind.Customers => await CustomersAsync(sheet, errors, cancellationToken).ConfigureAwait(false),
            ImportKind.Products => await ProductsAsync(sheet, me.CanSeeCost, errors, notes, cancellationToken).ConfigureAwait(false),
            ImportKind.Materials => await MaterialsAsync(sheet, errors, notes, cancellationToken).ConfigureAwait(false),
            _ => await OpeningStockAsync(sheet, me.CanSeeCost, errors, cancellationToken).ConfigureAwait(false),
        };

        if (errors.Count == 0)
        {
            try
            {
                await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
            }
            catch (DbUpdateException)
            {
                errors.Add(new(0, "File", "The database refused the data (for example a code that already exists). Nothing was saved."));
            }
        }

        var saved = save && errors.Count == 0;
        if (saved)
        {
            await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        }

        errors.Sort((a, b) => a.Row.CompareTo(b.Row));
        return new(kind, sheet.Rows.Count, errors.Count == 0 ? created : 0, saved, notes, errors);
    }

    private long Company => currentUser.CompanyId ?? throw new BusinessRuleException("Sign in as a company user to import.");

    // ---- Customers ----

    private async Task<int> CustomersAsync(ImportSheet sheet, List<ImportErrorDto> errors, CancellationToken ct)
    {
        var people = await db.Users.Where(u => u.IsActive && u.CompanyId == currentUser.CompanyId).ToListAsync(ct).ConfigureAwait(false);
        var gstins = (await db.Customers.Where(c => c.Gstin != null).Select(c => c.Gstin!).ToListAsync(ct).ConfigureAwait(false)).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var names = (await db.Customers.Select(c => c.BusinessName).ToListAsync(ct).ConfigureAwait(false)).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var states = IndianStates.ByCode.ToDictionary(s => s.Value, s => s.Key, StringComparer.OrdinalIgnoreCase);
        var made = new List<(Customer Customer, CustomerContact Contact)>();

        foreach (var row in sheet.Rows)
        {
            var before = errors.Count;
            if (Blanks(sheet, row, CustomerColumns, errors))
            {
                continue;
            }

            var name = sheet.Text(row, "Business name");
            var gstin = sheet.Text(row, "GSTIN").ToUpperInvariant();
            var stateText = sheet.Text(row, "State");
            var terms = sheet.Number(row, "Payment terms (days)", errors);
            if (name.Length > 0 && !names.Add(name))
            {
                errors.Add(new(row, "Business name", $"A customer named \"{name}\" already exists (or is twice in the file)."));
            }

            if (gstin.Length > 0 && !gstins.Add(gstin))
            {
                errors.Add(new(row, "GSTIN", $"The GSTIN {gstin} already belongs to a customer (or is twice in the file)."));
            }

            var stateCode = stateText.Length == 0 ? string.Empty
                : IndianStates.IsValidCode(stateText.PadLeft(2, '0')) ? stateText.PadLeft(2, '0')
                : states.GetValueOrDefault(stateText, string.Empty);
            if (stateText.Length > 0 && stateCode.Length == 0)
            {
                errors.Add(new(row, "State", $"\"{stateText}\" is not a state. Use the state name or its 2-digit code."));
            }

            var person = PersonOrMe(people, sheet.Text(row, "Salesperson"), row, errors);
            if (errors.Count > before)
            {
                continue;
            }

            try
            {
                var customer = new Customer(name, gstin.Length == 0 ? null : gstin, sheet.Text(row, "PAN"),
                    new PostalAddress(sheet.Text(row, "Address line 1"), Blank(sheet.Text(row, "Address line 2")), sheet.Text(row, "City"), Blank(sheet.Text(row, "PIN code"))),
                    stateCode, person, (int)(terms ?? 0), Blank(sheet.Text(row, "Notes")));
                var contact = new CustomerContact(1, sheet.Text(row, "Contact name"), Blank(sheet.Text(row, "Contact role")), sheet.Text(row, "Mobile"), Blank(sheet.Text(row, "Email")), isPrimary: true);
                customer.SetNumber(await numbering.NextAsync(DocumentType.Customer, currentUser.BranchId, ct).ConfigureAwait(false));
                made.Add((customer, contact));
            }
            catch (ArgumentException e)
            {
                errors.Add(new(row, "Row", Plain(e)));
            }
        }

        if (errors.Count > 0)
        {
            return 0;
        }

        db.Customers.AddRange(made.Select(m => m.Customer));
        await db.SaveChangesAsync(ct).ConfigureAwait(false);
        db.CustomerContacts.AddRange(made.Select(m => new CustomerContact(m.Customer.Id, m.Contact.Name, m.Contact.Role, m.Contact.Mobile, m.Contact.Email, isPrimary: true)));
        return made.Count;
    }

    private long PersonOrMe(List<Domain.Identity.User> people, string text, int row, List<ImportErrorDto> errors)
    {
        if (text.Length == 0)
        {
            return currentUser.UserId ?? throw new BusinessRuleException("Sign in to import.");
        }

        var matches = people.Where(p => string.Equals(p.FullName, text, StringComparison.OrdinalIgnoreCase)
            || string.Equals(p.Email, text, StringComparison.OrdinalIgnoreCase)).ToList();
        if (matches.Count == 1)
        {
            return matches[0].Id;
        }

        errors.Add(new(row, "Salesperson", matches.Count == 0 ? $"No active user named or with the email \"{text}\"." : $"More than one user matches \"{text}\". Use the email."));
        return 0;
    }

    // ---- Products ----

    private async Task<int> ProductsAsync(ImportSheet sheet, bool canSeeCost, List<ImportErrorDto> errors, List<string> notes, CancellationToken ct)
    {
        var codes = (await db.Products.Select(p => p.Code).ToListAsync(ct).ConfigureAwait(false)).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var lists = new MasterLookup(db, Company);
        await lists.LoadAsync(ct).ConfigureAwait(false);
        var hsn = new HsnLookup(db, Company);
        await hsn.LoadAsync(ct).ConfigureAwait(false);
        var rates = await db.TaxRates.Where(t => t.IsActive).ToListAsync(ct).ConfigureAwait(false);

        var groups = new Dictionary<string, ProductDraft>(StringComparer.OrdinalIgnoreCase);
        foreach (var row in sheet.Rows)
        {
            var before = errors.Count;
            if (Blanks(sheet, row, ProductColumns, errors))
            {
                continue;
            }

            var code = sheet.Text(row, "Product code");
            if (code.Length > 0 && codes.Contains(code))
            {
                errors.Add(new(row, "Product code", $"A product with the code {code} already exists."));
            }

            var gst = sheet.Number(row, "GST %", errors);
            var rate = gst is null ? null : rates.FirstOrDefault(t => t.RatePercent == gst);
            if (gst is not null && rate is null)
            {
                errors.Add(new(row, "GST %", $"GST {gst}% is not an active rate in Settings → Tax."));
            }

            var unit = lists.Find(MasterList.Unit, sheet.Text(row, "Unit"));
            if (unit is null)
            {
                errors.Add(new(row, "Unit", $"\"{sheet.Text(row, "Unit")}\" is not in Settings → Lists → Units."));
            }

            var price = sheet.Number(row, "Sale price", errors);
            if (price is null && sheet.Text(row, "Sale price").Length == 0)
            {
                errors.Add(new(row, "Sale price", "Enter the sale price."));
            }

            var cost = sheet.Number(row, "Cost price", errors);
            var length = Mm(sheet, row, "Length (cm)", errors);
            var width = Mm(sheet, row, "Width (cm)", errors);
            var height = Mm(sheet, row, "Height (cm)", errors);
            var hsnText = sheet.Text(row, "HSN code");
            if (!TryHsn(hsnText, out var hsnCode))
            {
                errors.Add(new(row, "HSN code", "Enter 4, 6 or 8 digits."));
            }

            var category = sheet.Text(row, "Category");
            var model = sheet.Text(row, "Model");
            if (errors.Count > before)
            {
                continue;
            }

            var draft = new ProductDraft(row, code, sheet.Text(row, "Product name"), category, model, unit!.Id, hsnCode!, rate!.Id, rate.RatePercent, Blank(sheet.Text(row, "Description")));
            if (groups.TryGetValue(code, out var first))
            {
                if (!first.SameAs(draft))
                {
                    errors.Add(new(row, "Product code", $"The product details differ from row {first.Row} (name, category, model, unit, HSN or GST). Rows of one product must match."));
                    continue;
                }
            }
            else
            {
                groups[code] = first = draft;
            }

            first.Sizes.Add(new(row, Blank(sheet.Text(row, "Size label")) ?? "Standard", length, width, height, price ?? 0m, canSeeCost ? cost : null));
        }

        if (errors.Count > 0)
        {
            return 0;
        }

        foreach (var draft in groups.Values)
        {
            draft.CategoryItem = lists.FindOrAdd(MasterList.ProductCategory, draft.Category, notes);
            draft.ModelItem = draft.Model.Length == 0 ? null : lists.FindOrAdd(MasterList.ProductModel, draft.Model, notes);
            hsn.FindOrAdd(draft.Hsn, draft.RateId, notes);
        }

        await db.SaveChangesAsync(ct).ConfigureAwait(false);
        var products = new List<(Product Product, ProductDraft Draft)>();
        foreach (var draft in groups.Values)
        {
            try
            {
                var product = new Product(draft.Code, draft.Name, draft.CategoryItem!.Id, draft.ModelItem?.Id, draft.UnitId, hsn.Id(draft.Hsn), draft.RateId, draft.Description);
                products.Add((product, draft));
            }
            catch (ArgumentException e)
            {
                errors.Add(new(draft.Row, "Row", Plain(e)));
            }
        }

        if (errors.Count > 0)
        {
            return 0;
        }

        db.Products.AddRange(products.Select(p => p.Product));
        await db.SaveChangesAsync(ct).ConfigureAwait(false);
        foreach (var (product, draft) in products)
        {
            foreach (var size in draft.Sizes)
            {
                try
                {
                    db.ProductVariants.Add(new ProductVariant(product.Id, size.Label, size.Length, size.Width, size.Height, size.Price, size.Cost, isActive: true));
                }
                catch (ArgumentException e)
                {
                    errors.Add(new(size.Row, "Row", Plain(e)));
                }
            }
        }

        return products.Count;
    }

    // ---- Materials ----

    private async Task<int> MaterialsAsync(ImportSheet sheet, List<ImportErrorDto> errors, List<string> notes, CancellationToken ct)
    {
        var codes = (await db.Materials.Select(m => m.Code).ToListAsync(ct).ConfigureAwait(false)).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var lists = new MasterLookup(db, Company);
        await lists.LoadAsync(ct).ConfigureAwait(false);
        var hsn = new HsnLookup(db, Company);
        await hsn.LoadAsync(ct).ConfigureAwait(false);
        var rates = await db.TaxRates.Where(t => t.IsActive).ToListAsync(ct).ConfigureAwait(false);
        var rows = new List<(int Row, string Code, string Name, string Category, long UnitId, decimal? Min, decimal? Reorder, string? Hsn, TaxRate? Rate)>();

        foreach (var row in sheet.Rows)
        {
            var before = errors.Count;
            if (Blanks(sheet, row, MaterialColumns, errors))
            {
                continue;
            }

            var code = sheet.Text(row, "Material code").ToUpperInvariant();
            if (code.Length > 0 && !codes.Add(code))
            {
                errors.Add(new(row, "Material code", $"A material with the code {code} already exists (or is twice in the file)."));
            }

            var unit = lists.Find(MasterList.Unit, sheet.Text(row, "Unit"));
            if (unit is null)
            {
                errors.Add(new(row, "Unit", $"\"{sheet.Text(row, "Unit")}\" is not in Settings → Lists → Units."));
            }

            var min = sheet.Number(row, "Minimum stock", errors);
            var reorder = sheet.Number(row, "Reorder quantity", errors);
            var gst = sheet.Number(row, "GST %", errors);
            var rate = gst is null ? null : rates.FirstOrDefault(t => t.RatePercent == gst);
            if (gst is not null && rate is null)
            {
                errors.Add(new(row, "GST %", $"GST {gst}% is not an active rate in Settings → Tax."));
            }

            var hsnText = sheet.Text(row, "HSN code");
            if (hsnText.Length > 0 && !TryHsn(hsnText, out _))
            {
                errors.Add(new(row, "HSN code", "Enter 4, 6 or 8 digits."));
            }

            if (errors.Count == before)
            {
                rows.Add((row, code, sheet.Text(row, "Material name"), sheet.Text(row, "Category"), unit!.Id, min, reorder, hsnText.Length == 0 ? null : hsnText.Replace(" ", string.Empty, StringComparison.Ordinal), rate));
            }
        }

        if (errors.Count > 0)
        {
            return 0;
        }

        var resolved = rows.Select(r => (r, Category: lists.FindOrAdd(MasterList.MaterialCategory, r.Category, notes), Hsn: r.Hsn is null ? null : hsn.FindOrAdd(r.Hsn, r.Rate?.Id, notes))).ToList();
        await db.SaveChangesAsync(ct).ConfigureAwait(false);
        foreach (var (r, category, hsnCode) in resolved)
        {
            try
            {
                db.Materials.Add(new Material(Material.NormalizeCode(r.Code), r.Name, category.Id, r.UnitId, r.Min, r.Reorder, hsnCode?.Id, r.Rate?.Id));
            }
            catch (ArgumentException e)
            {
                errors.Add(new(r.Row, "Row", Plain(e)));
            }
        }

        return rows.Count;
    }

    // ---- Opening stock ----

    private async Task<int> OpeningStockAsync(ImportSheet sheet, bool canSeeCost, List<ImportErrorDto> errors, CancellationToken ct)
    {
        if (!canSeeCost)
        {
            throw new BusinessRuleException("You need the See cost right to import opening stock, because it has rates.");
        }

        var materials = await db.Materials.ToListAsync(ct).ConfigureAwait(false);
        var byCode = materials.ToDictionary(m => m.Code, StringComparer.OrdinalIgnoreCase);
        var hasLines = (await db.StockMovements.Select(s => s.MaterialId).Distinct().ToListAsync(ct).ConfigureAwait(false)).ToHashSet();
        var today = IndiaTime.DateOf(clock.UtcNow);
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var count = 0;

        foreach (var row in sheet.Rows)
        {
            var before = errors.Count;
            if (Blanks(sheet, row, StockColumns, errors))
            {
                continue;
            }

            var code = sheet.Text(row, "Material code");
            byCode.TryGetValue(code, out var material);
            if (material is null)
            {
                errors.Add(new(row, "Material code", $"No material has the code \"{code}\". Import the materials first."));
            }
            else if (hasLines.Contains(material.Id))
            {
                errors.Add(new(row, "Material code", $"{material.Code} already has stock lines. Opening stock can only be added to a material with none."));
            }
            else if (!seen.Add(code))
            {
                errors.Add(new(row, "Material code", $"{code} is twice in the file."));
            }

            var date = sheet.Date(row, "Date", errors);
            if (date is null && sheet.Text(row, "Date").Length == 0)
            {
                errors.Add(new(row, "Date", "Enter the date."));
            }
            else if (date > today)
            {
                errors.Add(new(row, "Date", "The date cannot be in the future."));
            }

            var quantity = sheet.Number(row, "Quantity", errors);
            if (quantity is null ? sheet.Text(row, "Quantity").Length == 0 : quantity <= 0 || quantity > Material.MaxQuantity)
            {
                errors.Add(new(row, "Quantity", $"Enter a quantity above 0 and up to {Material.MaxQuantity:0}."));
            }

            var rate = sheet.Number(row, "Rate", errors);
            if (rate is null && sheet.Text(row, "Rate").Length == 0)
            {
                errors.Add(new(row, "Rate", "Enter the rate."));
            }

            if (errors.Count > before)
            {
                continue;
            }

            try
            {
                db.StockMovements.Add(material!.StockIn(StockMovementType.Opening, date!.Value, quantity!.Value, rate ?? 0m, null, null));
                count++;
            }
            catch (ArgumentException e)
            {
                errors.Add(new(row, "Row", Plain(e)));
            }
        }

        return count;
    }

    // ---- Small helpers ----

    /// <summary>Adds "needed" errors for every required column left blank in the row; true when there were any.</summary>
    private static bool Blanks(ImportSheet sheet, int row, ImportColumn[] columns, List<ImportErrorDto> errors)
    {
        var found = false;
        foreach (var column in columns.Where(c => c.Required && sheet.Text(row, c.Heading).Length == 0))
        {
            errors.Add(new(row, column.Heading, "This is needed. Fill it in."));
            found = true;
        }

        return found;
    }

    private static string? Blank(string text) => text.Length == 0 ? null : text;

    private static string Plain(ArgumentException e) =>
        e.ParamName is null ? e.Message : e.Message.Replace($" (Parameter '{e.ParamName}')", string.Empty, StringComparison.Ordinal);

    private static bool TryHsn(string text, out string? code)
    {
        try
        {
            code = HsnCode.NormalizeCode(text);
            return true;
        }
        catch (ArgumentException)
        {
            code = null;
            return false;
        }
    }

    private static int? Mm(ImportSheet sheet, int row, string heading, List<ImportErrorDto> errors) =>
        sheet.Number(row, heading, errors) is { } cm ? (int)Math.Round(cm * 10m, MidpointRounding.AwayFromZero) : null;

    private sealed record Size(int Row, string Label, int? Length, int? Width, int? Height, decimal Price, decimal? Cost);

    private sealed class ProductDraft(int row, string code, string name, string category, string model, long unitId, string hsn, long rateId, decimal ratePercent, string? description)
    {
        public int Row { get; } = row;

        public string Code { get; } = code;

        public string Name { get; } = name;

        public string Category { get; } = category;

        public string Model { get; } = model;

        public long UnitId { get; } = unitId;

        public string Hsn { get; } = hsn;

        public long RateId { get; } = rateId;

        public decimal RatePercent { get; } = ratePercent;

        public string? Description { get; } = description;

        public MasterItem? CategoryItem { get; set; }

        public MasterItem? ModelItem { get; set; }

        public List<Size> Sizes { get; } = [];

        public bool SameAs(ProductDraft other) =>
            string.Equals(Name, other.Name, StringComparison.OrdinalIgnoreCase)
            && string.Equals(Category, other.Category, StringComparison.OrdinalIgnoreCase)
            && string.Equals(Model, other.Model, StringComparison.OrdinalIgnoreCase)
            && UnitId == other.UnitId && Hsn == other.Hsn && RatePercent == other.RatePercent;
    }

    /// <summary>The simple lists by name (or code), adding a missing item once.</summary>
    private sealed class MasterLookup(AppDbContext db, long company)
    {
        private List<MasterItem> items = [];

        public async Task LoadAsync(CancellationToken ct) => items = await db.MasterItems.ToListAsync(ct).ConfigureAwait(false);

        public MasterItem? Find(MasterList list, string text) =>
            items.FirstOrDefault(i => i.List == list && i.IsActive
                && (string.Equals(i.Name, text, StringComparison.OrdinalIgnoreCase) || string.Equals(i.Code, text, StringComparison.OrdinalIgnoreCase)));

        public MasterItem FindOrAdd(MasterList list, string name, List<string> notes)
        {
            if (Find(list, name) is { } found)
            {
                return found;
            }

            var item = new MasterItem(company, list, name, null, items.Count(i => i.List == list) + 1);
            db.MasterItems.Add(item);
            items.Add(item);
            notes.Add($"New {list} \"{name}\" added to Settings → Lists.");
            return item;
        }
    }

    /// <summary>HSN codes by code, adding a missing one once (with the rate of the first product that uses it).</summary>
    private sealed class HsnLookup(AppDbContext db, long company)
    {
        private List<HsnCode> codes = [];

        public async Task LoadAsync(CancellationToken ct) => codes = await db.HsnCodes.ToListAsync(ct).ConfigureAwait(false);

        public HsnCode FindOrAdd(string code, long? rateId, List<string> notes)
        {
            var normal = HsnCode.NormalizeCode(code);
            if (codes.FirstOrDefault(h => h.Code == normal && h.IsActive) is { } found)
            {
                return found;
            }

            var created = new HsnCode(company, normal, AddedNote, rateId);
            db.HsnCodes.Add(created);
            codes.Add(created);
            notes.Add($"New HSN code {normal} added to Settings → Tax. Ask your accountant to add its description.");
            return created;
        }

        public long Id(string code) => codes.First(h => h.Code == HsnCode.NormalizeCode(code) && h.IsActive).Id;
    }
}
