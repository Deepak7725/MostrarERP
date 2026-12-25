using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Auth;
using Mostrar.Application.Crm;
using Mostrar.Application.Paging;
using Mostrar.Application.Records;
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
/// Task 2.2 "Done when": converting copies the lines; the order shows advance required vs received; a cancelled order keeps
/// its reason. Plus the quotation turning Converted, one order per quotation, hold and resume, the header edit, list
/// filters and the Own data scope. Both databases.
/// </summary>
[Collection(DatabasesGroup.Name)]
public class SalesOrdersTests(DatabasesFixture databases)
{
    private static readonly DateOnly Today = IndiaTime.DateOf(DateTime.UtcNow);

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Converting_an_approved_quotation_copies_the_lines_and_works_out_the_advance(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        var rules = (await owner.GetFromJsonAsync<WorkflowRulesDto>(Uri("/api/settings/workflow/rules")))!;
        await PutAsync<WorkflowRulesDto>(owner, "/api/settings/workflow/rules", new SaveWorkflowRulesRequest(rules.QuoteValidityDays, 50m, false, true, rules.MaxAttachmentMb, rules.Version));

        var customer = await CustomerAsync(owner, "Ruby Jewels");
        var quotation = await QuotationAsync(owner, s, customer.Id, approve: false);

        quotation = await ApproveAsync(owner, quotation);
        var past = await owner.PostAsJsonAsync(Uri($"/api/orders/from-quotation/{quotation.Id}"), new ConvertToOrderRequest(Today.AddDays(-1), false, null, quotation.Version));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, past.StatusCode);

        var order = await SendAsync<SalesOrderDto>(owner, HttpMethod.Post, $"/api/orders/from-quotation/{quotation.Id}", new ConvertToOrderRequest(Today.AddDays(30), true, "Fit by Diwali", quotation.Version));
        Assert.Equal("SO/0001", order.Number);
        Assert.Equal("Confirmed", order.Status);
        Assert.Equal(Today.AddDays(30), order.PromisedDate);
        Assert.True(order.InstallationRequired);
        Assert.Equal(customer.Id, order.CustomerId);
        Assert.Equal(quotation.Number, order.QuotationNumber);
        Assert.Single(order.Lines);
        Assert.Equal("Counter set", order.Lines[0].Description);
        // Task E.11: a typed line's own size, finish and colour go with it (the job card copies them from here).
        Assert.Equal((2000, 500, 100), (order.Lines[0].LengthMm, order.Lines[0].WidthMm, order.Lines[0].HeightMm));
        Assert.Equal(("Velvet E11", "Navy E11"), (order.Lines[0].Finish, order.Lines[0].Colour));
        Assert.Single(order.Charges);
        // 10,000 + 1,000 charge = 11,000 taxable; GST 18% = 1,980 (IGST: customer in Kerala, seller in Tamil Nadu).
        Assert.Equal(12980m, order.Totals.GrandTotal);
        Assert.Equal(6490m, order.AdvanceRequired);
        Assert.Equal(0m, order.AdvanceReceived);
        Assert.True(order.CanEdit);

        var converted = await GetQuotationAsync(owner, quotation.Id);
        Assert.Equal("Converted", converted.Status);

        // One order per quotation: a second try gives the same one back, unchanged (task G.3).
        var again = await SendAsync<SalesOrderDto>(owner, HttpMethod.Post, $"/api/orders/from-quotation/{quotation.Id}", new ConvertToOrderRequest(Today.AddDays(40), false, null, quotation.Version));
        Assert.Equal((order.Id, order.PromisedDate, order.Version), (again.Id, again.PromisedDate, again.Version));

