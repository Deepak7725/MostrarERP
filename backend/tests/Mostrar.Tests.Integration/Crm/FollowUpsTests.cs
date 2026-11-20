using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Auth;
using Mostrar.Application.Crm;
using Mostrar.Application.Records;
using Mostrar.Domain.Common;
using Mostrar.Domain.Identity;
using Mostrar.Infrastructure.Identity;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;
using Mostrar.Tests.Integration.Auth;
using Mostrar.Tests.Integration.Database;

namespace Mostrar.Tests.Integration.Crm;

/// <summary>
/// Task 1.3 "Done when": My follow-ups lists open leads due up to 7 days ahead (overdue first), a Salesperson sees only
/// their own, the Owner everyone's with a Person filter; Done logs what happened, can change the status and sets the next
/// date. Every test runs on both databases.
/// </summary>
[Collection(DatabasesGroup.Name)]
public class FollowUpsTests(DatabasesFixture databases)
{
    private static readonly DateOnly Today = IndiaTime.DateOf(DateTime.UtcNow);

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Lists_own_follow_ups_up_to_seven_days_and_owner_sees_everyone(DatabaseProvider provider)
    {
        var (company, other) = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);
        using var sales = await SignInAsync(api, company.Salesperson);
        using var accounts = await SignInAsync(api, company.Accounts);
        var source = (await owner.GetFromJsonAsync<LeadOptionsDto>(Uri("/api/leads/options")))!.Sources[0].Id;

        var overdue = await CreateAsync(owner, Lead(source, "Overdue Gold", "9847000001", company.Salesperson.Id, Today));
        var today = await CreateAsync(owner, Lead(source, "Today Jewels", "9847000002", company.Salesperson.Id, Today));
        var week = await CreateAsync(owner, Lead(source, "Week Pearls", "9847000003", company.Salesperson.Id, Today.AddDays(7)));
        await CreateAsync(owner, Lead(source, "Later Diamonds", "9847000004", company.Salesperson.Id, Today.AddDays(8)));
        var others = await CreateAsync(owner, Lead(source, "Other Gems", "9847000005", other.Id, Today.AddDays(2)));

        // A date can't be typed in the past, so the overdue one is moved back in the database.
        await using (var db = await databases.CreateContextAsync(provider))
        {
            await db.Leads.IgnoreQueryFilters().Where(l => l.Id == overdue.Id)
                .ExecuteUpdateAsync(s => s.SetProperty(l => l.NextFollowUpDate, Today.AddDays(-3)));
        }

        // A note logged on the lead shows as the card's last line (status changes don't).
        using (var note = await sales.PostAsJsonAsync(Uri($"/api/records/lead/{today.Id}/activity"), new AddActivityRequest("WhatsApp", "Sent the catalogue.\nWill call back.")))
        {
            Assert.Equal(HttpStatusCode.OK, note.StatusCode);
        }

        var mine = (await sales.GetFromJsonAsync<FollowUpsDto>(Uri("/api/follow-ups")))!;
        Assert.Equal(Today, mine.Today);
        Assert.False(mine.HasMore);
        Assert.Equal(["Overdue Gold", "Today Jewels", "Week Pearls"], mine.Items.Select(i => i.BusinessName));
        Assert.Equal(Today.AddDays(-3), mine.Items[0].NextFollowUpDate);
        var last = mine.Items[1].LastActivity!;
        Assert.Equal("WhatsApp", last.Kind);
        Assert.Equal("Sent the catalogue. Will call back.", last.Text);
        Assert.Null(mine.Items[2].LastActivity);
        Assert.Equal(week.Id, mine.Items[2].Id);

        var salesOptions = (await sales.GetFromJsonAsync<FollowUpOptionsDto>(Uri("/api/follow-ups/options")))!;
        Assert.False(salesOptions.CanPickPerson);
        Assert.Empty(salesOptions.People);
        Assert.True(salesOptions.FollowUpRequired);
        Assert.Contains(salesOptions.LostReasons, r => r.Name == "No reply");

        // The Owner sees everyone's and can narrow to one person.
        var ownerOptions = (await owner.GetFromJsonAsync<FollowUpOptionsDto>(Uri("/api/follow-ups/options")))!;
        Assert.True(ownerOptions.CanPickPerson);
        Assert.Contains(ownerOptions.People, p => p.Id == other.Id);
        Assert.Equal(4, (await owner.GetFromJsonAsync<FollowUpsDto>(Uri("/api/follow-ups")))!.Items.Count);
        Assert.Equal([others.Id], (await owner.GetFromJsonAsync<FollowUpsDto>(Uri($"/api/follow-ups?assignedToId={other.Id}")))!.Items.Select(i => i.Id));

