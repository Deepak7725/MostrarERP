using System.Net;
using System.Net.Http.Json;
using ClosedXML.Excel;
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
using Mostrar.Infrastructure.Identity;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;
using Mostrar.Tests.Integration.Auth;
using Mostrar.Tests.Integration.Database;

namespace Mostrar.Tests.Integration.Crm;

/// <summary>
/// Task 1.4 "Done when": converting a lead creates or links a customer and marks the lead Won; GSTIN is validated and the
/// state is read from it. Plus scope, contacts, showrooms, matches, export and search. Every test runs on both databases.
/// </summary>
[Collection(DatabasesGroup.Name)]
public class CustomersTests(DatabasesFixture databases)
{
    private const string Gstin = "33ABCDE1234F1Z7"; // valid check digit (our sample PDFs use ...Z5, which is not)
    private static readonly DateOnly Today = IndiaTime.DateOf(DateTime.UtcNow);

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Customers_are_numbered_scoped_and_read_the_state_from_the_gstin(DatabaseProvider provider)
    {
        var (company, other) = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);
        using var sales = await SignInAsync(api, company.Salesperson);
        using var sales2 = await SignInAsync(api, other);
        using var accounts = await SignInAsync(api, company.Accounts);

        Assert.False((await sales.GetFromJsonAsync<CustomerOptionsDto>(Uri("/api/customers/options")))!.CanAssign);
        Assert.True((await owner.GetFromJsonAsync<CustomerOptionsDto>(Uri("/api/customers/options")))!.CanAssign);

        // "Assigned to" offers only people who can handle leads: Owner and Salesperson, not Accounts (live walk-through, 1 Dec 2026).
        var people = (await owner.GetFromJsonAsync<CustomerOptionsDto>(Uri("/api/customers/options")))!.People.Select(p => p.Id).ToList();
        Assert.Contains(company.Owner.Id, people);
        Assert.Contains(company.Salesperson.Id, people);
        Assert.DoesNotContain(company.Accounts.Id, people);
        Assert.Equal(people, (await owner.GetFromJsonAsync<LeadOptionsDto>(Uri("/api/leads/options")))!.People.Select(p => p.Id));

        // The state comes from the GSTIN (even when the form sent another), the PAN too; the code is CU/0001.
        var mine = await CreateAsync(sales, New("Ruby Jewels", "9847012345", Gstin) with { Customer = Details("Ruby Jewels", Gstin) with { StateCode = "29", AssignedToId = company.Owner.Id } });
        Assert.Equal("CU/0001", mine.Code);
        Assert.Equal("33", mine.StateCode);
        Assert.Equal("ABCDE1234F", mine.Pan);
        Assert.Equal(company.Salesperson.Id, mine.AssignedToId);
        var contact = Assert.Single(mine.Contacts);
        Assert.True(contact.IsPrimary);
        Assert.Equal("9847012345", contact.Mobile);
        Assert.Empty(mine.Showrooms);

        var theirs = await CreateAsync(owner, New("Gold Palace", "9847099999") with { Customer = Details("Gold Palace") with { AssignedToId = other.Id } });
        Assert.Equal("CU/0002", theirs.Code);
        Assert.Equal(other.Id, theirs.AssignedToId);

        Assert.Equal(["Ruby Jewels"], (await ListAsync(sales, "/api/customers")).Items.Select(c => c.BusinessName));
        Assert.Equal(["Gold Palace"], (await ListAsync(sales2, "/api/customers")).Items.Select(c => c.BusinessName));
        Assert.Equal(2, (await ListAsync(owner, "/api/customers")).Total);
        Assert.Equal(2, (await ListAsync(accounts, "/api/customers")).Total);
        Assert.Equal(HttpStatusCode.NotFound, (await sales.GetAsync(Uri($"/api/customers/{theirs.Id}"))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await sales.GetAsync(Uri($"/api/records/customer/{theirs.Id}/activity"))).StatusCode);
        using (var refused = await accounts.PostAsJsonAsync(Uri("/api/customers"), New("X", "9847000000")))
        {
            Assert.Equal(HttpStatusCode.Forbidden, refused.StatusCode);
        }

