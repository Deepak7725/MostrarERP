using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Auth;
using Mostrar.Application.Crm;
using Mostrar.Application.Dashboard;
using Mostrar.Application.Dispatch;
using Mostrar.Application.Inventory;
using Mostrar.Application.Paging;
using Mostrar.Application.Production;
using Mostrar.Application.Records;
using Mostrar.Application.Reports;
using Mostrar.Application.Sales;
using Mostrar.Application.Settings;
using Mostrar.Domain.Common;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Masters;
using Mostrar.Domain.Sales;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;
using Mostrar.Tests.Integration.Auth;
using Mostrar.Tests.Integration.Database;

namespace Mostrar.Tests.Integration.Sales;

/// <summary>
/// Review of H.3 and H.4: money and billed quantity in the corners <see cref="MoneyFollowsCustomerTests"/> leaves out, on both databases.
/// An order here is 4 counter sets at ₹10,000 with 18% GST: ₹47,200, unless a test says otherwise.
/// </summary>
[Collection(DatabasesGroup.Name)]
public class MoneyReviewTests(DatabasesFixture databases) : MoneyTests(databases)
{
    /// <summary>The order is asked for its money again after the note; when the note goes, that money must pay the invoice that is owed again.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task A_cancelled_bill_again_note_leaves_no_invoice_owed_beside_an_unused_advance(DatabaseProvider provider)
    {
        await using var s = await StartAsync(provider);
        var order = await OrderAsync(s);
        var invoice = await RaiseAsync(s.Owner, order.Id); // unpaid
        var note = await CreditAsync(s.Owner, invoice, 4m, again: true);
        Assert.Equal((47200m, 0m), (note.Applied, note.CreditLeft));
        await ReceiveAsync(s, order.Id, 47200m);
        await SendAsync<CreditNoteDto>(s.Owner, $"/api/credit-notes/{note.Id}/cancel", new CancelCreditNoteRequest("Invoice was right", note.Version));
        await AddsUpAsync(s, order.CustomerId);

        invoice = (await s.Owner.GetFromJsonAsync<InvoiceDto>(Uri($"/api/invoices/{invoice.Id}")))!;
        order = await GetOrderAsync(s.Owner, order.Id);
        Assert.Equal((0m, false), (order.LeftToReceive, order.CanInvoice)); // no later invoice can take the advance
        Assert.Equal(0m, invoice.Balance);
    }

    /// <summary>The same on a paid invoice: the second payment is more than the order needs, so it must be credit the customer can see and get back.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Money_taken_again_is_free_credit_when_the_bill_again_note_is_cancelled(DatabaseProvider provider)
    {
        await using var s = await StartAsync(provider);
        var order = await OrderAsync(s);
        await ReceiveAsync(s, order.Id, 47200m);
        var invoice = await RaiseAsync(s.Owner, order.Id);
        var note = await CreditAsync(s.Owner, invoice, 4m, again: true);
        await ReceiveAsync(s, order.Id, 47200m);
        await SendAsync<CreditNoteDto>(s.Owner, $"/api/credit-notes/{note.Id}/cancel", new CancelCreditNoteRequest("Invoice was right", note.Version));
        Assert.Equal(47200m, await FreeAsync(s.Owner, order.CustomerId)); // 94,400 came in, 47,200 was billed
    }

    /// <summary>3 at ₹28.39 is ₹101 on the invoice; each one alone is ₹33.51, rounded up to ₹34.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Credit_notes_in_parts_never_give_back_more_than_the_invoice(DatabaseProvider provider)
    {
        await using var s = await StartAsync(provider);
        var order = await OrderAsync(s, quantity: 3m, rate: 28.39m);
        await ReceiveAsync(s, order.Id, order.Totals.GrandTotal);
        var invoice = await RaiseAsync(s.Owner, order.Id);
        Assert.Equal((101m, "Paid"), (invoice.Totals.GrandTotal, invoice.Status));
        for (var i = 0; i < 3; i++)
        {
            await CreditAsync(s.Owner, invoice, 1m, again: true);
        }

        Assert.Equal(invoice.Totals.GrandTotal, await FreeAsync(s.Owner, order.CustomerId));
    }

