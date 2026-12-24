using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Mostrar.Application.Auth;
using Mostrar.Application.Paging;
using Mostrar.Application.Settings;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Masters;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;
using Mostrar.Tests.Integration.Auth;
using Mostrar.Tests.Integration.Database;

namespace Mostrar.Tests.Integration.Settings;

/// <summary>
/// Task 0.10 "Done when": every list can be added to, edited and switched off; an item in use cannot be deleted.
/// Also GST rates (% locked once used), HSN/SAC codes and the rounding rule. Every test runs on both databases.
/// </summary>
[Collection(DatabasesGroup.Name)]
public class TaxAndListsTests(DatabasesFixture databases)
{
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Owner_adds_edits_reorders_switches_off_and_deletes_list_items(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using (var db = await databases.CreateContextAsync(provider, new TestUser(company.Owner.Id, company.CompanyId)))
        {
            MasterSeeder.AddStartingItems(db, company.CompanyId);
            await db.SaveChangesAsync();
        }

        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);

        var lists = (await owner.GetFromJsonAsync<List<MasterListDto>>(Uri("/api/settings/lists")))!;
        Assert.Equal(11, lists.Count);
        Assert.Equal(6, lists.Single(l => l.Key == "Unit").ActiveCount);
        Assert.Equal(7, lists.Single(l => l.Key == "LeadSource").ActiveCount);
        Assert.DoesNotContain(lists, l => l.Key == "Transporter"); // nothing used it (task F.51)

        // Every list takes new items; codes are stored in capitals; a name may not repeat (any case).
        foreach (var list in lists)
        {
            var added = await AddAsync(owner, list.Key, new SaveMasterItemRequest($"Test {list.Name}", "t1", true, null));
            Assert.Equal("T1", added.Code);
        }

        using (var twice = await owner.PostAsJsonAsync(Uri("/api/settings/lists/finish/items"), new SaveMasterItemRequest("VELVET", null, true, null)))
        {
            Assert.Equal(HttpStatusCode.BadRequest, twice.StatusCode);
            Assert.Contains("name", (await twice.Content.ReadFromJsonAsync<ValidationProblemDetails>())!.Errors.Keys);
        }

        Assert.Equal(HttpStatusCode.NotFound, (await owner.GetAsync(Uri("/api/settings/lists/nothing/items"))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await owner.GetAsync(Uri("/api/settings/lists/3/items"))).StatusCode);

        // New items go last. Edit and switch off.
        var finishes = await ItemsAsync(owner, "Finish", includeInactive: false);
        Assert.Equal(["Velvet", "Suede", "Leatherette", "Marble print", "Test Finishes"], finishes.Select(f => f.Name));
        var suede = finishes[1];
        using (var edit = await owner.PutAsJsonAsync(Uri($"/api/settings/lists/Finish/items/{suede.Id}"), new SaveMasterItemRequest("Suede fabric", "sue", false, suede.Version)))
        {
            Assert.Equal(HttpStatusCode.OK, edit.StatusCode);
        }

        Assert.Equal(HttpStatusCode.Conflict,
            (await owner.PutAsJsonAsync(Uri($"/api/settings/lists/Finish/items/{suede.Id}"), new SaveMasterItemRequest("Suede", null, true, suede.Version))).StatusCode);
        Assert.DoesNotContain(await ItemsAsync(owner, "Finish", includeInactive: false), f => f.Id == suede.Id);
        Assert.Contains(await ItemsAsync(owner, "Finish", includeInactive: true), f => f.Name == "Suede fabric" && !f.IsActive && f.Code == "SUE");

        // Up/down arrows: with switched-off items hidden, Leatherette swaps with Velvet (Suede is off).
        var leatherette = finishes[2];
        var moved = await MoveAsync(owner, "Finish", leatherette.Id, new MoveMasterItemRequest("up", false));
        Assert.Equal(["Leatherette", "Velvet", "Marble print", "Test Finishes"], moved.Select(f => f.Name));
        moved = await MoveAsync(owner, "Finish", leatherette.Id, new MoveMasterItemRequest("up", false)); // already first
        Assert.Equal("Leatherette", moved[0].Name);
        moved = await MoveAsync(owner, "Finish", leatherette.Id, new MoveMasterItemRequest("down", true));
        Assert.Equal(["Suede fabric", "Leatherette", "Velvet", "Marble print", "Test Finishes"], moved.Select(f => f.Name)); // Leatherette, Suede (off), Velvet… before
        Assert.Equal([1, 2, 3, 4, 5], moved.Select(f => f.SortOrder));

