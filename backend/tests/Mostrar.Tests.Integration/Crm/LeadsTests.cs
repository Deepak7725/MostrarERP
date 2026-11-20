using System.Net;
using System.Net.Http.Json;
using ClosedXML.Excel;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Auth;
using Mostrar.Application.Crm;
using Mostrar.Application.Paging;
using Mostrar.Application.Records;
using Mostrar.Application.Search;
using Mostrar.Domain.Common;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Masters;
using Mostrar.Infrastructure.Identity;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;
using Mostrar.Tests.Integration.Auth;
using Mostrar.Tests.Integration.Database;

namespace Mostrar.Tests.Integration.Crm;

/// <summary>
/// Task 1.2 "Done when": a Salesperson creates a lead, sees only their own leads, gets a warning on a duplicate mobile
/// number; Lost requires a reason. Plus numbering, status rules, follow-up rule, delete, export and search.
/// Every test runs on both databases.
/// </summary>
[Collection(DatabasesGroup.Name)]
public class LeadsTests(DatabasesFixture databases)
{
    private static readonly DateOnly Today = IndiaTime.DateOf(DateTime.UtcNow);

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Salesperson_sees_only_own_leads_and_cannot_reassign(DatabaseProvider provider)
    {
        var (company, other) = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);
        using var sales = await SignInAsync(api, company.Salesperson);
        using var sales2 = await SignInAsync(api, other);
        using var accounts = await SignInAsync(api, company.Accounts);

        var options = (await sales.GetFromJsonAsync<LeadOptionsDto>(Uri("/api/leads/options")))!;
        Assert.False(options.CanAssign);
        Assert.True(options.FollowUpRequired);
        Assert.Equal("33", options.DefaultStateCode);
        Assert.Contains(options.Sources, s => s.Name == "Instagram");
        Assert.Equal("Requirement taken", options.Statuses.Single(s => s.Key == "RequirementTaken").Name);
        Assert.False(options.Statuses.Single(s => s.Key == "Won").CanSetByHand);
        var source = options.Sources[0].Id;

        // The salesperson's own lead: numbered, New, assigned to them even if they name someone else.
        var mine = await CreateAsync(sales, Lead(source, "Ruby Jewels", "9847012345") with { AssignedToId = company.Owner.Id });
        Assert.Equal("LD/0001", mine.Number);
        Assert.Equal("New", mine.Status);
        Assert.Equal(company.Salesperson.Id, mine.AssignedToId);

        // The Owner sees all and can assign to anyone.
        Assert.True((await owner.GetFromJsonAsync<LeadOptionsDto>(Uri("/api/leads/options")))!.CanAssign);
        var theirs = await CreateAsync(owner, Lead(source, "Gold Palace", "9847099999") with { AssignedToId = other.Id });
        Assert.Equal("LD/0002", theirs.Number);
        Assert.Equal(other.Id, theirs.AssignedToId);

        Assert.Equal(["Ruby Jewels"], (await ListAsync(sales, "/api/leads")).Items.Select(l => l.BusinessName));
        Assert.Equal(["Gold Palace"], (await ListAsync(sales2, "/api/leads")).Items.Select(l => l.BusinessName));
        Assert.Equal(2, (await ListAsync(owner, "/api/leads")).Total);
        Assert.Equal(2, (await ListAsync(accounts, "/api/leads")).Total);
        Assert.Equal(HttpStatusCode.NotFound, (await sales.GetAsync(Uri($"/api/leads/{theirs.Id}"))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await sales.GetAsync(Uri($"/api/records/lead/{theirs.Id}/activity"))).StatusCode);

        // A salesperson's edit keeps the lead with them; view-only people cannot add.
        using (var edit = await sales.PutAsJsonAsync(Uri($"/api/leads/{mine.Id}"), Save(mine) with { AssignedToId = other.Id, City = "Thrissur" }))
        {
            Assert.Equal(HttpStatusCode.OK, edit.StatusCode);
            var saved = (await edit.Content.ReadFromJsonAsync<LeadDto>())!;
            Assert.Equal(company.Salesperson.Id, saved.AssignedToId);
            Assert.Equal("Thrissur", saved.City);
        }

