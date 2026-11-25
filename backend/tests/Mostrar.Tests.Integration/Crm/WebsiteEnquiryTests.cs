using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Auth;
using Mostrar.Application.Crm;
using Mostrar.Application.Paging;
using Mostrar.Application.Records;
using Mostrar.Application.Website;
using Mostrar.Domain.Common;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Masters;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;
using Mostrar.Tests.Integration.Auth;
using Mostrar.Tests.Integration.Database;

namespace Mostrar.Tests.Integration.Crm;

/// <summary>
/// Task 1.5 "Done when": a post from the website form creates a lead with source = Website, assigned to the default person.
/// Also: the key is required, spam-trap posts save nothing, a known open mobile becomes a note, the first Owner gets the lead
/// when nobody is chosen, and an existing customer is named in the notes. Every test runs on both databases.
/// </summary>
[Collection(DatabasesGroup.Name)]
public class WebsiteEnquiryTests(DatabasesFixture databases)
{
    private const string Path = "/api/public/enquiries";
    private static readonly DateOnly Today = IndiaTime.DateOf(DateTime.UtcNow);

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Website_enquiry_creates_a_lead_for_the_default_person(DatabaseProvider provider)
    {
        var company = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);
        using var sales = await SignInAsync(api, company.Salesperson);
        using var site = api.CreateClient();

