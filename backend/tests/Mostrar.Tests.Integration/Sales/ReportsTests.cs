using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Auth;
using Mostrar.Application.Crm;
using Mostrar.Application.Reports;
using Mostrar.Application.Sales;
using Mostrar.Domain.Common;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Masters;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;
using Mostrar.Tests.Integration.Auth;
using Mostrar.Tests.Integration.Database;

namespace Mostrar.Tests.Integration.Sales;

/// <summary>
/// Task 5.2 "Done when": reports match a hand-checked sample (two orders of ₹41,000 before GST, one invoiced) and a
/// Salesperson sees only their own data and none of the cost or finance reports. Both databases.
/// </summary>
[Collection(DatabasesGroup.Name)]
public class ReportsTests(DatabasesFixture databases)
{
    private static readonly DateOnly Today = IndiaTime.DateOf(DateTime.UtcNow);

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Reports_match_the_sample_and_follow_the_persons_rights(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        using var accounts = await SignInAsync(api, s.Company.Accounts);
        using var sales = await SignInAsync(api, s.Company.Salesperson);

        await SendAsync<LeadDto>(owner, HttpMethod.Post, "/api/leads",
            new SaveLeadRequest(s.Source, "Lakshmi Jewellers", "Mrs Lakshmi", "98431" + Random.Shared.Next(10000, 99999), null, "Salem", "33", s.Company.Salesperson.Id, null, Today, null));
        var customer = await CustomerAsync(owner, "Coimbatore Gold House");
        var order1 = await OrderAsync(owner, s, customer.Id);
        await OrderAsync(owner, s, customer.Id);
        await RaiseAsync(accounts, order1.Id);

        // Who sees what: the Owner everything the modules allow, the Salesperson no cost or finance report.
        var ownerList = await ListAsync(owner);
        Assert.Contains(ownerList, r => r.Key == "order-profitability");
        Assert.Contains(ownerList, r => r.Key == "sales-register");
        var salesList = await ListAsync(sales);
        Assert.Contains(salesList, r => r.Key == "order-register");
        Assert.DoesNotContain(salesList, r => r.Key is "order-profitability" or "purchase-register" or "expenses" or "payables");
        using (var denied = await sales.GetAsync(Uri("/api/reports/order-profitability")))
        {
            Assert.Equal(HttpStatusCode.Forbidden, denied.StatusCode);
        }

        // Every report the Owner has runs, and exports.
        foreach (var info in ownerList)
        {
            await RunAsync(owner, info.Key);
        }

        using (var file = await owner.GetAsync(Uri("/api/reports/order-register/export")))
        {
            Assert.Equal(HttpStatusCode.OK, file.StatusCode);
            Assert.Equal(Mostrar.Application.Exporting.ExportFile.ContentType, file.Content.Headers.ContentType!.MediaType);
        }

        // Hand-checked sample.
        var register = await RunAsync(owner, "order-register");
        Assert.Equal(2, register.Rows.Count);
        Assert.Equal(82000m, Num(register.Totals![6]));
        Assert.Equal(96760m, Num(register.Totals[8]));

        var sale = await RunAsync(owner, "sales-register");
        var row = Assert.Single(sale.Rows);
        Assert.Equal("Invoice", Text(row[0]));
        Assert.Equal("B2C", Text(row[5]));
        Assert.Equal(41000m, Num(row[7]));
        Assert.Equal(48380m, Num(row[12]));
        var b2c = Assert.Single((await RunAsync(owner, "gst-b2b-b2c")).Rows);
        Assert.Equal(41000m, Num(b2c[2]));

        var hsn = await RunAsync(owner, "hsn-summary");
        Assert.Equal(41000m, Num(hsn.Totals![3]));

        var ageing = await RunAsync(owner, "outstanding-ageing");
        Assert.Equal(48380m, Num(ageing.Totals![9]));

        var profit = await RunAsync(owner, "order-profitability");
        Assert.Equal(2, profit.Rows.Count);
        Assert.Equal(82000m, Num(profit.Totals![4]));
        Assert.Equal(82000m, Num(profit.Totals[6])); // no material issued yet
        Assert.Equal(100m, Num(profit.Totals[7]));
        Assert.Equal(82000m, Num((await RunAsync(owner, "customer-margin")).Totals![2]));

        var leads = await RunAsync(owner, "leads-by-source");
        Assert.Equal("Website", Text(Assert.Single(leads.Rows)[0]));

        // The Salesperson sees only their own: the lead yes, the owner's orders no.
        Assert.Equal(1, Num((await RunAsync(sales, "leads-by-source")).Rows[0][1]));
        Assert.Empty((await RunAsync(sales, "order-register")).Rows);
    }