        // A salesperson's edit keeps the customer with them; a stale version is refused.
        using (var edit = await sales.PutAsJsonAsync(Uri($"/api/customers/{mine.Id}"), Save(mine) with { AssignedToId = other.Id, PaymentTermDays = 45 }))
        {
            Assert.Equal(HttpStatusCode.OK, edit.StatusCode);
            var saved = (await edit.Content.ReadFromJsonAsync<CustomerDto>())!;
            Assert.Equal(company.Salesperson.Id, saved.AssignedToId);
            Assert.Equal(45, saved.PaymentTermDays);
        }

        using (var stale = await sales.PutAsJsonAsync(Uri($"/api/customers/{mine.Id}"), Save(mine)))
        {
            Assert.Equal(HttpStatusCode.Conflict, stale.StatusCode);
            Assert.Contains("\"code\":\"stale\"", await stale.Content.ReadAsStringAsync(), StringComparison.Ordinal); // task F.48
        }

        // Field checks: GSTIN check digit, PAN against GSTIN, payment terms, state, mobile.
        await ExpectFieldErrorAsync(sales.PostAsJsonAsync(Uri("/api/customers"), New("A", "9847000001", "33ABCDE1234F1Z5")), "customer.gstin");
        await ExpectFieldErrorAsync(sales.PostAsJsonAsync(Uri("/api/customers"), New("A", "9847000001") with { Customer = Details("A") with { PaymentTermDays = 400 } }), "customer.paymentTermDays");
        await ExpectFieldErrorAsync(sales.PostAsJsonAsync(Uri("/api/customers"), New("A", "123")), "contact.mobile");
        await ExpectFieldErrorAsync(sales.PostAsJsonAsync(Uri("/api/customers"), New("", "9847000001")), "customer.businessName");
        using (var badPan = await sales.PostAsJsonAsync(Uri("/api/customers"), New("A", "9847000001", Gstin) with { Customer = Details("A", Gstin) with { Pan = "ZZZZZ9999Z" } }))
        {
            Assert.Equal(HttpStatusCode.UnprocessableEntity, badPan.StatusCode);
        }

        // Another company sees nothing.
        var stranger = await TestCompany.CreateAsync(databases, provider);
        using var strangerOwner = await SignInAsync(api, stranger.Owner);
        Assert.Equal(0, (await ListAsync(strangerOwner, "/api/customers?showInactive=true")).Total);
        Assert.Equal(HttpStatusCode.NotFound, (await strangerOwner.GetAsync(Uri($"/api/customers/{mine.Id}"))).StatusCode);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Converting_a_lead_creates_or_links_a_customer_and_marks_it_won(DatabaseProvider provider)
    {
        var (company, other) = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);
        using var sales = await SignInAsync(api, company.Salesperson);
        using var sales2 = await SignInAsync(api, other);
        using var accounts = await SignInAsync(api, company.Accounts);
        var source = (await sales.GetFromJsonAsync<LeadOptionsDto>(Uri("/api/leads/options")))!.Sources[0].Id;

        var lead = await CreateLeadAsync(sales, source, "Ruby Jewels", "9847012345");
        Assert.True(lead.CanConvert);
        Assert.Null(lead.CustomerId);

        // Nothing matches yet; accounts cannot convert.
        Assert.Empty((await sales.GetFromJsonAsync<List<CustomerMatchDto>>(Uri("/api/customers/matches?mobile=9847012345")))!);
        using (var refused = await accounts.PostAsJsonAsync(Uri($"/api/leads/{lead.Id}/convert"), new ConvertLeadRequest(null, New("Ruby Jewels", "9847012345"), lead.Version)))
        {
            Assert.Equal(HttpStatusCode.Forbidden, refused.StatusCode);
        }

        // Convert to a new customer: customer, primary contact and first showroom in one go; the lead is Won and linked.
        var request = new ConvertLeadRequest(null, New("Ruby Jewels", "9847012345", Gstin, showroom: true), lead.Version);
        var result = await ConvertAsync(sales, lead.Id, request);
        Assert.Equal("CU/0001", result.Code);
        var customer = (await sales.GetFromJsonAsync<CustomerDto>(Uri($"/api/customers/{result.CustomerId}")))!;
        Assert.Equal("Ruby Jewels", customer.BusinessName);
        Assert.Equal("Mr Raju", Assert.Single(customer.Contacts).Name);
        Assert.Equal("Ruby Jewels - Town Hall", Assert.Single(customer.Showrooms).Name);

