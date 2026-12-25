using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Auth;
using Mostrar.Application.Crm;
using Mostrar.Application.Paging;
using Mostrar.Application.Sales;
using Mostrar.Application.Settings;
using Mostrar.Domain.Common;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Masters;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;
using Mostrar.Tests.Integration.Auth;
using Mostrar.Tests.Integration.Database;

namespace Mostrar.Tests.Integration.Sales;

/// <summary>
/// Task 4.1 "Done when": a Kerala customer's invoice shows IGST and a Tamil Nadu one CGST + SGST (the company is in Tamil Nadu);
/// a raised invoice cannot be edited. Plus: part billing, HSN needed to raise, the advance adjusted oldest first and given back
/// on cancel, number only at Raise, an order cannot be cancelled under a raised invoice, the PDF prints. Both databases.
/// </summary>
[Collection(DatabasesGroup.Name)]
public class InvoicesTests(DatabasesFixture databases)
{
    private static readonly DateOnly Today = IndiaTime.DateOf(DateTime.UtcNow);

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Invoices_bill_orders_in_parts_with_the_right_gst_and_advance(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        using var accounts = await SignInAsync(api, s.Company.Accounts);
        using var sales = await SignInAsync(api, s.Company.Salesperson);
        await SendAsync<BankAccountDto>(owner, HttpMethod.Post, "/api/settings/company/bank-accounts", new SaveBankAccountRequest("HDFC Bank", "50100123456789", "HDFC0000123", "Madukkarai", "mostrar@hdfcbank", null));

        // Kerala customer: 4 counter sets at 10,000 + transport 1,000, 18% GST; 20,000 advance.
        var kerala = await CustomerAsync(owner, "Lakshmi Jewellers", "32");
        var order = await OrderAsync(owner, s, kerala.Id, "32");
        Assert.True(order.CanInvoice);
        var cash = (await accounts.GetFromJsonAsync<ReceiptOptionsDto>(Uri("/api/receipts/options")))!.Modes.Single(m => m.Name == "Cash").Id;
        var advance = await SendAsync<ReceiptDto>(accounts, HttpMethod.Post, "/api/receipts", new CreateReceiptRequest(order.Id, Today, cash, null, null, 20000m));

        Assert.Equal(HttpStatusCode.Forbidden, (await sales.PostAsJsonAsync(Uri("/api/invoices"), new CreateInvoiceRequest(order.Id))).StatusCode);
        var draft = await SendAsync<InvoiceDto>(accounts, HttpMethod.Post, "/api/invoices", new CreateInvoiceRequest(order.Id));
        Assert.Null(draft.Number);
        Assert.Equal("Draft", draft.Status);
        Assert.Equal([4m, 1m], draft.Lines.Select(l => l.Quantity));
        Assert.Equal(Today.AddDays(30), draft.DueDate); // customer's payment terms
        Assert.Equal(20000m, draft.AdvanceAvailable);

        // Bill 3 of the 4 now. The charge has no HSN on the order, so Raise waits for one.
        var counter = draft.Lines.Single(l => !l.IsCharge);
        var transport = draft.Lines.Single(l => l.IsCharge);
        Assert.Equal("4421", counter.HsnCode);
        Assert.False(transport.HsnFromOrder);
        Assert.Equal(HttpStatusCode.BadRequest, (await accounts.PutAsJsonAsync(Uri($"/api/invoices/{draft.Id}"), Save(draft, (counter, 5m, null), (transport, 1m, null)))).StatusCode);
        draft = await SendAsync<InvoiceDto>(accounts, HttpMethod.Put, $"/api/invoices/{draft.Id}", Save(draft, (counter, 3m, null), (transport, 1m, null)));
        Assert.True(draft.Totals.IsInterState);
        Assert.Equal(31000m, draft.Totals.Taxable);
        Assert.Equal(5580m, draft.Totals.Igst);
        Assert.Equal(0m, draft.Totals.Cgst + draft.Totals.Sgst);
        Assert.Equal(36580m, draft.Totals.GrandTotal);
        using (var noHsn = await accounts.PostAsJsonAsync(Uri($"/api/invoices/{draft.Id}/raise"), new InvoiceActionRequest(draft.Version)))
        {
            Assert.Equal(HttpStatusCode.UnprocessableEntity, noHsn.StatusCode);
            var refusal = await noHsn.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>();
            Assert.EndsWith("The codes are in Settings → Tax.", refusal.GetProperty("detail").GetString(), StringComparison.Ordinal); // the screen links this place
        }

        var opened = draft;
        draft = await SendAsync<InvoiceDto>(accounts, HttpMethod.Put, $"/api/invoices/{draft.Id}", Save(draft, (counter, 3m, null), (transport, 1m, "9965")));

        // Task F.46: only an HSN code changed, no total; another phone's old page is refused all the same.
        Assert.Equal(HttpStatusCode.Conflict, (await accounts.PutAsJsonAsync(Uri($"/api/invoices/{draft.Id}"), Save(opened, (counter, 3m, null), (transport, 1m, "9954")))).StatusCode);

        // No company (or branch) GSTIN: Raise is refused until Settings → Company has one (live walk-through, 1 Dec 2026).
        await SetCompanyGstinAsync(provider, s.Company.CompanyId, null);
        using (var noGstin = await accounts.PostAsJsonAsync(Uri($"/api/invoices/{draft.Id}/raise"), new InvoiceActionRequest(draft.Version)))
        {
            Assert.Equal(HttpStatusCode.UnprocessableEntity, noGstin.StatusCode);
            Assert.Contains("company GSTIN", await noGstin.Content.ReadAsStringAsync(), StringComparison.Ordinal);
        }

        await SetCompanyGstinAsync(provider, s.Company.CompanyId, "33ABCDE1234F1Z7");

        var raised = await SendAsync<InvoiceDto>(accounts, HttpMethod.Post, $"/api/invoices/{draft.Id}/raise", new InvoiceActionRequest(draft.Version));
        Assert.Equal("INV/0001", raised.Number);
        Assert.Equal("PartPaid", raised.Status);
        Assert.Equal(20000m, raised.AdvanceAdjusted);
        Assert.Equal(16580m, raised.Balance);
        Assert.Equal(advance.Number, Assert.Single(raised.Advances).ReceiptNumber);
        Assert.False(raised.CanEdit);

        // A raised invoice cannot be edited or deleted.
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await accounts.PutAsJsonAsync(Uri($"/api/invoices/{raised.Id}"), Save(raised, (counter, 2m, null)))).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await accounts.DeleteAsync(Uri($"/api/invoices/{raised.Id}"))).StatusCode);

        // The second invoice gets only what is left (1 counter set); no advance is left for it.
        var second = await SendAsync<InvoiceDto>(accounts, HttpMethod.Post, "/api/invoices", new CreateInvoiceRequest(order.Id));
        Assert.Equal([1m], second.Lines.Select(l => l.Quantity)); // the transport charge is fully billed, so it is not listed
        Assert.Equal(0m, second.AdvanceAvailable);
        second = await SendAsync<InvoiceDto>(accounts, HttpMethod.Post, $"/api/invoices/{second.Id}/raise", new InvoiceActionRequest(second.Version));
        Assert.Equal("INV/0002", second.Number);
        Assert.Equal("Raised", second.Status);
        Assert.Equal(11800m, second.Balance);
        Assert.False((await GetOrderAsync(owner, order.Id)).CanInvoice);

        // Task F.9: money taken on the order after its invoice is raised goes against that invoice (live test, 18 Dec 2026).
        var late = await SendAsync<ReceiptDto>(accounts, HttpMethod.Post, "/api/receipts", new CreateReceiptRequest(order.Id, Today, cash, null, null, 5000m));
        raised = (await accounts.GetFromJsonAsync<InvoiceDto>(Uri($"/api/invoices/{raised.Id}")))!; // the oldest open invoice first
        Assert.Equal(("PartPaid", 25000m, 11580m), (raised.Status, raised.AdvanceAdjusted, raised.Balance));
        Assert.Equal([advance.Number, late.Number], raised.Advances.Select(a => a.ReceiptNumber));
        Assert.Equal(11800m, (await accounts.GetFromJsonAsync<InvoiceDto>(Uri($"/api/invoices/{second.Id}")))!.Balance);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await accounts.PostAsJsonAsync(Uri("/api/invoices"), new CreateInvoiceRequest(order.Id))).StatusCode);

        // Under a raised invoice the order cannot be cancelled (a receipt can since task 4.2: see CollectionsTests).
        var current = await GetOrderAsync(owner, order.Id);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.PostAsJsonAsync(Uri($"/api/orders/{order.Id}/cancel"), new SalesOrderActionRequest("Gone", current.Version, "Credit"))).StatusCode);

        // The PDF prints (original and triplicate); an unknown copy is refused.
        Assert.Equal("%PDF", System.Text.Encoding.ASCII.GetString(await accounts.GetByteArrayAsync(Uri($"/api/invoices/{raised.Id}/pdf")), 0, 4));
        Assert.Equal("%PDF", System.Text.Encoding.ASCII.GetString(await accounts.GetByteArrayAsync(Uri($"/api/invoices/{raised.Id}/pdf?copy=triplicate")), 0, 4));
        Assert.Equal(HttpStatusCode.BadRequest, (await accounts.GetAsync(Uri($"/api/invoices/{raised.Id}/pdf?copy=fourth"))).StatusCode);
        using (var triplicate = await accounts.GetAsync(Uri($"/api/invoices/{raised.Id}/pdf?copy=triplicate")))
        {
            Assert.Equal("INV-0001-Triplicate.pdf", triplicate.Content.Headers.ContentDisposition?.FileNameStar); // role test, 30 Nov 2026
        }

        // Cancel the first invoice: reason needed; its advance and quantities are free again.
        Assert.Equal(HttpStatusCode.BadRequest, (await accounts.PostAsJsonAsync(Uri($"/api/invoices/{raised.Id}/cancel"), new CancelInvoiceRequest(" ", raised.Version))).StatusCode);
        var cancelled = await SendAsync<InvoiceDto>(accounts, HttpMethod.Post, $"/api/invoices/{raised.Id}/cancel", new CancelInvoiceRequest("Wrong rate agreed", raised.Version));
        Assert.Equal("Cancelled", cancelled.Status);
        Assert.Empty(cancelled.Advances);
        var again = await SendAsync<InvoiceDto>(accounts, HttpMethod.Post, "/api/invoices", new CreateInvoiceRequest(order.Id));
        Assert.Equal([3m, 1m], again.Lines.Select(l => l.Quantity));
        Assert.Equal(25000m, again.AdvanceAvailable);

        // A Draft is deleted (no number used); the list shows the rest; a Salesperson sees only their own (none here).
        Assert.Equal(HttpStatusCode.NoContent, (await accounts.DeleteAsync(Uri($"/api/invoices/{again.Id}"))).StatusCode);
        var gone = await accounts.GetAsync(Uri($"/api/invoices/{again.Id}"));
        Assert.True(gone.StatusCode == HttpStatusCode.NotFound, await gone.Content.ReadAsStringAsync());
        var list = (await accounts.GetFromJsonAsync<PagedResult<InvoiceListItemDto>>(Uri($"/api/invoices?orderId={order.Id}")))!;
        Assert.True(list.Total == 2, string.Join("; ", list.Items.Select(i => $"{i.Id} {i.Number} {i.Status}")));
        Assert.Equal(0m, list.Items.Single(i => i.Number == "INV/0001").Balance);
        Assert.Equal(0, (await sales.GetFromJsonAsync<PagedResult<InvoiceListItemDto>>(Uri("/api/invoices")))!.Total);
        Assert.Equal(HttpStatusCode.OK, (await accounts.GetAsync(Uri("/api/invoices/export"))).StatusCode);

        // Tamil Nadu customer: CGST + SGST at half the rate each, no IGST; no advance → Raised.
        var local = await CustomerAsync(owner, "Coimbatore Gold House", "33");
        var localOrder = await OrderAsync(owner, s, local.Id, "33");
        var tn = await SendAsync<InvoiceDto>(accounts, HttpMethod.Post, "/api/invoices", new CreateInvoiceRequest(localOrder.Id));
        var tnCounter = tn.Lines.Single(l => !l.IsCharge);
        tn = await SendAsync<InvoiceDto>(accounts, HttpMethod.Put, $"/api/invoices/{tn.Id}", Save(tn, (tnCounter, 1m, null)));
        Assert.False(tn.Totals.IsInterState);
        Assert.Equal(900m, tn.Totals.Cgst);
        Assert.Equal(900m, tn.Totals.Sgst);
        Assert.Equal(0m, tn.Totals.Igst);
        Assert.Equal(11800m, tn.Totals.GrandTotal);
        tn = await SendAsync<InvoiceDto>(accounts, HttpMethod.Post, $"/api/invoices/{tn.Id}/raise", new InvoiceActionRequest(tn.Version));
        Assert.Equal("INV/0003", tn.Number); // the deleted Draft used no number
        Assert.Equal("Raised", tn.Status);
        Assert.Equal("%PDF", System.Text.Encoding.ASCII.GetString(await accounts.GetByteArrayAsync(Uri($"/api/invoices/{tn.Id}/pdf")), 0, 4));

        // Task J.5: the customer page asks by customer: only that customer's invoices, and only in the person's scope.
        async Task<IEnumerable<string?>> InvoicesOf(HttpClient client, long customer) =>
            (await client.GetFromJsonAsync<PagedResult<InvoiceListItemDto>>(Uri($"/api/invoices?customerId={customer}&sort=number")))!.Items.Select(i => i.Number);
        Assert.Equal(["INV/0001", "INV/0002"], await InvoicesOf(accounts, kerala.Id));
        Assert.Equal(["INV/0003"], await InvoicesOf(accounts, local.Id));
        Assert.Empty(await InvoicesOf(sales, kerala.Id));
    }

    // ---- helpers ----

    private sealed record Setup(TestCompany Company, long Nos, long Gst, long Hsn);

    private static SaveInvoiceRequest Save(InvoiceDto invoice, params (InvoiceLineDto Line, decimal Quantity, string? Hsn)[] lines) =>
        new(invoice.InvoiceDate, invoice.PlaceOfSupply, [.. lines.Select(l => new SaveInvoiceLineRequest(l.Line.SalesOrderLineId, l.Quantity, l.Hsn))], invoice.Version);

    private static async Task<SalesOrderDto> OrderAsync(HttpClient client, Setup s, long customerId, string placeOfSupply)
    {
        var request = new SaveQuotationRequest(customerId, null, null, Today.AddDays(15), placeOfSupply, null, "Terms", null,
            [new SaveQuotationLineRequest(null, "Counter set", null, null, 4, s.Nos, 10000m, 0m, s.Gst, s.Hsn)],
            [new SaveQuotationChargeRequest("Transport", 1000m, s.Gst)], null);
        var q = await SendAsync<QuotationDto>(client, HttpMethod.Post, "/api/quotations", request);
        q = await SendAsync<QuotationDto>(client, HttpMethod.Post, $"/api/quotations/{q.Id}/send", new QuotationActionRequest(null, q.Version));
        q = await SendAsync<QuotationDto>(client, HttpMethod.Post, $"/api/quotations/{q.Id}/customer-approved", new QuotationActionRequest(null, q.Version));
        return await SendAsync<SalesOrderDto>(client, HttpMethod.Post, $"/api/orders/from-quotation/{q.Id}", new ConvertToOrderRequest(Today.AddDays(30), false, null, q.Version));
    }

    private static Task<SalesOrderDto> GetOrderAsync(HttpClient client, long id) => client.GetFromJsonAsync<SalesOrderDto>(Uri($"/api/orders/{id}"))!;

    private static Task<CustomerDto> CustomerAsync(HttpClient client, string name, string state) =>
        SendAsync<CustomerDto>(client, HttpMethod.Post, "/api/customers", new NewCustomerRequest(
            new SaveCustomerRequest(name, null, null, "MG Road", null, "Thrissur", null, state, null, 30, null, true, null),
            new SaveContactRequest("Mr Suresh Menon", "Proprietor", "98470" + Random.Shared.Next(10000, 99999), null, true, null),
            new SaveShowroomRequest("Main showroom", "MG Road", null, "Thrissur", null, state, null, null, null)));

    private static async Task<T> SendAsync<T>(HttpClient client, HttpMethod method, string path, object body)
    {
        using var message = new HttpRequestMessage(method, Uri(path)) { Content = JsonContent.Create(body, body.GetType()) };
        using var response = await client.SendAsync(message);
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<T>())!;
    }

    private async Task<Setup> SetUpAsync(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var db = await databases.CreateContextAsync(provider);
        MasterSeeder.AddStartingItems(db, company.CompanyId);
        var rate = new TaxRate(company.CompanyId, 18m, 1, true);
        db.TaxRates.Add(rate);
        var hsn = new HsnCode(company.CompanyId, "4421", "Wooden displays", null);
        db.HsnCodes.Add(hsn);
        await db.SaveChangesAsync();
        var nos = await db.MasterItems.IgnoreQueryFilters().Where(m => m.CompanyId == company.CompanyId && m.List == MasterList.Unit && m.Name == "Nos").Select(m => m.Id).SingleAsync();
        return new Setup(company, nos, rate.Id, hsn.Id);
    }

    private async Task SetCompanyGstinAsync(DatabaseProvider provider, long companyId, string? gstin)
    {
        await using var db = await databases.CreateContextAsync(provider);
        var company = await db.Companies.SingleAsync(c => c.Id == companyId);
        company.SetGstin(gstin);
        await db.SaveChangesAsync();
    }

    private async Task<WebApplicationFactory<Program>> StartApiAsync(DatabaseProvider provider)
    {
        var settings = await databases.GetAsync(provider);
        return new TestApiFactory().WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Database:Provider", settings.Provider.ToString());
            builder.UseSetting("Database:ConnectionString", settings.ConnectionString);
            builder.UseSetting("Auth:SignInPerMinute", "1000");
        });
    }

    private static async Task<HttpClient> SignInAsync(WebApplicationFactory<Program> api, User user)
    {
        var client = api.CreateClient();
        using var response = await client.PostAsJsonAsync(Uri("/api/auth/sign-in"), new SignInRequest(user.Email, TestCompany.Password, false));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return client;
    }

    private static Uri Uri(string path) => new(path, UriKind.Relative);
}