        using (var refused = await accounts.PostAsJsonAsync(Uri("/api/leads"), Lead(source, "X", "9847000000")))
        {
            Assert.Equal(HttpStatusCode.Forbidden, refused.StatusCode);
        }

        // Another company sees nothing.
        var stranger = await TestCompany.CreateAsync(databases, provider);
        using var strangerOwner = await SignInAsync(api, stranger.Owner);
        Assert.Equal(0, (await ListAsync(strangerOwner, "/api/leads?status=all")).Total);
        Assert.Equal(HttpStatusCode.NotFound, (await strangerOwner.GetAsync(Uri($"/api/leads/{mine.Id}"))).StatusCode);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Duplicate_mobile_is_a_warning_not_a_block(DatabaseProvider provider)
    {
        var (company, other) = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var sales = await SignInAsync(api, company.Salesperson);
        using var sales2 = await SignInAsync(api, other);
        var source = await SourceIdAsync(sales);

        var first = await CreateAsync(sales2, Lead(source, "Ruby Jewels", "98470 12345"));
        Assert.Equal("9847012345", first.Mobile);

        // Any spelling of the number finds it; the other salesperson's lead shows its name but cannot be opened.
        var found = (await sales.GetFromJsonAsync<List<DuplicateLeadDto>>(Uri("/api/leads/by-mobile?mobile=%2B91%209847012345")))!;
        var match = Assert.Single(found);
        Assert.Equal("Ruby Jewels", match.BusinessName);
        Assert.Equal(other.FullName, match.AssignedTo);
        Assert.Equal("New", match.Status);
        Assert.False(match.CanOpen);
        Assert.Empty((await sales.GetFromJsonAsync<List<DuplicateLeadDto>>(Uri("/api/leads/by-mobile?mobile=12")))!);

        // Saving anyway works; the lead does not count itself as a duplicate.
        var second = await CreateAsync(sales, Lead(source, "Ruby Jewels Thrissur", "9847012345"));
        Assert.Single((await sales.GetFromJsonAsync<List<DuplicateLeadDto>>(Uri($"/api/leads/by-mobile?mobile=9847012345&exceptId={second.Id}")))!);
        Assert.True((await sales2.GetFromJsonAsync<List<DuplicateLeadDto>>(Uri($"/api/leads/by-mobile?mobile=9847012345&exceptId={second.Id}")))!.Single().CanOpen);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Status_rules_lost_needs_a_reason_and_won_is_not_by_hand(DatabaseProvider provider)
    {
        var (company, _) = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);
        using var sales = await SignInAsync(api, company.Salesperson);
        var options = (await sales.GetFromJsonAsync<LeadOptionsDto>(Uri("/api/leads/options")))!;
        var lead = await CreateAsync(sales, Lead(options.Sources[0].Id, "Ruby Jewels", "9847012345"));
        var path = $"/api/leads/{lead.Id}/status";

        // Follow-up rule: required while open, and not in the past.
        await ExpectFieldErrorAsync(sales.PostAsJsonAsync(Uri("/api/leads"), Lead(options.Sources[0].Id, "A", "9847000001") with { NextFollowUpDate = null }), "nextFollowUpDate");
        await ExpectFieldErrorAsync(sales.PostAsJsonAsync(Uri("/api/leads"), Lead(options.Sources[0].Id, "A", "9847000001") with { NextFollowUpDate = Today.AddDays(-1) }), "nextFollowUpDate");

        // Lost without a reason, and Won by hand, are refused.
        await ExpectFieldErrorAsync(sales.PostAsJsonAsync(Uri(path), new ChangeLeadStatusRequest("Lost", null, null, lead.Version)), "lostReasonId");
        await ExpectFieldErrorAsync(sales.PostAsJsonAsync(Uri(path), new ChangeLeadStatusRequest("Won", null, null, lead.Version)), "status");

        lead = await ChangeAsync(sales, path, new ChangeLeadStatusRequest("Contacted", null, null, lead.Version));
        Assert.Equal("Contacted", lead.Status);

        // A Contacted lead can no longer be deleted (Delete right or not).
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.DeleteAsync(Uri($"/api/leads/{lead.Id}"))).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.DeleteAsync(Uri($"/api/leads/{lead.Id}"))).StatusCode);

        // Lost with a reason clears the follow-up date; opening it again asks for one.
        var reason = options.LostReasons.Single(r => r.Name == "No reply");
        lead = await ChangeAsync(sales, path, new ChangeLeadStatusRequest("Lost", reason.Id, null, lead.Version));
        Assert.Equal("Lost", lead.Status);
        Assert.Equal("No reply", lead.LostReason);
        Assert.Null(lead.NextFollowUpDate);
        await ExpectFieldErrorAsync(sales.PostAsJsonAsync(Uri(path), new ChangeLeadStatusRequest("Contacted", null, null, lead.Version)), "nextFollowUpDate");
        lead = await ChangeAsync(sales, path, new ChangeLeadStatusRequest("OnHold", null, Today.AddDays(7), lead.Version));
        Assert.Equal("OnHold", lead.Status);
        Assert.Null(lead.LostReasonId);
        Assert.Equal(Today.AddDays(7), lead.NextFollowUpDate);

        // A stale version is a conflict.
        using (var stale = await sales.PostAsJsonAsync(Uri(path), new ChangeLeadStatusRequest("Contacted", null, null, lead.Version - 1)))
        {
            Assert.Equal(HttpStatusCode.Conflict, stale.StatusCode);
        }

        // Each change is a line on the Activity timeline, newest first.
        var activity = (await sales.GetFromJsonAsync<ActivityPageDto>(Uri($"/api/records/lead/{lead.Id}/activity")))!;
        Assert.Equal(["Lost → On hold", "Contacted → Lost (No reply)", "New → Contacted"], activity.Items.Select(a => a.Text));

        // The default list shows open leads; Lost ones appear under their status.
        await ChangeAsync(sales, path, new ChangeLeadStatusRequest("Lost", reason.Id, null, lead.Version));
        Assert.Equal(0, (await ListAsync(sales, "/api/leads")).Total);
        Assert.Equal(1, (await ListAsync(sales, "/api/leads?status=Lost")).Total);
        Assert.Equal(1, (await ListAsync(sales, "/api/leads?status=all")).Total);

        // A lost reason in use cannot be deleted from Settings → Lists.
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.DeleteAsync(Uri($"/api/settings/lists/LostReason/items/{reason.Id}"))).StatusCode);

        // A New lead can be deleted by someone with the Delete right: hidden, not erased.
        var mistake = await CreateAsync(owner, Lead(options.Sources[0].Id, "Typo", "9847000002"));
        Assert.True(mistake.CanDelete);
        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync(Uri($"/api/leads/{mistake.Id}"))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await owner.GetAsync(Uri($"/api/leads/{mistake.Id}"))).StatusCode);
        await using var db = await databases.CreateContextAsync(provider);
        Assert.True(await db.Leads.IgnoreQueryFilters().AnyAsync(l => l.Id == mistake.Id && l.IsDeleted));
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Export_and_top_bar_search_respect_scope(DatabaseProvider provider)
    {
        var (company, other) = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);
        using var sales = await SignInAsync(api, company.Salesperson);
        using var sales2 = await SignInAsync(api, other);
        var source = await SourceIdAsync(sales);
        await CreateAsync(sales, Lead(source, "Ruby Jewels", "9847012345"));
        await CreateAsync(sales2, Lead(source, "Gold Palace", "9847099999"));

        using (var file = await owner.GetAsync(Uri("/api/leads/export?sort=businessName&columns=number,businessName,status")))
        {
            Assert.Equal(HttpStatusCode.OK, file.StatusCode);
            using var book = new XLWorkbook(await file.Content.ReadAsStreamAsync());
            var sheet = book.Worksheet(1);
            Assert.Equal(["Lead no.", "Showroom", "Status"], sheet.Row(1).CellsUsed().Select(c => c.GetString()));
            Assert.Equal("Gold Palace", sheet.Cell(2, 2).GetString());
            Assert.Equal("New", sheet.Cell(2, 3).GetString());
            Assert.Equal(3, sheet.RowsUsed().Count());
        }

        // The Salesperson has no Export right.
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.GetAsync(Uri("/api/leads/export"))).StatusCode);

        var hits = (await sales.GetFromJsonAsync<List<SearchGroupDto>>(Uri("/api/search?q=98470%2012345")))!;
        Assert.Equal("Ruby Jewels", Assert.Single(Assert.Single(hits).Hits).Title);
        Assert.Empty((await sales.GetFromJsonAsync<List<SearchGroupDto>>(Uri("/api/search?q=Gold")))!);
        Assert.Equal(2, (await owner.GetFromJsonAsync<List<SearchGroupDto>>(Uri("/api/search?q=LD/")))!.Single().Hits.Count);
    }

    private static SaveLeadRequest Lead(long sourceId, string name, string mobile) =>
        new(sourceId, name, "Mr Raju", mobile, null, "Coimbatore", "33", null, null, Today.AddDays(1), null);

    private static SaveLeadRequest Save(LeadDto l) =>
        new(l.SourceId, l.BusinessName, l.ContactName, l.Mobile, l.Email, l.City, l.StateCode, l.AssignedToId, l.Notes, l.NextFollowUpDate, l.Version);

    private static async Task<LeadDto> CreateAsync(HttpClient client, SaveLeadRequest request)
    {
        using var response = await client.PostAsJsonAsync(Uri("/api/leads"), request);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<LeadDto>())!;
    }

    private static async Task<LeadDto> ChangeAsync(HttpClient client, string path, ChangeLeadStatusRequest request)
    {
        using var response = await client.PostAsJsonAsync(Uri(path), request);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<LeadDto>())!;
    }

    private static async Task<PagedResult<LeadListItemDto>> ListAsync(HttpClient client, string path) =>
        (await client.GetFromJsonAsync<PagedResult<LeadListItemDto>>(Uri(path)))!;

    private static async Task<long> SourceIdAsync(HttpClient client) =>
        (await client.GetFromJsonAsync<LeadOptionsDto>(Uri("/api/leads/options")))!.Sources[0].Id;

    private static async Task ExpectFieldErrorAsync(Task<HttpResponseMessage> call, string field)
    {
        using var response = await call;
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains(field, (await response.Content.ReadFromJsonAsync<ValidationProblemDetails>())!.Errors.Keys);
    }

    /// <summary>A test company with the starting lists and a second, plain salesperson.</summary>
    private async Task<(TestCompany Company, User OtherSalesperson)> SetUpAsync(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var db = await databases.CreateContextAsync(provider);
        MasterSeeder.AddStartingItems(db, company.CompanyId);
        var branchId = await db.Branches.IgnoreQueryFilters().Where(b => b.CompanyId == company.CompanyId).Select(b => b.Id).SingleAsync();
        var other = User.ForCompany(company.CompanyId, branchId, "Test Salesperson Two", $"sales2-{Guid.NewGuid():N}@example.com", null,
            new PasswordHasher().Hash(TestCompany.Password), mustChangePassword: false);
        other.AddRole(company.SalespersonRoleId);
        db.Users.Add(other);
        await db.SaveChangesAsync();
        return (company, other);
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