    /// <summary>Parts that each round up, each round down, or are tiny; the second note is cancelled and made again after the last one.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Credit_notes_in_parts_come_to_the_invoice_also_after_one_is_cancelled(DatabaseProvider provider)
    {
        await using var s = await StartAsync(provider);
        foreach (var (rate, quantity) in new[] { (28.39m, 3), (28.30m, 3), (1.27m, 8) })
        {
            var order = await OrderAsync(s, quantity: quantity, rate: rate);
            var invoice = await RaiseAsync(s.Owner, order.Id); // unpaid: the notes must clear it
            var notes = new List<CreditNoteDto>();
            for (var i = 0; i < quantity; i++)
            {
                notes.Add(await CreditAsync(s.Owner, invoice, 1m, again: false));
            }

            Assert.All(notes, n => Assert.InRange(n.Totals.RoundOff, -1m, 1m));
            Assert.Equal(invoice.Totals.GrandTotal, notes.Sum(n => n.Totals.GrandTotal));
            await SendAsync<CreditNoteDto>(s.Owner, $"/api/credit-notes/{notes[1].Id}/cancel", new CancelCreditNoteRequest("Wrong date", notes[1].Version));
            notes[1] = await CreditAsync(s.Owner, invoice, 1m, again: false);
            Assert.Equal(invoice.Totals.GrandTotal, notes.Sum(n => n.Totals.GrandTotal));
            Assert.Equal(0m, (await s.Owner.GetFromJsonAsync<InvoiceDto>(Uri($"/api/invoices/{invoice.Id}")))!.Balance);
            await AddsUpAsync(s, order.CustomerId, free: 0m);
        }
    }

    /// <summary>The second payment is credit already when the invoice and then the order are cancelled: it is not refunded a second time.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Money_that_became_credit_is_not_refunded_with_the_order(DatabaseProvider provider)
    {
        await using var s = await StartAsync(provider);
        var order = await OrderAsync(s);
        await ReceiveAsync(s, order.Id, 47200m);
        var invoice = await RaiseAsync(s.Owner, order.Id);
        var note = await CreditAsync(s.Owner, invoice, 4m, again: true);
        await ReceiveAsync(s, order.Id, 47200m);
        await SendAsync<CreditNoteDto>(s.Owner, $"/api/credit-notes/{note.Id}/cancel", new CancelCreditNoteRequest("Invoice was right", note.Version));
        await SendAsync<CreditRefundDto>(s.Owner, "/api/credit-refunds", Back(s, order.CustomerId, 47200m));
        invoice = (await s.Owner.GetFromJsonAsync<InvoiceDto>(Uri($"/api/invoices/{invoice.Id}")))!;
        await SendAsync<InvoiceDto>(s.Owner, $"/api/invoices/{invoice.Id}/cancel", new CancelInvoiceRequest("Customer left", invoice.Version));
        order = await GetOrderAsync(s.Owner, order.Id);
        Assert.Equal(47200m, order.OwnReceived);
        order = await SendAsync<SalesOrderDto>(s.Owner, $"/api/orders/{order.Id}/cancel", new SalesOrderActionRequest("Customer left", order.Version, "Refund"));
        Assert.Equal(47200m, order.Progress.RefundDue); // the first payment only
        await AddsUpAsync(s, order.CustomerId, free: 0m, onOrders: 0m, back: 47200m);
    }