        var won = (await sales.GetFromJsonAsync<LeadDto>(Uri($"/api/leads/{lead.Id}")))!;
        Assert.Equal("Won", won.Status);
        Assert.Equal(customer.Id, won.CustomerId);
        Assert.Equal("CU/0001", won.CustomerCode);
        Assert.False(won.CanConvert);
        Assert.Null(won.NextFollowUpDate);
        var leadLines = (await sales.GetFromJsonAsync<ActivityPageDto>(Uri($"/api/records/lead/{lead.Id}/activity?take=20")))!.Items;
        Assert.Contains(leadLines, a => a.Kind == "StatusChange" && a.Text.Contains("→ Won", StringComparison.Ordinal) && a.Text.Contains("CU/0001", StringComparison.Ordinal));
        var customerLines = (await sales.GetFromJsonAsync<ActivityPageDto>(Uri($"/api/records/customer/{customer.Id}/activity?take=20")))!.Items;
        Assert.Contains(customerLines, a => a.Text.Contains(lead.Number, StringComparison.Ordinal));
        Assert.Equal(lead.Number, Assert.Single((await sales.GetFromJsonAsync<List<CustomerLeadDto>>(Uri($"/api/customers/{customer.Id}/leads")))!).Number);

        // A Won lead cannot be converted again or moved by hand.
        using (var again = await sales.PostAsJsonAsync(Uri($"/api/leads/{lead.Id}/convert"), new ConvertLeadRequest(null, New("Ruby Jewels", "9847012345"), won.Version)))
        {
            Assert.Equal(HttpStatusCode.UnprocessableEntity, again.StatusCode);
        }

        // The same mobile or GSTIN is now a match, shown with its name; another person's customer cannot be opened or linked.
        var byMobile = Assert.Single((await sales.GetFromJsonAsync<List<CustomerMatchDto>>(Uri("/api/customers/matches?mobile=%2B91%2098470%2012345")))!);
        Assert.Equal("Mobile", byMobile.MatchedOn);
        Assert.True(byMobile.CanOpen);
        Assert.Equal("Mobile and GSTIN", Assert.Single((await sales.GetFromJsonAsync<List<CustomerMatchDto>>(Uri($"/api/customers/matches?mobile=9847012345&gstin={Gstin}")))!).MatchedOn);
        Assert.Equal("GSTIN", Assert.Single((await owner.GetFromJsonAsync<List<CustomerMatchDto>>(Uri($"/api/customers/matches?gstin={Gstin.ToLowerInvariant()}")))!).MatchedOn);
        Assert.Empty((await sales.GetFromJsonAsync<List<CustomerMatchDto>>(Uri($"/api/customers/matches?mobile=9847012345&gstin={Gstin}&exceptId={customer.Id}")))!);
        Assert.Empty((await sales.GetFromJsonAsync<List<CustomerMatchDto>>(Uri("/api/customers/matches?mobile=12")))!);
        var seenByOther = Assert.Single((await sales2.GetFromJsonAsync<List<CustomerMatchDto>>(Uri("/api/customers/matches?mobile=9847012345")))!);
        Assert.False(seenByOther.CanOpen);

        // Link a second lead to the existing customer: no new customer, the lead is Won.
        var second = await CreateLeadAsync(sales, source, "Ruby Jewels Thrissur", "9847012345");
        var linked = await ConvertAsync(sales, second.Id, new ConvertLeadRequest(customer.Id, null, second.Version));
        Assert.Equal(customer.Id, linked.CustomerId);
        Assert.Equal(2, (await sales.GetFromJsonAsync<List<CustomerLeadDto>>(Uri($"/api/customers/{customer.Id}/leads")))!.Count);
        Assert.Equal(1, (await ListAsync(sales, "/api/customers")).Total);

        // Another salesperson cannot link to a customer they cannot see, nor convert someone else's lead.
        var third = await CreateLeadAsync(sales2, source, "Gold Palace", "9847099999");
        using (var hidden = await sales2.PostAsJsonAsync(Uri($"/api/leads/{third.Id}/convert"), new ConvertLeadRequest(customer.Id, null, third.Version)))
        {
            Assert.Equal(HttpStatusCode.NotFound, hidden.StatusCode);
        }