        // The order's Activity timeline starts with where it came from.
        var timeline = (await owner.GetFromJsonAsync<ActivityPageDto>(Uri($"/api/records/sales-order/{order.Id}/activity")))!;
        Assert.Contains(timeline.Items, a => a.Text.Contains(quotation.Number, StringComparison.Ordinal));
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task An_order_can_be_edited_held_resumed_and_cancelled_with_a_reason_and_scope_is_applied(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        using var sales = await SignInAsync(api, s.Company.Salesperson);

        var ownersCustomer = await CustomerAsync(owner, "Owner Jewels");
        var theirs = await OrderAsync(owner, s, ownersCustomer.Id, Today.AddDays(3));
        var salesCustomer = await CustomerAsync(sales, "Sales Jewels");
        var mine = await OrderAsync(sales, s, salesCustomer.Id, Today.AddDays(40));
        Assert.Equal("SO/0002", mine.Number);

        // The Salesperson sees only their own order (Own data scope); the Owner sees both.
        Assert.Equal(HttpStatusCode.NotFound, (await sales.GetAsync(Uri($"/api/orders/{theirs.Id}"))).StatusCode);
        var salesList = (await sales.GetFromJsonAsync<PagedResult<SalesOrderListItemDto>>(Uri("/api/orders")))!;
        Assert.Equal([mine.Number], salesList.Items.Select(i => i.Number));
        Assert.Equal(2, (await owner.GetFromJsonAsync<PagedResult<SalesOrderListItemDto>>(Uri("/api/orders")))!.Total);

        // Task J.5: the customer page asks by customer: only that customer's orders, and only in the person's scope.
        async Task<IEnumerable<string>> OrdersOf(HttpClient client, long customer) =>
            (await client.GetFromJsonAsync<PagedResult<SalesOrderListItemDto>>(Uri($"/api/orders?status=all&customerId={customer}")))!.Items.Select(i => i.Number);
        Assert.Equal([theirs.Number], await OrdersOf(owner, ownersCustomer.Id));
        Assert.Equal([mine.Number], await OrdersOf(owner, salesCustomer.Id));
        Assert.Empty(await OrdersOf(sales, ownersCustomer.Id));

        // "Due this week" finds the order promised in 3 days only.
        var week = (await owner.GetFromJsonAsync<PagedResult<SalesOrderListItemDto>>(Uri("/api/orders?due=week")))!;
        Assert.Equal([theirs.Number], week.Items.Select(i => i.Number));
        Assert.Empty((await owner.GetFromJsonAsync<PagedResult<SalesOrderListItemDto>>(Uri("/api/orders?due=late")))!.Items);

        // Edit the header; a stale version is a conflict.
        var edited = await SendAsync<SalesOrderDto>(sales, HttpMethod.Put, $"/api/orders/{mine.Id}", new SaveSalesOrderRequest(Today.AddDays(45), false, null, "Moved", mine.Version));
        Assert.Equal(Today.AddDays(45), edited.PromisedDate);
        Assert.Equal("Moved", edited.Notes);
        Assert.Equal(HttpStatusCode.Conflict, (await sales.PutAsJsonAsync(Uri($"/api/orders/{mine.Id}"), new SaveSalesOrderRequest(Today.AddDays(46), false, null, null, mine.Version))).StatusCode);

        // Hold → Resume → Cancel needs a reason; a cancelled order is locked.
        var held = await SendAsync<SalesOrderDto>(sales, HttpMethod.Post, $"/api/orders/{mine.Id}/hold", new SalesOrderActionRequest(null, edited.Version));
        Assert.Equal("OnHold", held.Status);
        Assert.True(held.CanResume);
        Assert.False(held.CanHold);
        var resumed = await SendAsync<SalesOrderDto>(sales, HttpMethod.Post, $"/api/orders/{mine.Id}/resume", new SalesOrderActionRequest(null, held.Version));
        Assert.Equal("Confirmed", resumed.Status);

        using var noReason = await sales.PostAsJsonAsync(Uri($"/api/orders/{mine.Id}/cancel"), new SalesOrderActionRequest(" ", resumed.Version));
        Assert.Equal(HttpStatusCode.BadRequest, noReason.StatusCode);
        var cancelled = await SendAsync<SalesOrderDto>(sales, HttpMethod.Post, $"/api/orders/{mine.Id}/cancel", new SalesOrderActionRequest("Customer changed plan", resumed.Version));
        Assert.Equal("Cancelled", cancelled.Status);
        Assert.Equal("Customer changed plan", cancelled.CancelReason);
        Assert.False(cancelled.CanEdit);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await sales.PostAsJsonAsync(Uri($"/api/orders/{mine.Id}/hold"), new SalesOrderActionRequest(null, cancelled.Version))).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await sales.PutAsJsonAsync(Uri($"/api/orders/{mine.Id}"), new SaveSalesOrderRequest(Today.AddDays(50), false, null, null, cancelled.Version))).StatusCode);
    }

    // ---- helpers ----

    /// <summary>Task G.3 "Done when": a salesperson closes a sale in one save; above the limit or without the right it is refused and nothing changes; two at once make one order.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Customer_said_yes_records_sent_approved_and_the_order_in_one_save(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        using var sales = await SignInAsync(api, s.Company.Salesperson);
        var customer = await CustomerAsync(sales, "Yes Jewellers");
        Task<HttpResponseMessage> Yes(HttpClient client, QuotationDto q, int days = 30) =>
            client.PostAsJsonAsync(Uri($"/api/orders/from-quotation/{q.Id}"), new ConvertToOrderRequest(Today.AddDays(days), true, null, q.Version));
        async Task<SalesOrderDto> Made(HttpResponseMessage answer)
        {
            Assert.True(answer.StatusCode == HttpStatusCode.OK, await answer.Content.ReadAsStringAsync());
            return (await answer.Content.ReadFromJsonAsync<SalesOrderDto>())!;
        }

        async Task<int> Orders() => (await owner.GetFromJsonAsync<PagedResult<SalesOrderListItemDto>>(Uri("/api/orders")))!.Total;

        // From a Draft, two taps at once: one order, and every step is on the quotation's Activity.
        var draft = await QuotationAsync(sales, s, customer.Id, approve: false);
        var both = await Task.WhenAll(Yes(sales, draft), Yes(owner, draft));
        var order = await Made(both[0]);
        Assert.Equal((order.Id, "Confirmed", true), ((await Made(both[1])).Id, order.Status, order.InstallationRequired));
        Assert.Equal(1, await Orders());
        var after = await GetQuotationAsync(sales, draft.Id);
        Assert.Equal(("Converted", order.Id), (after.Status, after.OrderId));
        var steps = (await owner.GetFromJsonAsync<ActivityPageDto>(Uri($"/api/records/quotation/{draft.Id}/activity")))!.Items.Select(a => a.Text).ToList();
        foreach (var step in (string[])["Draft → Sent", "Sent → Approved (customer approved)", $"Approved → Converted to order (order {order.Number} made)"])
        {
            Assert.Contains(step, steps);
        }

        // From Sent, and from sent-then-expired: the old price is kept.
        var sent = await QuotationAsync(sales, s, customer.Id, approve: false);
        sent = await SendAsync<QuotationDto>(sales, HttpMethod.Post, $"/api/quotations/{sent.Id}/send", new QuotationActionRequest(null, sent.Version));
        Assert.Equal(sent.Totals.GrandTotal, (await Made(await Yes(sales, sent))).Totals.GrandTotal);
        var expired = await QuotationAsync(sales, s, customer.Id, approve: false);
        expired = await SendAsync<QuotationDto>(sales, HttpMethod.Post, $"/api/quotations/{expired.Id}/send", new QuotationActionRequest(null, expired.Version));
        var never = await QuotationAsync(sales, s, customer.Id, approve: false);
        await using (var db = await databases.CreateContextAsync(provider, new TestUser(s.Company.Owner.Id, s.Company.CompanyId)))
        {
            await db.Quotations.Where(q => q.Id == expired.Id || q.Id == never.Id).ExecuteUpdateAsync(u => u.SetProperty(q => q.Status, QuotationStatus.Expired));
        }

        await Made(await Yes(sales, expired));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await Yes(sales, never)).StatusCode);
        Assert.Equal(3, await Orders());

        // Above the salesperson's 5%: refused with the reason, and the Draft is as it was. The Owner may.
        var high = await QuotationAsync(sales, s, customer.Id, approve: false, discount: 10m);
        using (var refused = await Yes(sales, high))
        {
            Assert.Equal(HttpStatusCode.UnprocessableEntity, refused.StatusCode);
            Assert.Contains("above your limit", await refused.Content.ReadAsStringAsync(), StringComparison.Ordinal);
        }

        // A date in the past stops the whole save too, also the sent and approved steps.
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await Yes(owner, high, days: -1)).StatusCode);
        Assert.Equal(("Draft", high.Version), ((await GetQuotationAsync(sales, high.Id)).Status, (await GetQuotationAsync(sales, high.Id)).Version));
        await Made(await Yes(owner, high));

        // Orders Create is not enough: recording the yes needs Quotations Edit. An Approved quotation can still become an order.
        var approved = await QuotationAsync(sales, s, customer.Id, approve: true);
        var waiting = await QuotationAsync(owner, s, customer.Id, approve: false);
        await using (var db = await databases.CreateContextAsync(provider, new TestUser(s.Company.Owner.Id, s.Company.CompanyId)))
        {
            var role = await db.Roles.SingleAsync(r => r.Name == Role.Salesperson);
            (await db.RolePermissions.SingleAsync(p => p.RoleId == role.Id && p.ScreenKey == Application.Permissions.Quotations)).Change(PermissionActions.View, DataScope.All);
            await db.SaveChangesAsync();
        }

        Assert.Equal(HttpStatusCode.Forbidden, (await Yes(sales, waiting)).StatusCode);
        Assert.Equal("Draft", (await GetQuotationAsync(owner, waiting.Id)).Status);
        await Made(await Yes(sales, approved));

        // Its order was cancelled: nothing is handed back, and the way on is said.
        await SendAsync<SalesOrderDto>(owner, HttpMethod.Post, $"/api/orders/{order.Id}/cancel", new SalesOrderActionRequest("Changed plan", order.Version));
        using var gone = await Yes(owner, draft);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, gone.StatusCode);
        Assert.Contains("Use Revise", await gone.Content.ReadAsStringAsync(), StringComparison.Ordinal);
    }

    /// <summary>Task G.3: a quotation on a lead needs the customer first; then the same box makes the order.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Customer_said_yes_on_a_lead_needs_the_customer_first(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var sales = await SignInAsync(api, s.Company.Salesperson);
        var source = (await sales.GetFromJsonAsync<LeadOptionsDto>(Uri("/api/leads/options")))!.Sources[0].Id;
        var lead = await SendAsync<LeadDto>(sales, HttpMethod.Post, "/api/leads", new SaveLeadRequest(source, "Lead Jewels", "Mr Raju", "9847012377", null, "Coimbatore", "33", null, null, Today.AddDays(1), null));
        var q = await QuotationAsync(sales, s, null, approve: false, leadId: lead.Id);
        using (var early = await sales.PostAsJsonAsync(Uri($"/api/orders/from-quotation/{q.Id}"), new ConvertToOrderRequest(Today.AddDays(30), false, null, q.Version)))
        {
            Assert.Equal(HttpStatusCode.UnprocessableEntity, early.StatusCode);
            Assert.Contains("customer first", await early.Content.ReadAsStringAsync(), StringComparison.Ordinal);
        }

        Assert.Equal("Draft", (await GetQuotationAsync(sales, q.Id)).Status);
        var customer = await CustomerAsync(sales, "Lead Jewels");
        lead = (await sales.GetFromJsonAsync<LeadDto>(Uri($"/api/leads/{lead.Id}")))!;
        await SendAsync<ConvertLeadResultDto>(sales, HttpMethod.Post, $"/api/leads/{lead.Id}/convert", new ConvertLeadRequest(customer.Id, null, lead.Version));
        q = await GetQuotationAsync(sales, q.Id);
        var order = await SendAsync<SalesOrderDto>(sales, HttpMethod.Post, $"/api/orders/from-quotation/{q.Id}", new ConvertToOrderRequest(Today.AddDays(30), false, null, q.Version));
        Assert.Equal((customer.Id, q.Number), (order.CustomerId, order.QuotationNumber));
    }

    private sealed record Setup(TestCompany Company, long Nos, long Gst, long Velvet, long Navy);

    private static async Task<QuotationDto> QuotationAsync(HttpClient client, Setup s, long? customerId, bool approve, decimal discount = 0m, long? leadId = null)
    {
        var request = new SaveQuotationRequest(customerId, leadId, null, Today.AddDays(15), "32", null, "Terms", null,
            [new SaveQuotationLineRequest(null, "Counter set", s.Velvet, s.Navy, 1, s.Nos, 10000m, discount, s.Gst, null, LengthMm: 2000, WidthMm: 500, HeightMm: 100)],
            [new SaveQuotationChargeRequest("Transport", 1000m, s.Gst)], null);
        var created = await SendAsync<QuotationDto>(client, HttpMethod.Post, "/api/quotations", request);
        return approve ? await ApproveAsync(client, created) : created;
    }

    private static async Task<QuotationDto> ApproveAsync(HttpClient client, QuotationDto q)
    {
        if (q.Status == "Draft")
        {
            q = await SendAsync<QuotationDto>(client, HttpMethod.Post, $"/api/quotations/{q.Id}/send", new QuotationActionRequest(null, q.Version));
        }

        return await SendAsync<QuotationDto>(client, HttpMethod.Post, $"/api/quotations/{q.Id}/customer-approved", new QuotationActionRequest(null, q.Version));
    }

    private static async Task<SalesOrderDto> OrderAsync(HttpClient client, Setup s, long customerId, DateOnly promised)
    {
        var q = await QuotationAsync(client, s, customerId, approve: true);
        return await SendAsync<SalesOrderDto>(client, HttpMethod.Post, $"/api/orders/from-quotation/{q.Id}", new ConvertToOrderRequest(promised, false, null, q.Version));
    }

    private static Task<QuotationDto> GetQuotationAsync(HttpClient client, long id) => client.GetFromJsonAsync<QuotationDto>(Uri($"/api/quotations/{id}"))!;

    private static Task<CustomerDto> CustomerAsync(HttpClient client, string name) =>
        SendAsync<CustomerDto>(client, HttpMethod.Post, "/api/customers", new NewCustomerRequest(
            new SaveCustomerRequest(name, null, null, "MG Road", null, "Thrissur", null, "32", null, 30, null, true, null),
            new SaveContactRequest("Mr Suresh Menon", "Proprietor", "9847012399", null, true, null),
            new SaveShowroomRequest("Main showroom", "MG Road", null, "Thrissur", null, "32", null, null, null)));

    private static Task<T> PutAsync<T>(HttpClient client, string path, object body) => SendAsync<T>(client, HttpMethod.Put, path, body);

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
        var velvet = new MasterItem(company.CompanyId, MasterList.Finish, "Velvet E11", null, 90);
        var navy = new MasterItem(company.CompanyId, MasterList.Colour, "Navy E11", null, 90);
        db.MasterItems.AddRange(velvet, navy);
        await db.SaveChangesAsync();
        var nos = await db.MasterItems.IgnoreQueryFilters().Where(m => m.CompanyId == company.CompanyId && m.List == MasterList.Unit && m.Name == "Nos").Select(m => m.Id).SingleAsync();
        return new Setup(company, nos, rate.Id, velvet.Id, navy.Id);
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