        // Accounts may look but not mark done; nobody marks another person's lead when they see only their own.
        Assert.Equal(4, (await accounts.GetFromJsonAsync<FollowUpsDto>(Uri("/api/follow-ups")))!.Items.Count);
        var done = new FollowUpDoneRequest("Call", "Spoke to Mr Raju.", null, null, Today.AddDays(1), others.Version);
        Assert.Equal(HttpStatusCode.Forbidden, (await accounts.PostAsJsonAsync(Uri($"/api/follow-ups/{others.Id}/done"), done)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await sales.PostAsJsonAsync(Uri($"/api/follow-ups/{others.Id}/done"), done)).StatusCode);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Done_logs_the_activity_changes_status_and_sets_the_next_date(DatabaseProvider provider)
    {
        var (company, _) = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var sales = await SignInAsync(api, company.Salesperson);
        var options = (await sales.GetFromJsonAsync<FollowUpOptionsDto>(Uri("/api/follow-ups/options")))!;
        var source = (await sales.GetFromJsonAsync<LeadOptionsDto>(Uri("/api/leads/options")))!.Sources[0].Id;
        var lead = await CreateAsync(sales, Lead(source, "Ruby Jewels", "9847012345", null, Today));
        var path = $"/api/follow-ups/{lead.Id}/done";

        // What happened and a next date (today or later) are required; Won is never by hand.
        await ExpectFieldErrorAsync(sales.PostAsJsonAsync(Uri(path), new FollowUpDoneRequest("Visit", "", null, null, Today.AddDays(2), lead.Version)), "text");
        await ExpectFieldErrorAsync(sales.PostAsJsonAsync(Uri(path), new FollowUpDoneRequest("StatusChange", "x", null, null, Today.AddDays(2), lead.Version)), "kind");
        await ExpectFieldErrorAsync(sales.PostAsJsonAsync(Uri(path), new FollowUpDoneRequest("Visit", "x", null, null, null, lead.Version)), "nextFollowUpDate");
        await ExpectFieldErrorAsync(sales.PostAsJsonAsync(Uri(path), new FollowUpDoneRequest("Visit", "x", null, null, Today.AddDays(-1), lead.Version)), "nextFollowUpDate");
        await ExpectFieldErrorAsync(sales.PostAsJsonAsync(Uri(path), new FollowUpDoneRequest("Visit", "x", "Won", null, Today.AddDays(2), lead.Version)), "status");
        await ExpectFieldErrorAsync(sales.PostAsJsonAsync(Uri(path), new FollowUpDoneRequest("Visit", "x", "Lost", null, null, lead.Version)), "lostReasonId");

        // A visit with a new status: one save, two Activity lines, a new date.
        using (var ok = await sales.PostAsJsonAsync(Uri(path), new FollowUpDoneRequest("Visit", "Measured the shop.", "RequirementTaken", null, Today.AddDays(2), lead.Version)))
        {
            Assert.Equal(HttpStatusCode.NoContent, ok.StatusCode);
        }

        lead = (await sales.GetFromJsonAsync<LeadDto>(Uri($"/api/leads/{lead.Id}")))!;
        Assert.Equal("RequirementTaken", lead.Status);
        Assert.Equal(Today.AddDays(2), lead.NextFollowUpDate);
        var activity = (await sales.GetFromJsonAsync<ActivityPageDto>(Uri($"/api/records/lead/{lead.Id}/activity")))!;
        Assert.Equal(["New → Requirement taken", "Measured the shop."], activity.Items.Select(a => a.Text));
        Assert.Equal("Visit", activity.Items[1].Kind);

        // A stale version is a conflict.
        Assert.Equal(HttpStatusCode.Conflict, (await sales.PostAsJsonAsync(Uri(path), new FollowUpDoneRequest("Call", "x", null, null, Today.AddDays(3), lead.Version - 1))).StatusCode);

        // Lost needs no next date: the date is cleared and the lead leaves the page; it can't be marked done again.
        var reason = options.LostReasons.Single(r => r.Name == "No reply");
        using (var lost = await sales.PostAsJsonAsync(Uri(path), new FollowUpDoneRequest("Call", "No answer for a week.", "Lost", reason.Id, null, lead.Version)))
        {
            Assert.Equal(HttpStatusCode.NoContent, lost.StatusCode);
        }

        lead = (await sales.GetFromJsonAsync<LeadDto>(Uri($"/api/leads/{lead.Id}")))!;
        Assert.Equal("Lost", lead.Status);
        Assert.Null(lead.NextFollowUpDate);
        Assert.Empty((await sales.GetFromJsonAsync<FollowUpsDto>(Uri("/api/follow-ups")))!.Items);
        Assert.Equal(HttpStatusCode.UnprocessableEntity,
            (await sales.PostAsJsonAsync(Uri(path), new FollowUpDoneRequest("Call", "x", null, null, Today, lead.Version))).StatusCode);
    }

    private static SaveLeadRequest Lead(long sourceId, string name, string mobile, long? assignedToId, DateOnly date) =>
        new(sourceId, name, "Mr Raju", mobile, null, "Coimbatore", "33", assignedToId, null, date, null);

    private static async Task<LeadDto> CreateAsync(HttpClient client, SaveLeadRequest request)
    {
        using var response = await client.PostAsJsonAsync(Uri("/api/leads"), request);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<LeadDto>())!;
    }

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
