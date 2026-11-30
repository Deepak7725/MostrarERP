using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Files;
using Mostrar.Domain.Catalogue;
using Mostrar.Domain.Crm;
using Mostrar.Domain.Design;
using Mostrar.Domain.Dispatch;
using Mostrar.Domain.Inventory;
using Mostrar.Domain.Production;
using Mostrar.Domain.Purchase;
using Mostrar.Domain.Sales;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Infrastructure.Files;

/// <summary>
/// Where an upload goes (task 5.6): products/&lt;code&gt;, site-designs/&lt;SD number&gt;/Rev-&lt;letter&gt;, installations/&lt;order number&gt;,
/// library/props/&lt;product code-variant&gt;, library/backdrops, and attachments/&lt;record type&gt;/&lt;number&gt; for everything else.
/// The look-ups ignore the query filters: the caller has already checked the record (or is the one-time move, which runs
/// before anyone signs in), and only a folder name comes back.
/// </summary>
internal static class FileFolders
{
    public const string Backdrops = "library/backdrops";

    public static async Task<string> ForRecordAsync(AppDbContext db, string type, long id, CancellationToken cancellationToken)
    {
        Task<string?>? query = type switch
        {
            Product.RecordKey => One(db.Products, x => x.Id == id, x => x.Code),
            ShopDesign.RecordKey => One(db.ShopDesigns, x => x.Id == id, x => x.Number + "|Rev-" + x.Revision),
            Installation.RecordKey => One(db.Installations, x => x.Id == id,
                x => db.SalesOrders.IgnoreQueryFilters().Where(o => o.Id == x.SalesOrderId).Select(o => o.Number).FirstOrDefault()),
            Quotation.RecordKey => One(db.Quotations, x => x.Id == id, x => x.Number + "|v" + x.VersionNumber.ToString(System.Globalization.CultureInfo.InvariantCulture)),
            QuotationDesign.RecordKey => One(db.QuotationDesigns, x => x.Id == id, x => x.QuotationNumber + "|Rev-" + x.Revision),
            Lead.RecordKey => One(db.Leads, x => x.Id == id, x => x.Number),
            Customer.RecordKey => One(db.Customers, x => x.Id == id, x => x.Code),
            Supplier.RecordKey => One(db.Suppliers, x => x.Id == id, x => x.Name),
            Material.RecordKey => One(db.Materials, x => x.Id == id, x => x.Code),
            SalesOrder.RecordKey => One(db.SalesOrders, x => x.Id == id, x => x.Number),
            JobCard.RecordKey => One(db.JobCards, x => x.Id == id, x => x.Number),
            DeliveryChallan.RecordKey => One(db.DeliveryChallans, x => x.Id == id, x => x.Number),
            Invoice.RecordKey => One(db.Invoices, x => x.Id == id, x => x.Number),
            CreditNote.RecordKey => One(db.CreditNotes, x => x.Id == id, x => x.Number),
            PurchaseOrder.RecordKey => One(db.PurchaseOrders, x => x.Id == id, x => x.Number),
            GoodsReceipt.RecordKey => One(db.GoodsReceipts, x => x.Id == id, x => x.Number),
            SupplierBill.RecordKey => One(db.SupplierBills, x => x.Id == id, x => x.BillNo),
            SupplierPayment.RecordKey => One(db.SupplierPayments, x => x.Id == id, x => x.Number),
            _ => null,
        };
        var name = query is null ? null : await query.ConfigureAwait(false);

        // A record without a number yet (a draft invoice) or with a name that cleans to nothing gets its id.
        var parts = (name ?? string.Empty).Split('|');
        if (FileKeys.Segment(parts[0]) == "file")
        {
            parts[0] = $"{type}-{id}";
        }
        else if (type == SupplierBill.RecordKey)
        {
            parts[0] += $"-{id}"; // bill numbers come from suppliers and can repeat
        }

        return type switch
        {
            Product.RecordKey => FileKeys.Folder("products", parts[0]),
            ShopDesign.RecordKey => FileKeys.Folder(["site-designs", .. parts]),
            Installation.RecordKey => FileKeys.Folder("installations", parts[0]),
            _ => FileKeys.Folder(["attachments", type, .. parts]),
        };

        Task<string?> One<T>(IQueryable<T> set, System.Linq.Expressions.Expression<Func<T, bool>> where, System.Linq.Expressions.Expression<Func<T, string?>> pick)
            where T : class =>
            set.IgnoreQueryFilters().Where(where).Select(pick).FirstOrDefaultAsync(cancellationToken);
    }

    /// <summary>library/props/&lt;product code-variant label&gt;.</summary>
    public static async Task<string> ForPropAsync(AppDbContext db, DesignProp prop, CancellationToken cancellationToken)
    {
        var name = await db.ProductVariants.IgnoreQueryFilters().Where(v => v.Id == prop.VariantId)
            .Select(v => db.Products.IgnoreQueryFilters().Where(p => p.Id == v.ProductId).Select(p => p.Code).FirstOrDefault() + "-" + v.Label)
            .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        return FileKeys.Folder("library", "props", name is null ? $"prop-{prop.Id}" : name);
    }
}
