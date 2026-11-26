using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Testing;
using Mostrar.Application.Auth;
using Mostrar.Application.Crm;
using Mostrar.Application.Design;
using Mostrar.Application.Paging;
using Mostrar.Application.Records;
using Mostrar.Domain.Common;
using Mostrar.Domain.Identity;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;
using Mostrar.Tests.Integration.Auth;
using Mostrar.Tests.Integration.Database;

namespace Mostrar.Tests.Integration.Design;

/// <summary>
/// Task D.2 "Done when": a salesperson enters the 3 CMR walls, the front and the entrance in mm; it saves as a draft; they
/// see only their own designs. Plus the lead moving to Requirement taken, wall ids kept on save, opening checks, new
/// revision, stale version and delete. Both databases.
/// </summary>
[Collection(DatabasesGroup.Name)]
public class ShopDesignsTests(DatabasesFixture databases)
{
    private static readonly DateOnly Today = IndiaTime.DateOf(DateTime.UtcNow);

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Walls_openings_scope_and_revisions(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using (var db = await databases.CreateContextAsync(provider))
        {
            MasterSeeder.AddStartingItems(db, company.CompanyId);
            await db.SaveChangesAsync();
        }

        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);
        using var sales = await SignInAsync(api, company.Salesperson);
        var lead = await LeadAsync(sales, "CMR Jewellery", "9847012345");

        // The CMR first floor: right wall A, back wall B (with the waiting area), left wall C, and the front with the entrance.
        var created = await SendAsync<ShopDesignDto>(sales, HttpMethod.Post, "/api/site-designs", new SaveShopDesignRequest(null, lead.Id, null, "First floor", null, null,
        [
            Wall(null, "A", 18760),
            Wall(null, "B", 6200, new SaveShopOpeningRequest(null, "Gap", "Waiting area", 1500, 2400, 0, null)),
            Wall(null, "C", 18760),
            Wall(null, "Front", 6200, new SaveShopOpeningRequest(null, "Entrance", null, 2100, 2000, 0, 2400)),
        ], null));
        Assert.Equal(("SD/0001", "A", "Draft", "First floor"), (created.Number, created.Revision, created.Status, created.FloorName));
        Assert.Equal(["A", "B", "C", "Front"], created.Walls.Select(w => w.Name));
        Assert.All(created.Walls, w => Assert.Equal((3000, 90), (w.HeightMm, w.CornerDegrees)));
        Assert.Equal(("Entrance", 2100, 2000, (int?)2400), (created.Walls[3].Openings[0].Type, created.Walls[3].Openings[0].FromLeftMm, created.Walls[3].Openings[0].WidthMm, created.Walls[3].Openings[0].HeightMm));
        Assert.Equal(company.Salesperson.Id, created.AssignedToId);
        Assert.True(created.CanEdit && created.CanRevise);
        Assert.False(created.CanDelete); // Salesperson has no Delete right
        Assert.Equal("RequirementTaken", (await sales.GetFromJsonAsync<LeadDto>(Uri($"/api/leads/{lead.Id}")))!.Status);
        var leadLines = (await sales.GetFromJsonAsync<ActivityPageDto>(Uri($"/api/records/lead/{lead.Id}/activity")))!.Items.Select(a => a.Text);
        Assert.Contains("New → Requirement taken (SD/0001 shop design made)", leadLines);