        // Settings → Website: Owner only by default; no key until one is made.
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.GetAsync(Uri("/api/settings/website"))).StatusCode);
        var settings = (await owner.GetFromJsonAsync<WebsiteSettingsDto>(Uri("/api/settings/website")))!;
        Assert.Null(settings.EnquiryKey);
        var key = await NewKeyAsync(owner);
        settings = await SaveAsync(owner, new SaveWebsiteSettingsRequest(company.Salesperson.Id, (await owner.GetFromJsonAsync<WebsiteSettingsDto>(Uri("/api/settings/website")))!.Version));
        Assert.Equal(company.Salesperson.Id, settings.LeadsUserId);

        // No key, a wrong key or a key in the wrong case: refused.
        Assert.Equal(HttpStatusCode.Unauthorized, (await PostAsync(site, null, Enquiry("9847011111"))).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await PostAsync(site, "not-the-key", Enquiry("9847011111"))).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await PostAsync(site, Flip(key), Enquiry("9847011111"))).StatusCode);

        // A bad phone is a field error; the spam trap answers 204 and saves nothing.
        using (var bad = await PostAsync(site, key, Enquiry("12345")))
        {
            Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
            Assert.Contains("phone", (await bad.Content.ReadFromJsonAsync<ValidationProblemDetails>())!.Errors.Keys);
        }

        Assert.Equal(HttpStatusCode.NoContent, (await PostAsync(site, key, Enquiry("9847011111") with { Website = "http://spam" })).StatusCode);
        Assert.Equal(0, (await LeadsAsync(owner)).Total);

        // The real post: a Website lead for the chosen person, due today, details in the notes; the store box was blank.
        Assert.Equal(HttpStatusCode.NoContent, (await PostAsync(site, key, Enquiry("+91 98470 11111"))).StatusCode);
        var row = Assert.Single((await LeadsAsync(sales)).Items);
        Assert.Equal("Website", row.Source);
        var lead = (await sales.GetFromJsonAsync<LeadDto>(Uri($"/api/leads/{row.Id}")))!;
        Assert.Equal(("R. Kumar", "R. Kumar", "9847011111", "New", "33"), (lead.BusinessName, lead.ContactName, lead.Mobile, lead.Status, lead.StateCode));
        Assert.Equal(company.Salesperson.Id, lead.AssignedToId);
        Assert.Equal(Today, lead.NextFollowUpDate);
        Assert.Null(lead.CreatedBy);
        Assert.Equal("Website enquiry\nProject: New showroom\nInterested in: Necklace busts, Trays\nFour counters, gold finish.", lead.Notes);
        Assert.StartsWith("LD/", lead.Number, StringComparison.Ordinal);

        // The same mobile again: no second lead, a note on the first one instead.
        Assert.Equal(HttpStatusCode.NoContent, (await PostAsync(site, key, Enquiry("9847011111") with { Shop = "Kumar Jewellers", Msg = "Also need trays." })).StatusCode);
        Assert.Equal(1, (await LeadsAsync(owner)).Total);
        var activity = (await sales.GetFromJsonAsync<ActivityPageDto>(Uri($"/api/records/lead/{lead.Id}/activity")))!;
        Assert.StartsWith("Website enquiry again from R. Kumar.", activity.Items[0].Text, StringComparison.Ordinal);
        Assert.EndsWith("Also need trays.", activity.Items[0].Text, StringComparison.Ordinal);
        Assert.Equal("Website enquiry", activity.Items[^1].Text);

        // A new key: the old one stops working.
        var newKey = await NewKeyAsync(owner);
        Assert.NotEqual(key, newKey);
        Assert.Equal(HttpStatusCode.Unauthorized, (await PostAsync(site, key, Enquiry("9847022222"))).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await PostAsync(site, newKey, Enquiry("9847022222"))).StatusCode);

        // The browser's pre-check from the website is answered for this endpoint only.
        using var check = new HttpRequestMessage(HttpMethod.Options, Uri(Path));
        check.Headers.Add("Origin", "https://www.mostrarpack.com");
        check.Headers.Add("Access-Control-Request-Method", "POST");
        check.Headers.Add("Access-Control-Request-Headers", "content-type,x-api-key");
        using var answer = await site.SendAsync(check);
        Assert.Equal(HttpStatusCode.NoContent, answer.StatusCode);
        Assert.Equal("*", answer.Headers.GetValues("Access-Control-Allow-Origin").Single());
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Goes_to_the_first_owner_and_names_an_existing_customer(DatabaseProvider provider)
    {
        var company = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);
        using var site = api.CreateClient();
        var key = await NewKeyAsync(owner);

        // An existing customer's mobile, and the Website source deleted: the lead still comes in, to the Owner.
        using (var created = await owner.PostAsJsonAsync(Uri("/api/customers"), new NewCustomerRequest(
            new SaveCustomerRequest("Lakshmi Gold", null, null, "12 Main Road", null, "Coimbatore", null, "33", null, 0, null, true, null),
            new SaveContactRequest("Mr Raju", null, "9847033333", null, true, null), null)))
        {
            Assert.Equal(HttpStatusCode.OK, created.StatusCode);
        }

        await using (var db = await databases.CreateContextAsync(provider))
        {
            await db.MasterItems.IgnoreQueryFilters().Where(m => m.CompanyId == company.CompanyId && m.List == MasterList.LeadSource && m.Name == "Website")
                .ExecuteUpdateAsync(s => s.SetProperty(m => m.IsDeleted, true));
        }

        Assert.Equal(HttpStatusCode.NoContent, (await PostAsync(site, key, Enquiry("9847033333") with { Shop = "Lakshmi Gold, Tiruppur" })).StatusCode);
        var row = Assert.Single((await LeadsAsync(owner)).Items);
        Assert.Equal("Website", row.Source);
        var lead = (await owner.GetFromJsonAsync<LeadDto>(Uri($"/api/leads/{row.Id}")))!;
        Assert.Equal(company.Owner.Id, lead.AssignedToId);
        Assert.Equal("Lakshmi Gold, Tiruppur", lead.BusinessName);
        Assert.StartsWith("Existing customer CU/", lead.Notes, StringComparison.Ordinal);
        Assert.Contains("– Lakshmi Gold\nWebsite enquiry", lead.Notes, StringComparison.Ordinal);
    }

    private static WebsiteEnquiryRequest Enquiry(string phone) =>
        new("R. Kumar", null, phone, "New showroom", ["Necklace busts", "Trays"], "Four counters, gold finish.", null);

    private static string Flip(string key) => new([.. key.Select(c => char.IsUpper(c) ? char.ToLowerInvariant(c) : char.ToUpperInvariant(c))]);

    private static async Task<HttpResponseMessage> PostAsync(HttpClient client, string? key, WebsiteEnquiryRequest request)
    {
        using var message = new HttpRequestMessage(HttpMethod.Post, Uri(Path)) { Content = JsonContent.Create(request) };
        if (key is not null)
        {
            message.Headers.Add("X-Api-Key", key);
        }

        return await client.SendAsync(message);
    }

    private static async Task<string> NewKeyAsync(HttpClient owner)
    {
        using var response = await owner.PostAsync(Uri("/api/settings/website/enquiry-key"), null);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var key = (await response.Content.ReadFromJsonAsync<WebsiteSettingsDto>())!.EnquiryKey!;
        Assert.Equal(32, key.Length);
        return key;
    }

    private static async Task<WebsiteSettingsDto> SaveAsync(HttpClient owner, SaveWebsiteSettingsRequest request)
    {
        using var response = await owner.PutAsJsonAsync(Uri("/api/settings/website"), request);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<WebsiteSettingsDto>())!;
    }

    private static async Task<PagedResult<LeadListItemDto>> LeadsAsync(HttpClient client) =>
        (await client.GetFromJsonAsync<PagedResult<LeadListItemDto>>(Uri("/api/leads?status=all")))!;

    private async Task<TestCompany> SetUpAsync(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var db = await databases.CreateContextAsync(provider);
        MasterSeeder.AddStartingItems(db, company.CompanyId);
        await db.SaveChangesAsync();
        return company;
    }

    private async Task<WebApplicationFactory<Program>> StartApiAsync(DatabaseProvider provider)
    {
        var settings = await databases.GetAsync(provider);
        return new TestApiFactory().WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Database:Provider", settings.Provider.ToString());
            builder.UseSetting("Database:ConnectionString", settings.ConnectionString);
            builder.UseSetting("Auth:SignInPerMinute", "1000");
            builder.UseSetting("Website:EnquiriesPerHour", "1000");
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
