using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Auth;
using Mostrar.Application.Crm;
using Mostrar.Application.Dashboard;
using Mostrar.Application.Paging;
using Mostrar.Application.Purchase;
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
/// Task 4.4 "Done when": each role sees its own dashboard (parts follow the person's rights, numbers their data scope) and the
/// numbers match the underlying lists. Both databases.
/// </summary>
[Collection(DatabasesGroup.Name)]
public class DashboardTests(DatabasesFixture databases)
{
    private static readonly DateOnly Today = IndiaTime.DateOf(DateTime.UtcNow);

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Each_role_sees_its_own_dashboard_and_the_numbers_match_the_lists(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        using var accounts = await SignInAsync(api, s.Company.Accounts);
        using var sales = await SignInAsync(api, s.Company.Salesperson);
        var cash = (await accounts.GetFromJsonAsync<ReceiptOptionsDto>(Uri("/api/receipts/options")))!.Modes.Single(m => m.Name == "Cash").Id;

        // A lead of the Salesperson due today; two orders of ₹41,000 before GST (owner's), one with an advance and an invoice 45 days overdue.
        await SendAsync<LeadDto>(owner, HttpMethod.Post, "/api/leads",
            new SaveLeadRequest(s.Source, "Lakshmi Jewellers", "Mrs Lakshmi", "98431" + Random.Shared.Next(10000, 99999), null, "Salem", "33", s.Company.Salesperson.Id, null, Today, null));
        var customer = await CustomerAsync(owner, "Coimbatore Gold House");
        var order1 = await OrderAsync(owner, s, customer.Id);
        var order2 = await OrderAsync(owner, s, customer.Id);
        await SendAsync<ReceiptDto>(accounts, HttpMethod.Post, "/api/receipts", new CreateReceiptRequest(order1.Id, Today, cash, null, null, 8380m));
        var invoice = await RaiseAsync(accounts, order1.Id);
        await using (var db = await databases.CreateContextAsync(provider))
        {
            await db.Invoices.IgnoreQueryFilters().Where(i => i.Id == invoice.Id).ExecuteUpdateAsync(x => x.SetProperty(i => i.DueDate, Today.AddDays(-45)));
        }

        // Owner: every part, each equal to its list.
        var o = await DashboardAsync(owner);
        Assert.Equal(Today, o.Today);
        Assert.Equal(1, o.FollowUps!.Today);
        Assert.Equal(0, o.FollowUps.Overdue);
        Assert.Equal((await owner.GetFromJsonAsync<PagedResult<LeadListItemDto>>(Uri("/api/leads?status=open")))!.Total, o.Leads!.Open);
        Assert.Equal(1, o.Leads.NewThisMonth);
        Assert.Equal("Website", Assert.Single(o.Leads.NewBySource).Name);
        Assert.Equal(4, o.Quotes!.Pipeline.Count);
        Assert.Equal(0, o.Quotes.WaitingApproval); // both quotes became orders
        Assert.Equal(2, o.Orders!.ByStatus.Sum(x => x.Count));
        Assert.Equal((await owner.GetFromJsonAsync<PagedResult<SalesOrderListItemDto>>(Uri("/api/orders?due=late")))!.Total, o.Orders.Late);
        Assert.Equal((await owner.GetFromJsonAsync<PagedResult<SalesOrderListItemDto>>(Uri("/api/orders?due=week")))!.Total, o.Orders.DueThisWeek);
        Assert.Equal(0, o.Orders.NotInvoiced); // no order is Ready or Dispatched yet
        Assert.NotNull(o.Production);
        Assert.Equal(41000m, o.Sales!.ThisMonth);
        Assert.Equal(DashboardRules.ChartMonths, o.Sales.ByMonth.Count);
        Assert.Equal(new DateOnly(Today.Year, Today.Month, 1), o.Sales.ByMonth[^1].Month);
        var outstanding = (await owner.GetFromJsonAsync<OutstandingPageDto>(Uri("/api/outstanding")))!.Totals;
        Assert.Equal(outstanding.Total, o.Outstanding!.Total);
        Assert.Equal(40000m, o.Outstanding.Overdue); // ₹48,380 less the ₹8,380 advance
        Assert.Equal(1, o.Outstanding.OverdueInvoices);
        Assert.Equal(8380m, o.Collections);
        Assert.Equal(0m, o.Payables!.Total);
        Assert.Equal(0m, o.Expenses);
        Assert.Equal((await owner.GetFromJsonAsync<PagedResult<Application.Inventory.MaterialListItemDto>>(Uri("/api/materials?lowStock=true")))!.Total, o.LowStock);

        // Accounts: money and invoicing; no production board (not in their rights).
        var a = await DashboardAsync(accounts);
        Assert.Null(a.Production);
        Assert.Equal(o.Sales.ThisMonth, a.Sales!.ThisMonth);
        Assert.Equal(o.Outstanding.Total, a.Outstanding!.Total);
        Assert.Equal(8380m, a.Collections);
        Assert.NotNull(a.Payables);
        Assert.NotNull(a.Expenses);
        Assert.Equal(0, a.Orders!.NotInvoiced);

        // Salesperson: only their own records (the orders and invoice are the owner's), no payables or expenses.
        var p = await DashboardAsync(sales);
        Assert.Null(p.Payables);
        Assert.Null(p.Expenses);
        Assert.Null(p.LowStock);
        Assert.Equal(0, p.Orders!.NotInvoiced);
        Assert.Equal(1, p.FollowUps!.Today);
        Assert.Equal(1, p.Leads!.Open);
        Assert.Equal(0, p.Orders.ByStatus.Sum(x => x.Count));
        Assert.Equal(0m, p.Sales!.ThisMonth);
        Assert.Equal(0m, p.Outstanding!.Total);
        Assert.Equal(0m, p.Collections);

        // A supplier bill due in 3 days shows on Payables and on the dashboard alike.
        var supplier = await SendAsync<SupplierDto>(owner, HttpMethod.Post, "/api/suppliers",
            new SaveSupplierRequest("Sri Murugan Timbers", null, null, null, null, null, null, null, null, "33", 30, null, true, null));
        await SendAsync<SupplierBillDto>(accounts, HttpMethod.Post, "/api/supplier-bills", new SaveSupplierBillRequest(supplier.Id, "SMT/101", Today, Today.AddDays(3), null, null,
            [new SaveSupplierBillLineRequest("Teak planks", "4407", 10m, 1000m, 18m)], null));
        a = await DashboardAsync(accounts);
        Assert.Equal(11800m, a.Payables!.DueThisWeek);
        Assert.Equal(1, a.Payables.BillsDueThisWeek);
        Assert.Equal((await accounts.GetFromJsonAsync<PayablesPageDto>(Uri("/api/payables")))!.Totals.Total, a.Payables.Total);
        Assert.Equal(0m, a.Payables.Overdue);

        // Live walk-through (1 Dec 2026): a credit note takes its sales back (1 counter set = ₹10,000 before GST).
        var creditable = (await accounts.GetFromJsonAsync<List<CreditableLineDto>>(Uri($"/api/credit-notes/creditable/{invoice.Id}")))!;
        await SendAsync<CreditNoteDto>(accounts, HttpMethod.Post, "/api/credit-notes",
            new CreateCreditNoteRequest(invoice.Id, Today, "One set returned", [new CreditNoteLineRequest(creditable.Single(l => l.Description == "Counter set").InvoiceLineId, 1m)]));
        a = await DashboardAsync(accounts);
        Assert.Equal(31000m, a.Sales!.ThisMonth);
        Assert.Equal(31000m, a.Sales.ByMonth[^1].Value);

        // An advance on an order cancelled with Refund, then marked refunded: no longer counted as collected.
        var advance = await SendAsync<ReceiptDto>(accounts, HttpMethod.Post, "/api/receipts", new CreateReceiptRequest(order2.Id, Today, cash, null, null, 5000m));
        Assert.False(advance.CanMarkRefunded);
        Assert.Equal(13380m, (await DashboardAsync(accounts)).Collections);
        var current = await owner.GetFromJsonAsync<SalesOrderDto>(Uri($"/api/orders/{order2.Id}"));
        await SendAsync<SalesOrderDto>(owner, HttpMethod.Post, $"/api/orders/{order2.Id}/cancel", new SalesOrderActionRequest("Customer backed out", current!.Version, "Refund"));
        advance = (await accounts.GetFromJsonAsync<ReceiptDto>(Uri($"/api/receipts/{advance.Id}")))!;
        Assert.True(advance.CanMarkRefunded);
        Assert.Equal("Received", advance.Status);
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.PostAsJsonAsync(Uri($"/api/receipts/{advance.Id}/refunded"), new MarkRefundedRequest(Today, cash, null, advance.Version))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await accounts.PostAsJsonAsync(Uri($"/api/receipts/{advance.Id}/refunded"), new MarkRefundedRequest(Today.AddDays(1), cash, null, advance.Version))).StatusCode);
        var refunded = await SendAsync<ReceiptDto>(accounts, HttpMethod.Post, $"/api/receipts/{advance.Id}/refunded", new MarkRefundedRequest(Today, cash, "Cash handed back", advance.Version));
        Assert.Equal("Refunded", refunded.Status);
        Assert.Equal(Today, refunded.RefundedOn);
        Assert.Equal("Cash", refunded.RefundMode);
        Assert.False(refunded.CanMarkRefunded);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await accounts.PostAsJsonAsync(Uri($"/api/receipts/{advance.Id}/refunded"), new MarkRefundedRequest(Today, cash, null, refunded.Version))).StatusCode);
        Assert.Equal(8380m, (await DashboardAsync(accounts)).Collections);

        // Task F.46: the reports agree with the dashboard: money handed back is not collected.
        var collected = (await owner.GetFromJsonAsync<ReportResultDto>(Uri("/api/reports/collections")))!.Rows;
        Assert.DoesNotContain(collected, r => $"{r[0]}" == advance.Number);
        Assert.Equal(8380m, collected.Sum(r => decimal.Parse($"{r[^1]}", System.Globalization.CultureInfo.InvariantCulture)));
        var people = (await owner.GetFromJsonAsync<ReportResultDto>(Uri("/api/reports/salesperson-performance")))!.Rows;
        Assert.Equal(8380m, people.Sum(r => decimal.Parse($"{r[^1]}", System.Globalization.CultureInfo.InvariantCulture)));
    }

    // ---- helpers ----

    private sealed record Setup(TestCompany Company, long Nos, long Gst, long Hsn, long Source);

    private static async Task<DashboardDto> DashboardAsync(HttpClient client)
    {
        using var response = await client.GetAsync(Uri("/api/dashboard"));
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<DashboardDto>())!;
    }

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
