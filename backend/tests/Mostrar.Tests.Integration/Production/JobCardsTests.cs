using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Mostrar.Application.Auth;
using Mostrar.Application.Crm;
using Mostrar.Application.Notifications;
using Mostrar.Application.Paging;
using Mostrar.Application.Production;
using Mostrar.Application.Sales;
using Mostrar.Domain.Common;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Masters;
using Mostrar.Domain.Production;
using Mostrar.Infrastructure.Jobs;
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

    /// <summary>
    /// Task 2.4 "Done when": the Owner moves a job through every stage on the board; a late job shows the badge; production cannot
    /// start without the advance (no override). Plus QC rework, the Owner's move back, the order status following its jobs, and hold.
    /// </summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task A_job_moves_through_the_board_and_the_order_follows(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider, withQc: true, advancePercent: 50m);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        using var sales = await SignInAsync(api, s.Company.Salesperson);

        var customer = await CustomerAsync(owner, "Ruby Jewellers");
        var order = await OrderAsync(owner, s, customer.Id);
        Assert.Equal(5900m, order.AdvanceRequired); // 50% of ₹11,800

        // A target date only 1 day after today while 3.5 planned days remain: late before it even starts.
        var card = await SendAsync<JobCardDto>(owner, HttpMethod.Post, "/api/job-cards",
            new CreateJobCardRequest(order.Id, "Counter 1", Today.AddDays(1), null, [new("Main base", "86.4 × 40.4 × 1", 1, null, null, null)]));
        Assert.Equal(["Cutting", "QC", "Packing"], card.Stages.Select(x => x.Name));
        Assert.True(card.Stages[1].IsQc);
        Assert.True(card.Late);

        var board = (await owner.GetFromJsonAsync<ProductionBoardDto>(Uri("/api/production/board")))!;
        Assert.Equal(["open", "s:Cutting", "s:QC", "s:Packing", "packed"], board.Columns.Select(c => c.Key));
        var onBoard = Assert.Single(board.Cards);
        Assert.Equal(("open", -1, true), (onBoard.Column, onBoard.CurrentStage, onBoard.Late));
        Assert.True(board.CanMove && board.CanMoveBack);

        // No advance yet: production cannot start (and nobody can override it). The Salesperson only views the board.
        using (var refused = await owner.PostAsJsonAsync(Uri($"/api/job-cards/{card.Id}/start"), new JobCardMoveRequest(card.Version, null, null)))
        {
            Assert.Equal(HttpStatusCode.UnprocessableEntity, refused.StatusCode);
            Assert.Contains("advance", await refused.Content.ReadAsStringAsync(), StringComparison.OrdinalIgnoreCase);
        }

        Assert.Equal(HttpStatusCode.Forbidden, (await sales.PostAsJsonAsync(Uri($"/api/job-cards/{card.Id}/start"), new JobCardMoveRequest(card.Version, null, null))).StatusCode);
        await SendAsync<ReceiptDto>(owner, HttpMethod.Post, "/api/receipts", new CreateReceiptRequest(order.Id, Today, s.Cash, null, null, 5900m));

        // Start → Cutting; the order goes In production on its own.
        card = await SendAsync<JobCardDto>(owner, HttpMethod.Post, $"/api/job-cards/{card.Id}/start", new JobCardMoveRequest(card.Version, null, null));
        Assert.Equal(("InProduction", "InProgress"), (card.Status, card.Stages[0].Status));
        Assert.False(card.Stages[0].StartedAtUtc is null);
        Assert.Equal("InProduction", (await OrderGetAsync(owner, order.Id)).Status);
        Assert.False(card.CanEdit); // started: no longer edited

        // Done → QC; at QC "Done" is refused (Pass / Rework instead); Rework needs an earlier stage and a note.
        card = await SendAsync<JobCardDto>(owner, HttpMethod.Post, $"/api/job-cards/{card.Id}/finish-stage", new JobCardMoveRequest(card.Version, null, null));
        Assert.Equal(("QC", "Done", "InProgress"), (card.Status, card.Stages[0].Status, card.Stages[1].Status));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.PostAsJsonAsync(Uri($"/api/job-cards/{card.Id}/finish-stage"), new JobCardMoveRequest(card.Version, null, null))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsJsonAsync(Uri($"/api/job-cards/{card.Id}/rework"), new JobCardMoveRequest(card.Version, null, 0))).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.PostAsJsonAsync(Uri($"/api/job-cards/{card.Id}/rework"), new JobCardMoveRequest(card.Version, "Velvet lifting", 1))).StatusCode);

        card = await SendAsync<JobCardDto>(owner, HttpMethod.Post, $"/api/job-cards/{card.Id}/rework", new JobCardMoveRequest(card.Version, "Velvet lifting at the corner", 0));
        Assert.Equal(("Rework", "InProgress", "Waiting"), (card.Status, card.Stages[0].Status, card.Stages[1].Status));
        Assert.Equal("Rework: Velvet lifting at the corner", card.Stages[1].Note);

        // Back at QC the Rework badge goes; Pass → Packing → Packed; the order is Ready.
        card = await SendAsync<JobCardDto>(owner, HttpMethod.Post, $"/api/job-cards/{card.Id}/finish-stage", new JobCardMoveRequest(card.Version, null, null));
        Assert.Equal("QC", card.Status);
        card = await SendAsync<JobCardDto>(owner, HttpMethod.Post, $"/api/job-cards/{card.Id}/qc-pass", new JobCardMoveRequest(card.Version, "All good", null));
        Assert.Equal(("InProduction", "InProgress"), (card.Status, card.Stages[2].Status));
        card = await SendAsync<JobCardDto>(owner, HttpMethod.Post, $"/api/job-cards/{card.Id}/finish-stage", new JobCardMoveRequest(card.Version, null, null));
        Assert.Equal("Packed", card.Status);
        Assert.False(card.Late);
        Assert.Equal("Ready", (await OrderGetAsync(owner, order.Id)).Status);
        Assert.Equal("packed", Assert.Single((await owner.GetFromJsonAsync<ProductionBoardDto>(Uri("/api/production/board")))!.Cards).Column);

        // The Owner moves it back to Packing with a note; the order is In production again.
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsJsonAsync(Uri($"/api/job-cards/{card.Id}/move-back"), new JobCardMoveRequest(card.Version, " ", 2))).StatusCode);
        card = await SendAsync<JobCardDto>(owner, HttpMethod.Post, $"/api/job-cards/{card.Id}/move-back", new JobCardMoveRequest(card.Version, "Carton torn", 2));
        Assert.Equal(("InProduction", "Moved back: Carton torn"), (card.Status, card.Stages[2].Note));
        var inProduction = await OrderGetAsync(owner, order.Id);
        Assert.Equal("InProduction", inProduction.Status);

        // On hold, jobs cannot move; Resume returns the order to In production (the status it was held from).
        var held = await SendAsync<SalesOrderDto>(owner, HttpMethod.Post, $"/api/orders/{order.Id}/hold", new SalesOrderActionRequest(null, inProduction.Version));
        Assert.True((await owner.GetFromJsonAsync<ProductionBoardDto>(Uri("/api/production/board")))!.Cards[0].OnHold);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.PostAsJsonAsync(Uri($"/api/job-cards/{card.Id}/finish-stage"), new JobCardMoveRequest(card.Version, null, null))).StatusCode);
        Assert.Equal("InProduction", (await SendAsync<SalesOrderDto>(owner, HttpMethod.Post, $"/api/orders/{order.Id}/resume", new SalesOrderActionRequest(null, held.Version))).Status);
        card = await SendAsync<JobCardDto>(owner, HttpMethod.Post, $"/api/job-cards/{card.Id}/finish-stage", new JobCardMoveRequest(card.Version, null, null));
        Assert.Equal("Packed", card.Status);
        Assert.Equal("Ready", (await OrderGetAsync(owner, order.Id)).Status);
    }

    /// <summary>Task 2.5 "Done when": Job late and Delivery date at risk reach the Owner, and clear by themselves once the work is packed.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Late_jobs_and_orders_at_risk_reach_the_bell_and_clear_when_packed(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        var order = await OrderAsync(owner, s, (await CustomerAsync(owner, "Ruby Jewellers")).Id);
        var card = await SendAsync<JobCardDto>(owner, HttpMethod.Post, "/api/job-cards",
            new CreateJobCardRequest(order.Id, "Counter 1", Today.AddDays(10), null, [new("Main base", "86.4 × 40.4 × 1", 1, null, null, null)]));

        // Plenty of time (target in 10 days, promised in 30): nothing in the bell.
        await RefreshAsync(api, s);
        Assert.Empty((await BellAsync(owner)).Items);

        // Target 1 day away with 3 planned days to go: Late. Promised date 2 days away: at risk (rule is 3 days before).
        await using (var db = await databases.CreateContextAsync(provider))
        {
            await db.JobCards.IgnoreQueryFilters().Where(j => j.CompanyId == s.Company.CompanyId).ExecuteUpdateAsync(u => u.SetProperty(j => j.TargetDate, Today.AddDays(1)));
            await db.SalesOrders.IgnoreQueryFilters().Where(o => o.CompanyId == s.Company.CompanyId).ExecuteUpdateAsync(u => u.SetProperty(o => o.PromisedDate, Today.AddDays(2)));
        }

        await RefreshAsync(api, s);
        var items = (await BellAsync(owner)).Items;
        Assert.Contains(items, a => a.Kind == "JobLate" && a.Text == $"{card.Number} Counter 1: running late" && a.Path == $"/job-cards/{card.Id}");
        Assert.Contains(items, a => a.Kind == "DeliveryAtRisk" && a.Text == $"{order.Number}: promised in 2 days, work still to do" && a.Path == $"/orders/{order.Id}");

        // Packed: the job is no longer late and no work remains, so both alerts clear.
        await using (var db = await databases.CreateContextAsync(provider))
        {
            await db.JobCards.IgnoreQueryFilters().Where(j => j.CompanyId == s.Company.CompanyId).ExecuteUpdateAsync(u => u.SetProperty(j => j.Status, JobCardStatus.Packed));
        }

        await RefreshAsync(api, s);
        Assert.Empty((await BellAsync(owner)).Items);
    }

    private static async Task RefreshAsync(WebApplicationFactory<Program> api, Setup s)
    {
        await using var scope = api.Services.CreateAsyncScope();
        scope.ServiceProvider.GetRequiredService<JobCompany>().CompanyId = s.Company.CompanyId;
        await scope.ServiceProvider.GetRequiredService<IAlertService>().RefreshAsync(CancellationToken.None);
    }

    private static Task<MyAlertsDto> BellAsync(HttpClient client) => client.GetFromJsonAsync<MyAlertsDto>(Uri("/api/alerts"))!;

    // ---- helpers ----

    private static async Task<SalesOrderDto> OrderGetAsync(HttpClient client, long id) => (await client.GetFromJsonAsync<SalesOrderDto>(Uri($"/api/orders/{id}")))!;

    private sealed record Setup(TestCompany Company, long Nos, long Gst, long Cash);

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

    private async Task<Setup> SetUpAsync(DatabaseProvider provider, bool withQc = false, decimal advancePercent = 0m)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var db = await databases.CreateContextAsync(provider);
        MasterSeeder.AddStartingItems(db, company.CompanyId);
        var rate = new TaxRate(company.CompanyId, 18m, 1, true);
        db.TaxRates.Add(rate);
        db.ProductionStages.Add(new ProductionStage(company.CompanyId, "Cutting", 1, 2m));
        if (withQc)
        {
            var qc = new ProductionStage(company.CompanyId, "QC", 2, 0.5m);
            qc.SetQc(true);
            db.ProductionStages.Add(qc);
        }

        db.ProductionStages.Add(new ProductionStage(company.CompanyId, "Packing", 3, 1m));
        if (advancePercent > 0)
        {
            var workflow = new Domain.Workflow.WorkflowSettings(company.CompanyId);
            workflow.Update(30, advancePercent, false, true, 10);
            db.WorkflowSettings.Add(workflow);
        }

        await db.SaveChangesAsync();
        var items = db.MasterItems.IgnoreQueryFilters().Where(m => m.CompanyId == company.CompanyId);
        var nos = await items.Where(m => m.List == MasterList.Unit && m.Name == "Nos").Select(m => m.Id).SingleAsync();
        var cash = await items.Where(m => m.List == MasterList.PaymentMode && m.Name == "Cash").Select(m => m.Id).SingleAsync();
        return new Setup(company, nos, rate.Id, cash);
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
