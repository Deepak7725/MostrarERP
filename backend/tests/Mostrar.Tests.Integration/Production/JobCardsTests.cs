using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Auth;
using Mostrar.Application.Crm;
using Mostrar.Application.Paging;
using Mostrar.Application.Production;
using Mostrar.Application.Sales;
using Mostrar.Domain.Common;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Masters;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;
using Mostrar.Tests.Integration.Auth;
using Mostrar.Tests.Integration.Database;

namespace Mostrar.Tests.Integration.Production;

/// <summary>
/// Task 2.3 "Done when": a job card is made on an order with its components (for example Main base 86.4 × 40.4 × 1, qty 1) and
/// prints for the workshop. Plus the rules: the stages are copied from Settings, one order can have several cards, only a
/// Confirmed or In production order takes a card, only an Open card changes or goes, and the Own scope hides other people's cards.
/// Both databases.
/// </summary>
[Collection(DatabasesGroup.Name)]
public class JobCardsTests(DatabasesFixture databases)
{
    private static readonly DateOnly Today = IndiaTime.DateOf(DateTime.UtcNow);

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task A_job_card_is_made_on_an_order_edited_printed_and_deleted(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        using var sales = await SignInAsync(api, s.Company.Salesperson);

        var customer = await CustomerAsync(owner, "Lakshmi Jewellers");
        var order = await OrderAsync(owner, s, customer.Id);

        // The target date starts at the promised date minus the last stage (Packing, 1 day).
        var defaults = (await owner.GetFromJsonAsync<JobCardDefaultsDto>(Uri($"/api/job-cards/defaults?orderId={order.Id}")))!;
        Assert.Equal(order.PromisedDate.AddDays(-1), defaults.TargetDate);

        JobCardComponentRequest[] parts =
        [
            new("Main base", "86.4 × 40.4 × 1", 1, "MDF 18 mm", "Navy velvet", null),
            new("Ring block", "4 × 4 × 4", 9, "MDF", "Navy velvet", "Keep 2 spare"),
        ];

        // Salesperson (view only, Own scope) cannot make one; a card needs a title, a target date and components.
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.PostAsJsonAsync(Uri("/api/job-cards"), new CreateJobCardRequest(order.Id, "Counter 1", defaults.TargetDate, null, parts))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsJsonAsync(Uri("/api/job-cards"), new CreateJobCardRequest(order.Id, " ", defaults.TargetDate, null, parts))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsJsonAsync(Uri("/api/job-cards"), new CreateJobCardRequest(order.Id, "Counter 1", defaults.TargetDate, null, []))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsJsonAsync(Uri("/api/job-cards"), new CreateJobCardRequest(order.Id, "Counter 1", defaults.TargetDate, null, [new("Base", null, 0, null, null, null)]))).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.PostAsJsonAsync(Uri("/api/job-cards"), new CreateJobCardRequest(order.Id, "Counter 1", order.OrderDate.AddDays(-1), null, parts))).StatusCode);

        var first = await SendAsync<JobCardDto>(owner, HttpMethod.Post, "/api/job-cards", new CreateJobCardRequest(order.Id, "Counter 1, main showcase", defaults.TargetDate, "Match the ceiling trim", parts));
        Assert.Equal("JC/0001", first.Number);
        Assert.Equal("Open", first.Status);
        Assert.Equal(order.Number, first.OrderNumber);
        Assert.Equal(["Main base", "Ring block"], first.Components.Select(c => c.Name));
        Assert.Equal(("Cutting", 2m), (first.Stages[0].Name, first.Stages[0].PlannedDays)); // copied from Settings, in order
        Assert.Equal("Packing", first.Stages[^1].Name);
        Assert.True(first.CanEdit);

        // One order can have several cards; the list filters by order and the Own scope hides them from the Salesperson.
        var second = await SendAsync<JobCardDto>(owner, HttpMethod.Post, "/api/job-cards", new CreateJobCardRequest(order.Id, "Counter 2", defaults.TargetDate, null, parts[..1]));
        Assert.Equal("JC/0002", second.Number);
        Assert.Equal(2, (await owner.GetFromJsonAsync<PagedResult<JobCardListItemDto>>(Uri($"/api/job-cards?orderId={order.Id}")))!.Total);
        Assert.Equal(0, (await sales.GetFromJsonAsync<PagedResult<JobCardListItemDto>>(Uri("/api/job-cards")))!.Total);

        // Edit: the components list replaces the old one; a stale version is refused.
        var edited = await SendAsync<JobCardDto>(owner, HttpMethod.Put, $"/api/job-cards/{first.Id}",
            new SaveJobCardRequest("Counter 1", defaults.TargetDate, null, [new("Raiser", "84 × 25 × 1", 1, "MDF 12 mm", "Navy velvet", null)], first.Version));
        Assert.Equal("Counter 1", edited.Title);
        Assert.Equal(["Raiser"], edited.Components.Select(c => c.Name));
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PutAsJsonAsync(Uri($"/api/job-cards/{first.Id}"),
            new SaveJobCardRequest("Counter 1", defaults.TargetDate, null, parts, first.Version))).StatusCode);

        // The workshop copy prints.
        var pdf = await owner.GetByteArrayAsync(Uri($"/api/job-cards/{first.Id}/pdf"));
        Assert.Equal("%PDF", System.Text.Encoding.ASCII.GetString(pdf, 0, 4));

        // Delete an Open card; its number is not reused.
        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync(Uri($"/api/job-cards/{second.Id}?version={second.Version}"))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await owner.GetAsync(Uri($"/api/job-cards/{second.Id}"))).StatusCode);
        var remaining = (await owner.GetFromJsonAsync<PagedResult<JobCardListItemDto>>(Uri($"/api/job-cards?orderId={order.Id}")))!;
        Assert.True(remaining.Total == 1, string.Join(" | ", remaining.Items.Select(i => $"{i.Id} {i.Number} {i.Title}")) + $" deleted={second.Id}");
        var third = await SendAsync<JobCardDto>(owner, HttpMethod.Post, "/api/job-cards", new CreateJobCardRequest(order.Id, "Counter 3", defaults.TargetDate, null, parts[..1]));
        Assert.Equal("JC/0003", third.Number);

        // An order on hold takes no new card.
        var held = await SendAsync<SalesOrderDto>(owner, HttpMethod.Post, $"/api/orders/{order.Id}/hold", new SalesOrderActionRequest(null, order.Version));
        Assert.Equal("OnHold", held.Status);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.PostAsJsonAsync(Uri("/api/job-cards"), new CreateJobCardRequest(order.Id, "Counter 4", defaults.TargetDate, null, parts))).StatusCode);
    }

    // ---- helpers ----

    private sealed record Setup(TestCompany Company, long Nos, long Gst);

    private static async Task<SalesOrderDto> OrderAsync(HttpClient client, Setup s, long customerId)
    {
        var request = new SaveQuotationRequest(customerId, null, null, Today.AddDays(15), "32", null, "Terms", null,
            [new SaveQuotationLineRequest(null, "Counter set", null, null, 1, s.Nos, 10000m, 0m, s.Gst, null)],
            [], null);
        var q = await SendAsync<QuotationDto>(client, HttpMethod.Post, "/api/quotations", request);
        q = await SendAsync<QuotationDto>(client, HttpMethod.Post, $"/api/quotations/{q.Id}/send", new QuotationActionRequest(null, q.Version));
        q = await SendAsync<QuotationDto>(client, HttpMethod.Post, $"/api/quotations/{q.Id}/customer-approved", new QuotationActionRequest(null, q.Version));
        return await SendAsync<SalesOrderDto>(client, HttpMethod.Post, $"/api/orders/from-quotation/{q.Id}", new ConvertToOrderRequest(Today.AddDays(30), false, null, q.Version));
    }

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
        db.ProductionStages.AddRange(new ProductionStage(company.CompanyId, "Cutting", 1, 2m), new ProductionStage(company.CompanyId, "Packing", 2, 1m));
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