    // ---- helpers ----

    private static decimal Num(object? value) => ((JsonElement)value!).GetDecimal();

    private static string Text(object? value) => ((JsonElement)value!).GetString()!;

    private static async Task<IReadOnlyList<ReportInfoDto>> ListAsync(HttpClient client) =>
        (await client.GetFromJsonAsync<IReadOnlyList<ReportInfoDto>>(Uri("/api/reports")))!;

    private static async Task<ReportResultDto> RunAsync(HttpClient client, string key)
    {
        using var response = await client.GetAsync(Uri($"/api/reports/{key}"));
        Assert.True(response.StatusCode == HttpStatusCode.OK, key + ": " + await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<ReportResultDto>())!;
    }

    private sealed record Setup(TestCompany Company, long Nos, long Gst, long Hsn, long Source);

    private static async Task<InvoiceDto> RaiseAsync(HttpClient client, long orderId)
    {
        var draft = await SendAsync<InvoiceDto>(client, HttpMethod.Post, "/api/invoices", new CreateInvoiceRequest(orderId));
        draft = await SendAsync<InvoiceDto>(client, HttpMethod.Put, $"/api/invoices/{draft.Id}",
            new SaveInvoiceRequest(draft.InvoiceDate, draft.PlaceOfSupply, [.. draft.Lines.Select(l => new SaveInvoiceLineRequest(l.SalesOrderLineId, l.LeftToBill, l.HsnCode ?? "9965"))], draft.Version));
        return await SendAsync<InvoiceDto>(client, HttpMethod.Post, $"/api/invoices/{draft.Id}/raise", new InvoiceActionRequest(draft.Version));
    }

    private static async Task<SalesOrderDto> OrderAsync(HttpClient client, Setup s, long customerId)
    {
        var request = new SaveQuotationRequest(customerId, null, null, Today.AddDays(15), "33", null, "Terms", null,
            [new SaveQuotationLineRequest(null, "Counter set", null, null, 4, s.Nos, 10000m, 0m, s.Gst, s.Hsn)],
            [new SaveQuotationChargeRequest("Transport", 1000m, s.Gst)], null);
        var q = await SendAsync<QuotationDto>(client, HttpMethod.Post, "/api/quotations", request);
        q = await SendAsync<QuotationDto>(client, HttpMethod.Post, $"/api/quotations/{q.Id}/send", new QuotationActionRequest(null, q.Version));
        q = await SendAsync<QuotationDto>(client, HttpMethod.Post, $"/api/quotations/{q.Id}/customer-approved", new QuotationActionRequest(null, q.Version));
        return await SendAsync<SalesOrderDto>(client, HttpMethod.Post, $"/api/orders/from-quotation/{q.Id}", new ConvertToOrderRequest(Today.AddDays(30), false, null, q.Version));
    }

    private static Task<CustomerDto> CustomerAsync(HttpClient client, string name) =>
        SendAsync<CustomerDto>(client, HttpMethod.Post, "/api/customers", new NewCustomerRequest(
            new SaveCustomerRequest(name, null, null, "Cross Cut Road", null, "Coimbatore", null, "33", null, 30, null, true, null),
            new SaveContactRequest("Mr Ravi Kumar", "Proprietor", "98430" + Random.Shared.Next(10000, 99999), null, true, null),
            new SaveShowroomRequest("Main showroom", "Cross Cut Road", null, "Coimbatore", null, "33", null, null, null)));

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
        var items = db.MasterItems.IgnoreQueryFilters().Where(m => m.CompanyId == company.CompanyId);
        var nos = await items.Where(m => m.List == MasterList.Unit && m.Name == "Nos").Select(m => m.Id).SingleAsync();
        var source = await items.Where(m => m.List == MasterList.LeadSource && m.Name == "Website").Select(m => m.Id).SingleAsync();
        return new Setup(company, nos, rate.Id, hsn.Id, source);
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