        using (var notYours = await sales.PostAsJsonAsync(Uri($"/api/leads/{third.Id}/convert"), new ConvertLeadRequest(null, New("Gold Palace", "9847099999"), third.Version)))
        {
            Assert.Equal(HttpStatusCode.NotFound, notYours.StatusCode);
        }

        // Neither request: refused; a bad customer form creates nothing and leaves the lead open (one save).
        await ExpectFieldErrorAsync(sales2.PostAsJsonAsync(Uri($"/api/leads/{third.Id}/convert"), new ConvertLeadRequest(null, null, third.Version)), "existingCustomerId");
        await ExpectFieldErrorAsync(sales2.PostAsJsonAsync(Uri($"/api/leads/{third.Id}/convert"), new ConvertLeadRequest(null, New("Gold Palace", "123"), third.Version)), "newCustomer.contact.mobile");
        Assert.Equal("New", (await sales2.GetFromJsonAsync<LeadDto>(Uri($"/api/leads/{third.Id}")))!.Status);
        Assert.Equal(1, (await ListAsync(owner, "/api/customers")).Total);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Contacts_showrooms_switch_off_export_and_search(DatabaseProvider provider)
    {
        var (company, _) = await SetUpAsync(provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);
        using var sales = await SignInAsync(api, company.Salesperson);

        var customer = await CreateAsync(sales, New("Ruby Jewels", "9847012345"));
        var id = customer.Id;

        // A second contact can take over as primary; there is always exactly one primary.
        var withTwo = await SendAsync<CustomerDto>(sales, HttpMethod.Post, $"/api/customers/{id}/contacts", new SaveContactRequest("Mrs Rani", "Manager", "98470 55555", "Rani@Example.com", true, null));
        Assert.Equal(["Mrs Rani"], withTwo.Contacts.Where(c => c.IsPrimary).Select(c => c.Name));
        Assert.Equal("rani@example.com", withTwo.Contacts[0].Email);
        Assert.Equal("9847055555", withTwo.Contacts[0].Mobile);
        var raju = withTwo.Contacts.Single(c => c.Name == "Mr Raju");
        var edited = await SendAsync<CustomerDto>(sales, HttpMethod.Put, $"/api/customers/{id}/contacts/{raju.Id}", new SaveContactRequest("Mr Raju K", "Owner", raju.Mobile, null, false, raju.Version));
        Assert.Contains(edited.Contacts, c => c.Name == "Mr Raju K" && !c.IsPrimary);
        Assert.Single(edited.Contacts, c => c.IsPrimary);

        // Removing the primary promotes the other; the last contact cannot be removed.
        var primary = edited.Contacts.Single(c => c.IsPrimary);
        var afterDelete = await SendAsync<CustomerDto>(sales, HttpMethod.Delete, $"/api/customers/{id}/contacts/{primary.Id}", null);
        var left = Assert.Single(afterDelete.Contacts);
        Assert.True(left.IsPrimary);
        using (var last = await sales.DeleteAsync(Uri($"/api/customers/{id}/contacts/{left.Id}")))
        {
            Assert.Equal(HttpStatusCode.UnprocessableEntity, last.StatusCode);
        }

        // Showrooms: add, edit, remove.
        var showroomRequest = new SaveShowroomRequest("Town Hall", "5 Oppanakara St", null, "Coimbatore", "641001", "33", "Mr Suresh", "9847011111", null);
        var withShowroom = await SendAsync<CustomerDto>(sales, HttpMethod.Post, $"/api/customers/{id}/showrooms", showroomRequest);
        var showroom = Assert.Single(withShowroom.Showrooms);
        var renamed = await SendAsync<CustomerDto>(sales, HttpMethod.Put, $"/api/customers/{id}/showrooms/{showroom.Id}", showroomRequest with { Name = "Town Hall 2", Version = showroom.Version });
        Assert.Equal("Town Hall 2", Assert.Single(renamed.Showrooms).Name);
        await ExpectFieldErrorAsync(sales.PostAsJsonAsync(Uri($"/api/customers/{id}/showrooms"), showroomRequest with { ContactMobile = "12" }), "contactMobile");
        Assert.Empty((await SendAsync<CustomerDto>(sales, HttpMethod.Delete, $"/api/customers/{id}/showrooms/{showroom.Id}", null)).Showrooms);

        // Switching off hides the customer from the default list (never deleted); there is no delete.
        var current = (await sales.GetFromJsonAsync<CustomerDto>(Uri($"/api/customers/{id}")))!;
        using (var off = await sales.PutAsJsonAsync(Uri($"/api/customers/{id}"), Save(current) with { IsActive = false }))
        {
            Assert.Equal(HttpStatusCode.OK, off.StatusCode);
        }

        Assert.Equal(0, (await ListAsync(sales, "/api/customers")).Total);
        Assert.Equal(1, (await ListAsync(sales, "/api/customers?showInactive=true")).Total);
        Assert.Equal(HttpStatusCode.MethodNotAllowed, (await sales.DeleteAsync(Uri($"/api/customers/{id}"))).StatusCode);

        // List search (primary contact), sort, export (owner only) and the top-bar search (any contact's mobile).
        Assert.Equal(1, (await ListAsync(sales, "/api/customers?showInactive=true&search=ruby")).Total);
        Assert.Equal(1, (await ListAsync(sales, "/api/customers?showInactive=true&search=9847012345")).Total);
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.GetAsync(Uri("/api/customers/export"))).StatusCode);
        using (var export = await owner.GetAsync(Uri("/api/customers/export?showInactive=true")))
        {
            Assert.Equal(HttpStatusCode.OK, export.StatusCode);
            using var book = new XLWorkbook(await export.Content.ReadAsStreamAsync());
            var sheet = book.Worksheet(1);
            Assert.Equal("Customer code", sheet.Cell(1, 1).GetString());
            Assert.Equal("CU/0001", sheet.Cell(2, 1).GetString());
            Assert.Equal("No", sheet.Cell(2, 8).GetString());
        }

        var hits = (await sales.GetFromJsonAsync<List<SearchGroupDto>>(Uri("/api/search?q=98470%2012345")))!;
        Assert.Equal("Ruby Jewels", Assert.Single(Assert.Single(hits).Hits).Title);
        Assert.Equal("Customers", Assert.Single((await owner.GetFromJsonAsync<List<SearchGroupDto>>(Uri("/api/search?q=CU/")))!).Group);
    }

    private static SaveCustomerRequest Details(string name, string? gstin = null) =>
        new(name, gstin, null, "12 Main Road", null, "Coimbatore", null, "33", null, 30, null, true, null);

    private static NewCustomerRequest New(string name, string mobile, string? gstin = null, bool showroom = false) =>
        new(Details(name, gstin),
            new SaveContactRequest("Mr Raju", "Owner", mobile, null, true, null),
            showroom ? new SaveShowroomRequest($"{name} - Town Hall", "5 Oppanakara St", null, "Coimbatore", null, "33", null, null, null) : null);

    private static SaveCustomerRequest Save(CustomerDto c) =>
        new(c.BusinessName, c.Gstin, c.Pan, c.AddressLine1, c.AddressLine2, c.City, c.PinCode, c.StateCode, c.AssignedToId, c.PaymentTermDays, c.Notes, c.IsActive, c.Version);

    private static async Task<CustomerDto> CreateAsync(HttpClient client, NewCustomerRequest request)
    {
        using var response = await client.PostAsJsonAsync(Uri("/api/customers"), request);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<CustomerDto>())!;
    }

    private static async Task<LeadDto> CreateLeadAsync(HttpClient client, long sourceId, string name, string mobile)
    {
        using var response = await client.PostAsJsonAsync(Uri("/api/leads"),
            new SaveLeadRequest(sourceId, name, "Mr Raju", mobile, null, "Coimbatore", "33", null, null, Today.AddDays(1), null));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<LeadDto>())!;
    }

    private static async Task<ConvertLeadResultDto> ConvertAsync(HttpClient client, long leadId, ConvertLeadRequest request) =>
        await SendAsync<ConvertLeadResultDto>(client, HttpMethod.Post, $"/api/leads/{leadId}/convert", request);

    private static async Task<T> SendAsync<T>(HttpClient client, HttpMethod method, string path, object? body)
    {
        using var message = new HttpRequestMessage(method, Uri(path));
        if (body is not null)
        {
            message.Content = JsonContent.Create(body, body.GetType());
        }

        using var response = await client.SendAsync(message);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<T>())!;
    }

    private static async Task<PagedResult<CustomerListItemDto>> ListAsync(HttpClient client, string path) =>
        (await client.GetFromJsonAsync<PagedResult<CustomerListItemDto>>(Uri(path)))!;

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