    /// <summary>Credit is shown and counted also for a customer who owes nothing, inside the person's scope, on the screen, its export and the ageing report.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Outstanding_counts_the_credit_of_customers_who_owe_nothing(DatabaseProvider provider)
    {
        await using var s = await StartAsync(provider);
        await using var other = await StartAsync(provider);
        await CustomerWithCreditAsync(other, 999m); // another company
        var customer = await CustomerWithCreditAsync(s, 13182m);
        var owing = (await RaiseAsync(s.Owner, (await OrderAsync(s)).Id)).CustomerId;
        static Task<OutstandingPageDto?> PageAsync(HttpClient client, string query = "") => client.GetFromJsonAsync<OutstandingPageDto>(Uri("/api/outstanding" + query));

        var page = (await PageAsync(s.Accounts))!;
        Assert.Equal((2, 47200m, 13182m), (page.Total, page.Totals.Total, page.Totals.Credit));
        Assert.Equal([owing, customer], page.Items.Select(r => r.CustomerId)); // most owed first
        Assert.Equal((0, null, 0m, 13182m), (page.Items[1].Invoices, page.Items[1].OldestDue, page.Items[1].Total, page.Items[1].Credit));
        page = (await PageAsync(s.Accounts, "?page=2&pageSize=1&sort=oldestDue"))!;
        Assert.Equal((2, owing, 13182m), (page.Total, Assert.Single(page.Items).CustomerId, page.Totals.Credit));
        Assert.Equal(customer, (await PageAsync(s.Accounts, "?sort=-credit"))!.Items[0].CustomerId);
        Assert.Empty((await PageAsync(s.Accounts, "?overdueOnly=true"))!.Items);
        Assert.Empty((await PageAsync(s.Accounts, "?search=nobody"))!.Items);
        Assert.Equal(47200m, (await s.Owner.GetFromJsonAsync<DashboardDto>(Uri("/api/dashboard")))!.Outstanding!.Total);

        using (var book = new ClosedXML.Excel.XLWorkbook(new MemoryStream(await s.Accounts.GetByteArrayAsync(Uri("/api/outstanding/export")))))
        {
            Assert.Contains(book.Worksheets.First().CellsUsed(), c => c.Value.IsNumber && c.Value.GetNumber() == 13182d);
        }

        var report = (await s.Owner.GetFromJsonAsync<ReportResultDto>(Uri($"/api/reports/outstanding-ageing?from={Today:yyyy-MM-dd}&to={Today:yyyy-MM-dd}")))!;
        Assert.Equal(2, report.Rows.Count);

        // Own scope: nothing, until the customer is theirs.
        Assert.Equal((0, 0m), ((await PageAsync(s.Sales))!.Total, (await PageAsync(s.Sales))!.Totals.Credit));
        await using (var db = await Databases.CreateContextAsync(provider))
        {
            await db.Customers.IgnoreQueryFilters().Where(c => c.Id == customer).ExecuteUpdateAsync(x => x.SetProperty(c => c.AssignedToId, s.Company.Salesperson.Id));
        }

        Assert.Equal((1, 13182m), ((await PageAsync(s.Sales))!.Total, (await PageAsync(s.Sales))!.Totals.Credit));
        Assert.Equal([customer], (await PageAsync(s.Accounts, $"?salespersonId={s.Company.Salesperson.Id}"))!.Items.Select(r => r.CustomerId));
    }

