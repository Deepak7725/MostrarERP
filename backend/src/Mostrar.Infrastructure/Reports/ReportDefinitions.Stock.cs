using Microsoft.EntityFrameworkCore;
using Mostrar.Application;
using Mostrar.Application.Errors;
using Mostrar.Application.Exporting;
using Mostrar.Application.Paging;
using Mostrar.Application.Purchase;
using Mostrar.Application.Sales;
using Mostrar.Domain.Inventory;
using Mostrar.Domain.Purchase;
using Mostrar.Domain.Sales;
using Mostrar.Domain.Workflow;
using Mostrar.Application.Reports;
using Mostrar.Infrastructure.Inventory;
using Mostrar.Infrastructure.Sales;
using static Mostrar.Infrastructure.Reports.ReportContext;

namespace Mostrar.Infrastructure.Reports;

/// <summary>Stock &amp; purchase, Finance and Owner-only reports.</summary>
internal static partial class ReportDefinitions
{
    private static readonly PurchaseOrderStatus[] PlacedStatuses =
        [PurchaseOrderStatus.Approved, PurchaseOrderStatus.Sent, PurchaseOrderStatus.PartReceived, PurchaseOrderStatus.Received, PurchaseOrderStatus.Closed];

    private static List<ReportDefinition> StockAndFinance() =>
    [
        Def("stock-summary", Stock, "Stock summary", "Every active material with what is on hand today. Cost and value need See cost. No dates.", [Permissions.Materials], StockSummary, dates: false),
        Def("stock-ledger", Stock, "Stock ledger", "Every stock movement in the dates, for one material or all.", [Permissions.Materials], StockLedger, material: true),
        Def("low-stock", Stock, "Low stock", "Materials at or below their minimum today. No dates.", [Permissions.Materials], LowStock, dates: false),
        Def("material-consumption", Stock, "Material consumption per order", "Material issued to each order's job cards in the dates, net of returns. Cost needs See cost.", [Permissions.Materials, Permissions.JobCards, Permissions.Orders], MaterialConsumption),
        Def("purchase-register", Stock, "Purchase register", "Purchase orders placed in the dates (Draft, Pending approval and Cancelled are left out). Needs See cost.", [Permissions.PurchaseOrders], PurchaseRegister, cost: true),
        Def("supplier-purchases", Stock, "Supplier-wise purchases", "Purchase orders placed in the dates, added up per supplier. Needs See cost.", [Permissions.PurchaseOrders], SupplierPurchases, cost: true),

        Def("sales-register", Finance, "Sales register", "Raised invoices and credit notes (credit notes in minus) dated in the dates, with B2B or B2C from the customer's GSTIN on the day each was raised. For GSTR-1.", [Permissions.Invoices], SalesRegister),
        Def("gst-b2b-b2c", Finance, "GST summary: B2B and B2C", "The sales register added up as B2B (the customer had a GSTIN when it was raised) and B2C, with the GST split.", [Permissions.Invoices], B2bB2c),
        Def("hsn-summary", Finance, "GST summary: HSN", "Sales by HSN or SAC code and GST rate, credit notes taken off. For GSTR-1.", [Permissions.Invoices], HsnSummary),
        Def("outstanding-ageing", Finance, "Outstanding and ageing", "What each customer owes today, by days past the due date. Same numbers as the Outstanding screen. No dates.", [Permissions.Outstanding], OutstandingAgeing, dates: false),
        Def("collections", Finance, "Collections", "Payments received in the dates (cancelled and refunded receipts are left out).", [Permissions.Receipts], Collections),
        Def("payables", Finance, "Payables", "What we owe each supplier today, by days past the due date. Same numbers as the Payables screen. No dates.", [Permissions.Payables], PayablesAgeing, dates: false),
        Def("expenses", Finance, "Expenses", "Expenses dated in the dates.", [Permissions.Expenses], Expenses),

        Def("order-profitability", OwnerOnly, "Order profitability", "Per order made in the dates (cancelled left out): value before GST against the material issued to its job cards. Needs See cost.", [Permissions.Orders, Permissions.JobCards], OrderProfitability, cost: true),
        Def("customer-margin", OwnerOnly, "Customer-wise sales and margin", "The order profitability added up per customer. Needs See cost.", [Permissions.Orders, Permissions.JobCards], CustomerMargin, cost: true),
    ];