        // An unused item can be deleted; its name can be used again afterwards.
        var test = moved[^1];
        Assert.False(test.InUse);
        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync(Uri($"/api/settings/lists/Finish/items/{test.Id}"))).StatusCode);
        await AddAsync(owner, "Finish", new SaveMasterItemRequest("Test Finishes", null, true, null));

        // Search by name or code.
        Assert.Equal(["Suede fabric"], (await owner.GetFromJsonAsync<List<MasterItemDto>>(Uri("/api/settings/lists/Finish/items?search=SUE&includeInactive=true")))!.Select(f => f.Name));
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task An_item_in_use_can_only_be_switched_off(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var api = (await StartApiAsync(provider)).WithWebHostBuilder(builder =>
            builder.ConfigureTestServices(services => services.AddScoped<IUsageCheck<MasterItem>, EverythingIsUsed>()));
        using var owner = await SignInAsync(api, company.Owner);

        var unit = await AddAsync(owner, "Unit", new SaveMasterItemRequest("Box", null, true, null));
        Assert.True((await ItemsAsync(owner, "Unit", includeInactive: false)).Single().InUse);

        using (var delete = await owner.DeleteAsync(Uri($"/api/settings/lists/Unit/items/{unit.Id}")))
        {
            Assert.Equal(HttpStatusCode.UnprocessableEntity, delete.StatusCode);
        }

        using var off = await owner.PutAsJsonAsync(Uri($"/api/settings/lists/Unit/items/{unit.Id}"), new SaveMasterItemRequest("Box", null, false, unit.Version));
        Assert.Equal(HttpStatusCode.OK, off.StatusCode);
        Assert.False((await off.Content.ReadFromJsonAsync<MasterItemDto>())!.IsActive);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Gst_rate_percent_locks_once_an_hsn_code_uses_it(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);

        var three = await PostAsync<TaxRateDto>(owner, "/api/settings/tax/rates", new SaveTaxRateRequest(3m, true, null));
        Assert.Equal("GST 3%", three.Name);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsJsonAsync(Uri("/api/settings/tax/rates"), new SaveTaxRateRequest(3m, true, null))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsJsonAsync(Uri("/api/settings/tax/rates"), new SaveTaxRateRequest(101m, true, null))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsJsonAsync(Uri("/api/settings/tax/rates"), new SaveTaxRateRequest(0.125m, true, null))).StatusCode);

        // Unused: the % can change.
        using (var change = await owner.PutAsJsonAsync(Uri($"/api/settings/tax/rates/{three.Id}"), new SaveTaxRateRequest(0.25m, true, three.Version)))
        {
            Assert.Equal(HttpStatusCode.OK, change.StatusCode);
            three = (await change.Content.ReadFromJsonAsync<TaxRateDto>())!;
            Assert.Equal("GST 0.25%", three.Name);
        }

        // An HSN code points at it: now in use.
        var hsn = await PostAsync<HsnCodeDto>(owner, "/api/settings/tax/hsn", new SaveHsnCodeRequest("7113 19", "Gold jewellery", three.Id, true, null));
        Assert.Equal("711319", hsn.Code);
        Assert.False(hsn.IsService);
        Assert.Equal("GST 0.25%", hsn.DefaultTaxRateName);
        Assert.True((await RatesAsync(owner)).Single(r => r.Id == three.Id).InUse);

        Assert.Equal(HttpStatusCode.UnprocessableEntity,
            (await owner.PutAsJsonAsync(Uri($"/api/settings/tax/rates/{three.Id}"), new SaveTaxRateRequest(3m, true, three.Version))).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.DeleteAsync(Uri($"/api/settings/tax/rates/{three.Id}"))).StatusCode);

        // Switching off is always allowed; a switched-off rate cannot be chosen for another code.
        using (var off = await owner.PutAsJsonAsync(Uri($"/api/settings/tax/rates/{three.Id}"), new SaveTaxRateRequest(0.25m, false, three.Version)))
        {
            Assert.Equal(HttpStatusCode.OK, off.StatusCode);
        }

        Assert.Equal(HttpStatusCode.BadRequest,
            (await owner.PostAsJsonAsync(Uri("/api/settings/tax/hsn"), new SaveHsnCodeRequest("7117", "Imitation jewellery", three.Id, true, null))).StatusCode);

        // Once the HSN code is deleted, the rate is free again and can be deleted.
        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync(Uri($"/api/settings/tax/hsn/{hsn.Id}"))).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync(Uri($"/api/settings/tax/rates/{three.Id}"))).StatusCode);
        Assert.DoesNotContain(await RatesAsync(owner), r => r.Id == three.Id);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Hsn_codes_are_checked_searched_and_filtered(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);
        var eighteen = await PostAsync<TaxRateDto>(owner, "/api/settings/tax/rates", new SaveTaxRateRequest(18m, true, null));

        using (var bad = await owner.PostAsJsonAsync(Uri("/api/settings/tax/hsn"), new SaveHsnCodeRequest("48A9", "", null, true, null)))
        {
            var errors = (await bad.Content.ReadFromJsonAsync<ValidationProblemDetails>())!.Errors.Keys;
            Assert.Contains("code", errors);
            Assert.Contains("description", errors);
        }

        await PostAsync<HsnCodeDto>(owner, "/api/settings/tax/hsn", new SaveHsnCodeRequest("4819", "Paper boxes and cartons", eighteen.Id, true, null));
        var sac = await PostAsync<HsnCodeDto>(owner, "/api/settings/tax/hsn", new SaveHsnCodeRequest("995468", "Installation services", eighteen.Id, true, null));
        Assert.True(sac.IsService);
        var furniture = await PostAsync<HsnCodeDto>(owner, "/api/settings/tax/hsn", new SaveHsnCodeRequest("9403", "Display furniture", null, true, null));
        Assert.Equal(HttpStatusCode.BadRequest,
            (await owner.PostAsJsonAsync(Uri("/api/settings/tax/hsn"), new SaveHsnCodeRequest("4819", "Again", null, true, null))).StatusCode);

        using (var off = await owner.PutAsJsonAsync(Uri($"/api/settings/tax/hsn/{furniture.Id}"), new SaveHsnCodeRequest("9403", "Display furniture", null, false, furniture.Version)))
        {
            Assert.Equal(HttpStatusCode.OK, off.StatusCode);
        }

        var active = (await owner.GetFromJsonAsync<PagedResult<HsnCodeDto>>(Uri("/api/settings/tax/hsn")))!;
        Assert.Equal(["4819", "995468"], active.Items.Select(h => h.Code));
        var all = (await owner.GetFromJsonAsync<PagedResult<HsnCodeDto>>(Uri("/api/settings/tax/hsn?includeInactive=true&sort=-code")))!;
        Assert.Equal(["995468", "9403", "4819"], all.Items.Select(h => h.Code));
        var found = (await owner.GetFromJsonAsync<PagedResult<HsnCodeDto>>(Uri("/api/settings/tax/hsn?search=INSTALL")))!;
        Assert.Equal("995468", Assert.Single(found.Items).Code);
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Rounding_rule_is_saved_and_only_the_right_roles_reach_the_screens(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);

        var rounding = (await owner.GetFromJsonAsync<RoundingDto>(Uri("/api/settings/tax/rounding")))!;
        Assert.Equal("NearestRupee", rounding.Rule);
        using (var save = await owner.PutAsJsonAsync(Uri("/api/settings/tax/rounding"), new SaveRoundingRequest("None", rounding.Version)))
        {
            Assert.Equal(HttpStatusCode.OK, save.StatusCode);
        }

        Assert.Equal("None", (await owner.GetFromJsonAsync<RoundingDto>(Uri("/api/settings/tax/rounding")))!.Rule);
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PutAsJsonAsync(Uri("/api/settings/tax/rounding"), new SaveRoundingRequest("NearestRupee", rounding.Version))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PutAsJsonAsync(Uri("/api/settings/tax/rounding"), new SaveRoundingRequest("Up", rounding.Version))).StatusCode);

        using var sales = await SignInAsync(api, company.Salesperson);
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.GetAsync(Uri("/api/settings/lists"))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.GetAsync(Uri("/api/settings/tax/rates"))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden,
            (await sales.PostAsJsonAsync(Uri("/api/settings/lists/Unit/items"), new SaveMasterItemRequest("Box", null, true, null))).StatusCode);
    }

    private sealed class EverythingIsUsed : IUsageCheck<MasterItem>
    {
        public Task<IReadOnlySet<long>> FindUsedAsync(IReadOnlyCollection<long> ids, CancellationToken cancellationToken) =>
            Task.FromResult<IReadOnlySet<long>>(ids.ToHashSet());
    }

    private static async Task<MasterItemDto> AddAsync(HttpClient client, string list, SaveMasterItemRequest request) =>
        await PostAsync<MasterItemDto>(client, $"/api/settings/lists/{list}/items", request);

    private static async Task<List<MasterItemDto>> ItemsAsync(HttpClient client, string list, bool includeInactive) =>
        (await client.GetFromJsonAsync<List<MasterItemDto>>(Uri($"/api/settings/lists/{list}/items?includeInactive={includeInactive}")))!;

    private static async Task<List<TaxRateDto>> RatesAsync(HttpClient client) =>
        (await client.GetFromJsonAsync<List<TaxRateDto>>(Uri("/api/settings/tax/rates")))!;

    private static async Task<List<MasterItemDto>> MoveAsync(HttpClient client, string list, long id, MoveMasterItemRequest request)
    {
        using var response = await client.PostAsJsonAsync(Uri($"/api/settings/lists/{list}/items/{id}/move"), request);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<List<MasterItemDto>>())!;
    }

    private static async Task<T> PostAsync<T>(HttpClient client, string path, object request)
    {
        using var response = await client.PostAsJsonAsync(Uri(path), request);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<T>())!;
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
