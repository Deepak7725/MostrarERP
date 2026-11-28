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
/// Task 2.1 "Done when": an advance receipt shows on the order (and the customer's list). Plus the rules: the total cannot go above
/// the order total, a bank account is needed unless Cash, only the Owner cancels a receipt, the PDF prints, and cancelling the
/// order asks refund or credit for the money received. Both databases.
/// </summary>
[Collection(DatabasesGroup.Name)]
public class ReceiptsTests(DatabasesFixture databases)
{
    private static readonly DateOnly Today = IndiaTime.DateOf(DateTime.UtcNow);

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task An_advance_shows_on_the_order_follows_the_rules_and_is_settled_when_the_order_is_cancelled(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        using var accounts = await SignInAsync(api, s.Company.Accounts);
        using var sales = await SignInAsync(api, s.Company.Salesperson);

        var customer = await CustomerAsync(owner, "Ruby Jewels");
        var order = await OrderAsync(owner, s, customer.Id);
        Assert.Equal(12980m, order.Totals.GrandTotal);

        var bank = await SendAsync<BankAccountDto>(owner, HttpMethod.Post, "/api/settings/company/bank-accounts", new SaveBankAccountRequest("HDFC Bank", "50100123456789", "HDFC0000123", null, null, null));
        var options = (await accounts.GetFromJsonAsync<ReceiptOptionsDto>(Uri("/api/receipts/options")))!;
        var cash = options.Modes.Single(m => m.Name == "Cash").Id;
        var upi = options.Modes.Single(m => m.Name == "UPI").Id;
        Assert.Equal([cash], options.CashModeIds);
        Assert.Single(options.BankAccounts);

        // A Salesperson (view only) cannot record; Accounts can. Cash needs no bank account, UPI does.
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.PostAsJsonAsync(Uri("/api/receipts"), new CreateReceiptRequest(order.Id, Today, cash, null, null, 100m))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await accounts.PostAsJsonAsync(Uri("/api/receipts"), new CreateReceiptRequest(order.Id, Today, upi, "UTR1", null, 100m))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await accounts.PostAsJsonAsync(Uri("/api/receipts"), new CreateReceiptRequest(order.Id, Today.AddDays(1), cash, null, null, 100m))).StatusCode);
        var first = await SendAsync<ReceiptDto>(accounts, HttpMethod.Post, "/api/receipts", new CreateReceiptRequest(order.Id, Today, cash, null, null, 5000m));
        Assert.Equal("RC/0001", first.Number);
        Assert.Equal(order.Number, first.OrderNumber);
        Assert.False(first.CanCancel); // Accounts cannot cancel (Owner only)

        // The total received cannot go above the order total.
        Assert.Equal(HttpStatusCode.BadRequest, (await accounts.PostAsJsonAsync(Uri("/api/receipts"), new CreateReceiptRequest(order.Id, Today, cash, null, null, 8000m))).StatusCode);
        var second = await SendAsync<ReceiptDto>(accounts, HttpMethod.Post, "/api/receipts", new CreateReceiptRequest(order.Id, Today, upi, "UTR12345", bank.Id, 7980m));
        Assert.Equal("RC/0002", second.Number);
        Assert.Contains("HDFC Bank", second.BankAccount, StringComparison.Ordinal);

        Assert.Equal(12980m, (await GetOrderAsync(owner, order.Id)).AdvanceReceived);

        // The receipt is listed for the order and for the customer; the PDF prints.
        var byOrder = (await owner.GetFromJsonAsync<PagedResult<ReceiptDto>>(Uri($"/api/receipts?orderId={order.Id}")))!;
        Assert.Equal(2, byOrder.Total);
        Assert.Equal(2, (await owner.GetFromJsonAsync<PagedResult<ReceiptDto>>(Uri($"/api/receipts?customerId={customer.Id}")))!.Total);
        Assert.Equal(0, (await sales.GetFromJsonAsync<PagedResult<ReceiptDto>>(Uri("/api/receipts")))!.Total); // Own scope: not their order
        var pdf = await owner.GetByteArrayAsync(Uri($"/api/receipts/{second.Id}/pdf"));
        Assert.Equal("%PDF", System.Text.Encoding.ASCII.GetString(pdf, 0, 4));

        // Only the Owner cancels a wrong receipt, with a reason; it stops counting.
        Assert.Equal(HttpStatusCode.Forbidden, (await accounts.PostAsJsonAsync(Uri($"/api/receipts/{second.Id}/cancel"), new CancelReceiptRequest("Typo", second.Version))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsJsonAsync(Uri($"/api/receipts/{second.Id}/cancel"), new CancelReceiptRequest(" ", second.Version))).StatusCode);
        var cancelledReceipt = await SendAsync<ReceiptDto>(owner, HttpMethod.Post, $"/api/receipts/{second.Id}/cancel", new CancelReceiptRequest("Typed twice", second.Version));
        Assert.Equal("Cancelled", cancelledReceipt.Status);
        Assert.Equal(5000m, (await GetOrderAsync(owner, order.Id)).AdvanceReceived);
        Assert.Equal(1, (await owner.GetFromJsonAsync<PagedResult<ReceiptDto>>(Uri($"/api/receipts?orderId={order.Id}&status=Received")))!.Total);

        // Cancelling the order asks what happens to the 5,000 received.
        var current = await GetOrderAsync(owner, order.Id);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsJsonAsync(Uri($"/api/orders/{order.Id}/cancel"), new SalesOrderActionRequest("Customer left", current.Version))).StatusCode);
        var cancelledOrder = await SendAsync<SalesOrderDto>(owner, HttpMethod.Post, $"/api/orders/{order.Id}/cancel", new SalesOrderActionRequest("Customer left", current.Version, "Credit"));
        Assert.Equal("Cancelled", cancelledOrder.Status);
        var settled = await owner.GetFromJsonAsync<ReceiptDto>(Uri($"/api/receipts/{first.Id}"));
        Assert.Equal("Credit", settled!.OrderCancelOutcome);
        Assert.False(settled.CanCancel);

        // Nothing more is recorded on a cancelled order, and its receipts can no longer be cancelled.
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await accounts.PostAsJsonAsync(Uri("/api/receipts"), new CreateReceiptRequest(order.Id, Today, cash, null, null, 100m))).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.PostAsJsonAsync(Uri($"/api/receipts/{first.Id}/cancel"), new CancelReceiptRequest("Late", settled.Version))).StatusCode);
    }

    // ---- helpers ----

    private sealed record Setup(TestCompany Company, long Nos, long Gst);

    private static async Task<SalesOrderDto> OrderAsync(HttpClient client, Setup s, long customerId)
    {
        var request = new SaveQuotationRequest(customerId, null, null, Today.AddDays(15), "32", null, "Terms", null,
            [new SaveQuotationLineRequest(null, "Counter set", null, null, 1, s.Nos, 10000m, 0m, s.Gst, null)],
            [new SaveQuotationChargeRequest("Transport", 1000m, s.Gst)], null);
        var q = await SendAsync<QuotationDto>(client, HttpMethod.Post, "/api/quotations", request);
        q = await SendAsync<QuotationDto>(client, HttpMethod.Post, $"/api/quotations/{q.Id}/send", new QuotationActionRequest(null, q.Version));
        q = await SendAsync<QuotationDto>(client, HttpMethod.Post, $"/api/quotations/{q.Id}/customer-approved", new QuotationActionRequest(null, q.Version));
        return await SendAsync<SalesOrderDto>(client, HttpMethod.Post, $"/api/orders/from-quotation/{q.Id}", new ConvertToOrderRequest(Today.AddDays(30), false, null, q.Version));
    }

    private static Task<SalesOrderDto> GetOrderAsync(HttpClient client, long id) => client.GetFromJsonAsync<SalesOrderDto>(Uri($"/api/orders/{id}"))!;

    private static Task<CustomerDto> CustomerAsync(HttpClient client, string name) =>
        SendAsync<CustomerDto>(client, HttpMethod.Post, "/api/customers", new NewCustomerRequest(
            new SaveCustomerRequest(name, null, null, "MG Road", null, "Thrissur", null, "32", null, 30, null, true, null),
            new SaveContactRequest("Mr Suresh Menon", "Proprietor", "9847012399", null, true, null),
            new SaveShowroomRequest("Main showroom", "MG Road", null, "Thrissur", null, "32", null, null, null)));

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
        await db.SaveChangesAsync();
        var nos = await db.MasterItems.IgnoreQueryFilters().Where(m => m.CompanyId == company.CompanyId && m.List == MasterList.Unit && m.Name == "Nos").Select(m => m.Id).SingleAsync();
        return new Setup(company, nos, rate.Id);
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