    private static readonly string[] MovementNames = ["", "Opening", "Goods receipt", "Issue to job", "Return from job", "Adjustment"];

    // ---- Stock & purchase ----

    private static async Task<ReportTable> StockSummary(ReportContext c)
    {
        var m = await c.Db.Materials.AsNoTracking().Where(x => x.IsActive).OrderBy(x => x.Code)
            .Select(x => new { x.Code, x.Name, x.CategoryId, x.UnitId, x.StockOnHand, x.MinimumStock, x.AverageCost }).ToListAsync(c.Ct).ConfigureAwait(false);
        var names = await c.MastersAsync(m.SelectMany(x => new long?[] { x.CategoryId, x.UnitId })).ConfigureAwait(false);
        var cost = c.Me.CanSeeCost;
        var columns = new List<ReportColumnDto>
        {
            Col("code", "Code"), Col("name", "Material"), Col("category", "Category"), Col("unit", "Unit"), Col("onHand", "On hand", "number"), Col("minimum", "Minimum", "number"), Col("status", "Status"),
        };
        if (cost)
        {
            columns.Add(Col("averageCost", "Average cost", "money"));
            columns.Add(Col("value", "Stock value", "money", true));
        }

        var rows = m.Select(x =>
        {
            var row = new List<object?> { x.Code, x.Name, names.Of(x.CategoryId), names.Of(x.UnitId), x.StockOnHand, x.MinimumStock, x.MinimumStock is { } min && x.StockOnHand <= min ? "Low" : "OK" };
            if (cost)
            {
                row.Add(x.AverageCost);
                row.Add(decimal.Round(x.StockOnHand * x.AverageCost, 2, MidpointRounding.AwayFromZero));
            }

            return row.ToArray();
        }).ToList();
        return new(columns, rows);
    }

    private static async Task<ReportTable> StockLedger(ReportContext c)
    {
        var q = c.Db.StockMovements.AsNoTracking().Where(s => s.Date >= c.From && s.Date <= c.To);
        if (c.MaterialId is { } id)
        {
            q = q.Where(s => s.MaterialId == id);
        }

        var moves = await q.OrderBy(s => s.Date).ThenBy(s => s.Id).Take(ExportRules.MaxRows + 1).ToListAsync(c.Ct).ConfigureAwait(false);
        if (moves.Count > ExportRules.MaxRows)
        {
            throw new BusinessRuleException($"This report has more than {ExportRules.MaxRows:N0} rows. Choose a shorter period or one material.");
        }

        var materials = await c.MaterialsAsync(moves.Select(s => (long?)s.MaterialId)).ConfigureAwait(false);
        var cost = c.Me.CanSeeCost;
        var columns = new List<ReportColumnDto>
        {
            Col("date", "Date", "date"), Col("material", "Material"), Col("type", "Type"), Col("reference", "Reference"), Col("in", "Quantity in", "number", true), Col("out", "Quantity out", "number", true),
        };
        if (cost)
        {
            columns.Add(Col("rate", "Rate", "money"));
        }

        columns.Add(Col("note", "Note"));
        var rows = moves.Select(s =>
        {
            var row = new List<object?> { s.Date, materials.Of(s.MaterialId), MovementNames[(int)s.Type], s.Reference, s.QuantityIn, s.QuantityOut };
            if (cost)
            {
                row.Add(s.Rate);
            }

            row.Add(s.Note);
            return row.ToArray();
        }).ToList();
        return new(columns, rows);
    }

    private static async Task<ReportTable> LowStock(ReportContext c)
    {
        var m = await c.Db.Materials.AsNoTracking().Where(x => x.IsActive && x.MinimumStock != null && x.StockOnHand <= x.MinimumStock).OrderBy(x => x.Code)
            .Select(x => new { x.Code, x.Name, x.UnitId, x.StockOnHand, x.MinimumStock, x.ReorderQuantity }).ToListAsync(c.Ct).ConfigureAwait(false);
        var names = await c.MastersAsync(m.Select(x => (long?)x.UnitId)).ConfigureAwait(false);
        var rows = m.Select(x => new object?[] { x.Code, x.Name, names.Of(x.UnitId), x.StockOnHand, x.MinimumStock, (x.MinimumStock ?? 0m) - x.StockOnHand, x.ReorderQuantity }).ToList();
        return new([Col("code", "Code"), Col("name", "Material"), Col("unit", "Unit"), Col("onHand", "On hand", "number"), Col("minimum", "Minimum", "number"), Col("short", "Short by", "number"), Col("reorder", "Reorder quantity", "number")], rows);
    }

