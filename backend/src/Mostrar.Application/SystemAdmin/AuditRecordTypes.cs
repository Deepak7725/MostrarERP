using System.Text;
using System.Text.Json;

namespace Mostrar.Application.SystemAdmin;

/// <summary>
/// Friendly names for audited record types and the module each belongs to (System → Audit log, task 0.12).
/// Every new audited entity should be added here; unknown types show their split class name under "Other".
/// </summary>
public static class AuditRecordTypes
{
    public const string Other = "Other";

    private static readonly (string Key, string Name, string Module)[] Known =
    [
        ("Company", "Company profile", "Company & branches"),
        ("CompanyImage", "Logo or signature", "Company & branches"),
        ("BankAccount", "Bank account", "Company & branches"),
        ("Branch", "Branch", "Company & branches"),
        ("User", "User", "Users & roles"),
        ("Role", "Role", "Users & roles"),
        ("RolePermission", "Role permission", "Users & roles"),
        ("UserRole", "User's role", "Users & roles"),
        ("UserBranch", "User's branch", "Users & roles"),
        ("NumberSeries", "Number series", "Numbering"),
        ("NumberCounter", "Number counter", "Numbering"),
        ("TaxRate", "GST rate", "Tax & lists"),
        ("HsnCode", "HSN/SAC code", "Tax & lists"),
        ("MasterItem", "List item", "Tax & lists"),
        ("WorkflowSettings", "Workflow rules", "Workflow & templates"),
        ("ProductionStage", "Production stage", "Workflow & templates"),
        ("StatusLabel", "Status name", "Workflow & templates"),
        ("PrintLayout", "Print options", "Workflow & templates"),
        ("MessageTemplate", "Message text", "Workflow & templates"),
        ("AlertRule", "Alert rule", "Workflow & templates"),
        ("AlertRecipient", "Alert recipient", "Workflow & templates"),
        ("ModuleSwitch", "Feature switch", "Feature switches"),
        ("Attachment", "Attachment", "Files & activity"),
        ("ActivityEntry", "Activity note", "Files & activity"),
        ("Lead", "Lead", "Leads"),
        ("Customer", "Customer", "Customers"),
        ("CustomerContact", "Customer contact", "Customers"),
        ("CustomerShowroom", "Customer showroom", "Customers"),
        ("Product", "Product", "Catalogue"),
        ("ProductVariant", "Product size", "Catalogue"),
        ("ProductOption", "Product finish or colour", "Catalogue"),
        ("WebsiteSettings", "Website settings", "Website"),
        ("Quotation", "Quotation", "Quotations"),
        ("QuotationLine", "Quotation line or charge", "Quotations"),
        ("QuotationDesign", "Design revision", "Quotations"),
        ("SalesOrder", "Sales order", "Orders"),
        ("Receipt", "Receipt", "Receipts"),
        ("Invoice", "Invoice", "Invoices"),
        ("InvoiceLine", "Invoice line", "Invoices"),
        ("InvoiceAdvance", "Advance on invoice", "Invoices"),
        ("InvoicePayment", "Payment on invoice", "Invoices"),
        ("CreditNote", "Credit note", "Credit notes"),
        ("CreditNoteLine", "Credit note line", "Credit notes"),
        ("JobCard", "Job card", "Job cards"),
        ("JobCardComponent", "Job card component", "Job cards"),
        ("JobCardStage", "Job card stage", "Job cards"),
        ("DeliveryChallan", "Delivery challan", "Dispatch"),
        ("DeliveryChallanJob", "Job card on a challan", "Dispatch"),
        ("DeliveryChallanPackage", "Box on a challan", "Dispatch"),
        ("Installation", "Installation", "Dispatch"),
        ("Material", "Material", "Materials"),
        ("StockMovement", "Stock ledger line", "Materials"),
        ("Supplier", "Supplier", "Suppliers"),
        ("PurchaseOrder", "Purchase order", "Purchase orders"),
        ("PurchaseOrderLine", "Purchase order line", "Purchase orders"),
        ("GoodsReceipt", "Goods receipt", "Goods receipts"),
        ("GoodsReceiptLine", "Goods receipt line", "Goods receipts"),
        ("SupplierBill", "Supplier bill", "Supplier bills"),
        ("SupplierBillLine", "Supplier bill line", "Supplier bills"),
        ("SupplierPayment", "Supplier payment", "Supplier payments"),
        ("SupplierPaymentAllocation", "Payment on bill", "Supplier payments"),
        ("Expense", "Expense", "Expenses"),
        ("PaletteColour","Palette colour", "Design library"),
        ("DesignTheme", "Theme", "Design library"),
        ("UnitType", "Unit type", "Design library"),
        ("Backdrop", "Backdrop", "Design library"),
        ("DesignProp", "3D prop", "Design library"),
        ("ExtraCharge", "Extra charge", "Design library"),
        ("BaseType", "Base type", "Design library"),
        ("TrayType", "Tray type", "Design library"),
        ("ShopDesign", "Shop design", "Site designs"),
        ("ShopWall", "Shop wall", "Site designs"),
        ("ShopOpening", "Wall opening", "Site designs"),
        ("ShopUnit", "Shop unit", "Site designs"),
        ("ShopPlacement", "Prop placement", "Site designs"),
        ("ShopBase", "Base", "Site designs"),
        ("ShopTray", "Tray", "Site designs"),
        ("ShopShelfLook", "Shelf look", "Site designs"),
    ];