    /// <summary>The invoice says what is credited and when nothing is left to credit; the prints name themselves and keep an 8 digit HSN code on one line.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task An_invoice_lists_its_credit_notes_and_both_print_right(DatabaseProvider provider)
    {
        await using var s = await StartAsync(provider);
        await using (var db = await Databases.CreateContextAsync(provider))
        {
            await db.HsnCodes.IgnoreQueryFilters().Where(h => h.Id == s.Hsn).ExecuteUpdateAsync(x => x.SetProperty(h => h.Code, "44219090"));
        }

        var order = await OrderAsync(s, transport: 1000m, rate: 123456.78m);
        var invoice = await RaiseAsync(s.Owner, order.Id);
        Assert.True(invoice.CanCreditNote);
        Assert.Empty(invoice.CreditNotes);
        var lines = (await s.Owner.GetFromJsonAsync<List<CreditableLineDto>>(Uri($"/api/credit-notes/creditable/{invoice.Id}")))!;
        var first = await CreditAsync(s.Owner, invoice, 4m, again: true);
        invoice = (await s.Owner.GetFromJsonAsync<InvoiceDto>(Uri($"/api/invoices/{invoice.Id}")))!;
        Assert.True(invoice.CanCreditNote); // the transport is left
        var second = await SendAsync<CreditNoteDto>(s.Owner, "/api/credit-notes", new CreateCreditNoteRequest(invoice.Id, Today, "No transport", [new CreditNoteLineRequest(lines[1].InvoiceLineId, 1m)]));
        invoice = (await s.Owner.GetFromJsonAsync<InvoiceDto>(Uri($"/api/invoices/{invoice.Id}")))!;
        Assert.False(invoice.CanCreditNote);
        Assert.Equal([new(first.Id, first.Number, Today, first.Totals.GrandTotal, true), new(second.Id, second.Number, Today, second.Totals.GrandTotal, false)], invoice.CreditNotes);

        async Task<List<string>> TextAsync(string path, string name)
        {
            var pdf = await s.Owner.GetByteArrayAsync(Uri(path));
            if (Environment.GetEnvironmentVariable("MOSTRAR_SHEETS_DIR") is { } keep)
            {
                await File.WriteAllBytesAsync(Path.Combine(keep, $"{provider}-{name}.pdf"), pdf);
            }

            return PdfText.Of(pdf);
        }

        var note = await TextAsync($"/api/credit-notes/{first.Id}/pdf", "credit-note");
        Assert.Contains("Credit note total", note);
        Assert.Contains("This is a computer-generated credit note", note);
        Assert.Equal(2, note.Count(t => t == "44219090")); // the line, and the HSN summary
        var bill = await TextAsync($"/api/invoices/{invoice.Id}/pdf", "invoice");
        Assert.Contains("Invoice total", bill);
        Assert.Contains("This is a computer-generated invoice", bill);
        Assert.Equal(3, bill.Count(t => t == "44219090"));
        Assert.Contains("1,23,456.78", bill);
        Assert.Equal(2, (await TextAsync($"/api/quotations/{order.QuotationId}/pdf", "quotation")).Count(t => t == "44219090"));

        await SendAsync<CreditNoteDto>(s.Owner, $"/api/credit-notes/{second.Id}/cancel", new CancelCreditNoteRequest("Wrong", second.Version));
        invoice = (await s.Owner.GetFromJsonAsync<InvoiceDto>(Uri($"/api/invoices/{invoice.Id}")))!;
        Assert.Equal((true, first.Id), (invoice.CanCreditNote, Assert.Single(invoice.CreditNotes).Id));
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Goods_billed_again_are_one_sale_in_the_reports(DatabaseProvider provider)
    {
        await using var s = await StartAsync(provider);
        var order = await OrderAsync(s);
        var wrong = await RaiseAsync(s.Owner, order.Id);
        await CreditAsync(s.Owner, wrong, 4m, again: true);
        await RaiseAsync(s.Owner, order.Id);
        async Task<ReportResultDto> ReportAsync(string key) =>
            (await s.Owner.GetFromJsonAsync<ReportResultDto>(Uri($"/api/reports/{key}?from={Today:yyyy-MM-dd}&to={Today:yyyy-MM-dd}")))!;
        static decimal Sum(ReportResultDto report, string column)
        {
            var at = report.Columns.Select(c => c.Key).ToList().IndexOf(column);
            return report.Rows.Sum(r => decimal.Parse(r[at]!.ToString()!, System.Globalization.CultureInfo.InvariantCulture));
        }

        Assert.Equal(40000m, (await s.Owner.GetFromJsonAsync<DashboardDto>(Uri("/api/dashboard")))!.Sales!.ThisMonth);
        Assert.Equal(40000m, Sum(await ReportAsync("hsn-summary"), "taxable"));
        Assert.Equal(40000m, Sum(await ReportAsync("sales-register"), "taxable"));
        Assert.Equal(40000m, Sum(await ReportAsync("salesperson-performance"), "sales"));
    }

    /// <summary>Money of a cancelled order given back ("Mark refunded") leaves the bank like credit paid back does.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Tally_gets_the_money_out_of_a_refunded_receipt(DatabaseProvider provider)
    {
        await using var s = await StartAsync(provider);
        var order = await OrderAsync(s);
        var receipt = await ReceiveAsync(s, order.Id, 10000m);
        order = await GetOrderAsync(s.Owner, order.Id);
        await SendAsync<SalesOrderDto>(s.Owner, $"/api/orders/{order.Id}/cancel", new SalesOrderActionRequest("Closed shop", order.Version, "Refund"));
        receipt = (await s.Owner.GetFromJsonAsync<ReceiptDto>(Uri($"/api/receipts/{receipt.Id}")))!;
        await SendAsync<ReceiptDto>(s.Owner, $"/api/receipts/{receipt.Id}/refunded", new MarkRefundedRequest(Today, s.Cash, null, receipt.Version));
        var tally = System.Xml.Linq.XDocument.Parse(await s.Owner.GetStringAsync(Uri($"/api/tally/export?from={Today:yyyy-MM-dd}&to={Today:yyyy-MM-dd}"
            + "&salesLedger=Sales&cgstLedger=CGST&sgstLedger=SGST&igstLedger=IGST&roundOffLedger=Round%20Off&cashLedger=Cash")));
        var cash = tally.Descendants("ALLLEDGERENTRIES.LIST").Where(e => e.Element("LEDGERNAME")!.Value == "Cash")
            .Sum(e => decimal.Parse(e.Element("AMOUNT")!.Value, System.Globalization.CultureInfo.InvariantCulture));
        Assert.Equal(0m, cash);
    }

    private static async Task<System.Xml.Linq.XDocument> TallyAsync(Setup s) => System.Xml.Linq.XDocument.Parse(await s.Owner.GetStringAsync(Uri(
        $"/api/tally/export?from={Today:yyyy-MM-dd}&to={Today:yyyy-MM-dd}&salesLedger=Sales&cgstLedger=CGST&sgstLedger=SGST&igstLedger=IGST&roundOffLedger=Round%20Off&cashLedger=Cash")));

    private static async Task<CustomerDto> NamedAsync(Setup s, string name) => await SendAsync<CustomerDto>(s.Owner, "/api/customers", new NewCustomerRequest(
        new SaveCustomerRequest(name, null, null, "Cross Cut Road", null, "Coimbatore", null, "33", null, 30, null, true, null),
        new SaveContactRequest("Mr Ravi Kumar", "Proprietor", "98" + Random.Shared.Next(10000000, 99999999), null, true, null), null));

    /// <summary>Task J.1: an item at ₹0 needs the tick; a charge at ₹0 and a 100% discount do not; a repeat gets its order without it.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task An_item_without_a_price_needs_a_yes_before_the_order(DatabaseProvider provider)
    {
        await using var s = await StartAsync(provider);
        var customer = await NamedAsync(s, "Gift Jewellers");
        Task<QuotationDto> QuoteAsync(decimal rate, decimal discount) => SendAsync<QuotationDto>(s.Owner, "/api/quotations", new SaveQuotationRequest(customer.Id, null, null, Today.AddDays(15), "33", null, "Terms", null,
            [new SaveQuotationLineRequest(null, "Counter set", null, null, 4m, s.Nos, 10000m, discount, s.Gst, s.Hsn), new SaveQuotationLineRequest(null, "Ring tray", null, null, 2m, s.Nos, rate, 0m, s.Gst, s.Hsn)],
            [new SaveQuotationChargeRequest("Transport", 0m, s.Gst, s.Hsn)], null));

        var quote = await QuoteAsync(0m, 0m);
        var path = $"/api/orders/from-quotation/{quote.Id}";
        var asked = new ConvertToOrderRequest(Today.AddDays(30), false, null, quote.Version);
        await RefusedAsync(s.Owner, path, asked, HttpStatusCode.BadRequest, "Ring tray");
        using (var refused = await PostAsync(s.Owner, path, asked))
        {
            Assert.Contains("\"giveFree\"", await refused.Content.ReadAsStringAsync(), StringComparison.Ordinal);
        }

        var after = (await s.Owner.GetFromJsonAsync<QuotationDto>(Uri($"/api/quotations/{quote.Id}")))!;
        Assert.Equal(("Draft", quote.Version), (after.Status, after.Version)); // nothing was saved
        var order = await SendAsync<SalesOrderDto>(s.Owner, path, asked with { GiveFree = true });
        Assert.Equal(order.Id, (await SendAsync<SalesOrderDto>(s.Owner, path, asked)).Id);

        var discounted = await QuoteAsync(500m, 100m);
        await SendAsync<SalesOrderDto>(s.Owner, $"/api/orders/from-quotation/{discounted.Id}", new ConvertToOrderRequest(Today.AddDays(30), false, null, discounted.Version));
    }

    /// <summary>Task J.1: an invoice of ₹0 is Paid when raised, so its order closes; Tally gets no voucher and no ledger from it.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task A_free_order_is_billed_and_closes_and_stays_out_of_tally(DatabaseProvider provider)
    {
        await using var s = await StartAsync(provider);
        var order = await OrderAsync(s, rate: 0m);
        var (a, b) = await JobsAsync(s, order);
        await SendOutAsync(s, order.Id, await PackAsync(s.Owner, a));
        await SendOutAsync(s, order.Id, await PackAsync(s.Owner, b));
        Assert.Equal("Dispatched", (await GetOrderAsync(s.Owner, order.Id)).Status);
        var invoice = await RaiseAsync(s.Owner, order.Id);
        Assert.Equal(("Paid", 0m), (invoice.Status, invoice.Totals.GrandTotal));
        Assert.Equal("Closed", (await GetOrderAsync(s.Owner, order.Id)).Status);
        var tally = await TallyAsync(s);
        Assert.Empty(tally.Descendants("VOUCHER"));
        Assert.Empty(tally.Descendants("LEDGER"));
    }

    /// <summary>Task J.3: equal names give a ledger each, worked out over all customers; a later one does not change the earlier ones.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Tally_gets_one_ledger_for_each_customer(DatabaseProvider provider)
    {
        await using var s = await StartAsync(provider);
        await SendAsync<BankAccountDto>(s.Owner, "/api/settings/company/bank-accounts", new SaveBankAccountRequest("City Bank", "50100123456789", "HDFC0000123", null, null, null));
        var first = await NamedAsync(s, "ABC Jewellers");
        var second = await NamedAsync(s, "abc jewellers");
        var bank = await NamedAsync(s, "City Bank");
        async Task<List<string>> LedgersAsync()
        {
            var tally = await TallyAsync(s);
            var ledgers = tally.Descendants("LEDGER").Select(l => (string)l.Attribute("NAME")!).Order(StringComparer.Ordinal).ToList();
            Assert.Equal(ledgers, tally.Descendants("PARTYLEDGERNAME").Select(p => p.Value).Distinct().Order(StringComparer.Ordinal));
            return ledgers;
        }

        // Only the second one is in the file: its name is the same as when both are.
        await RaiseAsync(s.Owner, (await OrderAsync(s, customerId: second.Id)).Id);
        var secondName = $"abc jewellers ({second.Code})";
        Assert.Equal([secondName], await LedgersAsync());
        await RaiseAsync(s.Owner, (await OrderAsync(s, customerId: first.Id)).Id);
        await RaiseAsync(s.Owner, (await OrderAsync(s, customerId: bank.Id)).Id);
        Assert.Equal(["ABC Jewellers", $"City Bank ({bank.Code})", secondName], await LedgersAsync());

        var third = await NamedAsync(s, "ABC Jewellers");
        await RaiseAsync(s.Owner, (await OrderAsync(s, customerId: third.Id)).Id);
        Assert.Equal(new[] { "ABC Jewellers", $"ABC Jewellers ({third.Code})", $"City Bank ({bank.Code})", secondName }.Order(StringComparer.Ordinal), await LedgersAsync());
    }

    /// <summary>Closing short with a raised unpaid invoice, a draft for the rest, a discount, round-off, a lowered charge and a planned installation.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Closing_short_with_an_open_invoice_a_draft_and_an_installation(DatabaseProvider provider)
    {
        await using var s = await StartAsync(provider);
        var owner = s.Owner;
        var order = await OrderAsync(s, transport: 999.5m, rate: 3333.33m, discount: 7.5m, install: true);
        var (line, charge) = (order.Lines[0].Id, order.Charges[0].Id);
        var (a, _) = await JobsAsync(s, order);
        await SendOutAsync(s, order.Id, await PackAsync(owner, a));
        var visit = await SendAsync<InstallationDto>(owner, "/api/installations", new SaveInstallationRequest(order.Id, Today, "Murugan", null, null));

        var draft = await SendAsync<InvoiceDto>(owner, "/api/invoices", new CreateInvoiceRequest(order.Id));
        draft = await SaveAsync(owner, draft, (line, 1m));
        var open = await SendAsync<InvoiceDto>(owner, $"/api/invoices/{draft.Id}/raise", new InvoiceActionRequest(draft.Version)); // unpaid
        var rest = await SendAsync<InvoiceDto>(owner, "/api/invoices", new CreateInvoiceRequest(order.Id));
        rest = await SaveAsync(owner, rest, (line, 3m), (charge, 1m));

        order = await GetOrderAsync(owner, order.Id);
        var stale = order.Version - 1;
        var path = $"/api/orders/{order.Id}/close-short";
        await RefusedAsync(owner, path, new CloseShortRequest("Smaller", [new(line, 2m), new(charge, 0.5m)], stale), HttpStatusCode.Conflict, "changed since");
        order = await SendAsync<SalesOrderDto>(owner, path, new CloseShortRequest("Smaller", [new(line, 2m), new(charge, 0.5m)], order.Version));
        // 2 × 3,333.33 less 7.5% = 6,166.66, half the charge 499.75: 6,666.41 + 599.98 × 2 = 7,866.37 → 7,866
        Assert.Equal(("Dispatched", 6666.41m, 7866m, 7866m), (order.Status, order.Totals.Taxable, order.Totals.GrandTotal, order.LeftToReceive));

        // The draft still holds the old quantities: it cannot be raised, only corrected.
        await RefusedAsync(owner, $"/api/invoices/{rest.Id}/raise", new InvoiceActionRequest(rest.Version), HttpStatusCode.UnprocessableEntity, "The order was closed with what was sent");
        rest = (await owner.GetFromJsonAsync<InvoiceDto>(Uri($"/api/invoices/{rest.Id}")))!;
        rest = await SaveAsync(owner, rest, (line, 1m), (charge, 0.5m));
        rest = await SendAsync<InvoiceDto>(owner, $"/api/invoices/{rest.Id}/raise", new InvoiceActionRequest(rest.Version));
        var due = open.Balance + rest.Balance;
        Assert.InRange(due - 7866m, -1m, 1m);
        await SendAsync<ReceiptDto>(owner, "/api/receipts/payments", new ReceivePaymentRequest(order.CustomerId, Today, s.Cash, null, null, due,
            [new PaymentAllocationRequest(open.Id, open.Balance), new PaymentAllocationRequest(rest.Id, rest.Balance)]));
        Assert.Equal("Dispatched", (await GetOrderAsync(owner, order.Id)).Status); // paid, but not fitted yet

        using (var photo = new MultipartFormDataContent())
        {
            var picture = new ByteArrayContent(Convert.FromBase64String("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="));
            picture.Headers.ContentType = new("image/png");
            photo.Add(picture, "file", "fitted.png");
            using var response = await owner.PostAsync(Uri($"/api/records/installation/{visit.Id}/attachments"), photo);
            Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
        }

        await SendAsync<InstallationDto>(owner, $"/api/installations/{visit.Id}/done", new InstallationDoneRequest(Today, "Murugan", "Mr Ravi", null, visit.Version));
        Assert.Equal("Closed", (await GetOrderAsync(owner, order.Id)).Status);
        await AddsUpAsync(s, order.CustomerId, free: 0m, used: due);

        // Billed again in two parts after closing short: up to the final 2, never the 4 first ordered.
        var note = await CreditAsync(owner, open, 1m, again: true);
        Assert.Equal("Installed", (await GetOrderAsync(owner, order.Id)).Status);
        var again = await SendAsync<InvoiceDto>(owner, "/api/invoices", new CreateInvoiceRequest(order.Id));
        await RefusedAsync(owner, HttpMethod.Put, $"/api/invoices/{again.Id}", new SaveInvoiceRequest(Today, "33", [new(line, 2m, null)], again.Version), HttpStatusCode.BadRequest, "Only 1 is left to bill.");
        again = await SendAsync<InvoiceDto>(owner, $"/api/invoices/{again.Id}/raise", new InvoiceActionRequest(again.Version));
        await SendAsync<InvoiceDto>(owner, $"/api/invoices/{again.Id}/use-credit", new UseCreditRequest(note.CreditLeft, again.Version));
        Assert.Equal("Closed", (await GetOrderAsync(owner, order.Id)).Status);
        await AddsUpAsync(s, order.CustomerId, free: 0m);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Credit_comes_back_from_an_invoice_every_time_and_two_people_cannot_split_it(DatabaseProvider provider)
    {
        await using var s = await StartAsync(provider);
        var owner = s.Owner;
        var customer = await CustomerWithCreditAsync(s, 11800m);
        var order = await UseAsync(owner, await OrderAsync(s, customerId: customer), 11800m);
        for (var i = 0; i < 2; i++)
        {
            var raised = await RaiseAsync(owner, order.Id);
            Assert.Equal(11800m, raised.AdvanceAdjusted);
            await RefusedAsync(owner, "/api/credit-refunds", Back(s, customer, 1m), HttpStatusCode.BadRequest, "This customer has no credit.");
            await SendAsync<InvoiceDto>(owner, $"/api/invoices/{raised.Id}/cancel", new CancelInvoiceRequest("Wrong date", raised.Version));
            await AddsUpAsync(s, customer, free: 0m, onOrders: 11800m, used: 0m);
        }

        // One takes the credit off while the other raises the invoice: whoever is second finds nothing to take.
        order = await GetOrderAsync(owner, order.Id);
        var draft = await SendAsync<InvoiceDto>(owner, "/api/invoices", new CreateInvoiceRequest(order.Id));
        var codes = await Databases.AtOnceAsync(provider, HoldCustomer(customer),
            () => PostAsync(owner, $"/api/orders/{order.Id}/take-off-credit", new OrderVersionRequest(order.Version)),
            () => PostAsync(owner, $"/api/invoices/{draft.Id}/raise", new InvoiceActionRequest(draft.Version)));
        Assert.Contains(HttpStatusCode.OK, codes);
        await AddsUpAsync(s, customer);

        // A credit note cancelled while its credit is paid back: one of the two.
        var paid = await OrderAsync(s);
        await ReceiveAsync(s, paid.Id, 47200m);
        var note = await CreditAsync(owner, await RaiseAsync(owner, paid.Id), 1m, again: false);
        codes = await Databases.AtOnceAsync(provider, HoldCustomer(paid.CustomerId),
            () => PostAsync(owner, $"/api/credit-notes/{note.Id}/cancel", new CancelCreditNoteRequest("Undo", note.Version)),
            () => PostAsync(owner, "/api/credit-refunds", Back(s, paid.CustomerId, 11800m)));
        Assert.Single(codes, HttpStatusCode.OK);
        await AddsUpAsync(s, paid.CustomerId, free: 0m);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Another_company_cannot_touch_the_credit(DatabaseProvider provider)
    {
        await using var s = await StartAsync(provider);
        await using var other = await StartAsync(provider);
        var customer = await CustomerWithCreditAsync(s, 5000m);
        var order = await OrderAsync(s, customerId: customer);
        var back = await SendAsync<CreditRefundDto>(s.Owner, "/api/credit-refunds", Back(s, customer, 1000m));
        foreach (var (path, body) in new (string, object)[]
        {
            ($"/api/orders/{order.Id}/use-credit", new OrderCreditRequest(1m, order.Version)),
            ($"/api/orders/{order.Id}/take-off-credit", new OrderVersionRequest(order.Version)),
            ($"/api/orders/{order.Id}/close-short", new CloseShortRequest("Theirs", [new(order.Lines[0].Id, 1m)], order.Version)),
            ("/api/credit-refunds", Back(other, customer, 1m)),
            ($"/api/credit-refunds/{back.Id}/cancel", new CancelCreditRefundRequest("Theirs", back.Version)),
        })
        {
            Assert.Equal(HttpStatusCode.NotFound, (await PostAsync(other.Owner, path, body)).StatusCode);
        }

        Assert.Empty((await other.Owner.GetFromJsonAsync<List<CreditRefundDto>>(Uri($"/api/credit-refunds?customerId={customer}")))!);
        Assert.Equal(HttpStatusCode.Forbidden, (await PostAsync(s.Accounts, $"/api/credit-refunds/{back.Id}/cancel", new CancelCreditRefundRequest("Wrong", back.Version))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await PostAsync(s.Accounts, $"/api/orders/{order.Id}/close-short", new CloseShortRequest("No", [new(order.Lines[0].Id, 1m)], order.Version))).StatusCode);
        await AddsUpAsync(s, customer, free: 4000m, back: 1000m);
    }

    private static async Task<InvoiceDto> SaveAsync(HttpClient client, InvoiceDto draft, params (long Line, decimal Quantity)[] lines)
    {
        using var response = await client.PutAsJsonAsync(Uri($"/api/invoices/{draft.Id}"), new SaveInvoiceRequest(Today, "33", [.. lines.Select(l => new SaveInvoiceLineRequest(l.Line, l.Quantity, null))], draft.Version));
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<InvoiceDto>())!;
    }
}