    private static async Task<ReportTable> MaterialConsumption(ReportContext c)
    {
        var moves = await c.Db.StockMovements.AsNoTracking()
            .Where(s => s.JobCardId != null && s.Date >= c.From && s.Date <= c.To && (s.Type == StockMovementType.IssueToJob || s.Type == StockMovementType.ReturnFromJob))
            .Select(s => new { s.JobCardId, s.MaterialId, s.QuantityIn, s.QuantityOut, s.Rate }).ToListAsync(c.Ct).ConfigureAwait(false);
        var jobIds = moves.Select(s => s.JobCardId!.Value).Distinct().ToList();
        var jobs = await c.Scope(c.Db.JobCards, Permissions.JobCards).Where(j => jobIds.Contains(j.Id)).Select(j => new { j.Id, j.SalesOrderId }).ToDictionaryAsync(j => j.Id, j => j.SalesOrderId, c.Ct).ConfigureAwait(false);
        var orderIds = jobs.Values.Distinct().ToList();
        var orders = await c.Scope(c.Db.SalesOrders, Permissions.Orders).Where(o => orderIds.Contains(o.Id)).Select(o => new { o.Id, o.Number, o.CustomerId }).ToDictionaryAsync(o => o.Id, c.Ct).ConfigureAwait(false);
        var materialIds = moves.Select(s => s.MaterialId).Distinct().ToList();
        var materials = await c.Db.Materials.IgnoreQueryFilters([Mostrar.Infrastructure.Persistence.AppDbContext.SoftDeleteFilter]).AsNoTracking()
            .Where(m => materialIds.Contains(m.Id)).Select(m => new { m.Id, m.Name, m.UnitId }).ToDictionaryAsync(m => m.Id, c.Ct).ConfigureAwait(false);
        var units = await c.MastersAsync(materials.Values.Select(m => (long?)m.UnitId)).ConfigureAwait(false);
        var customers = await c.CustomersAsync(orders.Values.Select(o => (long?)o.CustomerId)).ConfigureAwait(false);
        var cost = c.Me.CanSeeCost;
        var grouped = moves.Where(s => jobs.TryGetValue(s.JobCardId!.Value, out var oid) && orders.ContainsKey(oid))
            .GroupBy(s => (Order: jobs[s.JobCardId!.Value], s.MaterialId)).ToList();
        var rows = grouped.Select(g =>
        {
            var o = orders[g.Key.Order];
            var net = g.Sum(s => s.QuantityOut - s.QuantityIn);
            var row = new List<object?> { o.Number, customers.Of(o.CustomerId), materials[g.Key.MaterialId].Name, units.Of(materials[g.Key.MaterialId].UnitId), net };
            if (cost)
            {
                row.Add(StockCost.Money(net, g.Sum(s => (s.QuantityOut - s.QuantityIn) * s.Rate)));
            }

            return row.ToArray();
        }).OrderBy(r => (string)r[0]!, StringComparer.OrdinalIgnoreCase).ThenBy(r => (string)r[2]!, StringComparer.OrdinalIgnoreCase).ToList();
        var columns = new List<ReportColumnDto> { Col("order", "Order"), Col("customer", "Customer"), Col("material", "Material"), Col("unit", "Unit"), Col("quantity", "Net quantity", "number") };
        if (cost)
        {
            columns.Add(Col("cost", "Cost", "money", true));
        }

        return new(columns, rows);
    }

