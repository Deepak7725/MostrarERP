using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Mostrar.Application.Auth;
using Mostrar.Application.Crm;
using Mostrar.Application.Dashboard;
using Mostrar.Application.Design;
using Mostrar.Application.Inventory;
using Mostrar.Application.Notifications;
using Mostrar.Application.Paging;
using Mostrar.Application.Production;
using Mostrar.Application.Sales;
using Mostrar.Domain.Common;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Inventory;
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

        // The newest snapshot of the quotation's shop design is on it, also when it was kept as a JPEG.
        var design = await SendAsync<ShopDesignDto>(owner, HttpMethod.Post, "/api/site-designs", new SaveShopDesignRequest(customer.Id, null, null, "Ground floor", null, null,
            [.. Enumerable.Range(0, 4).Select(i => new SaveShopWallRequest(null, ((char)('A' + i)).ToString(), 6000, 3000, 90, []))], null));
        await using (var db = await databases.CreateContextAsync(provider))
        {
            await db.Quotations.IgnoreQueryFilters().Where(q => q.Id == order.QuotationId).ExecuteUpdateAsync(x => x.SetProperty(q => q.ShopDesignId, design.Id));
        }

        using (var form = new MultipartFormDataContent())
        {
            var jpeg = new ByteArrayContent(Convert.FromBase64String("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABsSFBcUERsXFhceHBsgKEIrKCUlKFE6PTBCYFVlZF9VXVtqeJmBanGQc1tdhbWGkJ6jq62rZ4C8ybqmx5moq6T/wAALCAAIAAgBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAABP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AI//Z"));
            form.Add(jpeg, "file", "Snapshot 1.jpg");
            using var uploaded = await owner.PostAsync(Uri($"/api/records/shop-design/{design.Id}/attachments"), form);
            Assert.Equal(HttpStatusCode.OK, uploaded.StatusCode);
        }

        static int Pictures(byte[] file) => System.Text.Encoding.Latin1.GetString(file).Split("/Subtype /Image").Length - 1;
        Assert.Equal(Pictures(pdf) + 1, Pictures(await owner.GetByteArrayAsync(Uri($"/api/job-cards/{first.Id}/pdf"))));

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
        Assert.Equal((true, "TimeShort"), (card.Late, card.LateReason));

        var board = (await owner.GetFromJsonAsync<ProductionBoardDto>(Uri("/api/production/board")))!;
        Assert.Equal(["open", "s:Cutting", "s:QC", "s:Packing", "packed"], board.Columns.Select(c => c.Key));
        var onBoard = Assert.Single(board.Cards);
        Assert.Equal(("open", -1, true, "TimeShort"), (onBoard.Column, onBoard.CurrentStage, onBoard.Late, onBoard.LateReason));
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
        Assert.Equal((false, null), (card.Late, card.LateReason));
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

        // Task J.4: the reason follows the job, and the dashboard counts the late cards the board shows, those on hold too.
        foreach (var (target, started, reason) in new[] { (Today.AddDays(20), DateTime.UtcNow.AddDays(-9), "StageOver"), (Today.AddDays(-1), DateTime.UtcNow.AddDays(-9), "TargetPassed") })
        {
            await using (var db = await databases.CreateContextAsync(provider))
            {
                await db.JobCards.IgnoreQueryFilters().Where(j => j.Id == card.Id).ExecuteUpdateAsync(u => u.SetProperty(j => j.TargetDate, target));
                await db.JobCardStages.IgnoreQueryFilters().Where(x => x.JobCardId == card.Id && x.Status == JobCardStageStatus.InProgress).ExecuteUpdateAsync(u => u.SetProperty(x => x.StartedAtUtc, started));
            }

            var lateCard = Assert.Single((await owner.GetFromJsonAsync<ProductionBoardDto>(Uri("/api/production/board")))!.Cards, c => c.Late);
            Assert.Equal((reason, true), (lateCard.LateReason, lateCard.OnHold));
            Assert.Equal(reason, (await CardGetAsync(owner, card.Id)).LateReason);
            Assert.Equal(1, (await owner.GetFromJsonAsync<DashboardDto>(Uri("/api/dashboard")))!.Production!.Late);
        }

        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.PostAsJsonAsync(Uri($"/api/job-cards/{card.Id}/finish-stage"), new JobCardMoveRequest(card.Version, null, null))).StatusCode);
        Assert.Equal("InProduction", (await SendAsync<SalesOrderDto>(owner, HttpMethod.Post, $"/api/orders/{order.Id}/resume", new SalesOrderActionRequest(null, held.Version))).Status);
        card = await SendAsync<JobCardDto>(owner, HttpMethod.Post, $"/api/job-cards/{card.Id}/finish-stage", new JobCardMoveRequest(card.Version, null, null));
        Assert.Equal("Packed", card.Status);
        Assert.Equal("Ready", (await OrderGetAsync(owner, order.Id)).Status);
    }

    /// <summary>Task F.46: a change to a line only (a stage, a component) also makes the version another phone has opened out of date.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Two_phones_on_one_job_card_the_second_is_refused(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        var order = await OrderAsync(owner, s, (await CustomerAsync(owner, "Two Phones Jewellers")).Id);
        var card = await CardAsync(owner, order.Id);
        var path = $"/api/job-cards/{card.Id}";

        // Both open the edit page; each changes the components only. The first one stays as it was saved.
        SaveJobCardRequest Edit(string part) => new(card.Title, card.TargetDate, null, [new(part, null, 1, null, null, null), new("Ring block", null, 2, null, null, null)], card.Version);
        var edited = await SendAsync<JobCardDto>(owner, HttpMethod.Put, path, Edit("Raiser"));
        Assert.Equal(card.Version + 1, edited.Version); // two rows changed, raised once
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PutAsJsonAsync(Uri(path), Edit("Backdrop"))).StatusCode);
        Assert.Equal(["Raiser", "Ring block"], (await CardGetAsync(owner, card.Id)).Components.Select(c => c.Name));

        // Both see Cutting and tap Done: Packing starts and is not finished by the second tap.
        card = await SendAsync<JobCardDto>(owner, HttpMethod.Post, $"{path}/start", new JobCardMoveRequest(edited.Version, null, null));
        using (var movedOn = await owner.PostAsJsonAsync(Uri($"{path}/start"), new JobCardMoveRequest(edited.Version, null, null)))
        {
            Assert.Equal(HttpStatusCode.Conflict, movedOn.StatusCode); // "moved on", not "cannot be started"
            Assert.Contains("\"code\":\"stale\"", await movedOn.Content.ReadAsStringAsync(), StringComparison.Ordinal);
        }

        var tap = new JobCardMoveRequest(card.Version, null, null);
        await SendAsync<JobCardDto>(owner, HttpMethod.Post, $"{path}/finish-stage", tap);
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PostAsJsonAsync(Uri($"{path}/finish-stage"), tap)).StatusCode);
        card = await CardGetAsync(owner, card.Id);
        Assert.Equal(("InProduction", "InProgress"), (card.Status, card.Stages[1].Status));

        // The line changes are in the audit log; the job card itself gets no empty "Updated" row.
        await using var db = await databases.CreateContextAsync(provider);
        var id = $"{card.Id}";
        Assert.DoesNotContain(await db.AuditLogs.Where(a => a.EntityType == nameof(JobCard) && a.EntityId == id).Select(a => a.Changes).ToListAsync(), c => c == "{}");
    }

    /// <summary>Task F.46, question 5: Start and Done have no confirm box, so the person who tapped can undo it for 2 minutes.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task A_forward_move_can_be_undone_by_the_person_who_made_it(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider, withQc: true);
        await using (var db = await databases.CreateContextAsync(provider, new TestUser(s.Company.Owner.Id, s.Company.CompanyId)))
        {
            var role = await db.Roles.SingleAsync(r => r.Name == Role.Salesperson);
            var row = await db.RolePermissions.SingleAsync(p => p.RoleId == role.Id && p.ScreenKey == Application.Permissions.ProductionBoard);
            row.Change(PermissionActions.View | PermissionActions.Edit, DataScope.All);
            await db.SaveChangesAsync();
        }

        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        using var worker = await SignInAsync(api, s.Company.Salesperson);
        using var accounts = await SignInAsync(api, s.Company.Accounts);
        var order = await OrderAsync(owner, s, (await CustomerAsync(owner, "Undo Jewellers")).Id);
        var card = await CardAsync(owner, order.Id);
        var path = $"/api/job-cards/{card.Id}";
        Task<HttpResponseMessage> Undo(HttpClient client, int version) => client.PostAsJsonAsync(Uri($"{path}/undo-move"), new JobCardMoveRequest(version, null, null));

        // Undo Start: the job and its order are as before.
        card = await SendAsync<JobCardDto>(worker, HttpMethod.Post, $"{path}/start", new JobCardMoveRequest(card.Version, null, null));
        Assert.Empty(card.Components); // the worker sees the board, not this job card
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await Undo(owner, card.Version)).StatusCode); // somebody else's tap
        Assert.Equal(HttpStatusCode.Forbidden, (await Undo(accounts, card.Version)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await Undo(worker, card.Version - 1)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await Undo(worker, card.Version)).StatusCode);
        card = await CardGetAsync(owner, card.Id);
        Assert.Equal(("Open", "Waiting", (DateTime?)null), (card.Status, card.Stages[0].Status, card.Stages[0].StartedAtUtc));
        Assert.Equal("Confirmed", (await OrderGetAsync(owner, order.Id)).Status);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await Undo(worker, card.Version)).StatusCode); // nothing left to undo

        // Undo Done: Cutting goes on with its own start time. A QC pass is not undone this way.
        card = await SendAsync<JobCardDto>(worker, HttpMethod.Post, $"{path}/start", new JobCardMoveRequest(card.Version, null, null));
        var started = (await CardGetAsync(owner, card.Id)).Stages[0].StartedAtUtc;
        card = await SendAsync<JobCardDto>(worker, HttpMethod.Post, $"{path}/finish-stage", new JobCardMoveRequest(card.Version, null, null));
        Assert.Equal("QC", card.Status);
        card = await SendAsync<JobCardDto>(worker, HttpMethod.Post, $"{path}/undo-move", new JobCardMoveRequest(card.Version, null, null));
        Assert.Equal(("InProduction", "InProgress", "Waiting", started), (card.Status, card.Stages[0].Status, card.Stages[1].Status, card.Stages[0].StartedAtUtc));
        card = await SendAsync<JobCardDto>(worker, HttpMethod.Post, $"{path}/finish-stage", new JobCardMoveRequest(card.Version, null, null));
        card = await SendAsync<JobCardDto>(worker, HttpMethod.Post, $"{path}/qc-pass", new JobCardMoveRequest(card.Version, null, null));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await Undo(worker, card.Version)).StatusCode);

        // Undo the last Done: Packed → Packing, and the order is back from Ready.
        card = await SendAsync<JobCardDto>(worker, HttpMethod.Post, $"{path}/finish-stage", new JobCardMoveRequest(card.Version, null, null));
        Assert.Equal("Ready", (await OrderGetAsync(owner, order.Id)).Status);
        card = await SendAsync<JobCardDto>(worker, HttpMethod.Post, $"{path}/undo-move", new JobCardMoveRequest(card.Version, null, null));
        Assert.Equal(("InProduction", "InProgress"), (card.Status, card.Stages[2].Status));
        Assert.Equal("InProduction", (await OrderGetAsync(owner, order.Id)).Status);
    }

    /// <summary>Task G.2: "Start making" makes one card and starts it, in one save. Two taps, a lost answer or an undo never make a second.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Start_making_makes_and_starts_one_card(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider, advancePercent: 50m);
        await using (var db = await databases.CreateContextAsync(provider, new TestUser(s.Company.Owner.Id, s.Company.CompanyId)))
        {
            var role = await db.Roles.SingleAsync(r => r.Name == Role.Salesperson);
            (await db.RolePermissions.SingleAsync(p => p.RoleId == role.Id && p.ScreenKey == Application.Permissions.JobCards))
                .Change(PermissionActions.View | PermissionActions.Create, DataScope.All);
            (await db.RolePermissions.SingleAsync(p => p.RoleId == role.Id && p.ScreenKey == Application.Permissions.Orders))
                .Change(PermissionActions.View, DataScope.All);
            await db.SaveChangesAsync();
        }

        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        using var sales = await SignInAsync(api, s.Company.Salesperson);
        using var accounts = await SignInAsync(api, s.Company.Accounts);
        var order = await OrderAsync(owner, s, (await CustomerAsync(owner, "One Tap Jewellers")).Id);
        CreateJobCardRequest Body(bool start = true) => new(order.Id, $"One Tap Jewellers · {order.Number}", Today.AddDays(10), null, [new("Counter set", null, 1, null, null, null)], start);
        Task<HttpResponseMessage> Tap(HttpClient client) => client.PostAsJsonAsync(Uri("/api/job-cards"), Body());
        async Task<IReadOnlyList<JobCardListItemDto>> Cards() => (await owner.GetFromJsonAsync<PagedResult<JobCardListItemDto>>(Uri($"/api/job-cards?orderId={order.Id}&sort=number")))!.Items;

        // The advance is missing: refused with the reason, and no card is left behind. Nor for someone who may not start work.
        using (var refused = await Tap(owner))
        {
            Assert.Equal(HttpStatusCode.UnprocessableEntity, refused.StatusCode);
            Assert.Contains("advance received", await refused.Content.ReadAsStringAsync(), StringComparison.Ordinal);
        }

        await SendAsync<ReceiptDto>(owner, HttpMethod.Post, "/api/receipts", new CreateReceiptRequest(order.Id, Today, s.Cash, null, null, order.AdvanceRequired));
        Assert.Equal(HttpStatusCode.Forbidden, (await Tap(accounts)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await Tap(sales)).StatusCode);
        Assert.Empty(await Cards());

        // Two taps at once, then one more after a lost answer: one card, started, and the order is in production.
        var answers = await Task.WhenAll(Tap(owner), Tap(owner));
        Assert.All(answers, a => Assert.Equal(HttpStatusCode.OK, a.StatusCode));
        var card = await SendAsync<JobCardDto>(owner, HttpMethod.Post, "/api/job-cards", Body());
        Assert.Equal((Assert.Single(await Cards()).Id, "InProduction", "InProgress"), (card.Id, card.Status, card.Stages[0].Status));
        Assert.Equal("Counter set", Assert.Single(card.Components).Name);
        Assert.Equal("InProduction", (await OrderGetAsync(owner, order.Id)).Status);

        // Undo, then Start making again: the same card.
        var undone = await SendAsync<JobCardDto>(owner, HttpMethod.Post, $"/api/job-cards/{card.Id}/undo-move", new JobCardMoveRequest(card.Version, null, null));
        Assert.Equal(("Open", "Confirmed"), (undone.Status, (await OrderGetAsync(owner, order.Id)).Status));
        var again = await SendAsync<JobCardDto>(owner, HttpMethod.Post, "/api/job-cards", Body());
        Assert.Equal((card.Id, "InProduction"), (again.Id, again.Status));
        Assert.Single(await Cards());

        // A big shop is still made in parts: without the flag a second card is made, not started.
        Assert.Equal("Open", (await SendAsync<JobCardDto>(owner, HttpMethod.Post, "/api/job-cards", Body(start: false))).Status);
        Assert.Equal(2, (await Cards()).Count);

        // On hold: nothing starts, and the reason is said.
        await SendAsync<SalesOrderDto>(owner, HttpMethod.Post, $"/api/orders/{order.Id}/hold", new SalesOrderActionRequest(null, (await OrderGetAsync(owner, order.Id)).Version));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await Tap(owner)).StatusCode);
    }

    /// <summary>Task F.46: the advance counts every payment for the order, also one received on its invoice, but never a credit note.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task The_advance_counts_money_received_on_the_invoice_but_not_credit_notes(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider, advancePercent: 50m);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        var customer = await CustomerAsync(owner, "Advance Jewellers");

        // Paid with "Receive payment" on the invoice: the advance is there.
        var paid = await OrderAsync(owner, s, customer.Id);
        var invoice = await RaiseAsync(owner, paid.Id);
        await SendAsync<ReceiptDto>(owner, HttpMethod.Post, "/api/receipts/payments",
            new ReceivePaymentRequest(customer.Id, Today, s.Cash, null, null, 11800m, [new PaymentAllocationRequest(invoice.Id, 11800m)]));
        Assert.Equal(11800m, (await OrderGetAsync(owner, paid.Id)).AdvanceReceived);
        var card = await CardAsync(owner, paid.Id);
        await SendAsync<JobCardDto>(owner, HttpMethod.Post, $"/api/job-cards/{card.Id}/start", new JobCardMoveRequest(card.Version, null, null));

        // The credit of a credit note, used on another order's invoice, is not money received.
        var line = Assert.Single((await owner.GetFromJsonAsync<List<CreditableLineDto>>(Uri($"/api/credit-notes/creditable/{invoice.Id}")))!);
        await SendAsync<CreditNoteDto>(owner, HttpMethod.Post, "/api/credit-notes", new CreateCreditNoteRequest(invoice.Id, Today, "Returned", [new CreditNoteLineRequest(line.InvoiceLineId, 1m)]));
        var credited = await OrderAsync(owner, s, customer.Id);
        var second = await RaiseAsync(owner, credited.Id);
        await SendAsync<InvoiceDto>(owner, HttpMethod.Post, $"/api/invoices/{second.Id}/use-credit", new UseCreditRequest(11800m, second.Version));
        var order = await OrderGetAsync(owner, credited.Id);
        Assert.Equal((0m, 0m), (order.AdvanceReceived, order.LeftToReceive));
        card = await CardAsync(owner, credited.Id);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.PostAsJsonAsync(Uri($"/api/job-cards/{card.Id}/start"), new JobCardMoveRequest(card.Version, null, null))).StatusCode);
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

    /// <summary>
    /// Task 3.4 "Done when": issues reduce stock and add cost to the order; negative stock is blocked; the low-stock alert fires.
    /// Plus: a return goes back at the job's own rate and never exceeds what is on the job; adjustment needs a reason.
    /// </summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Material_is_issued_returned_and_adjusted_and_low_stock_reaches_the_bell(DatabaseProvider provider)
    {
        var s = await SetUpAsync(provider);
        long board;
        await using (var db = await databases.CreateContextAsync(provider))
        {
            board = await db.MasterItems.IgnoreQueryFilters().Where(m => m.CompanyId == s.Company.CompanyId && m.List == MasterList.MaterialCategory && m.Name == "Board")
                .Select(m => m.Id).SingleAsync();
        }

        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, s.Company.Owner);
        using var accounts = await SignInAsync(api, s.Company.Accounts);
        var mdf = await SendAsync<MaterialDto>(owner, HttpMethod.Post, "/api/materials",
            new SaveMaterialRequest("MDF", "MDF board", board, s.Nos, 3m, null, null, null, true, 10m, 100m, Today, null));
        var foam = await SendAsync<MaterialDto>(owner, HttpMethod.Post, "/api/materials",
            new SaveMaterialRequest("FOAM", "Foam", board, s.Nos, null, null, null, null, true, 5m, 40m, Today, null));
        var order = await OrderAsync(owner, s, (await CustomerAsync(owner, "Emerald Jewellers")).Id);
        var card = await SendAsync<JobCardDto>(owner, HttpMethod.Post, "/api/job-cards",
            new CreateJobCardRequest(order.Id, "Counter 1", Today.AddDays(10), null, [new("Main base", null, 1, null, null, null)]));
        var path = $"/api/job-cards/{card.Id}/materials";

        // Nothing issued yet; Accounts cannot move stock; more than the stock is refused (negative stock is off).
        Assert.Empty((await owner.GetFromJsonAsync<JobMaterialsDto>(Uri(path)))!.Lines);
        Assert.Equal(HttpStatusCode.Forbidden, (await accounts.PostAsJsonAsync(Uri($"{path}/issue"), new JobStockMoveRequest([new(mdf.Id, 1m)], null))).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.PostAsJsonAsync(Uri($"{path}/issue"), new JobStockMoveRequest([new(mdf.Id, 12m)], null))).StatusCode);

        // Issue 6 MDF at 100 and 2 foam at 40: stock goes down, the job costs 680.
        var job = await SendAsync<JobMaterialsDto>(owner, HttpMethod.Post, $"{path}/issue", new JobStockMoveRequest([new(mdf.Id, 6m), new(foam.Id, 2m)], "Cutting"));
        Assert.Equal(680m, job.TotalCost);
        Assert.Equal(4m, (await owner.GetFromJsonAsync<MaterialDto>(Uri($"/api/materials/{mdf.Id}")))!.StockOnHand);

        // Adjustment: a reason is needed; +4 at 130 makes the average 115; then 2 more MDF go to the job at 115.
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsJsonAsync(Uri($"/api/materials/{mdf.Id}/adjust"), new StockAdjustmentRequest(4m, 130m, " "))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await accounts.PostAsJsonAsync(Uri($"/api/materials/{mdf.Id}/adjust"), new StockAdjustmentRequest(4m, 130m, "Count"))).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await owner.PostAsJsonAsync(Uri($"/api/materials/{mdf.Id}/adjust"), new StockAdjustmentRequest(4m, 130m, "Found in the store"))).StatusCode);
        Assert.Equal(115m, (await owner.GetFromJsonAsync<MaterialDto>(Uri($"/api/materials/{mdf.Id}")))!.AverageCost);
        job = await SendAsync<JobMaterialsDto>(owner, HttpMethod.Post, $"{path}/issue", new JobStockMoveRequest([new(mdf.Id, 2m)], null));
        Assert.Equal((8m, 830m), (job.Lines.Single(l => l.Code == "MDF").Net, job.Lines.Single(l => l.Code == "MDF").Cost));

        // Return: never more than is on the job; all 8 back at the job's rate (103.75) leaves no MDF cost on the job.
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.PostAsJsonAsync(Uri($"{path}/return"), new JobStockMoveRequest([new(mdf.Id, 9m)], null))).StatusCode);
        job = await SendAsync<JobMaterialsDto>(owner, HttpMethod.Post, $"{path}/return", new JobStockMoveRequest([new(mdf.Id, 8m)], "Left over"));
        var line = job.Lines.Single(l => l.Code == "MDF");
        Assert.Equal((8m, 8m, 0m, 0m, 80m), (line.Issued, line.Returned, line.Net, line.Cost, job.TotalCost));
        var after = (await owner.GetFromJsonAsync<MaterialDto>(Uri($"/api/materials/{mdf.Id}")))!;
        Assert.Equal((14m, 108.5714m), (after.StockOnHand, after.AverageCost)); // (6 × 115 + 8 × 103.75) ÷ 14
        var ledger = (await owner.GetFromJsonAsync<PagedResult<StockLedgerLineDto>>(Uri($"/api/materials/{mdf.Id}/ledger")))!;
        Assert.Equal(card.Number, ledger.Items.First(i => i.Type == StockMovementType.IssueToJob).Reference);

        // The order carries the material cost (only foam is left on the job); a card with material on it cannot be deleted.
        Assert.Equal(80m, (await OrderGetAsync(owner, order.Id)).MaterialCost);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.DeleteAsync(Uri($"/api/job-cards/{card.Id}?version={card.Version}"))).StatusCode);

        // Low stock: down to 2 (minimum 3) puts it in the bell; back above clears it.
        Assert.Equal(HttpStatusCode.NoContent, (await owner.PostAsJsonAsync(Uri($"/api/materials/{mdf.Id}/adjust"), new StockAdjustmentRequest(-12m, null, "Damaged"))).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.PostAsJsonAsync(Uri($"/api/materials/{mdf.Id}/adjust"), new StockAdjustmentRequest(-3m, null, "Too many"))).StatusCode);
        await RefreshAsync(api, s);
        Assert.Contains((await BellAsync(owner)).Items, a => a.Kind == "LowStock" && a.Path == $"/materials/{mdf.Id}");

        // Task G.7: with Inventory & purchase switched off nobody can open the material, so the bell drops it.
        await SetInventoryAsync(false);
        Assert.DoesNotContain((await BellAsync(owner)).Items, a => a.Kind == "LowStock");
        await SetInventoryAsync(true);
        Assert.Contains((await BellAsync(owner)).Items, a => a.Kind == "LowStock");
        Assert.Equal(HttpStatusCode.NoContent, (await owner.PostAsJsonAsync(Uri($"/api/materials/{mdf.Id}/adjust"), new StockAdjustmentRequest(5m, null, "Count"))).StatusCode);
        await RefreshAsync(api, s);
        Assert.DoesNotContain((await BellAsync(owner)).Items, a => a.Kind == "LowStock");

        async Task SetInventoryAsync(bool on)
        {
            await using (var db = await databases.CreateContextAsync(provider))
            {
                await db.ModuleSwitches.IgnoreQueryFilters().Where(m => m.CompanyId == s.Company.CompanyId).ExecuteDeleteAsync();
                db.ModuleSwitches.Add(new Mostrar.Domain.Platform.ModuleSwitch(s.Company.CompanyId, Mostrar.Application.Modules.Inventory, on));
                await db.SaveChangesAsync();
            }

            await RefreshAsync(api, s);
        }
    }

    private static async Task RefreshAsync(WebApplicationFactory<Program> api, Setup s)
    {
        await using var scope = api.Services.CreateAsyncScope();
        scope.ServiceProvider.GetRequiredService<JobCompany>().CompanyId = s.Company.CompanyId;
        await scope.ServiceProvider.GetRequiredService<IAlertService>().RefreshAsync(CancellationToken.None);
    }

    private static Task<MyAlertsDto> BellAsync(HttpClient client) => client.GetFromJsonAsync<MyAlertsDto>(Uri("/api/alerts"))!;

    // ---- helpers ----

    private static Task<JobCardDto> CardAsync(HttpClient client, long orderId) => SendAsync<JobCardDto>(client, HttpMethod.Post, "/api/job-cards",
        new CreateJobCardRequest(orderId, "Counter 1", Today.AddDays(10), null, [new("Main base", null, 1, null, null, null), new("Ring block", null, 1, null, null, null)]));

    private static async Task<JobCardDto> CardGetAsync(HttpClient client, long id) => (await client.GetFromJsonAsync<JobCardDto>(Uri($"/api/job-cards/{id}")))!;

    private static async Task<InvoiceDto> RaiseAsync(HttpClient client, long orderId)
    {
        var draft = await SendAsync<InvoiceDto>(client, HttpMethod.Post, "/api/invoices", new CreateInvoiceRequest(orderId));
        draft = await SendAsync<InvoiceDto>(client, HttpMethod.Put, $"/api/invoices/{draft.Id}",
            new SaveInvoiceRequest(draft.InvoiceDate, draft.PlaceOfSupply, [.. draft.Lines.Select(l => new SaveInvoiceLineRequest(l.SalesOrderLineId, l.LeftToBill, "4421"))], draft.Version));
        return await SendAsync<InvoiceDto>(client, HttpMethod.Post, $"/api/invoices/{draft.Id}/raise", new InvoiceActionRequest(draft.Version));
    }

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