        // Openings must fit inside the wall and not overlap (field errors beside the opening).
        await ExpectFieldErrorAsync(sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"), Save(created) with
        {
            Walls = [Wall(null, "A", 5000, new SaveShopOpeningRequest(null, "Door", null, 4500, 900, 0, 2100))],
        }), "walls[0].openings[0]");
        await ExpectFieldErrorAsync(sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"), Save(created) with
        {
            Walls = [Wall(null, "A", 5000, new SaveShopOpeningRequest(null, "Door", null, 100, 900, 0, 2100), new SaveShopOpeningRequest(null, "Window", null, 800, 900, 1000, 900))],
        }), "walls[0].openings[1]");

        // Edit: B renamed and its opening removed, a fifth wall added; existing walls keep their ids.
        var walls = Save(created).Walls.ToList();
        walls[1] = walls[1] with { Name = "Back wall", Openings = [] };
        walls.Add(Wall(null, "Pillar box", 600));
        var edited = await SendAsync<ShopDesignDto>(sales, HttpMethod.Put, $"/api/site-designs/{created.Id}", Save(created) with { Walls = walls });
        Assert.Equal(created.Walls.Select(w => w.Id), edited.Walls.Take(4).Select(w => w.Id));
        Assert.Equal("Back wall", edited.Walls[1].Name);
        Assert.Empty(edited.Walls[1].Openings);
        Assert.Equal(5, edited.Walls.Count);
        Assert.Equal(created.Walls[3].Openings[0].Id, edited.Walls[3].Openings[0].Id);
        Assert.Equal(HttpStatusCode.Conflict, (await sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"), Save(created))).StatusCode);

        // The Owner's design for a customer is not in the salesperson's list and cannot be opened by them.
        var customer = await SendAsync<CustomerDto>(owner, HttpMethod.Post, "/api/customers", new NewCustomerRequest(
            new SaveCustomerRequest("Lalitha Jewels", null, null, "MG Road", null, "Thrissur", null, "32", null, 30, null, true, null),
            new SaveContactRequest("Mr Suresh Menon", "Proprietor", "9847012399", null, true, null),
            new SaveShowroomRequest("Main showroom", "MG Road", null, "Thrissur", null, "32", null, null, null)));
        var theirs = await SendAsync<ShopDesignDto>(owner, HttpMethod.Post, "/api/site-designs", new SaveShopDesignRequest(customer.Id, null, null, "Ground floor", null, null,
            [Wall(null, "A", 4000)], null));
        Assert.Equal("SD/0002", theirs.Number);
        Assert.Equal([created.Id], (await ListAsync(sales, "/api/site-designs")).Items.Select(d => d.Id));
        Assert.Equal(2, (await ListAsync(owner, "/api/site-designs")).Total);
        Assert.Equal(HttpStatusCode.NotFound, (await sales.GetAsync(Uri($"/api/site-designs/{theirs.Id}"))).StatusCode);

        // New revision: B copies the walls and openings (new ids); A is superseded and locked; the list shows only B.
        var revB = await SendAsync<ShopDesignDto>(sales, HttpMethod.Post, $"/api/site-designs/{created.Id}/new-revision", new ShopDesignActionRequest(edited.Version));
        Assert.Equal(("SD/0001", "B", "Draft"), (revB.Number, revB.Revision, revB.Status));
        Assert.Equal(edited.Walls.Select(w => (w.Name, w.LengthMm, w.Openings.Count)), revB.Walls.Select(w => (w.Name, w.LengthMm, w.Openings.Count)));
        Assert.DoesNotContain(revB.Walls[0].Id, edited.Walls.Select(w => w.Id));
        Assert.Equal(["A", "B"], revB.Revisions.Select(r => r.Revision));
        var revA = (await sales.GetFromJsonAsync<ShopDesignDto>(Uri($"/api/site-designs/{created.Id}")))!;
        Assert.Equal("Superseded", revA.Status);
        Assert.False(revA.CanEdit || revA.CanRevise);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"), Save(revA))).StatusCode);
        Assert.Equal([revB.Id], (await ListAsync(sales, "/api/site-designs")).Items.Select(d => d.Id));
        Assert.Equal(2, (await ListAsync(sales, "/api/site-designs?status=all")).Total);

        // Only the Owner deletes; deleting B makes A the working revision again; the letter B is not given again.
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.DeleteAsync(Uri($"/api/site-designs/{revB.Id}"))).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync(Uri($"/api/site-designs/{revB.Id}"))).StatusCode);
        revA = (await sales.GetFromJsonAsync<ShopDesignDto>(Uri($"/api/site-designs/{created.Id}")))!;
        Assert.Equal("Draft", revA.Status);
        var revC = await SendAsync<ShopDesignDto>(sales, HttpMethod.Post, $"/api/site-designs/{created.Id}/new-revision", new ShopDesignActionRequest(revA.Version));
        Assert.Equal("C", revC.Revision);
    }

    private static SaveShopWallRequest Wall(long? id, string name, int length, params SaveShopOpeningRequest[] openings) =>
        new(id, name, length, 3000, 90, openings);

    private static SaveShopDesignRequest Save(ShopDesignDto d) =>
        new(null, null, d.ShowroomId, d.FloorName, d.AssignedToId, d.Notes,
            [.. d.Walls.Select(w => new SaveShopWallRequest(w.Id, w.Name, w.LengthMm, w.HeightMm, w.CornerDegrees,
                [.. w.Openings.Select(o => new SaveShopOpeningRequest(o.Id, o.Type, o.Name, o.FromLeftMm, o.WidthMm, o.FromFloorMm, o.HeightMm))]))],
            d.Version);

    private static async Task<LeadDto> LeadAsync(HttpClient client, string name, string mobile)
    {
        var source = (await client.GetFromJsonAsync<LeadOptionsDto>(Uri("/api/leads/options")))!.Sources[0].Id;
        return await SendAsync<LeadDto>(client, HttpMethod.Post, "/api/leads",
            new SaveLeadRequest(source, name, "Mr Raju", mobile, null, "Coimbatore", "33", null, null, Today.AddDays(1), null));
    }

    private static async Task<T> SendAsync<T>(HttpClient client, HttpMethod method, string path, object body)
    {
        using var message = new HttpRequestMessage(method, Uri(path)) { Content = JsonContent.Create(body, body.GetType()) };
        using var response = await client.SendAsync(message);
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<T>())!;
    }

    private static async Task<PagedResult<ShopDesignListItemDto>> ListAsync(HttpClient client, string path) =>
        (await client.GetFromJsonAsync<PagedResult<ShopDesignListItemDto>>(Uri(path)))!;

    private static async Task ExpectFieldErrorAsync(Task<HttpResponseMessage> call, string field)
    {
        using var response = await call;
        Assert.True(response.StatusCode == HttpStatusCode.BadRequest, await response.Content.ReadAsStringAsync());
        Assert.Contains(field, (await response.Content.ReadFromJsonAsync<ValidationProblemDetails>())!.Errors.Keys, StringComparer.OrdinalIgnoreCase);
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