    private static async Task<List<(PurchaseOrder Po, string Status)>> PlacedOrdersAsync(ReportContext c)
    {
        var pos = await c.Scope(c.Db.PurchaseOrders, Permissions.PurchaseOrders).Where(p => p.PoDate >= c.From && p.PoDate <= c.To && PlacedStatuses.Contains(p.Status))
            .OrderBy(p => p.PoDate).ThenBy(p => p.Number).ToListAsync(c.Ct).ConfigureAwait(false);
        var statuses = await StatusNames.OfAsync(c.Db, StatusRecord.PurchaseOrder, c.Ct).ConfigureAwait(false);
        return [.. pos.Select(p => (p, statuses.GetValueOrDefault(p.Status.ToString(), p.Status.ToString())))];
    }

    private static async Task<ReportTable> PurchaseRegister(ReportContext c)
    {
        var pos = await PlacedOrdersAsync(c).ConfigureAwait(false);
        var suppliers = await c.SuppliersAsync(pos.Select(p => (long?)p.Po.SupplierId)).ConfigureAwait(false);
        var rows = pos.Select(p => new object?[]
        {
            p.Po.Number, p.Po.PoDate, suppliers.Of(p.Po.SupplierId), p.Po.ExpectedDate, p.Status, p.Po.Taxable, p.Po.Cgst + p.Po.Sgst + p.Po.Igst, p.Po.GrandTotal,
        }).ToList();
        return new([Col("number", "Purchase order"), Col("date", "Date", "date"), Col("supplier", "Supplier"), Col("expected", "Expected", "date"), Col("status", "Status"),
            Col("taxable", "Before GST", "money", true), Col("gst", "GST", "money", true), Col("total", "Total", "money", true)], rows);
    }

    private static async Task<ReportTable> SupplierPurchases(ReportContext c)
    {
        var pos = await PlacedOrdersAsync(c).ConfigureAwait(false);
        var suppliers = await c.SuppliersAsync(pos.Select(p => (long?)p.Po.SupplierId)).ConfigureAwait(false);
        var rows = pos.GroupBy(p => p.Po.SupplierId).Select(g => new object?[]
            {
                suppliers.Of(g.Key), g.Count(), g.Sum(p => p.Po.Taxable), g.Sum(p => p.Po.Cgst + p.Po.Sgst + p.Po.Igst), g.Sum(p => p.Po.GrandTotal),
            })
            .OrderByDescending(r => (decimal)r[4]!).ToList();
        return new([Col("supplier", "Supplier"), Col("orders", "Orders", "number", true), Col("taxable", "Before GST", "money", true), Col("gst", "GST", "money", true), Col("total", "Total", "money", true)], rows);
    }

    // ---- Finance ----

    /// <summary>One invoice or credit note of the sales register; credit notes carry minus amounts.</summary>
    private sealed record SaleDoc(string Doc, string Number, DateOnly Date, long CustomerId, string? BuyerBlock, string? Gstin, string Place, decimal Taxable, decimal Cgst, decimal Sgst, decimal Igst, decimal RoundOff, decimal Total)
    {
        public string Customer { get; init; } = string.Empty;

        public string Type => string.IsNullOrWhiteSpace(Gstin) ? "B2C" : "B2B";
    }

    private static async Task<List<SaleDoc>> SaleDocsAsync(ReportContext c)
    {
        var docs = (await c.Scope(c.Db.Invoices, Permissions.Invoices).Where(i => Raised.Contains(i.Status) && i.InvoiceDate >= c.From && i.InvoiceDate <= c.To)
                .Select(i => new SaleDoc("Invoice", i.Number ?? "", i.InvoiceDate, i.CustomerId, i.BuyerBlock, i.BuyerGstin, i.PlaceOfSupply, i.Taxable, i.Cgst, i.Sgst, i.Igst, i.RoundOff, i.GrandTotal))
                .ToListAsync(c.Ct).ConfigureAwait(false)).ToList();
        if (c.Me.Can(Permissions.CreditNotes, Mostrar.Domain.Identity.PermissionActions.View))
        {
            docs.AddRange(await c.Scope(c.Db.CreditNotes, Permissions.CreditNotes).Where(n => n.Status == CreditNoteStatus.Issued && n.NoteDate >= c.From && n.NoteDate <= c.To)
                .Select(n => new SaleDoc("Credit note", n.Number, n.NoteDate, n.CustomerId, n.BuyerBlock, n.BuyerGstin, n.PlaceOfSupply, -n.Taxable, -n.Cgst, -n.Sgst, -n.Igst, -n.RoundOff, -n.GrandTotal))
                .ToListAsync(c.Ct).ConfigureAwait(false));
        }

        // Task F.45: the buyer stored on the document, also when it had no GSTIN; without a stored buyer (raised before F.45) today's customer.
        var old = docs.Where(d => d.BuyerBlock is null).Select(d => d.CustomerId).ToList();
        var customers = await c.CustomersAsync(old.Select(id => (long?)id)).ConfigureAwait(false);
        var gstins = await GstinsAsync(c, old).ConfigureAwait(false);
        return [.. docs.Select(d => Mostrar.Infrastructure.Sales.InvoiceDocuments.Block(d.BuyerBlock) is { } buyer
                ? d with { Customer = buyer.Title }
                : d with { Customer = customers.Of(d.CustomerId), Gstin = gstins.GetValueOrDefault(d.CustomerId) })
            .OrderBy(d => d.Date).ThenBy(d => d.Number, StringComparer.OrdinalIgnoreCase)];
    }