    private static readonly Dictionary<string, (string Name, string Module)> ByKey =
        Known.ToDictionary(k => k.Key, k => (k.Name, k.Module), StringComparer.Ordinal);

    public static IReadOnlyList<RecordTypeDto> All { get; } = [.. Known.Select(k => new RecordTypeDto(k.Key, k.Name, k.Module))];

    /// <summary>Modules in menu order, then "Other".</summary>
    public static IReadOnlyList<string> Modules { get; } = [.. Known.Select(k => k.Module).Distinct(), Other];

    public static string NameOf(string type) => ByKey.TryGetValue(type, out var known) ? known.Name : Words(type);

    public static string ModuleOf(string type) => ByKey.TryGetValue(type, out var known) ? known.Module : Other;

    /// <summary>The record types of a module (empty for "Other" and unknown modules).</summary>
    public static IReadOnlyList<string> TypesOf(string module) =>
        [.. Known.Where(k => string.Equals(k.Module, module, StringComparison.OrdinalIgnoreCase)).Select(k => k.Key)];

    /// <summary>The known record type keys.</summary>
    public static IReadOnlyList<string> KnownTypes { get; } = [.. Known.Select(k => k.Key)];

    /// <summary>"DefaultBranchId" → "Default branch id"; a leading "Is" is dropped ("IsActive" → "Active").</summary>
    public static string FieldLabel(string field)
    {
        ArgumentNullException.ThrowIfNull(field);
        var name = field.Length > 2 && field.StartsWith("Is", StringComparison.Ordinal) && char.IsUpper(field[2]) ? field[2..] : field;
        return Words(name);
    }

    /// <summary>Longest value shown in the detail dialog; longer values (for example image data) are cut.</summary>
    public const int MaxValueLength = 1000;

    /// <summary>Reads the audit row's JSON: { "Field": { "old": …, "new": … } }.</summary>
    public static IReadOnlyList<AuditChangeDto> ParseChanges(string json)
    {
        var result = new List<AuditChangeDto>();
        if (string.IsNullOrWhiteSpace(json))
        {
            return result;
        }

        using var document = JsonDocument.Parse(json);
        if (document.RootElement.ValueKind != JsonValueKind.Object)
        {
            return result;
        }

        foreach (var field in document.RootElement.EnumerateObject())
        {
            string? Value(string name) => field.Value.ValueKind == JsonValueKind.Object && field.Value.TryGetProperty(name, out var v) ? Text(v) : null;
            result.Add(new AuditChangeDto(field.Name, FieldLabel(field.Name), Value("old"), Value("new")));
        }

        return result;
    }

    /// <summary>Just the field names of the audit row's JSON (cheap enough for one list page).</summary>
    public static IReadOnlyList<string> FieldNames(string json)
    {
        if (string.IsNullOrWhiteSpace(json))
        {
            return [];
        }

        using var document = JsonDocument.Parse(json);
        return document.RootElement.ValueKind == JsonValueKind.Object
            ? [.. document.RootElement.EnumerateObject().Select(p => FieldLabel(p.Name))]
            : [];
    }

    private static string? Text(JsonElement value)
    {
        var text = value.ValueKind switch
        {
            JsonValueKind.Null or JsonValueKind.Undefined => null,
            JsonValueKind.String => value.GetString(),
            JsonValueKind.True => "Yes",
            JsonValueKind.False => "No",
            _ => value.GetRawText(),
        };

        return text is { Length: > MaxValueLength }
            ? string.Create(System.Globalization.CultureInfo.InvariantCulture, $"{text[..MaxValueLength]}… ({text.Length:N0} characters)")
            : text;
    }

    private static string Words(string name)
    {
        var builder = new StringBuilder(name.Length + 8);
        for (var i = 0; i < name.Length; i++)
        {
            var c = name[i];
            var startsWord = i > 0 && (
                (char.IsUpper(c) && (char.IsLower(name[i - 1]) || (i + 1 < name.Length && char.IsLower(name[i + 1]) && char.IsUpper(name[i - 1]))))
                || (char.IsDigit(c) && char.IsLetter(name[i - 1])));
            if (startsWord)
            {
                builder.Append(' ');
            }

            builder.Append(i == 0 ? c : startsWord ? char.ToLowerInvariant(c) : c);
        }

        return builder.ToString();
    }
}