    private static async Task<Dictionary<long, string?>> GstinsAsync(ReportContext c, IEnumerable<long> ids)
    {
        var list = ids.Distinct().ToList();
        return await c.Db.Customers.IgnoreQueryFilters([Mostrar.Infrastructure.Persistence.AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(x => list.Contains(x.Id))
            .ToDictionaryAsync(x => x.Id, x => x.Gstin, c.Ct).ConfigureAwait(false);
    }

    private static string StateName(string code) => Mostrar.Domain.Tax.IndianStates.ByCode.TryGetValue(code, out var name) ? name : code;

    private static async Task<ReportTable> SalesRegister(ReportContext c)
    {
        var docs = await SaleDocsAsync(c).ConfigureAwait(false);
        var rows = docs.Select(d => new object?[] { d.Doc, d.Number, d.Date, d.Customer, d.Gstin, d.Type, StateName(d.Place), d.Taxable, d.Cgst, d.Sgst, d.Igst, d.RoundOff, d.Total }).ToList();
        return new([Col("doc", "Document"), Col("number", "Number"), Col("date", "Date", "date"), Col("customer", "Customer"), Col("gstin", "GSTIN"), Col("type", "Type"), Col("place", "Place of supply"),
            Col("taxable", "Taxable", "money", true), Col("cgst", "CGST", "money", true), Col("sgst", "SGST", "money", true), Col("igst", "IGST", "money", true), Col("round", "Round off", "money", true), Col("total", "Total", "money", true)], rows);
    }

    private static async Task<ReportTable> B2bB2c(ReportContext c)
    {
        var docs = await SaleDocsAsync(c).ConfigureAwait(false);
        var rows = docs.GroupBy(d => d.Type).OrderBy(g => g.Key)
            .Select(g => new object?[] { g.Key, g.Count(), g.Sum(d => d.Taxable), g.Sum(d => d.Cgst), g.Sum(d => d.Sgst), g.Sum(d => d.Igst), g.Sum(d => d.Total) }).ToList();
        return new([Col("type", "Type"), Col("documents", "Documents", "number", true), Col("taxable", "Taxable", "money", true), Col("cgst", "CGST", "money", true), Col("sgst", "SGST", "money", true),
            Col("igst", "IGST", "money", true), Col("total", "Total", "money", true)], rows);
    }

    private static async Task<ReportTable> HsnSummary(ReportContext c)
    {
        var lines = await (
                from l in c.Db.InvoiceLines.AsNoTracking()
                join i in c.Scope(c.Db.Invoices, Permissions.Invoices) on l.InvoiceId equals i.Id
                where Raised.Contains(i.Status) && i.InvoiceDate >= c.From && i.InvoiceDate <= c.To
                select new { l.HsnCode, l.GstPercent, Quantity = l.Quantity, l.Taxable, l.Cgst, l.Sgst, l.Igst }).ToListAsync(c.Ct).ConfigureAwait(false);
        if (c.Me.Can(Permissions.CreditNotes, Mostrar.Domain.Identity.PermissionActions.View))
        {
            lines.AddRange(await (
                    from l in c.Db.CreditNoteLines.AsNoTracking()
                    join n in c.Scope(c.Db.CreditNotes, Permissions.CreditNotes) on l.CreditNoteId equals n.Id
                    where n.Status == CreditNoteStatus.Issued && n.NoteDate >= c.From && n.NoteDate <= c.To
                    select new { l.HsnCode, l.GstPercent, Quantity = -l.Quantity, Taxable = -l.Taxable, Cgst = -l.Cgst, Sgst = -l.Sgst, Igst = -l.Igst }).ToListAsync(c.Ct).ConfigureAwait(false));
        }

        var rows = lines.GroupBy(l => (Hsn: string.IsNullOrWhiteSpace(l.HsnCode) ? "—" : l.HsnCode, l.GstPercent)).OrderBy(g => g.Key.Hsn, StringComparer.OrdinalIgnoreCase).ThenBy(g => g.Key.GstPercent)
            .Select(g => new object?[] { g.Key.Hsn, g.Key.GstPercent, g.Sum(l => l.Quantity), g.Sum(l => l.Taxable), g.Sum(l => l.Cgst), g.Sum(l => l.Sgst), g.Sum(l => l.Igst) }).ToList();
        return new([Col("hsn", "HSN or SAC"), Col("gst", "GST %", "number"), Col("quantity", "Quantity", "number", true), Col("taxable", "Taxable", "money", true), Col("cgst", "CGST", "money", true),
            Col("sgst", "SGST", "money", true), Col("igst", "IGST", "money", true)], rows);
    }

    private static async Task<ReportTable> OutstandingAgeing(ReportContext c)
    {
        var rows = new List<object?[]>();
        for (var page = 1; ; page++)
        {
            var result = await c.Outstanding.ListAsync(new PageRequest { Page = page, PageSize = PageRequest.MaxPageSize }, new OutstandingFilter(null, false), c.Ct).ConfigureAwait(false);
            rows.AddRange(result.Items.Select(r => new object?[] { r.CustomerName, r.Salesperson, r.Invoices, r.OldestDue, r.NotDue, r.Days1To30, r.Days31To60, r.Days61To90, r.Over90, r.Total, r.Credit }));
            if (result.Items.Count == 0 || page * PageRequest.MaxPageSize >= result.Total)
            {
                break;
            }
        }

        return new([Col("customer", "Customer"), Col("salesperson", "Salesperson"), Col("invoices", "Invoices", "number"), Col("oldestDue", "Oldest due", "date"), Col("notDue", "Not due", "money", true),
            Col("d30", "1–30 days", "money", true), Col("d60", "31–60 days", "money", true), Col("d90", "61–90 days", "money", true), Col("over90", "Over 90", "money", true), Col("total", "Total owed", "money", true),
            Col("credit", "Credit", "money", true)], rows);
    }

    private static async Task<ReportTable> PayablesAgeing(ReportContext c)
    {
        var rows = new List<object?[]>();
        for (var page = 1; ; page++)
        {
            var result = await c.Payables.ListAsync(new PageRequest { Page = page, PageSize = PageRequest.MaxPageSize }, new PayablesFilter(false), c.Ct).ConfigureAwait(false);
            rows.AddRange(result.Items.Select(r => new object?[] { r.Supplier, r.Bills, r.OldestDue, r.NotDue, r.Days1To30, r.Days31To60, r.Days61To90, r.Over90, r.Total }));
            if (result.Items.Count == 0 || page * PageRequest.MaxPageSize >= result.Total)
            {
                break;
            }
        }

        return new([Col("supplier", "Supplier"), Col("bills", "Bills", "number"), Col("oldestDue", "Oldest due", "date"), Col("notDue", "Not due", "money", true), Col("d30", "1–30 days", "money", true),
            Col("d60", "31–60 days", "money", true), Col("d90", "61–90 days", "money", true), Col("over90", "Over 90", "money", true), Col("total", "Total owed", "money", true)], rows);
    }

    private static async Task<ReportTable> Collections(ReportContext c)
    {
        var r = await c.Scope(c.Db.Receipts, Permissions.Receipts).Where(x => x.Status == ReceiptStatus.Received && x.RefundedOn == null && x.ReceiptDate >= c.From && x.ReceiptDate <= c.To)
            .OrderBy(x => x.ReceiptDate).ThenBy(x => x.Number)
            .Select(x => new { x.Number, x.ReceiptDate, x.CustomerId, x.SalesOrderId, x.PaymentModeId, x.Reference, x.Amount }).ToListAsync(c.Ct).ConfigureAwait(false);
        // Customer credit paid back (task H.3) goes out on its own day, as a minus row, so the total is what stayed.
        var back = await c.Scope(c.Db.CreditRefunds, Permissions.Receipts).Where(x => x.Status == CreditRefundStatus.Paid && x.RefundDate >= c.From && x.RefundDate <= c.To)
            .Select(x => new { x.RefundDate, x.CustomerId, x.PaymentModeId, x.Reference, x.Amount }).ToListAsync(c.Ct).ConfigureAwait(false);
        var customers = await c.CustomersAsync(r.Select(x => (long?)x.CustomerId).Concat(back.Select(x => (long?)x.CustomerId))).ConfigureAwait(false);
        var modes = await c.MastersAsync(r.Select(x => (long?)x.PaymentModeId).Concat(back.Select(x => (long?)x.PaymentModeId))).ConfigureAwait(false);
        var orderIds = r.Where(x => x.SalesOrderId != null).Select(x => x.SalesOrderId!.Value).Distinct().ToList();
        var orders = await c.Db.SalesOrders.AsNoTracking().Where(o => orderIds.Contains(o.Id)).ToDictionaryAsync(o => o.Id, o => o.Number, c.Ct).ConfigureAwait(false);
        var rows = r.Select(x => new object?[]
            {
                x.Number, x.ReceiptDate, customers.Of(x.CustomerId), x.SalesOrderId is { } oid && orders.TryGetValue(oid, out var no) ? no : null, modes.Of(x.PaymentModeId), x.Reference, x.Amount,
            }).Concat(back.Select(x => new object?[] { "Credit paid back", x.RefundDate, customers.Of(x.CustomerId), null, modes.Of(x.PaymentModeId), x.Reference, -x.Amount }))
            .OrderBy(x => (DateOnly)x[1]!).ToList();
        return new([Col("number", "Receipt"), Col("date", "Date", "date"), Col("customer", "Customer"), Col("order", "Order"), Col("mode", "Mode"), Col("reference", "Reference"), Col("amount", "Amount", "money", true)], rows);
    }

    private static async Task<ReportTable> Expenses(ReportContext c)
    {
        var e = await c.Scope(c.Db.Expenses, Permissions.Expenses).Where(x => x.ExpenseDate >= c.From && x.ExpenseDate <= c.To).OrderBy(x => x.ExpenseDate).ThenBy(x => x.Id)
            .Select(x => new { x.ExpenseDate, x.ExpenseHeadId, x.PaidTo, x.PaymentModeId, x.Amount, x.GstAmount, x.Note }).ToListAsync(c.Ct).ConfigureAwait(false);
        var names = await c.MastersAsync(e.SelectMany(x => new long?[] { x.ExpenseHeadId, x.PaymentModeId })).ConfigureAwait(false);
        var rows = e.Select(x => new object?[] { x.ExpenseDate, names.Of(x.ExpenseHeadId), x.PaidTo, names.Of(x.PaymentModeId), x.Amount, x.GstAmount ?? 0m, x.Note }).ToList();
        return new([Col("date", "Date", "date"), Col("head", "Head"), Col("paidTo", "Paid to"), Col("mode", "Mode"), Col("amount", "Amount", "money", true), Col("gst", "GST in it", "money", true), Col("note", "Note")], rows);
    }

    // ---- Owner only ----

    private sealed record Profit(long CustomerId, string Number, DateOnly Date, string Status, decimal Sale, decimal Cost);

    /// <summary>Sale = the order's value before GST; cost = material issued to its job cards, minus returns.</summary>
    private static async Task<List<Profit>> ProfitAsync(ReportContext c)
    {
        var orders = await c.Scope(c.Db.SalesOrders, Permissions.Orders).Where(o => o.OrderDate >= c.From && o.OrderDate <= c.To && o.Status != SalesOrderStatus.Cancelled)
            .OrderBy(o => o.OrderDate).ThenBy(o => o.Number).Select(o => new { o.Id, o.Number, o.OrderDate, o.CustomerId, o.Status, o.Taxable }).ToListAsync(c.Ct).ConfigureAwait(false);
        var ids = orders.Select(o => o.Id).ToList();
        var jobs = await c.Db.JobCards.AsNoTracking().Where(j => ids.Contains(j.SalesOrderId)).Select(j => new { j.Id, j.SalesOrderId }).ToListAsync(c.Ct).ConfigureAwait(false);
        var jobIds = jobs.Select(j => j.Id).ToList();
        var cost = await c.Db.StockMovements.AsNoTracking().Where(s => s.JobCardId != null && jobIds.Contains(s.JobCardId.Value)).GroupBy(s => s.JobCardId!.Value)
            .Select(g => new { g.Key, Net = g.Sum(s => s.QuantityOut - s.QuantityIn), Cost = g.Sum(s => (s.QuantityOut - s.QuantityIn) * s.Rate) }).ToDictionaryAsync(g => g.Key, c.Ct).ConfigureAwait(false);
        var statuses = await StatusNames.OfAsync(c.Db, StatusRecord.SalesOrder, c.Ct).ConfigureAwait(false);
        return [.. orders.Select(o => new Profit(o.CustomerId, o.Number, o.OrderDate, statuses.GetValueOrDefault(o.Status.ToString(), o.Status.ToString()), o.Taxable,
            jobs.Where(j => j.SalesOrderId == o.Id).Sum(j => cost.TryGetValue(j.Id, out var m) ? StockCost.Money(m.Net, m.Cost) : 0m)))];
    }

    private static object?[] ProfitTotals(IEnumerable<object?[]> rows, int saleAt, int costAt, int marginAt, int percentAt, int width)
    {
        var list = rows.ToList();
        var sale = list.Sum(r => (decimal)r[saleAt]!);
        var cost = list.Sum(r => (decimal)r[costAt]!);
        var totals = new object?[width];
        totals[0] = "Total";
        totals[saleAt] = sale;
        totals[costAt] = cost;
        totals[marginAt] = sale - cost;
        totals[percentAt] = Percent(sale - cost, sale);
        return totals;
    }

    private static async Task<ReportTable> OrderProfitability(ReportContext c)
    {
        var p = await ProfitAsync(c).ConfigureAwait(false);
        var customers = await c.CustomersAsync(p.Select(x => (long?)x.CustomerId)).ConfigureAwait(false);
        var rows = p.Select(x => new object?[] { x.Number, x.Date, customers.Of(x.CustomerId), x.Status, x.Sale, x.Cost, x.Sale - x.Cost, Percent(x.Sale - x.Cost, x.Sale) }).ToList();
        return new([Col("number", "Order"), Col("date", "Date", "date"), Col("customer", "Customer"), Col("status", "Status"), Col("sale", "Value before GST", "money"), Col("cost", "Material cost", "money"),
            Col("margin", "Margin", "money"), Col("percent", "Margin %", "percent")], rows, ProfitTotals(rows, 4, 5, 6, 7, 8));
    }

    private static async Task<ReportTable> CustomerMargin(ReportContext c)
    {
        var p = await ProfitAsync(c).ConfigureAwait(false);
        var customers = await c.CustomersAsync(p.Select(x => (long?)x.CustomerId)).ConfigureAwait(false);
        var rows = p.GroupBy(x => x.CustomerId).Select(g => new object?[]
            {
                customers.Of(g.Key), g.Count(), g.Sum(x => x.Sale), g.Sum(x => x.Cost), g.Sum(x => x.Sale - x.Cost), Percent(g.Sum(x => x.Sale - x.Cost), g.Sum(x => x.Sale)),
            }).OrderByDescending(r => (decimal)r[2]!).ToList();
        var totals = ProfitTotals(rows, 2, 3, 4, 5, 6);
        totals[1] = rows.Sum(r => (int)r[1]!);
        return new([Col("customer", "Customer"), Col("orders", "Orders", "number"), Col("sale", "Value before GST", "money"), Col("cost", "Material cost", "money"), Col("margin", "Margin", "money"), Col("percent", "Margin %", "percent")], rows, totals);
    }
}
