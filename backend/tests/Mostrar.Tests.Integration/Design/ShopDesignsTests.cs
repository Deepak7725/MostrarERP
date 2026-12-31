using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Auth;
using Mostrar.Application.Crm;
using Mostrar.Application.Design;
using Mostrar.Application.Paging;
using Mostrar.Application.Records;
using Mostrar.Application.Sales;
using Mostrar.Domain.Catalogue;
using Mostrar.Domain.Common;
using Mostrar.Domain.Design;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Masters;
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
public partial class ShopDesignsTests(DatabasesFixture databases)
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

    /// <summary>
    /// Task D.6: snapshots land on the design revision as files (Accounts, view only, cannot add them); "Mark shown to customer"
    /// locks the revision, a new revision is made from it; the walk eye height is 1,600 mm until the Owner changes it (1,000–2,000).
    /// </summary>
    /// <summary>Task F.33: the answer to a first Save got lost, so the editor sends it again, perhaps with later changes.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task A_new_design_saved_again_is_not_made_twice(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using (var db = await databases.CreateContextAsync(provider))
        {
            MasterSeeder.AddStartingItems(db, company.CompanyId);
            await db.SaveChangesAsync();
        }

        await using var api = await StartApiAsync(provider);
        using var sales = await SignInAsync(api, company.Salesperson);
        using var owner = await SignInAsync(api, company.Owner);
        var lead = await LeadAsync(sales, "CMR Jewellery", "9847012345");
        var request = new SaveShopDesignRequest(null, lead.Id, null, "First floor", null, null, [Wall(null, "A", 5000)], null, ClientKey: Guid.NewGuid());

        var first = await SendAsync<ShopDesignDto>(sales, HttpMethod.Post, "/api/site-designs", request);
        var again = await SendAsync<ShopDesignDto>(sales, HttpMethod.Post, "/api/site-designs", request with { FloorName = "Ground floor", Walls = [Wall(null, "A", 5000), Wall(null, "B", 4000)] });
        Assert.Equal((first.Id, first.Number, "Ground floor", 2), (again.Id, again.Number, again.FloorName, again.Walls.Count));

        // Another person's request, or another key, makes its own.
        var others = await SendAsync<ShopDesignDto>(owner, HttpMethod.Post, "/api/site-designs", request);
        var next = await SendAsync<ShopDesignDto>(sales, HttpMethod.Post, "/api/site-designs", request with { ClientKey = Guid.NewGuid() });
        Assert.Equal(3, new[] { first.Id, others.Id, next.Id }.Distinct().Count());
    }

    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Snapshots_shown_to_customer_and_eye_height(DatabaseProvider provider)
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
        using var accounts = await SignInAsync(api, company.Accounts);
        var lead = await LeadAsync(sales, "CMR Jewellery", "9847012345");
        var design = await SendAsync<ShopDesignDto>(sales, HttpMethod.Post, "/api/site-designs", new SaveShopDesignRequest(null, lead.Id, null, "First floor", null, null,
            [Wall(null, "A", 6000), Wall(null, "Front", 6000, new SaveShopOpeningRequest(null, "Entrance", null, 2000, 2000, 0, 2400))], null));
        Assert.True(design.CanMarkShown);

        // Eye height: default 1,600 mm, in the design options too; only the libraries Edit right changes it, within 1,000–2,000.
        Assert.Equal(1600, (await sales.GetFromJsonAsync<ShopDesignOptionsDto>(Uri("/api/site-designs/options")))!.EyeHeightMm);
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.PutAsJsonAsync(Uri("/api/design/walk"), new WalkSettingsDto(1500))).StatusCode);
        await ExpectFieldErrorAsync(owner.PutAsJsonAsync(Uri("/api/design/walk"), new WalkSettingsDto(900)), "eyeHeightMm");
        Assert.Equal(1550, (await SendAsync<WalkSettingsDto>(owner, HttpMethod.Put, "/api/design/walk", new WalkSettingsDto(1550))).EyeHeightMm);
        Assert.Equal(1550, (await owner.GetFromJsonAsync<DesignLibraryDto>(Uri("/api/design/library")))!.Walk.EyeHeightMm);
        Assert.Equal(1550, (await accounts.GetFromJsonAsync<ShopDesignOptionsDto>(Uri("/api/site-designs/options")))!.EyeHeightMm);

        // Snapshot: a PNG on the revision's files; Accounts may look but not add one or mark it shown.
        Assert.Equal(HttpStatusCode.OK, await UploadSnapshotAsync(sales, design.Id));
        Assert.Equal(HttpStatusCode.Forbidden, await UploadSnapshotAsync(accounts, design.Id));
        var files = (await accounts.GetFromJsonAsync<AttachmentListDto>(Uri($"/api/records/shop-design/{design.Id}/attachments")))!.Items;
        Assert.Equal(["Snapshot 1.png"], files.Select(f => f.FileName));
        var forAccounts = (await accounts.GetFromJsonAsync<ShopDesignDto>(Uri($"/api/site-designs/{design.Id}")))!;
        Assert.False(forAccounts.CanMarkShown || forAccounts.CanEdit);
        Assert.Equal(HttpStatusCode.Forbidden, (await accounts.PostAsJsonAsync(Uri($"/api/site-designs/{design.Id}/mark-shown"), new ShopDesignActionRequest(design.Version))).StatusCode);

        // Mark shown: locked (no edit, no second mark), still revisable; the new revision is a Draft again.
        var shown = await SendAsync<ShopDesignDto>(sales, HttpMethod.Post, $"/api/site-designs/{design.Id}/mark-shown", new ShopDesignActionRequest(design.Version));
        Assert.Equal("ShownToCustomer", shown.Status);
        Assert.False(shown.CanEdit || shown.CanMarkShown);
        Assert.True(shown.CanRevise);
        Assert.Contains("Shown to the customer.", (await sales.GetFromJsonAsync<ActivityPageDto>(Uri($"/api/records/shop-design/{design.Id}/activity")))!.Items.Select(a => a.Text));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await sales.PutAsJsonAsync(Uri($"/api/site-designs/{design.Id}"), Save(shown))).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await sales.PostAsJsonAsync(Uri($"/api/site-designs/{design.Id}/mark-shown"), new ShopDesignActionRequest(shown.Version))).StatusCode);
        Assert.Contains((await sales.GetFromJsonAsync<ShopDesignOptionsDto>(Uri("/api/site-designs/options")))!.Statuses, s => s.Key == "ShownToCustomer" && s.Name == "Shown to customer");
        Assert.Equal([design.Id], (await ListAsync(sales, "/api/site-designs")).Items.Select(d => d.Id));

        var revB = await SendAsync<ShopDesignDto>(sales, HttpMethod.Post, $"/api/site-designs/{design.Id}/new-revision", new ShopDesignActionRequest(shown.Version));
        Assert.Equal(("B", "Draft"), (revB.Revision, revB.Status));
        Assert.Equal("Superseded", (await sales.GetFromJsonAsync<ShopDesignDto>(Uri($"/api/site-designs/{design.Id}")))!.Status);
    }

    private static async Task<HttpStatusCode> UploadSnapshotAsync(HttpClient client, long designId)
    {
        using var form = new MultipartFormDataContent();
        var file = new ByteArrayContent([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D, 1, 2, 3]);
        file.Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue("image/png");
        form.Add(file, "file", "Snapshot 1.png");
        using var response = await client.PostAsync(Uri($"/api/records/shop-design/{designId}/attachments"), form);
        return response.StatusCode;
    }

    /// <summary>
    /// Task D.3 "Done when": right wall A (18,760 mm) holds 12 units of 1490 mm with 42 mm pillars (418 mm left over); counter
    /// C12 is placed, turned and holds 2 boards of 572 × 559 mm. Plus field errors, ids kept, revision copy, a removed wall
    /// taking its units, and a unit type in use that can only be switched off.
    /// </summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Units_on_walls_and_free_standing(DatabaseProvider provider)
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
        var types = (await sales.GetFromJsonAsync<ShopDesignOptionsDto>(Uri("/api/site-designs/options")))!.UnitTypes;
        var showcase = types.Single(t => t.Name == "Wall showcase");
        var counter = types.Single(t => t.Name == "Counter");

        // Fill wall (done by the screen): 12 × 1490 with a 42 mm pillar between them, none after the last.
        var wallUnits = Enumerable.Range(0, 12)
            .Select(i => Unit(showcase, $"W{i + 1}", 1490, i < 11 ? 42 : 0) with { FromLeftMm = i * 1532, Name = i < 2 ? "Vessels" : "Wall showcase", TopShape = i == 0 ? "RoundArch" : null })
            .ToArray();
        var c12 = Unit(counter, "C12", 1200, 0) with { XMm = 4200, YMm = 3000, RotationDegrees = 30, BoardCount = 2, BoardLengthMm = 572, BoardWidthMm = 559, TopShape = "ShallowArch" };
        var created = await SendAsync<ShopDesignDto>(sales, HttpMethod.Post, "/api/site-designs", new SaveShopDesignRequest(null, lead.Id, null, "First floor", null, null,
        [
            Wall(null, "A", 18760) with { Units = wallUnits },
            Wall(null, "B", 6200),
            Wall(null, "C", 18760),
            Wall(null, "Front", 6200, new SaveShopOpeningRequest(null, "Entrance", null, 2100, 2000, 0, 2400)),
        ], null, [c12]));
        var a = created.Walls[0];
        Assert.Equal(12, a.Units.Count);
        Assert.Equal(418, a.LengthMm - (a.Units[^1].FromLeftMm + a.Units[^1].WidthMm));
        Assert.Equal(("Vessels", "W1", 750, "400,800"), (a.Units[0].Name, a.Units[0].Code, a.Units[0].BaseHeightMm, string.Join(",", a.Units[0].ShelfHeights)));
        var free = Assert.Single(created.FreeUnits);
        Assert.Equal(("C12", 4200, 3000, 30, 2, (int?)572, (int?)559), (free.Code, free.XMm, free.YMm, free.RotationDegrees, free.BoardCount, free.BoardLengthMm, free.BoardWidthMm));
        Assert.Equal(0, free.FromLeftMm);

        // Task D.10: an arch on a wall showcase is kept; a counter stays flat; an unknown shape is a field error.
        Assert.Equal(("RoundArch", "Flat", "Flat"), (a.Units[0].TopShape, a.Units[1].TopShape, free.TopShape));
        await ExpectFieldErrorAsync(sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"), Save(created) with { FreeUnits = [c12 with { TopShape = "Gothic" }] }),
            "freeUnits[0].topShape");

        // Task D.11: a wall unit hangs as a hexagon; a counter stays on the floor; From floor past 20,000 mm is a field error.
        var hung = Save(created).Walls.ToList();
        hung[0] = hung[0] with { Units = [.. hung[0].Units!.Select((u, i) => i == 2 ? u with { TopShape = "Hexagon", FromFloorMm = 1500 } : u)] };
        var saved = await SendAsync<ShopDesignDto>(sales, HttpMethod.Put, $"/api/site-designs/{created.Id}",
            Save(created) with { Walls = hung, FreeUnits = [Save(created).FreeUnits![0] with { FromFloorMm = 900 }] });
        Assert.Equal(("Hexagon", (int?)1500, (int?)null), (saved.Walls[0].Units[2].TopShape, saved.Walls[0].Units[2].FromFloorMm, saved.FreeUnits[0].FromFloorMm));
        created = saved;
        hung[0] = hung[0] with { Units = [.. Save(created).Walls[0].Units!.Select((u, i) => i == 2 ? u with { FromFloorMm = 20_001 } : u)] };
        await ExpectFieldErrorAsync(sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"), Save(created) with { Walls = hung }), "walls[0].units[2].fromFloorMm");

        // Task D.14: mirror back, lit shelves and drawers are kept; a counter has no back to mirror; drawers need 0-6 and a base.
        var fitted = Save(created).Walls.ToList();
        fitted[0] = fitted[0] with { Units = [.. fitted[0].Units!.Select((u, i) => i == 0 ? u with { MirrorBack = true, LitShelves = true, DrawerCount = 3, TopSpotlight = true } : u)] };
        saved = await SendAsync<ShopDesignDto>(sales, HttpMethod.Put, $"/api/site-designs/{created.Id}",
            Save(created) with { Walls = fitted, FreeUnits = [Save(created).FreeUnits![0] with { MirrorBack = true, LitShelves = true, DrawerCount = 2, TopSpotlight = true }] });
        Assert.Equal((true, true, 3), (saved.Walls[0].Units[0].MirrorBack, saved.Walls[0].Units[0].LitShelves, saved.Walls[0].Units[0].DrawerCount));
        Assert.Equal((false, true, 2), (saved.FreeUnits[0].MirrorBack, saved.FreeUnits[0].LitShelves, saved.FreeUnits[0].DrawerCount));
        Assert.Equal((true, false, false), (saved.Walls[0].Units[0].TopSpotlight, saved.FreeUnits[0].TopSpotlight, saved.Walls[0].Units[1].TopSpotlight)); // task D.21: wall units only
        Assert.Equal((false, false, 0), (saved.Walls[0].Units[1].MirrorBack, saved.Walls[0].Units[1].LitShelves, saved.Walls[0].Units[1].DrawerCount));
        created = saved;
        await ExpectFieldErrorAsync(sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"),
            Save(created) with { FreeUnits = [Save(created).FreeUnits![0] with { DrawerCount = 7 }] }), "freeUnits[0].drawerCount");
        await ExpectFieldErrorAsync(sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"),
            Save(created) with { FreeUnits = [Save(created).FreeUnits![0] with { BaseHeightMm = 100 }] }), "freeUnits[0].drawerCount");

        // Task E.6: Dikko rails and niche openings are kept on wall units, dropped on counters; rails 0 or 20-300 mm, openings 1-6.
        var faced = Save(created).Walls.ToList();
        faced[0] = faced[0] with { Units = [.. faced[0].Units!.Select((u, i) => i switch { 0 => u with { RailGapMm = 60 }, 1 => u with { NichesAcross = 3, NichesDown = 2 }, _ => u })] };
        saved = await SendAsync<ShopDesignDto>(sales, HttpMethod.Put, $"/api/site-designs/{created.Id}",
            Save(created) with { Walls = faced, FreeUnits = [Save(created).FreeUnits![0] with { RailGapMm = 50, NichesAcross = 2 }] });
        Assert.Equal((60, 1, 1), (saved.Walls[0].Units[0].RailGapMm, saved.Walls[0].Units[0].NichesAcross, saved.Walls[0].Units[0].NichesDown));
        Assert.Equal((0, 3, 2), (saved.Walls[0].Units[1].RailGapMm, saved.Walls[0].Units[1].NichesAcross, saved.Walls[0].Units[1].NichesDown));
        Assert.Equal((0, 1, 1), (saved.FreeUnits[0].RailGapMm, saved.FreeUnits[0].NichesAcross, saved.FreeUnits[0].NichesDown));
        created = saved;
        var badRails = Save(created).Walls.ToList();
        badRails[0] = badRails[0] with { Units = [.. badRails[0].Units!.Select((u, i) => i == 0 ? u with { RailGapMm = 10 } : u)] };
        await ExpectFieldErrorAsync(sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"), Save(created) with { Walls = badRails }), "walls[0].units[0].railGapMm");
        var badNiches = Save(created).Walls.ToList();
        badNiches[0] = badNiches[0] with { Units = [.. badNiches[0].Units!.Select((u, i) => i == 1 ? u with { NichesDown = 7 } : u)] };
        await ExpectFieldErrorAsync(sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"), Save(created) with { Walls = badNiches }), "walls[0].units[1].nichesDown");

        // Task D.15: a stepped wall unit and a tilted counter are kept; steps 2-4; the rise stays below the top; a stepped deck takes no boards.
        var decked = Save(created).Walls.ToList();
        decked[0] = decked[0] with { Units = [.. decked[0].Units!.Select((u, i) => i == 0 ? u with { DeckStyle = "Stepped", DeckSteps = 4, DeckRiseMm = 200 } : u)] };
        saved = await SendAsync<ShopDesignDto>(sales, HttpMethod.Put, $"/api/site-designs/{created.Id}",
            Save(created) with { Walls = decked, FreeUnits = [Save(created).FreeUnits![0] with { DeckStyle = "Tilted", DeckRiseMm = 80 }] });
        Assert.Equal(("Stepped", 4, 200), (saved.Walls[0].Units[0].DeckStyle, saved.Walls[0].Units[0].DeckSteps, saved.Walls[0].Units[0].DeckRiseMm));
        Assert.Equal(("Tilted", 80), (saved.FreeUnits[0].DeckStyle, saved.FreeUnits[0].DeckRiseMm));
        Assert.Equal(("Flat", 3, 60), (saved.Walls[0].Units[1].DeckStyle, saved.Walls[0].Units[1].DeckSteps, saved.Walls[0].Units[1].DeckRiseMm));
        created = saved;
        var free0 = Save(created).FreeUnits![0];
        await ExpectFieldErrorAsync(sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"),
            Save(created) with { FreeUnits = [free0 with { DeckStyle = "Stepped", DeckSteps = 5 }] }), "freeUnits[0].deckSteps");
        await ExpectFieldErrorAsync(sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"),
            Save(created) with { FreeUnits = [free0 with { DeckRiseMm = free0.HeightMm - free0.BaseHeightMm }] }), "freeUnits[0].deckRiseMm");
        await ExpectFieldErrorAsync(sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"),
            Save(created) with { FreeUnits = [free0 with { DeckStyle = "Stepped" }] }), "freeUnits[0].boardCount");

        // Task D.16: a free-standing counter goes round (as deep as wide, flat deck, no drawers); Oval on a wall showcase stays flat.
        var ovalWall = Save(created).Walls.ToList();
        ovalWall[0] = ovalWall[0] with { Units = [.. ovalWall[0].Units!.Select((u, i) => i == 1 ? u with { TopShape = "Oval" } : u)] };
        saved = await SendAsync<ShopDesignDto>(sales, HttpMethod.Put, $"/api/site-designs/{created.Id}",
            Save(created) with { Walls = ovalWall, FreeUnits = [Save(created).FreeUnits![0] with { TopShape = "Circle", DepthMm = 700, DrawerCount = 2 }] });
        Assert.Equal(("Circle", 1200, "Flat", 0), (saved.FreeUnits[0].TopShape, saved.FreeUnits[0].DepthMm, saved.FreeUnits[0].DeckStyle, saved.FreeUnits[0].DrawerCount));
        Assert.Equal("Flat", saved.Walls[0].Units[1].TopShape);
        created = saved;

        // Task D.17: the counter becomes an L of 2,400 × 1,500 with its corner on the right; an arm as wide as the other arm is long is refused.
        var ell = Save(created).FreeUnits![0] with { TopShape = "LShape", WidthMm = 2400, DepthMm = 1500, Arm1DepthMm = 600, Arm2DepthMm = 500, CornerSide = "Right", DeckStyle = "Tilted" };
        await ExpectFieldErrorAsync(sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"), Save(created) with { FreeUnits = [ell with { Arm2DepthMm = 2400 }] }),
            "freeUnits[0].arm2DepthMm");
        saved = await SendAsync<ShopDesignDto>(sales, HttpMethod.Put, $"/api/site-designs/{created.Id}", Save(created) with { FreeUnits = [ell] });
        Assert.Equal(("LShape", 2400, 1500, 600, 500, "Right", "Flat"),
            (saved.FreeUnits[0].TopShape, saved.FreeUnits[0].WidthMm, saved.FreeUnits[0].DepthMm, saved.FreeUnits[0].Arm1DepthMm, saved.FreeUnits[0].Arm2DepthMm, saved.FreeUnits[0].CornerSide, saved.FreeUnits[0].DeckStyle));
        created = saved;

        // Field errors beside the unit: boards without a size, shelves out of order.
        await ExpectFieldErrorAsync(sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"), Save(created) with { FreeUnits = [c12 with { BoardLengthMm = null }] }),
            "freeUnits[0].boardLengthMm");
        var badShelves = Save(created).Walls.ToList();
        badShelves[0] = badShelves[0] with { Units = [wallUnits[0] with { ShelfHeights = [800, 400] }] };
        await ExpectFieldErrorAsync(sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"), Save(created) with { Walls = badShelves }), "walls[0].units[0].shelfHeights");

        // Edit: the counter turns -15° (kept as 345) and keeps its id; W12 widened to take the left-over.
        var save = Save(created);
        var walls = save.Walls.ToList();
        var units = walls[0].Units!.ToList();
        units[11] = units[11] with { WidthMm = 1908 };
        walls[0] = walls[0] with { Units = units };
        var edited = await SendAsync<ShopDesignDto>(sales, HttpMethod.Put, $"/api/site-designs/{created.Id}",
            save with { Walls = walls, FreeUnits = [save.FreeUnits![0] with { RotationDegrees = -15 }] });
        Assert.Equal(created.Walls[0].Units.Select(u => u.Id), edited.Walls[0].Units.Select(u => u.Id));
        Assert.Equal(1908, edited.Walls[0].Units[11].WidthMm);
        Assert.Equal((free.Id, 345), (edited.FreeUnits[0].Id, edited.FreeUnits[0].RotationDegrees));

        // New revision copies the units onto the copied walls.
        var revB = await SendAsync<ShopDesignDto>(sales, HttpMethod.Post, $"/api/site-designs/{created.Id}/new-revision", new ShopDesignActionRequest(edited.Version));
        Assert.Equal(edited.Walls[0].Units.Select(u => (u.Code, u.FromLeftMm, u.WidthMm)), revB.Walls[0].Units.Select(u => (u.Code, u.FromLeftMm, u.WidthMm)));
        Assert.DoesNotContain(revB.Walls[0].Units[0].Id, edited.Walls[0].Units.Select(u => u.Id));
        Assert.Equal(("C12", 345, 2), (revB.FreeUnits[0].Code, revB.FreeUnits[0].RotationDegrees, revB.FreeUnits[0].BoardCount));
        Assert.Equal("RoundArch", revB.Walls[0].Units[0].TopShape);
        Assert.Equal((true, true, 3, true), (revB.Walls[0].Units[0].MirrorBack, revB.Walls[0].Units[0].LitShelves, revB.Walls[0].Units[0].DrawerCount, revB.Walls[0].Units[0].TopSpotlight));
        Assert.Equal(("Stepped", 4, 200), (revB.Walls[0].Units[0].DeckStyle, revB.Walls[0].Units[0].DeckSteps, revB.Walls[0].Units[0].DeckRiseMm));
        Assert.Equal(("LShape", 600, 500, "Right"), (revB.FreeUnits[0].TopShape, revB.FreeUnits[0].Arm1DepthMm, revB.FreeUnits[0].Arm2DepthMm, revB.FreeUnits[0].CornerSide)); // task D.17

        // Removing wall A removes its units; the counter stays.
        var noA = Save(revB) with { Walls = [.. Save(revB).Walls.Skip(1)] };
        var withoutA = await SendAsync<ShopDesignDto>(sales, HttpMethod.Put, $"/api/site-designs/{revB.Id}", noA);
        Assert.All(withoutA.Walls, w => Assert.Empty(w.Units));
        Assert.Single(withoutA.FreeUnits);

        // Task D.14: a unit type keeps the fittings new units start with; a counter type has no back to mirror.
        var fittedType = await SendAsync<UnitTypeDto>(owner, HttpMethod.Put, $"/api/design/unit-types/{showcase.Id}", new SaveUnitTypeRequest(
            showcase.Name, showcase.WidthMm, showcase.HeightMm, showcase.DepthMm, showcase.BaseHeightMm, showcase.GlassHeightMm, showcase.ShelfHeights, showcase.PlanColour, true, showcase.Version,
            MirrorBack: true, LitShelves: true, DrawerCount: 4, DeckStyle: "Tilted", DeckRiseMm: 90, TopSpotlight: true));
        Assert.Equal((true, true, 4, true), (fittedType.MirrorBack, fittedType.LitShelves, fittedType.DrawerCount, fittedType.TopSpotlight));
        Assert.Equal(("Tilted", 3, 90), (fittedType.DeckStyle, fittedType.DeckSteps, fittedType.DeckRiseMm));
        var plainCounter = await SendAsync<UnitTypeDto>(owner, HttpMethod.Put, $"/api/design/unit-types/{counter.Id}", new SaveUnitTypeRequest(
            counter.Name, counter.WidthMm, counter.HeightMm, counter.DepthMm, counter.BaseHeightMm, counter.GlassHeightMm, counter.ShelfHeights, counter.PlanColour, true, counter.Version,
            MirrorBack: true, DrawerCount: 2, TopSpotlight: true));
        Assert.Equal((false, 2, false), (plainCounter.MirrorBack, plainCounter.DrawerCount, plainCounter.TopSpotlight));
        counter = plainCounter;

        // Task D.17: a counter type keeps the arms a new L starts with; an L's arm 1 must be shallower than its depth.
        await ExpectFieldErrorAsync(owner.PutAsJsonAsync(Uri($"/api/design/unit-types/{counter.Id}"), new SaveUnitTypeRequest(
            counter.Name, counter.WidthMm, counter.HeightMm, counter.DepthMm, counter.BaseHeightMm, counter.GlassHeightMm, counter.ShelfHeights, counter.PlanColour, true, counter.Version,
            Shape: "LShape", Arm1DepthMm: counter.DepthMm)), "arm1DepthMm");
        counter = await SendAsync<UnitTypeDto>(owner, HttpMethod.Put, $"/api/design/unit-types/{counter.Id}", new SaveUnitTypeRequest(
            counter.Name, counter.WidthMm, counter.HeightMm, counter.DepthMm, counter.BaseHeightMm, counter.GlassHeightMm, counter.ShelfHeights, counter.PlanColour, true, counter.Version,
            DrawerCount: 2, Arm1DepthMm: 400, Arm2DepthMm: 500, CornerSide: "Right"));
        Assert.Equal((400, 500, "Right"), (counter.Arm1DepthMm, counter.Arm2DepthMm, counter.CornerSide));
        await ExpectFieldErrorAsync(owner.PutAsJsonAsync(Uri($"/api/design/unit-types/{showcase.Id}"), new SaveUnitTypeRequest(
            showcase.Name, showcase.WidthMm, showcase.HeightMm, showcase.DepthMm, 100, showcase.GlassHeightMm, showcase.ShelfHeights, showcase.PlanColour, true, fittedType.Version,
            DrawerCount: 1)), "drawerCount");

        // A unit type in use cannot be deleted (switch it off instead); a switched-off type stays usable in the designs that have it, not in another.
        using (var response = await owner.DeleteAsync(Uri($"/api/design/unit-types/{counter.Id}")))
        {
            Assert.Equal(HttpStatusCode.UnprocessableEntity, response.StatusCode);
        }

        await SendAsync<UnitTypeDto>(owner, HttpMethod.Put, $"/api/design/unit-types/{counter.Id}", new SaveUnitTypeRequest(
            counter.Name, counter.WidthMm, counter.HeightMm, counter.DepthMm, counter.BaseHeightMm, counter.GlassHeightMm, counter.ShelfHeights, counter.PlanColour, false, counter.Version));
        var kept = await SendAsync<ShopDesignDto>(sales, HttpMethod.Put, $"/api/site-designs/{revB.Id}", Save(withoutA)); // the existing counter may keep its type
        kept = await SendAsync<ShopDesignDto>(sales, HttpMethod.Put, $"/api/site-designs/{revB.Id}", Save(kept) with { FreeUnits = [.. Save(kept).FreeUnits!, c12 with { Code = "C13" }] });
        Assert.Equal(counter.Id, kept.FreeUnits[1].UnitTypeId);
        await ExpectFieldErrorAsync(sales.PostAsJsonAsync(Uri("/api/site-designs"), new SaveShopDesignRequest(null, lead.Id, null, "Upstairs", null, null, [], null, [c12])), "freeUnits[0].unitTypeId");
    }

    /// <summary>
    /// Task D.4: theme, shop surfaces, wall thickness, a wall's own finish and a unit's backdrop and finishes are saved, checked
    /// against the palette (surface and switched off), copied to a new revision, and keep the library rows they use from being deleted.
    /// </summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Theme_surfaces_and_unit_finishes(DatabaseProvider provider)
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
        var options = (await sales.GetFromJsonAsync<ShopDesignOptionsDto>(Uri("/api/site-designs/options")))!;
        Assert.Equal(("Front", "Box", "AllRound", "Box"), (
            options.UnitTypes.Single(t => t.Name == "Wall showcase").Glass, options.UnitTypes.Single(t => t.Name == "Counter").Glass,
            options.UnitTypes.Single(t => t.Name == "High tower").Glass, options.UnitTypes.Single(t => t.Name == "Drawer unit").Glass));
        long ColourFor(string surface) => options.Colours.First(c => c.IsActive && c.UsedFor.Contains(surface)).Id;
        var floor = ColourFor("Floor");
        var wall = ColourFor("Wall");
        var cabinet = ColourFor("Cabinet");
        var board = ColourFor("Board");
        var notForFloor = options.Colours.First(c => !c.UsedFor.Contains("Floor")).Id;
        var theme = await SendAsync<DesignThemeDto>(owner, HttpMethod.Post, "/api/design/themes", new SaveDesignThemeRequest("Gold and beige", null, null, true, null));
        var showcase = options.UnitTypes.Single(t => t.Name == "Wall showcase");

        var request = new SaveShopDesignRequest(null, lead.Id, null, "First floor", null, null,
            [Wall(null, "A", 6000) with { Units = [Unit(showcase, "W1", 1490, 0) with { CabinetColourId = cabinet, BoardColourId = board }], ColourId = wall }, Wall(null, "B", 4000), Wall(null, "C", 6000)],
            null, null, theme.Id, floor, null, wall, 115);
        var created = await SendAsync<ShopDesignDto>(sales, HttpMethod.Post, "/api/site-designs", request);
        Assert.Equal((theme.Id, floor, (long?)null, wall, 115), (created.ThemeId, created.FloorColourId, created.CeilingColourId, created.WallColourId, created.WallThicknessMm));
        Assert.Equal(wall, created.Walls[0].ColourId);
        Assert.Null(created.Walls[1].ColourId);
        Assert.Equal((cabinet, board, (long?)null), (created.Walls[0].Units[0].CabinetColourId, created.Walls[0].Units[0].BoardColourId, created.Walls[0].Units[0].ShelfColourId));

        // A colour not allowed on that surface is refused beside its field; a blank thickness keeps the saved one.
        await ExpectFieldErrorAsync(sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"), Save(created) with { FloorColourId = notForFloor }), "floorColourId");
        var units = Save(created).Walls.ToList();
        var notForBoard = options.Colours.First(c => c.IsActive && !c.UsedFor.Contains("Board")).Id;
        units[0] = units[0] with { Units = [ToSave(created.Walls[0].Units[0]) with { BoardColourId = notForBoard }] };
        await ExpectFieldErrorAsync(sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"), Save(created) with { Walls = units }), "walls[0].units[0].boardColourId");

        var kept = await SendAsync<ShopDesignDto>(sales, HttpMethod.Put, $"/api/site-designs/{created.Id}", Save(created) with { WallThicknessMm = null });
        Assert.Equal(115, kept.WallThicknessMm);

        // A switched-off colour stays where it was picked, but cannot be picked again elsewhere.
        var cab = options.Colours.Single(c => c.Id == cabinet);
        await SendAsync<PaletteColourDto>(owner, HttpMethod.Put, $"/api/design/colours/{cabinet}",
            new SavePaletteColourRequest(cab.Name, cab.Code, cab.Material, cab.Hex, cab.UsedFor, cab.CatalogueOptionId, false, cab.Version));
        kept = await SendAsync<ShopDesignDto>(sales, HttpMethod.Put, $"/api/site-designs/{created.Id}", Save(kept));
        var again = Save(kept).Walls.ToList();
        again[0] = again[0] with { Units = [ToSave(kept.Walls[0].Units[0]) with { ShelfColourId = cabinet }] };
        await ExpectFieldErrorAsync(sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"), Save(kept) with { Walls = again }), "walls[0].units[0].shelfColourId");

        // Task D.18: a fluted stretch is saved; a stretch past the wall end is refused (D.20 dropped the ceiling features).
        var finished = Save(kept).Walls.ToList();
        finished[1] = finished[1] with { PanelStyle = "Fluted", PanelFromLeftMm = 500, PanelWidthMm = 3000, PanelSizeMm = 50 };
        kept = await SendAsync<ShopDesignDto>(sales, HttpMethod.Put, $"/api/site-designs/{created.Id}", Save(kept) with { Walls = finished });
        Assert.Equal(("Fluted", 500, 3000, 50), (kept.Walls[1].PanelStyle, kept.Walls[1].PanelFromLeftMm, kept.Walls[1].PanelWidthMm, kept.Walls[1].PanelSizeMm));
        Assert.Equal("None", kept.Walls[0].PanelStyle);
        var tooLong = Save(kept).Walls.ToList();
        tooLong[1] = tooLong[1] with { PanelWidthMm = 3600 };
        await ExpectFieldErrorAsync(sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"), Save(kept) with { Walls = tooLong }), "walls[1].panelWidthMm");

        // Task D.19: tile checks, border and inlay need the second floor colour; saved and copied.
        await ExpectFieldErrorAsync(sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"), Save(kept) with { FloorBorderMm = 300 }), "floorAccentColourId");
        await ExpectFieldErrorAsync(sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"), Save(kept) with { FloorTileMm = 100, FloorAccentColourId = floor }), "floorTileMm");
        kept = await SendAsync<ShopDesignDto>(sales, HttpMethod.Put, $"/api/site-designs/{created.Id}", Save(kept) with
        {
            FloorTileMm = 600, FloorBorderMm = 300, FloorInlayMm = 1800, FloorAccentColourId = floor,
        });
        Assert.Equal((600, 300, 1800, (long?)floor), (kept.FloorTileMm, kept.FloorBorderMm, kept.FloorInlayMm, kept.FloorAccentColourId));

        // A new revision copies the look.
        var revB = await SendAsync<ShopDesignDto>(sales, HttpMethod.Post, $"/api/site-designs/{created.Id}/new-revision", new ShopDesignActionRequest(kept.Version));
        Assert.Equal((theme.Id, floor, wall, 115, (long?)wall, (long?)cabinet), (revB.ThemeId, revB.FloorColourId, revB.WallColourId, revB.WallThicknessMm, revB.Walls[0].ColourId, revB.Walls[0].Units[0].CabinetColourId));
        Assert.Equal((600, 300, 1800, (long?)floor), (revB.FloorTileMm, revB.FloorBorderMm, revB.FloorInlayMm, revB.FloorAccentColourId));
        Assert.Equal(("Fluted", 3000), (revB.Walls[1].PanelStyle, revB.Walls[1].PanelWidthMm));

        // Library rows a design uses cannot be deleted.
        foreach (var path in new[] { $"/api/design/themes/{theme.Id}", $"/api/design/colours/{floor}" })
        {
            using var response = await owner.DeleteAsync(Uri(path));
            Assert.Equal(HttpStatusCode.UnprocessableEntity, response.StatusCode);
        }
    }

    /// <summary>
    /// Task E.10: a plan picture is stored on a Draft (pictures only; a PDF is turned into a picture by the screen), placed with
    /// Save, read back only through the signed-in endpoint, copied to a new revision, refused on a locked revision, and removed by a save without it.
    /// </summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Plan_picture_to_trace_from(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using (var db = await databases.CreateContextAsync(provider))
        {
            MasterSeeder.AddStartingItems(db, company.CompanyId);
            await db.SaveChangesAsync();
        }

        await using var api = await StartApiAsync(provider);
        using var sales = await SignInAsync(api, company.Salesperson);
        var lead = await LeadAsync(sales, "CMR Plan", "9847012399");
        var created = await SendAsync<ShopDesignDto>(sales, HttpMethod.Post, "/api/site-designs",
            new SaveShopDesignRequest(null, lead.Id, null, "First floor", null, null, [Wall(null, "A", 6000), Wall(null, "B", 4000), Wall(null, "C", 6000)], null)
            with { PlanPicture = new PlanPictureDto(12.5m, -300, -200, 90m, true) });
        Assert.Null(created.PlanPicture); // no file yet

        byte[] png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D, 1, 2, 3];
        Assert.Equal(HttpStatusCode.BadRequest, await UploadPlanAsync(sales, created.Id, "%PDF-1.7 plan"u8.ToArray(), "plan.pdf"));
        Assert.Equal(HttpStatusCode.OK, await UploadPlanAsync(sales, created.Id, png, "plan.png"));
        var withPicture = (await sales.GetFromJsonAsync<ShopDesignDto>(Uri($"/api/site-designs/{created.Id}")))!;
        Assert.Equal(new PlanPictureDto(12.5m, -300, -200, 90m, true), withPicture.PlanPicture);
        Assert.Equal(png, await sales.GetByteArrayAsync(Uri($"/api/site-designs/{created.Id}/plan-picture")));

        // Saved with its place; a scale out of range is refused beside the field.
        var placed = await SendAsync<ShopDesignDto>(sales, HttpMethod.Put, $"/api/site-designs/{created.Id}",
            Save(withPicture) with { PlanPicture = new PlanPictureDto(8.123456m, 100, 50, -12.5m, false) });
        Assert.Equal(new PlanPictureDto(8.123456m, 100, 50, -12.5m, false), placed.PlanPicture);
        await ExpectFieldErrorAsync(sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"), Save(placed) with { PlanPicture = new PlanPictureDto(5000m, 0, 0, 0, true) }), "planPicture.mmPerPx");

        // A new revision keeps the picture; the old one is locked.
        var revB = await SendAsync<ShopDesignDto>(sales, HttpMethod.Post, $"/api/site-designs/{created.Id}/new-revision", new ShopDesignActionRequest(placed.Version));
        Assert.Equal(placed.PlanPicture, revB.PlanPicture);
        Assert.Equal(png, await sales.GetByteArrayAsync(Uri($"/api/site-designs/{revB.Id}/plan-picture")));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await UploadPlanAsync(sales, created.Id, png, "plan.png"));

        // Saving without it removes it from that revision only.
        var removed = await SendAsync<ShopDesignDto>(sales, HttpMethod.Put, $"/api/site-designs/{revB.Id}", Save(revB) with { PlanPicture = null });
        Assert.Null(removed.PlanPicture);
        using (var gone = await sales.GetAsync(Uri($"/api/site-designs/{revB.Id}/plan-picture")))
        {
            Assert.Equal(HttpStatusCode.NotFound, gone.StatusCode);
        }

        Assert.Equal(png, await sales.GetByteArrayAsync(Uri($"/api/site-designs/{created.Id}/plan-picture")));
    }

    private static async Task<HttpStatusCode> UploadPlanAsync(HttpClient client, long designId, byte[] bytes, string name)
    {
        var version = (await client.GetFromJsonAsync<ShopDesignDto>(Uri($"/api/site-designs/{designId}")))!.Version;
        using var form = new MultipartFormDataContent();
        var file = new ByteArrayContent(bytes);
        form.Add(file, "image", name);
        form.Add(new StringContent(version.ToString(System.Globalization.CultureInfo.InvariantCulture)), "version");
        using var response = await client.PutAsync(Uri($"/api/site-designs/{designId}/plan-picture"), form);
        return response.StatusCode;
    }

    /// <summary>
    /// Task D.5: props on a unit's levels are saved with the design (Auto and Manual), checked (one position per piece, an
    /// active prop for new ones), copied to a new revision, removed when left out, and keep their prop from being deleted.
    /// </summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Props_on_unit_levels(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        long propId, otherPropId;
        await using (var db = await databases.CreateContextAsync(provider))
        {
            MasterSeeder.AddStartingItems(db, company.CompanyId);
            var rate = new TaxRate(company.CompanyId, 18m, 1, true);
            var hsn = new HsnCode(company.CompanyId, "9403", "Display fixtures", null);
            db.HsnCodes.Add(hsn);
            db.TaxRates.Add(rate);
            await db.SaveChangesAsync();
            var items = await db.MasterItems.IgnoreQueryFilters().Where(m => m.CompanyId == company.CompanyId).ToListAsync();
            long Id(MasterList list, string name) => items.Single(m => m.List == list && m.Name == name).Id;
            var product = new Product("UVI-NECK", "UVI neck bust", Id(MasterList.ProductCategory, "Necklace bust"), null, Id(MasterList.Unit, "Nos"), hsn.Id, rate.Id, null);
            SetCompany(product, company.CompanyId);
            db.Products.Add(product);
            await db.SaveChangesAsync();
            var bust = new ProductVariant(product.Id, "H 30 cm", 200, 120, 300, 1000m, null, true);
            var small = new ProductVariant(product.Id, "H 23 cm", 150, 100, 230, 800m, null, true);
            SetCompany(bust, company.CompanyId);
            SetCompany(small, company.CompanyId);
            db.ProductVariants.AddRange(bust, small);
            await db.SaveChangesAsync();
            await Infrastructure.Design.DesignLibraryDefaults.EnsureAsync(db, default, company.CompanyId);
            var necklace = await db.MasterItems.IgnoreQueryFilters().SingleAsync(m => m.CompanyId == company.CompanyId && m.List == MasterList.PropType && m.Name == "Necklace");
            var prop = new DesignProp(bust.Id, necklace.Id, 24);
            var other = new DesignProp(small.Id, necklace.Id, null);
            SetCompany(prop, company.CompanyId);
            SetCompany(other, company.CompanyId);
            db.DesignProps.AddRange(prop, other);
            await db.SaveChangesAsync();
            (propId, otherPropId) = (prop.Id, other.Id);
        }

        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);
        using var sales = await SignInAsync(api, company.Salesperson);
        var lead = await LeadAsync(sales, "CMR Jewellery", "9847012345");
        var options = (await sales.GetFromJsonAsync<ShopDesignOptionsDto>(Uri("/api/site-designs/options")))!;
        Assert.Contains(options.Props, p => p.Id == propId && p.DefaultPerUnit == 24);
        Assert.Contains(options.PropTypes, t => t.Name == "Necklace");
        var showcase = options.UnitTypes.Single(t => t.Name == "Wall showcase");
        var body = options.Colours.First(c => c.IsActive && c.UsedFor.Contains("Prop")).Id;

        // W5: 72 busts on shelf 1 (Auto), one piece swapped to the other prop (Manual), 2 on a board.
        var w5 = Unit(showcase, "W5", 2400, 0) with
        {
            BoardCount = 1, BoardLengthMm = 572, BoardWidthMm = 559,
            Placements = [
                new SaveShopPlacementRequest(null, propId, 1, 0, 72, null, body, MarginLeftMm: 50, GapMm: 20),
                new SaveShopPlacementRequest(null, otherPropId, 1, 0, 1, [new PiecePositionDto(-300, 40)]),
                new SaveShopPlacementRequest(null, propId, 0, 1, 2),
            ],
        };
        var request = new SaveShopDesignRequest(null, lead.Id, null, "First floor", null, null,
            [Wall(null, "A", 6000) with { Units = [w5] }, Wall(null, "B", 4000), Wall(null, "C", 6000)], null);
        var created = await SendAsync<ShopDesignDto>(sales, HttpMethod.Post, "/api/site-designs", request);
        var placed = created.Walls[0].Units[0].Placements;
        Assert.Equal([(propId, 1, 0, 72), (otherPropId, 1, 0, 1), (propId, 0, 1, 2)], placed.Select(p => (p.PropId, p.Shelf, p.Board, p.Quantity)));
        Assert.Null(placed[0].Positions);
        Assert.Equal(body, placed[0].BodyColourId);
        Assert.Equal([new PiecePositionDto(-300, 40)], placed[1].Positions!);
        Assert.Equal((50, null, 20), (placed[0].MarginLeftMm, placed[0].MarginRightMm, placed[0].GapMm)); // task E.7

        // One position per piece; a shelf and a board at once is refused.
        var walls = Save(created).Walls.ToList();
        var unit = walls[0].Units![0];
        walls[0] = walls[0] with { Units = [unit with { Placements = [unit.Placements![0] with { Positions = [new PiecePositionDto(0, 0)] }] }] };
        await ExpectFieldErrorAsync(sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"), Save(created) with { Walls = walls }), "walls[0].units[0].placements[0].positions");
        walls[0] = walls[0] with { Units = [unit with { Placements = [unit.Placements![0] with { Board = 1 }] }] };
        await ExpectFieldErrorAsync(sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"), Save(created) with { Walls = walls }), "walls[0].units[0].placements[0].shelf");
        walls[0] = walls[0] with { Units = [unit with { Placements = [unit.Placements![0] with { GapMm = 5001 }] }] };
        await ExpectFieldErrorAsync(sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"), Save(created) with { Walls = walls }), "walls[0].units[0].placements[0].gapMm");

        // A switched-off prop stays and may be used again in its own design, but not in another.
        await using (var db = await databases.CreateContextAsync(provider))
        {
            await db.DesignProps.IgnoreQueryFilters().Where(p => p.Id == otherPropId).ExecuteUpdateAsync(s => s.SetProperty(p => p.IsActive, false));
        }

        var kept = await SendAsync<ShopDesignDto>(sales, HttpMethod.Put, $"/api/site-designs/{created.Id}", Save(created));
        Assert.Equal(3, kept.Walls[0].Units[0].Placements.Count);
        walls = Save(kept).Walls.ToList();
        await ExpectFieldErrorAsync(sales.PostAsJsonAsync(Uri("/api/site-designs"), request), "walls[0].units[0].placements[1].propId");

        // A new revision copies the props; leaving one out removes it.
        var revB = await SendAsync<ShopDesignDto>(sales, HttpMethod.Post, $"/api/site-designs/{created.Id}/new-revision", new ShopDesignActionRequest(kept.Version));
        Assert.Equal(75, revB.Walls[0].Units[0].Placements.Sum(p => p.Quantity));
        Assert.Equal([new PiecePositionDto(-300, 40)], revB.Walls[0].Units[0].Placements[1].Positions!);
        Assert.Equal((50, 20), (revB.Walls[0].Units[0].Placements[0].MarginLeftMm, revB.Walls[0].Units[0].Placements[0].GapMm));
        walls = Save(revB).Walls.ToList();
        unit = walls[0].Units![0];
        walls[0] = walls[0] with { Units = [unit with { Placements = [unit.Placements![0]] }] };
        var trimmed = await SendAsync<ShopDesignDto>(sales, HttpMethod.Put, $"/api/site-designs/{revB.Id}", Save(revB) with { Walls = walls });
        Assert.Equal(revB.Walls[0].Units[0].Placements[0].Id, Assert.Single(trimmed.Walls[0].Units[0].Placements).Id);

        // A prop that designs use cannot be deleted.
        using var response = await owner.DeleteAsync(Uri($"/api/design/props/{propId}"));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, response.StatusCode);
    }

    /// <summary>
    /// Task D.7 "Done when": Make quotation counts props by size + colours and backdrops by their pricing; changing W5 to 60
    /// busts in a new revision shows "Design changed", and Update quotation makes v2 with the new counts, keeping the
    /// discount, the typed line and the charge.
    /// </summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Make_quotation_and_update_it_when_the_design_changes(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        long propId, smallPropId, bustVariantId, backdropId;
        await using (var db = await databases.CreateContextAsync(provider))
        {
            MasterSeeder.AddStartingItems(db, company.CompanyId);
            var rate = new TaxRate(company.CompanyId, 18m, 1, true);
            var hsn = new HsnCode(company.CompanyId, "9403", "Display fixtures", null);
            db.HsnCodes.Add(hsn);
            db.TaxRates.Add(rate);
            await db.SaveChangesAsync();
            var items = await db.MasterItems.IgnoreQueryFilters().Where(m => m.CompanyId == company.CompanyId).ToListAsync();
            long Id(MasterList list, string name) => items.Single(m => m.List == list && m.Name == name).Id;
            var product = new Product("UVI-NECK", "UVI neck bust", Id(MasterList.ProductCategory, "Necklace bust"), null, Id(MasterList.Unit, "Nos"), hsn.Id, rate.Id, null);
            SetCompany(product, company.CompanyId);
            db.Products.Add(product);
            await db.SaveChangesAsync();
            var bust = new ProductVariant(product.Id, "H 30 cm", 200, 120, 300, 1000m, null, true);
            var small = new ProductVariant(product.Id, "H 23 cm", 150, 100, 230, 800m, null, true);
            SetCompany(bust, company.CompanyId);
            SetCompany(small, company.CompanyId);
            db.ProductVariants.AddRange(bust, small);
            await db.SaveChangesAsync();
            await Infrastructure.Design.DesignLibraryDefaults.EnsureAsync(db, default, company.CompanyId);
            var necklace = await db.MasterItems.IgnoreQueryFilters().SingleAsync(m => m.CompanyId == company.CompanyId && m.List == MasterList.PropType && m.Name == "Necklace");
            var prop = new DesignProp(bust.Id, necklace.Id, 24);
            var other = new DesignProp(small.Id, necklace.Id, null);
            var backdrop = new Backdrop("Fluted beige", null, null, null, BackdropPricing.PerSqFt, 150m);
            SetCompany(prop, company.CompanyId);
            SetCompany(other, company.CompanyId);
            SetCompany(backdrop, company.CompanyId);
            db.DesignProps.AddRange(prop, other);
            db.Backdrops.Add(backdrop);
            await db.SaveChangesAsync();
            (propId, smallPropId, bustVariantId, backdropId) = (prop.Id, other.Id, bust.Id, backdrop.Id);
        }

        await using var api = await StartApiAsync(provider);
        using var sales = await SignInAsync(api, company.Salesperson);
        var lead = await LeadAsync(sales, "CMR Jewellery", "9847012345");
        var options = (await sales.GetFromJsonAsync<ShopDesignOptionsDto>(Uri("/api/site-designs/options")))!;
        var showcase = options.UnitTypes.Single(t => t.Name == "Wall showcase");
        var beige = options.Colours.First(c => c.IsActive && c.UsedFor.Contains("Prop"));

        // W5: 72 beige busts, 1 small bust, 2 plain busts on the board, a per-sq-ft backdrop. W6: 24 beige busts.
        var w5 = Unit(showcase, "W5", 2400, 42) with
        {
            BoardCount = 1, BoardLengthMm = 572, BoardWidthMm = 559, BackdropId = backdropId,
            Placements = [
                new SaveShopPlacementRequest(null, propId, 1, 0, 72, null, beige.Id),
                new SaveShopPlacementRequest(null, smallPropId, 1, 0, 1, [new PiecePositionDto(-300, 40)]),
                new SaveShopPlacementRequest(null, propId, 0, 1, 2),
            ],
        };
        var w6 = Unit(showcase, "W6", 1200, 0) with { FromLeftMm = 2442, Placements = [new SaveShopPlacementRequest(null, propId, 1, 0, 24, null, beige.Id)] };
        var design = await SendAsync<ShopDesignDto>(sales, HttpMethod.Post, "/api/site-designs",
            new SaveShopDesignRequest(null, lead.Id, null, "First floor", null, null,
                [Wall(null, "A", 6000) with { Units = [w5, w6] }, Wall(null, "B", 4000), Wall(null, "C", 6000)], null));
        Assert.True(design.CanMakeQuotation);

        var quote = await SendAsync<QuotationDto>(sales, HttpMethod.Post, $"/api/quotations/from-design/{design.Id}", new { });
        var sqft = Math.Round(2400m * (showcase.HeightMm - showcase.BaseHeightMm) / 92_903.04m, 2, MidpointRounding.AwayFromZero);
        Assert.Equal(lead.Id, quote.LeadId);
        Assert.Equal("Draft", quote.Status);
        Assert.Equal(
            [(bustVariantId, 96m), ((long?)null, 1m), (bustVariantId, 2m), (null, sqft)],
            quote.Lines.Select(l => (l.ProductVariantId, l.Quantity)).Select(x => (x.ProductVariantId == bustVariantId ? x.ProductVariantId : null, x.Quantity)));
        Assert.All(quote.Lines, l => Assert.True(l.FromDesign));
        Assert.Equal($"UVI neck bust, H 30 cm – body {beige.Name}", quote.Lines[0].Description);
        Assert.Equal(1000m, quote.Lines[0].Rate);
        Assert.StartsWith("Backdrop: Fluted beige (per sq ft", quote.Lines[3].Description);
        Assert.Equal((150m, 18m, "Sqft"), (quote.Lines[3].Rate, quote.Lines[3].GstPercent, quote.Lines[3].Unit));
        Assert.Empty(quote.Charges);
        Assert.Equal((design.Id, "A", false), (quote.ShopDesign!.Id, quote.ShopDesign.Revision, quote.ShopDesign.Changed));

        // The revision is Quoted and locked; a second tap opens the same quotation.
        var quoted = (await sales.GetFromJsonAsync<ShopDesignDto>(Uri($"/api/site-designs/{design.Id}")))!;
        Assert.Equal(("Quoted", false, false, quote.Id), (quoted.Status, quoted.CanEdit, quoted.CanMakeQuotation, quoted.Quotation!.Id));
        using (var locked = await sales.PutAsJsonAsync(Uri($"/api/site-designs/{design.Id}"), Save(quoted)))
        {
            Assert.Equal(HttpStatusCode.UnprocessableEntity, locked.StatusCode);
        }

        Assert.Equal(quote.Id, (await SendAsync<QuotationDto>(sales, HttpMethod.Post, $"/api/quotations/from-design/{design.Id}", new { })).Id);

        // Deleting a quotation (decided 3 Dec 2026): while another quotation still points at the revision it stays Quoted;
        // deleting the only one makes it a Draft again, so it can change, and Make quotation makes a new one.
        using var owner = await SignInAsync(api, company.Owner);
        var spare = await SendAsync<QuotationDto>(sales, HttpMethod.Post, "/api/quotations", new SaveQuotationRequest(null, lead.Id, null, quote.ValidTill,
            quote.PlaceOfSupply, null, null, null, [new SaveQuotationLineRequest(bustVariantId, null, null, null, 1m, null, null, 0m, null, null)], [], null));
        await using (var db = await databases.CreateContextAsync(provider, new TestUser(company.Owner.Id, company.CompanyId)))
        {
            (await db.Quotations.SingleAsync(q => q.Id == spare.Id)).LinkDesign(design.Id, "spare");
            await db.SaveChangesAsync();
        }

        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync(Uri($"/api/quotations/{spare.Id}"))).StatusCode);
        Assert.Equal("Quoted", (await sales.GetFromJsonAsync<ShopDesignDto>(Uri($"/api/site-designs/{design.Id}")))!.Status);
        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync(Uri($"/api/quotations/{quote.Id}"))).StatusCode);
        var reopened = (await sales.GetFromJsonAsync<ShopDesignDto>(Uri($"/api/site-designs/{design.Id}")))!;
        Assert.Equal(("Draft", true, true, (ShopDesignQuotationDto?)null), (reopened.Status, reopened.CanEdit, reopened.CanMakeQuotation, reopened.Quotation));
        quote = await SendAsync<QuotationDto>(sales, HttpMethod.Post, $"/api/quotations/from-design/{design.Id}", new { });
        quoted = (await sales.GetFromJsonAsync<ShopDesignDto>(Uri($"/api/site-designs/{design.Id}")))!;
        Assert.Equal(("Quoted", quote.Id), (quoted.Status, quoted.Quotation!.Id));

        // The salesperson gives 2% on the busts, adds a typed line and a charge, and sends it.
        var lines = quote.Lines.Select(ToSave).ToList();
        lines[0] = lines[0] with { DiscountPercent = 2m };
        lines.Add(new SaveQuotationLineRequest(null, "Fitting at site", null, null, 1, quote.Lines[3].UnitId, 500m, 0, quote.Lines[3].TaxRateId, null));
        var edited = await SendAsync<QuotationDto>(sales, HttpMethod.Put, $"/api/quotations/{quote.Id}", new SaveQuotationRequest(null, null, null, quote.ValidTill,
            quote.PlaceOfSupply, null, quote.Terms, null, lines, [new SaveQuotationChargeRequest("Transport", 2500m, quote.Lines[3].TaxRateId)], quote.Version));
        Assert.Equal([true, true, true, true, false], edited.Lines.Select(l => l.FromDesign));
        var sent = await SendAsync<QuotationDto>(sales, HttpMethod.Post, $"/api/quotations/{quote.Id}/send", new QuotationActionRequest(null, edited.Version));
        Assert.Equal("Sent", sent.Status);

        // A new revision with the same counts is not a change.
        var revB = await SendAsync<ShopDesignDto>(sales, HttpMethod.Post, $"/api/site-designs/{design.Id}/new-revision", new ShopDesignActionRequest(quoted.Version));
        Assert.False((await sales.GetFromJsonAsync<QuotationDto>(Uri($"/api/quotations/{quote.Id}")))!.ShopDesign!.Changed);

        // One quotation per design: Rev B points at it, and Make quotation there opens it instead of making a second one.
        Assert.Equal((quote.Id, false), (revB.Quotation!.Id, revB.CanMakeQuotation));
        Assert.Equal(quote.Id, (await SendAsync<QuotationDto>(sales, HttpMethod.Post, $"/api/quotations/from-design/{revB.Id}", new { })).Id);
        revB = (await sales.GetFromJsonAsync<ShopDesignDto>(Uri($"/api/site-designs/{revB.Id}")))!;
        Assert.Equal("Draft", revB.Status);

        // W5 changed to 60 busts: the quotation shows the banner.
        var walls = Save(revB).Walls.ToList();
        var unit = walls[0].Units![0];
        walls[0] = walls[0] with { Units = [unit with { Placements = [unit.Placements![0] with { Quantity = 60 }, .. unit.Placements.Skip(1)] }, walls[0].Units![1]] };
        await SendAsync<ShopDesignDto>(sales, HttpMethod.Put, $"/api/site-designs/{revB.Id}", Save(revB) with { Walls = walls });
        var banner = (await sales.GetFromJsonAsync<QuotationDto>(Uri($"/api/quotations/{quote.Id}")))!;
        Assert.Equal((true, true, revB.Id, "B"), (banner.ShopDesign!.Changed, banner.ShopDesign.CanUpdate, banner.ShopDesign.NewestId, banner.ShopDesign.NewestRevision));

        // Update quotation: v2 with 84 busts, the discount, typed line and charge kept; Rev B is Quoted.
        var v2 = await SendAsync<QuotationDto>(sales, HttpMethod.Post, $"/api/quotations/{quote.Id}/update-from-design", new QuotationActionRequest(null, banner.Version));
        Assert.Equal((2, "Draft"), (v2.VersionNumber, v2.Status));
        Assert.Equal([84m, 1m, 2m, sqft, 1m], v2.Lines.Select(l => l.Quantity));
        Assert.Equal((2m, 0m), (v2.Lines[0].DiscountPercent, v2.Lines[2].DiscountPercent)); // the plain busts of the same size never had it
        Assert.Null(v2.NotCarried);
        Assert.Equal("Fitting at site", v2.Lines[4].Description);
        Assert.Equal("Transport", Assert.Single(v2.Charges).Description);
        Assert.Equal((revB.Id, "B", false), (v2.ShopDesign!.Id, v2.ShopDesign.Revision, v2.ShopDesign.Changed));
        Assert.Equal("Revised", (await sales.GetFromJsonAsync<QuotationDto>(Uri($"/api/quotations/{quote.Id}")))!.Status);
        Assert.Equal("Quoted", (await sales.GetFromJsonAsync<ShopDesignDto>(Uri($"/api/site-designs/{revB.Id}")))!.Status);

        // Nothing changed since: Update is refused.
        using var again = await sales.PostAsJsonAsync(Uri($"/api/quotations/{v2.Id}/update-from-design"), new QuotationActionRequest(null, v2.Version));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, again.StatusCode);
    }

    /// <summary>
    /// Task F.47: Update from design keeps the rate, discount, HSN and GST typed on bases, trays and backdrops, takes a price
    /// changed in the design, and names what it could not keep. Then the road on: the customer's yes also accepts the 3D design,
    /// the order shows the revision quoted, and after the order is cancelled Make quotation makes the next version.
    /// </summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Hand_set_prices_survive_and_a_cancelled_order_opens_the_road_again(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        long backdropId, gst5, hsnId;
        await using (var db = await databases.CreateContextAsync(provider))
        {
            MasterSeeder.AddStartingItems(db, company.CompanyId);
            var backdrop = new Backdrop("Fluted beige", null, null, null, BackdropPricing.PerSqFt, 150m);
            SetCompany(backdrop, company.CompanyId);
            db.Backdrops.Add(backdrop);
            var five = new TaxRate(company.CompanyId, 5m, 2, true);
            var hsn = new HsnCode(company.CompanyId, "9403", "Display fixtures", null);
            db.TaxRates.AddRange(new TaxRate(company.CompanyId, 18m, 1, true), five);
            db.HsnCodes.Add(hsn);
            await db.SaveChangesAsync();
            (backdropId, gst5, hsnId) = (backdrop.Id, five.Id, hsn.Id);
        }

        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);
        using var sales = await SignInAsync(api, company.Salesperson);
        Task<QuotationDto> QuoteAsync(long id) => sales.GetFromJsonAsync<QuotationDto>(Uri($"/api/quotations/{id}"))!;
        Task<ShopDesignDto> DesignAsync(long id) => sales.GetFromJsonAsync<ShopDesignDto>(Uri($"/api/site-designs/{id}"))!;
        Task<QuotationDto> StepAsync(QuotationDto q, string action) => SendAsync<QuotationDto>(sales, HttpMethod.Post, $"/api/quotations/{q.Id}/{action}", new QuotationActionRequest(null, q.Version));

        var lead = await LeadAsync(sales, "CMR Jewellery", "9847012345");
        var options = (await sales.GetFromJsonAsync<ShopDesignOptionsDto>(Uri("/api/site-designs/options")))!;
        var counterType = options.UnitTypes.Single(t => t.Name == "Counter");
        var showcase = options.UnitTypes.Single(t => t.Name == "Wall showcase");
        var tray = new SaveShopTrayRequest(null, 1, 1, "RingSlot", 350, 250, 40, 4, 5, Rate: 50m);
        var c1 = Unit(counterType, "C1", 2000, 0) with
        {
            XMm = 3000, YMm = 2000,
            Bases = [
                new SaveShopBaseRequest(null, 0, "Rectangle", 120, 120, 80, Rate: 100m), // typed over
                new SaveShopBaseRequest(null, 0, "Rectangle", 200, 200, 50, Rate: 200m), // left alone; the design's price changes
                new SaveShopBaseRequest(null, 0, "Oval", 500, 300, 40, Rate: 300m), // typed over, then resized
                new SaveShopBaseRequest(null, 0, "Hexagon", 90, 90, 30, Rate: 10m), // two with the same text and other prices
                new SaveShopBaseRequest(null, 0, "Hexagon", 90, 90, 30, Rate: 20m),
            ],
        };
        var w1 = Unit(showcase, "W1", 1200, 0) with { BackdropId = backdropId, Trays = [tray] };
        var design = await SendAsync<ShopDesignDto>(sales, HttpMethod.Post, "/api/site-designs", new SaveShopDesignRequest(null, lead.Id, null, "First floor", null, null,
            [Wall(null, "A", 6000) with { Units = [w1] }, Wall(null, "B", 4000), Wall(null, "C", 6000)], null, [c1]));
        var quote = await SendAsync<QuotationDto>(sales, HttpMethod.Post, $"/api/quotations/from-design/{design.Id}", new { });
        SaveQuotationLineRequest Typed(QuotationLineDto l) => l switch
        {
            { Description: var d } when d.Contains("120 × 120", StringComparison.Ordinal) => ToSave(l) with { Rate = 450m, DiscountPercent = 5m, TaxRateId = gst5, HsnCodeId = hsnId },
            { Description: var d } when d.Contains("Oval", StringComparison.Ordinal) => ToSave(l) with { Rate = 999m },
            { Rate: 20m } => ToSave(l) with { DiscountPercent = 4m },
            { Description: var d } when d.StartsWith("Tray", StringComparison.Ordinal) => ToSave(l) with { Rate = 60m, DiscountPercent = 3m, TaxRateId = gst5, HsnCodeId = hsnId },
            { Description: var d } when d.StartsWith("Backdrop", StringComparison.Ordinal) => ToSave(l) with { Rate = 175m, DiscountPercent = 2m, TaxRateId = gst5, HsnCodeId = hsnId },
            _ => ToSave(l),
        };
        quote = await SendAsync<QuotationDto>(sales, HttpMethod.Put, $"/api/quotations/{quote.Id}", new SaveQuotationRequest(null, null, null, quote.ValidTill, quote.PlaceOfSupply, null,
            quote.Terms, null, [.. quote.Lines.Select(Typed)], [], quote.Version));

        // Rev B: two of the first base and two trays, another price on the second base, the oval resized, the backdrop on a second unit.
        var revB = await SendAsync<ShopDesignDto>(sales, HttpMethod.Post, $"/api/site-designs/{design.Id}/new-revision", new ShopDesignActionRequest((await DesignAsync(design.Id)).Version));
        var counter = ToSave(revB.FreeUnits[0]);
        var bases = counter.Bases!;
        var wall = ToSave(revB.Walls[0].Units[0]);
        revB = await SendAsync<ShopDesignDto>(sales, HttpMethod.Put, $"/api/site-designs/{revB.Id}", Save(revB) with
        {
            FreeUnits = [counter with { Bases = [bases[0], bases[1] with { Rate = 250m }, bases[2] with { WidthMm = 600 }, bases[3], bases[4], bases[0] with { Id = null }] }],
            Walls = [Save(revB).Walls[0] with { Units = [wall with { Trays = [wall.Trays![0] with { Count = 2 }] }, Unit(showcase, "W2", 1200, 0) with { FromLeftMm = 1300, BackdropId = backdropId }] }, .. Save(revB).Walls.Skip(1)],
        });
        quote = await StepAsync(await QuoteAsync(quote.Id), "update-from-design");
        QuotationLineDto Line(string part) => quote.Lines.Single(l => l.Description.Contains(part, StringComparison.Ordinal));
        (decimal, decimal, decimal, string?, decimal) Values(QuotationLineDto l) => (l.Quantity, l.Rate, l.DiscountPercent, l.HsnCode, l.GstPercent);
        Assert.Equal((2m, 450m, 5m, "9403", 5m), Values(Line("120 × 120")));
        Assert.Equal((2m, 60m, 3m, "9403", 5m), Values(Line("Tray:")));
        Assert.Equal((175m, 2m, "9403", 5m), (Line("Backdrop:").Rate, Line("Backdrop:").DiscountPercent, Line("Backdrop:").HsnCode, Line("Backdrop:").GstPercent));
        Assert.Contains("2 units", Line("Backdrop:").Description, StringComparison.Ordinal);
        Assert.Equal((1m, 250m, 0m, null, 18m), Values(Line("200 × 200")));
        Assert.Equal((1m, 300m, 0m, null, 18m), Values(Line("Oval")));
        Assert.Equal([(10m, 0m), (20m, 4m)], quote.Lines.Where(l => l.Description.Contains("90 × 90", StringComparison.Ordinal)).Select(l => (l.Rate, l.DiscountPercent)));
        Assert.EndsWith("kept ₹175.00, the Design library says ₹150.00", quote.NotCarried![1], StringComparison.Ordinal);
        Assert.Equal(2, quote.NotCarried.Count);
        var lost = quote.NotCarried[0];
        Assert.StartsWith("Base: Base – Oval 500 × 300 × 40 mm", lost, StringComparison.Ordinal);
        Assert.Contains("999", lost, StringComparison.Ordinal);
        Assert.Contains((await sales.GetFromJsonAsync<ActivityPageDto>(Uri($"/api/records/quotation/{quote.Id}/activity")))!.Items, x => x.Text.Contains(lost, StringComparison.Ordinal));
        Assert.Null((await QuoteAsync(quote.Id)).NotCarried);

        // The customer says yes: Rev B is accepted with it, Rev A is not.
        quote = await StepAsync(await StepAsync(quote, "send"), "customer-approved");
        async Task<bool> AcceptedAsync(long id) => (await sales.GetFromJsonAsync<ActivityPageDto>(Uri($"/api/records/shop-design/{id}/activity")))!.Items
            .Any(x => x.Text.Contains($"Customer approved quotation {quote.Number}", StringComparison.Ordinal));
        Assert.Equal((false, true), (await AcceptedAsync(design.Id), await AcceptedAsync(revB.Id)));

        var leadNow = (await sales.GetFromJsonAsync<LeadDto>(Uri($"/api/leads/{lead.Id}")))!;
        await SendAsync<ConvertLeadResultDto>(sales, HttpMethod.Post, $"/api/leads/{lead.Id}/convert", new ConvertLeadRequest(null,
            new NewCustomerRequest(new SaveCustomerRequest("CMR Jewellery", null, null, "12 Main Road", null, "Coimbatore", null, "33", null, 30, null, true, null),
                new SaveContactRequest("Mr Raju", "Owner", "9847012345", null, true, null), null), leadNow.Version));
        async Task<SalesOrderDto> OrderAsync(long quotationId) => await SendAsync<SalesOrderDto>(sales, HttpMethod.Post, $"/api/orders/from-quotation/{quotationId}",
            new ConvertToOrderRequest(Today.AddDays(30), false, null, (await QuoteAsync(quotationId)).Version));
        Task<SalesOrderDto> CancelAsync(SalesOrderDto o) => SendAsync<SalesOrderDto>(sales, HttpMethod.Post, $"/api/orders/{o.Id}/cancel", new SalesOrderActionRequest("Customer walked away", o.Version));
        var order = await OrderAsync(quote.Id);
        Assert.Equal((revB.Id, revB.Number, "B"), (order.ShopDesign!.Id, order.ShopDesign.Number, order.ShopDesign.Revision));

        // A newer revision changes nothing on the order; deleting it does not open the accepted one for changes.
        var revC = await SendAsync<ShopDesignDto>(sales, HttpMethod.Post, $"/api/site-designs/{revB.Id}/new-revision", new ShopDesignActionRequest((await DesignAsync(revB.Id)).Version));
        Assert.Equal("B", (await sales.GetFromJsonAsync<SalesOrderDto>(Uri($"/api/orders/{order.Id}")))!.ShopDesign!.Revision);
        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync(Uri($"/api/site-designs/{revC.Id}"))).StatusCode);
        var accepted = await DesignAsync(revB.Id);
        Assert.Equal(("Quoted", false, false), (accepted.Status, accepted.CanEdit, accepted.CanMakeQuotation));

        // Make quotation: opens the converted one while its order lives; after the cancel it makes the next version.
        Task<QuotationDto> MakeAsync(long designId) => SendAsync<QuotationDto>(sales, HttpMethod.Post, $"/api/quotations/from-design/{designId}", new { });
        Assert.Equal(quote.Id, (await MakeAsync(revB.Id)).Id);
        await CancelAsync(order);
        Assert.True((await DesignAsync(revB.Id)).CanMakeQuotation);
        var next = await MakeAsync(revB.Id);
        Assert.Equal((quote.Number, quote.VersionNumber + 1, "Draft"), (next.Number, next.VersionNumber, next.Status));
        Assert.Equal(next.Id, (await MakeAsync(revB.Id)).Id); // a second tap opens it

        // The same with a design that changed meanwhile: counted again.
        next = await StepAsync(await StepAsync(next, "send"), "customer-approved");
        await CancelAsync(await OrderAsync(next.Id));
        var revD = await SendAsync<ShopDesignDto>(sales, HttpMethod.Post, $"/api/site-designs/{revB.Id}/new-revision", new ShopDesignActionRequest((await DesignAsync(revB.Id)).Version));
        await SendAsync<ShopDesignDto>(sales, HttpMethod.Put, $"/api/site-designs/{revD.Id}", Save(revD) with { FreeUnits = [] });
        var last = await MakeAsync(revD.Id);
        Assert.Equal((next.VersionNumber + 1, revD.Id), (last.VersionNumber, last.ShopDesign!.Id));
        Assert.Equal(["Tray:", "Backdrop:"], last.Lines.Select(l => l.Description.Split(' ')[0]));
        Assert.Equal((60m, 175m), (last.Lines[0].Rate, last.Lines[1].Rate));
    }

    /// <summary>
    /// Review of F.47: a backdrop price is kept when the Design library's price differs, but named (typed or old: nobody can tell);
    /// lines with the same text follow their own price, never their place; a line taken out of the design is named.
    /// </summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Update_from_design_names_a_library_price_change_and_never_mixes_up_equal_lines(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        long backdropId;
        await using (var db = await databases.CreateContextAsync(provider))
        {
            MasterSeeder.AddStartingItems(db, company.CompanyId);
            var backdrop = new Backdrop("Fluted beige", null, null, null, BackdropPricing.PerPiece, 150m);
            SetCompany(backdrop, company.CompanyId);
            db.Backdrops.Add(backdrop);
            db.TaxRates.Add(new TaxRate(company.CompanyId, 18m, 1, true));
            await db.SaveChangesAsync();
            backdropId = backdrop.Id;
        }

        await using var api = await StartApiAsync(provider);
        using var sales = await SignInAsync(api, company.Salesperson);
        var lead = await LeadAsync(sales, "CMR Jewellery", "9847012345");
        var options = (await sales.GetFromJsonAsync<ShopDesignOptionsDto>(Uri("/api/site-designs/options")))!;
        SaveShopBaseRequest Hexagon(decimal rate) => new(null, 0, "Hexagon", 90, 90, 30, Rate: rate);
        var c1 = Unit(options.UnitTypes.Single(t => t.Name == "Counter"), "C1", 2000, 0) with
        {
            XMm = 3000, YMm = 2000, Bases = [Hexagon(10m), Hexagon(20m), new SaveShopBaseRequest(null, 0, "Oval", 500, 300, 40, Rate: 300m)],
        };
        var w1 = Unit(options.UnitTypes.Single(t => t.Name == "Wall showcase"), "W1", 1200, 0) with { BackdropId = backdropId };
        var design = await SendAsync<ShopDesignDto>(sales, HttpMethod.Post, "/api/site-designs", new SaveShopDesignRequest(null, lead.Id, null, "First floor", null, null,
            [Wall(null, "A", 6000) with { Units = [w1] }, Wall(null, "B", 4000), Wall(null, "C", 6000)], null, [c1]));
        var quote = await SendAsync<QuotationDto>(sales, HttpMethod.Post, $"/api/quotations/from-design/{design.Id}", new { });
        quote = await SendAsync<QuotationDto>(sales, HttpMethod.Put, $"/api/quotations/{quote.Id}", new SaveQuotationRequest(null, null, null, quote.ValidTill, quote.PlaceOfSupply, null,
            quote.Terms, null, [.. quote.Lines.Select(l => l.Rate switch { 20m => ToSave(l) with { DiscountPercent = 4m }, 300m => ToSave(l) with { Rate = 333m }, _ => ToSave(l) })], [], quote.Version));

        await using (var db = await databases.CreateContextAsync(provider))
        {
            await db.Backdrops.IgnoreQueryFilters().Where(b => b.Id == backdropId).ExecuteUpdateAsync(x => x.SetProperty(b => b.Rate, 180m));
        }

        // Rev B: the 10 rupee base and the oval go, one at 30 rupees comes; the 20 rupee base is now the first.
        var revB = await SendAsync<ShopDesignDto>(sales, HttpMethod.Post, $"/api/site-designs/{design.Id}/new-revision",
            new ShopDesignActionRequest((await sales.GetFromJsonAsync<ShopDesignDto>(Uri($"/api/site-designs/{design.Id}")))!.Version));
        var counter = ToSave(revB.FreeUnits[0]);
        await SendAsync<ShopDesignDto>(sales, HttpMethod.Put, $"/api/site-designs/{revB.Id}", Save(revB) with { FreeUnits = [counter with { Bases = [counter.Bases![1], Hexagon(30m)] }] });
        quote = (await sales.GetFromJsonAsync<QuotationDto>(Uri($"/api/quotations/{quote.Id}")))!;
        quote = await SendAsync<QuotationDto>(sales, HttpMethod.Post, $"/api/quotations/{quote.Id}/update-from-design", new QuotationActionRequest(null, quote.Version));

        Assert.Equal([(20m, 4m), (30m, 0m)], quote.Lines.Where(l => l.Description.Contains("90 × 90", StringComparison.Ordinal)).OrderBy(l => l.Rate).Select(l => (l.Rate, l.DiscountPercent)));
        Assert.Equal(150m, quote.Lines.Single(l => l.Description.StartsWith("Backdrop", StringComparison.Ordinal)).Rate);
        Assert.Equal(2, quote.NotCarried!.Count);
        Assert.Contains(quote.NotCarried, x => x.Contains("Oval", StringComparison.Ordinal) && x.Contains("333.00", StringComparison.Ordinal));
        Assert.Contains(quote.NotCarried, x => x.EndsWith("kept ₹150.00, the Design library says ₹180.00", StringComparison.Ordinal));
    }

    /// <summary>
    /// Task D.8: the three printed sheets of a CMR-like floor (wall A of 12 showcases with 42 mm pillars, W5 with 72 busts,
    /// counter C29 with 2 boards × 20 props, an Entrance on the front). Anyone who may open the design may print it; a damaged
    /// snapshot is left out. Set MOSTRAR_SHEETS_DIR to keep the PDFs for a look.
    /// </summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Printed_sheets(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        long bustId, earringId, productId;
        await using (var db = await databases.CreateContextAsync(provider))
        {
            MasterSeeder.AddStartingItems(db, company.CompanyId);
            var rate = new TaxRate(company.CompanyId, 18m, 1, true);
            var hsn = new HsnCode(company.CompanyId, "9403", "Display fixtures", null);
            db.TaxRates.Add(rate);
            db.HsnCodes.Add(hsn);
            await db.SaveChangesAsync();
            var items = await db.MasterItems.IgnoreQueryFilters().Where(m => m.CompanyId == company.CompanyId).ToListAsync();
            long Id(MasterList list, string name) => items.Single(m => m.List == list && m.Name == name).Id;
            var product = new Product("UVI-NECK", "Necklace bust", Id(MasterList.ProductCategory, "Necklace bust"), null, Id(MasterList.Unit, "Nos"), hsn.Id, rate.Id, null);
            SetCompany(product, company.CompanyId);
            db.Products.Add(product);
            await db.SaveChangesAsync();
            var bust = new ProductVariant(product.Id, "H 30 cm", 200, 120, 300, 1000m, null, true);
            var stand = new ProductVariant(product.Id, "Ear ring stand", 100, 100, 150, 400m, null, true);
            SetCompany(bust, company.CompanyId);
            SetCompany(stand, company.CompanyId);
            db.ProductVariants.AddRange(bust, stand);
            await db.SaveChangesAsync();
            await Infrastructure.Design.DesignLibraryDefaults.EnsureAsync(db, default, company.CompanyId);
            var types = await db.MasterItems.IgnoreQueryFilters().Where(m => m.CompanyId == company.CompanyId && m.List == MasterList.PropType).ToListAsync();
            var bustProp = new DesignProp(bust.Id, types.Single(t => t.Name == "Necklace").Id, null);
            var earringProp = new DesignProp(stand.Id, types.First(t => t.Name != "Necklace").Id, null);
            SetCompany(bustProp, company.CompanyId);
            SetCompany(earringProp, company.CompanyId);
            db.DesignProps.AddRange(bustProp, earringProp);
            await db.SaveChangesAsync();
            (bustId, earringId, productId) = (bustProp.Id, earringProp.Id, product.Id);
        }

        await using var api = await StartApiAsync(provider);
        using var sales = await SignInAsync(api, company.Salesperson);
        using var accounts = await SignInAsync(api, company.Accounts);
        var lead = await LeadAsync(sales, "CMR Jewellery", "9847012345");
        var options = (await sales.GetFromJsonAsync<ShopDesignOptionsDto>(Uri("/api/site-designs/options")))!;
        var showcase = options.UnitTypes.Single(t => t.Name == "Wall showcase");
        var counter = options.UnitTypes.Single(t => t.Name == "Counter");
        string[] sections = ["VESSELS", "VESSELS", "KOLUSU", "KOLUSU", "SILVER", "IVANA", "IVANA", "GIFT", "RING", "RING", "CASH COUNTER", "CASH COUNTER"];
        var wallA = Enumerable.Range(0, 12).Select(i => Unit(showcase, $"W{i + 1}", 1490, i < 11 ? 42 : 0) with
        {
            Name = sections[i],
            FromLeftMm = 100 + (i * 1532),
            Placements = i == 4 ? [new SaveShopPlacementRequest(null, bustId, 1, 0, 72)] : i == 5 ? [new SaveShopPlacementRequest(null, bustId, 0, 0, 4), new SaveShopPlacementRequest(null, earringId, 0, 0, 2)] : [],
        }).ToList();
        var c29 = Unit(counter, "C29", 1200, 0) with
        {
            XMm = 9000, YMm = 3000, BoardCount = 2, BoardLengthMm = 572, BoardWidthMm = 559,
            Placements = [new SaveShopPlacementRequest(null, earringId, 0, 1, 20), new SaveShopPlacementRequest(null, earringId, 0, 2, 20)],
        };
        var design = await SendAsync<ShopDesignDto>(sales, HttpMethod.Post, "/api/site-designs", new SaveShopDesignRequest(null, lead.Id, null, "First floor", null, null,
            [
                Wall(null, "A", 18760) with { Units = wallA },
                Wall(null, "B", 6200),
                Wall(null, "C", 18760),
                Wall(null, "Front", 6200, new SaveShopOpeningRequest(null, "Entrance", null, 2000, 2000, 0, 2400)),
            ], null, [c29], options.Themes.Count > 0 ? options.Themes[0].Id : null));

        using (var form = new MultipartFormDataContent())
        {
            var png = new ByteArrayContent(Convert.FromBase64String("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="));
            png.Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue("image/png");
            form.Add(png, "file", "Snapshot 2.png");
            using var uploaded = await sales.PostAsync(Uri($"/api/records/shop-design/{design.Id}/attachments"), form);
            Assert.Equal(HttpStatusCode.OK, uploaded.StatusCode);
        }

        Assert.Equal(HttpStatusCode.OK, await UploadSnapshotAsync(sales, design.Id)); // not a real picture: left out

        // A large snapshot is kept as a JPEG: it is on the sheet as well.
        async Task<int> PicturesAsync() => System.Text.Encoding.Latin1.GetString(await accounts.GetByteArrayAsync(Uri($"/api/site-designs/{design.Id}/sheets/DesignSheet")))
            .Split("/Subtype /Image").Length - 1;
        var before = await PicturesAsync();
        using (var form = new MultipartFormDataContent())
        {
            var jpeg = new ByteArrayContent(Convert.FromBase64String("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABsSFBcUERsXFhceHBsgKEIrKCUlKFE6PTBCYFVlZF9VXVtqeJmBanGQc1tdhbWGkJ6jq62rZ4C8ybqmx5moq6T/wAALCAAIAAgBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAABP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AI//Z"));
            form.Add(jpeg, "file", "Snapshot 3.jpg");
            using var uploaded = await sales.PostAsync(Uri($"/api/records/shop-design/{design.Id}/attachments"), form);
            Assert.Equal("image/jpeg", (await uploaded.Content.ReadFromJsonAsync<AttachmentDto>())!.ContentType);
        }

        Assert.Equal(before + 1, await PicturesAsync());

        // Task J.8: the props show their product's photo.
        using var owner = await SignInAsync(api, company.Owner);
        using (var form = new MultipartFormDataContent())
        {
            form.Add(new ByteArrayContent(Convert.FromBase64String("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABsSFBcUERsXFhceHBsgKEIrKCUlKFE6PTBCYFVlZF9VXVtqeJmBanGQc1tdhbWGkJ6jq62rZ4C8ybqmx5moq6T/wAALCAAIAAgBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAABP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AI//Z")), "file", "photo.jpg");
            using var uploaded = await owner.PostAsync(Uri($"/api/records/product/{productId}/attachments"), form);
            Assert.Equal(HttpStatusCode.OK, uploaded.StatusCode);
        }

        Assert.True(await PicturesAsync() > before + 1);

        var keep = Environment.GetEnvironmentVariable("MOSTRAR_SHEETS_DIR");
        foreach (var sheet in new[] { "WallElevation", "PropLayout", "DesignSheet" })
        {
            using var response = await accounts.GetAsync(Uri($"/api/site-designs/{design.Id}/sheets/{sheet}"));
            Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
            Assert.Equal("application/pdf", response.Content.Headers.ContentType?.MediaType);
            var pdf = await response.Content.ReadAsByteArrayAsync();
            Assert.Equal("%PDF"u8.ToArray(), pdf[..4]);
            if (sheet == "WallElevation")
            {
                Assert.Equal((12, 11), (TimesDrawn(pdf, "1,490"), TimesDrawn(pdf, "1,49042"))); // the size chain: every unit, and the pillar after it
            }

            if (keep is not null)
            {
                Directory.CreateDirectory(keep);
                await File.WriteAllBytesAsync(Path.Combine(keep, $"{provider}-{sheet}.pdf"), pdf);
            }
        }

        foreach (var unit in new[] { "Cm", "Inch" })
        {
            using var inUnit = await accounts.GetAsync(Uri($"/api/site-designs/{design.Id}/sheets/WallElevation?unit={unit}"));
            Assert.Equal(HttpStatusCode.OK, inUnit.StatusCode);
        }

        Assert.Equal(HttpStatusCode.BadRequest, (await sales.GetAsync(Uri($"/api/site-designs/{design.Id}/sheets/WallElevation?unit=Feet"))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await sales.GetAsync(Uri($"/api/site-designs/{design.Id}/sheets/Invoice"))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await sales.GetAsync(Uri($"/api/site-designs/{design.Id + 999}/sheets/WallElevation"))).StatusCode);

        // Task K.2: a counter on its own, with its props, for each kind offered.
        SaveShopUnitRequest[] counters =
        [
            Unit(showcase, "W1", 1490, 0) with
            {
                Placements = [new SaveShopPlacementRequest(null, bustId, 0, 0, 5), new SaveShopPlacementRequest(null, bustId, 1, 0, 4), new SaveShopPlacementRequest(null, earringId, 2, 0, 6)],
                LitShelves = true, ShelfLooks = [new(0, "Arch", Lit: false), new(1, "ThreeArches", DepthMm: 400), new(2, "Fluted")],
            },
            Unit(counter, "", 2000, 0) with { Placements = [new SaveShopPlacementRequest(null, earringId, 0, 0, 8)], ShelfLooks = [new ShelfLookDto(0, "ThreeArches")] },
            Unit(counter, "C2", 2000, 0) with { GlassHeightMm = 0, ShelfLooks = [new ShelfLookDto(0, "Arch")] },
        ];
        foreach (var unit in counters)
        {
            var alone = await SendAsync<ShopDesignDto>(sales, HttpMethod.Post, "/api/site-designs", new SaveShopDesignRequest(null, lead.Id, null, "Counter", null, null, [], null, [unit], IsCounter: true));
            foreach (var sheet in new[] { "WallElevation", "PropLayout", "DesignSheet" })
            {
                using var response = await sales.GetAsync(Uri($"/api/site-designs/{alone.Id}/sheets/{sheet}"));
                Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
                var pdf = await response.Content.ReadAsByteArrayAsync();
                Assert.Contains(PdfText.Of(pdf), x => x.Contains(unit.Name.ToUpperInvariant(), StringComparison.Ordinal));
                if (keep is not null)
                {
                    await File.WriteAllBytesAsync(Path.Combine(keep, $"{provider}-Alone{alone.Id}-{sheet}.pdf"), pdf);
                }
            }
        }
    }

    /// <summary>
    /// Task E.8a: bases and sub-bases on a counter's flat deck: shapes, tiers, colour and a printed design; kept on a new
    /// revision; drawn on the printed sheets; refused on a unit with boards, and a sub-base only stands on a base.
    /// </summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Bases_on_a_counter(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        long printId, propId, hsnId;
        await using (var db = await databases.CreateContextAsync(provider))
        {
            MasterSeeder.AddStartingItems(db, company.CompanyId);
            var backdrop = new Backdrop("Marble print", null, null, null, BackdropPricing.PerPiece, 500m);
            SetCompany(backdrop, company.CompanyId);
            db.Backdrops.Add(backdrop);
            var rate = new TaxRate(company.CompanyId, 18m, 1, true);
            var hsn = new HsnCode(company.CompanyId, "9403", "Display fixtures", null);
            db.TaxRates.Add(rate);
            db.HsnCodes.Add(hsn);
            await db.SaveChangesAsync();
            printId = backdrop.Id;
            hsnId = hsn.Id;

            // Task E.8c: a prop to stand on the bases.
            var items = await db.MasterItems.IgnoreQueryFilters().Where(m => m.CompanyId == company.CompanyId).ToListAsync();
            long Id(MasterList list, string name) => items.Single(m => m.List == list && m.Name == name).Id;
            var product = new Product("RING-SQ", "Ring square", Id(MasterList.ProductCategory, "Necklace bust"), null, Id(MasterList.Unit, "Nos"), hsn.Id, rate.Id, null);
            SetCompany(product, company.CompanyId);
            db.Products.Add(product);
            await db.SaveChangesAsync();
            var variant = new ProductVariant(product.Id, "5 cm", 50, 50, 50, 100m, null, true);
            SetCompany(variant, company.CompanyId);
            db.ProductVariants.Add(variant);
            await db.SaveChangesAsync();
            await Infrastructure.Design.DesignLibraryDefaults.EnsureAsync(db, default, company.CompanyId);
            var necklace = await db.MasterItems.IgnoreQueryFilters().SingleAsync(m => m.CompanyId == company.CompanyId && m.List == MasterList.PropType && m.Name == "Necklace");
            var prop = new DesignProp(variant.Id, necklace.Id, null);
            SetCompany(prop, company.CompanyId);
            db.DesignProps.Add(prop);
            await db.SaveChangesAsync();
            propId = prop.Id;
        }

        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);
        using var sales = await SignInAsync(api, company.Salesperson);
        var lead = await LeadAsync(sales, "CMR Jewellery", "9847012345");
        var options = (await sales.GetFromJsonAsync<ShopDesignOptionsDto>(Uri("/api/site-designs/options")))!;
        var counter = options.UnitTypes.Single(t => t.Name == "Counter");
        var board = options.Colours.First(c => c.IsActive && c.UsedFor.Contains("Board")).Id;
        var c1 = Unit(counter, "C1", 2000, 0) with
        {
            XMm = 3000, YMm = 2000,
            Bases = [
                new SaveShopBaseRequest(null, 0, "Round", 600, 999, 150, 3, 60, board, printId, "Top"),
                new SaveShopBaseRequest(null, 1, "Rectangle", 120, 120, 80),
                new SaveShopBaseRequest(null, 1, "Hexagon", 150, 130, 60),
                new SaveShopBaseRequest(null, 0, "Oval", 500, 300, 40, FromLeftMm: 1200), // task E.8c: moved by hand
            ],
            Placements = [ // task E.8c: props on base 1's top and on sub-base 3
                new SaveShopPlacementRequest(null, propId, 0, 0, 2, OnBase: 1),
                new SaveShopPlacementRequest(null, propId, 0, 0, 1, [new PiecePositionDto(-400, 0)], OnBase: 3),
            ],
        };
        var created = await SendAsync<ShopDesignDto>(sales, HttpMethod.Post, "/api/site-designs", new SaveShopDesignRequest(null, lead.Id, null, "First floor", null, null,
            [Wall(null, "A", 6000), Wall(null, "B", 4000), Wall(null, "C", 6000)], null, [c1]));
        var bases = created.FreeUnits[0].Bases!;
        Assert.Equal([(0, "Round", 600, 600, 3), (1, "Rectangle", 120, 120, 1), (1, "Hexagon", 150, 130, 1), (0, "Oval", 500, 300, 1)],
            bases.Select(b => (b.OnBase, b.Shape, b.WidthMm, b.DepthMm, b.Tiers))); // a round base is as deep as it is wide
        Assert.Equal((board, (long?)printId, "Top", 60), (bases[0].ColourId, bases[0].PrintBackdropId, bases[0].PrintOn, bases[0].StepMm));
        Assert.Equal(("None", (long?)null), (bases[1].PrintOn, bases[1].PrintBackdropId));
        Assert.Equal([null, null, null, 1200], bases.Select(b => b.FromLeftMm));
        Assert.Equal([1, 3], created.FreeUnits[0].Placements.Select(p => p.OnBase));

        // Refused: a sub-base on a sub-base, a printed design without its picture, a top tier too small (boards and bases may share a deck since 21 Dec 2026).
        SaveShopDesignRequest With(params SaveShopBaseRequest[] list) => Save(created) with { FreeUnits = [ToSave(created.FreeUnits[0]) with { Bases = list, Placements = [] }] };
        var saved = ToSave(created.FreeUnits[0]).Bases!;
        await ExpectFieldErrorAsync(sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"), With([.. saved, new SaveShopBaseRequest(null, 2, "Rectangle", 50, 50, 20)])), "freeUnits[0].bases[4].onBase");
        await ExpectFieldErrorAsync(sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"), With(saved[0] with { PrintBackdropId = null })), "freeUnits[0].bases[0].printBackdropId");
        // Task E.8c: props on a base the unit does not have, or on a shelf and a base at once.
        var onBases = ToSave(created.FreeUnits[0]).Placements!;
        await ExpectFieldErrorAsync(sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"),
            Save(created) with { FreeUnits = [ToSave(created.FreeUnits[0]) with { Placements = [onBases[0] with { OnBase = 5 }] }] }), "freeUnits[0].placements[0].onBase");
        await ExpectFieldErrorAsync(sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"),
            Save(created) with { FreeUnits = [ToSave(created.FreeUnits[0]) with { Placements = [onBases[0] with { Board = 1 }] }] }), "freeUnits[0].placements[0].onBase");
        using (var tooSmall = await sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"), With(saved[0] with { Tiers = 5, StepMm = 80 })))
        {
            Assert.Equal(HttpStatusCode.UnprocessableEntity, tooSmall.StatusCode);
        }

        // The printed design's picture is in use, so it cannot be deleted.
        using (var delete = await owner.DeleteAsync(Uri($"/api/design/backdrops/{printId}")))
        {
            Assert.Equal(HttpStatusCode.UnprocessableEntity, delete.StatusCode);
        }

        // Drawn on the sheets.
        foreach (var sheet in new[] { "WallElevation", "PropLayout" })
        {
            using var response = await sales.GetAsync(Uri($"/api/site-designs/{created.Id}/sheets/{sheet}"));
            Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        }

        // A new revision copies them; leaving one out removes it (and a removed base takes nothing else with it).
        var revB = await SendAsync<ShopDesignDto>(sales, HttpMethod.Post, $"/api/site-designs/{created.Id}/new-revision", new ShopDesignActionRequest(created.Version));
        Assert.Equal(bases.Select(b => (b.OnBase, b.Shape, b.HeightMm, b.PrintOn, b.FromLeftMm)), revB.FreeUnits[0].Bases!.Select(b => (b.OnBase, b.Shape, b.HeightMm, b.PrintOn, b.FromLeftMm)));
        Assert.Equal([1, 3], revB.FreeUnits[0].Placements.Select(p => p.OnBase));
        var kept = ToSave(revB.FreeUnits[0]).Bases!;
        var trimmed = await SendAsync<ShopDesignDto>(sales, HttpMethod.Put, $"/api/site-designs/{revB.Id}",
            Save(revB) with { FreeUnits = [ToSave(revB.FreeUnits[0]) with { Bases = [kept[0], kept[1]], Placements = [ToSave(revB.FreeUnits[0]).Placements![0]] }] });
        Assert.Equal([revB.FreeUnits[0].Bases![0].Id, revB.FreeUnits[0].Bases![1].Id], trimmed.FreeUnits[0].Bases!.Select(b => b.Id));

        // Task E.8b: the Owner prices the base types; bases are counted and priced on the quotation (same ones grouped).
        var library = (await owner.GetFromJsonAsync<DesignLibraryDto>(Uri("/api/design/library")))!;
        Assert.Equal(7, library.BaseTypes.Count);
        Assert.All(library.BaseTypes, t => Assert.Equal(0m, t.Rate));
        Assert.True(library.BaseTypes.Single(t => t.Name == "Sub-base block").IsSubBase);
        var tier = library.BaseTypes.Single(t => t.Name == "3-tier round");
        SaveBaseTypeRequest Type(BaseTypeDto t, decimal rate) => new(t.Name, t.IsSubBase, t.Shape, t.WidthMm, t.DepthMm, t.HeightMm, t.Tiers, t.StepMm, rate, t.IsActive, t.Version, hsnId);
        await ExpectFieldErrorAsync(owner.PutAsJsonAsync(Uri($"/api/design/base-types/{tier.Id}"), Type(tier, -1m)), "rate");
        using (var forbidden = await sales.PutAsJsonAsync(Uri($"/api/design/base-types/{tier.Id}"), Type(tier, 750m)))
        {
            Assert.Equal(HttpStatusCode.Forbidden, forbidden.StatusCode);
        }

        var pricedTier = await SendAsync<BaseTypeDto>(owner, HttpMethod.Put, $"/api/design/base-types/{tier.Id}", Type(tier, 750m));
        Assert.Equal((750m, (long?)hsnId), (pricedTier.Rate, pricedTier.HsnCodeId)); // task F.9: its HSN/SAC too
        await ExpectFieldErrorAsync(owner.PutAsJsonAsync(Uri($"/api/design/base-types/{tier.Id}"), Type(pricedTier, 750m) with { HsnCodeId = 999_999 }), "hsnCodeId");
        var priced = ToSave(trimmed.FreeUnits[0]).Bases!;
        var withPrices = await SendAsync<ShopDesignDto>(sales, HttpMethod.Put, $"/api/site-designs/{revB.Id}",
            Save(trimmed) with
            {
                FreeUnits = [ToSave(trimmed.FreeUnits[0]) with
                {
                    Bases = [priced[0] with { BaseTypeId = tier.Id, Rate = 750m }, priced[1] with { Rate = 100m }, priced[1] with { Id = null, Rate = 100m }, new SaveShopBaseRequest(null, 0, "Oval", 500, 300, 40)],
                }],
            });
        Assert.Equal([(tier.Id, 750m), (null, 100m), (null, 100m), (null, 0m)], withPrices.FreeUnits[0].Bases!.Select(b => (b.BaseTypeId, b.Rate)));
        using (var sheet = await sales.GetAsync(Uri($"/api/site-designs/{revB.Id}/sheets/DesignSheet")))
        {
            Assert.Equal(HttpStatusCode.OK, sheet.StatusCode);
        }

        var quote = await SendAsync<QuotationDto>(sales, HttpMethod.Post, $"/api/quotations/from-design/{revB.Id}", new { });
        var boardName = options.Colours.Single(c => c.Id == board).Name;
        Assert.Equal(
            [("Ring square, 5 cm", 2m, 100m), // task E.8c: the props on base 1 count like any other
                ($"Base: 3-tier round – Round 600 × 600 × 150 mm, 3 tiers, {boardName}, printed on the top: Marble print", 1m, 750m),
             ("Base: Base – Rectangle 120 × 120 × 80 mm", 2m, 100m),
             ("Base: Base – Oval 500 × 300 × 40 mm", 1m, 0m)],
            quote.Lines.Select(l => (l.Description, l.Quantity, l.Rate)));
        Assert.All(quote.Lines, l => Assert.True(l.FromDesign));
        Assert.Equal(["9403", "9403", null, null], quote.Lines.Select(l => l.HsnCode)); // task F.9: the prop's from the product, the 3-tier base's from its type

        // Task F.1: turning the lead into a customer gives its designs and quotations the customer too; the lead link stays.
        var leadNow = (await sales.GetFromJsonAsync<LeadDto>(Uri($"/api/leads/{lead.Id}")))!;
        var customer = await SendAsync<ConvertLeadResultDto>(sales, HttpMethod.Post, $"/api/leads/{lead.Id}/convert", new ConvertLeadRequest(null,
            new NewCustomerRequest(new SaveCustomerRequest("CMR Jewellery", null, null, "12 Main Road", null, "Coimbatore", null, "33", null, 30, null, true, null),
                new SaveContactRequest("Mr Raju", "Owner", "9847012345", null, true, null), null), leadNow.Version));
        var linkedQuote = (await sales.GetFromJsonAsync<QuotationDto>(Uri($"/api/quotations/{quote.Id}")))!;
        Assert.Equal(((long?)customer.CustomerId, (long?)lead.Id, "CMR Jewellery"), (linkedQuote.CustomerId, linkedQuote.LeadId, linkedQuote.PartyName));
        foreach (var id in new[] { created.Id, revB.Id })
        {
            var linkedDesign = (await sales.GetFromJsonAsync<ShopDesignDto>(Uri($"/api/site-designs/{id}")))!;
            Assert.Equal(((long?)customer.CustomerId, (long?)lead.Id), (linkedDesign.CustomerId, linkedDesign.LeadId));
        }
    }

    /// <summary>
    /// Task E.9: four 4 × 5 ring trays on a front counter's deck and earring trays on a showcase shelf: saved, refused where they
    /// cannot go, drawn on the sheets, copied to a new revision, priced from the tray types and counted on the quotation.
    /// </summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Trays_on_a_counter_and_a_shelf(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using (var db = await databases.CreateContextAsync(provider))
        {
            MasterSeeder.AddStartingItems(db, company.CompanyId);
            db.TaxRates.Add(new TaxRate(company.CompanyId, 18m, 1, true));
            await db.SaveChangesAsync();
        }

        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);
        using var sales = await SignInAsync(api, company.Salesperson);

        // The Owner prices the tray types; a salesperson cannot change them.
        var library = (await owner.GetFromJsonAsync<DesignLibraryDto>(Uri("/api/design/library")))!;
        Assert.Equal(["Ring tray 4 × 5", "Earring tray 4 × 3", "Pendant tray 2 × 3"], library.TrayTypes.Select(t => t.Name));
        var ring = library.TrayTypes[0];
        var earring = library.TrayTypes[1];
        SaveTrayTypeRequest Type(TrayTypeDto t, decimal rate) => new(t.Name, t.PadType, t.WidthMm, t.DepthMm, t.HeightMm, t.Rows, t.Columns, rate, t.IsActive, t.Version);
        using (var forbidden = await sales.PutAsJsonAsync(Uri($"/api/design/tray-types/{ring.Id}"), Type(ring, 1200m)))
        {
            Assert.Equal(HttpStatusCode.Forbidden, forbidden.StatusCode);
        }

        await ExpectFieldErrorAsync(owner.PostAsJsonAsync(Uri("/api/design/tray-types"), Type(ring, 1m) with { Name = "Too many rows", Rows = 13 }), "rows");
        Assert.Equal(1200m, (await SendAsync<TrayTypeDto>(owner, HttpMethod.Put, $"/api/design/tray-types/{ring.Id}", Type(ring, 1200m))).Rate);

        SaveShopTrayRequest From(TrayTypeDto t, int shelf, int count, decimal rate) =>
            new(null, shelf, count, t.PadType, t.WidthMm, t.DepthMm, t.HeightMm, t.Rows, t.Columns, TrayTypeId: t.Id, Rate: rate);
        var lead = await LeadAsync(sales, "CMR Jewellery", "9847012345");
        var options = (await sales.GetFromJsonAsync<ShopDesignOptionsDto>(Uri("/api/site-designs/options")))!;
        Assert.Equal(3, options.TrayTypes!.Count);
        var c1 = Unit(options.UnitTypes.Single(t => t.Name == "Counter"), "C1", 2000, 0) with { XMm = 3000, YMm = 2000, Trays = [From(ring, 0, 4, 1200m)] };
        var w1 = Unit(options.UnitTypes.Single(t => t.Name == "Wall showcase"), "W1", 1490, 0) with { FromLeftMm = 100, Trays = [From(earring, 1, 2, 0m)] };
        var created = await SendAsync<ShopDesignDto>(sales, HttpMethod.Post, "/api/site-designs", new SaveShopDesignRequest(null, lead.Id, null, "First floor", null, null,
            [Wall(null, "A", 6000) with { Units = [w1] }, Wall(null, "B", 4000), Wall(null, "C", 6000)], null, [c1]));
        Assert.Equal([(0, 4, "RingSlot", 4, 5, ring.Id, 1200m)], created.FreeUnits[0].Trays!.Select(t => (t.Shelf, t.Count, t.PadType, t.Rows, t.Columns, t.TrayTypeId ?? 0, t.Rate)));
        Assert.Equal([(1, 2, "EarringPad")], created.Walls[0].Units[0].Trays!.Select(t => (t.Shelf, t.Count, t.PadType)));

        // 21 Dec 2026: trays, bases and boards share a deck; a tray stands (leaning on the back panel) with From left.
        var counter = ToSave(created.FreeUnits[0]);
        SaveShopDesignRequest WithCounter(SaveShopUnitRequest u) => Save(created) with { FreeUnits = [u] };
        var mixed = await SendAsync<ShopDesignDto>(sales, HttpMethod.Put, $"/api/site-designs/{created.Id}",
            WithCounter(counter with { BoardCount = 1, BoardLengthMm = 572, BoardWidthMm = 300, Bases = [new SaveShopBaseRequest(null, 0, "Rectangle", 120, 120, 50, FromLeftMm: 1500)] }) with
            {
                Walls = [Save(created).Walls[0] with { Units = [ToSave(created.Walls[0].Units[0]) with { Trays = [ToSave(created.Walls[0].Units[0]).Trays![0] with { Standing = true, FromLeftMm = 100 }] }] }, .. Save(created).Walls.Skip(1)],
            });
        Assert.Single(mixed.FreeUnits[0].Bases!);
        Assert.Equal([(true, (int?)100)], mixed.Walls[0].Units[0].Trays!.Select(t => (t.Standing, t.FromLeftMm)));
        created = mixed;
        counter = ToSave(created.FreeUnits[0]);

        // 21 Dec 2026: trays lie flat on a base's top, like props; standing there or on a base the unit does not have is refused.
        var onBase = await SendAsync<ShopDesignDto>(sales, HttpMethod.Put, $"/api/site-designs/{created.Id}",
            WithCounter(counter with { Trays = [.. counter.Trays!, From(earring, 0, 1, 0m) with { OnBase = 1, FromLeftMm = 0, FromFrontMm = 10 }] }));
        Assert.Equal([0, 1], onBase.FreeUnits[0].Trays!.Select(t => t.OnBase));
        Assert.Equal((int?)10, onBase.FreeUnits[0].Trays![1].FromFrontMm); // task F.14: placed front to back
        created = onBase;
        counter = ToSave(created.FreeUnits[0]);
        await ExpectFieldErrorAsync(sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"),
            WithCounter(counter with { Trays = [counter.Trays![0] with { OnBase = 2 }] })), "freeUnits[0].trays[0].onBase");
        await ExpectFieldErrorAsync(sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"),
            WithCounter(counter with { Trays = [counter.Trays![0] with { OnBase = 1, Shelf = 1 }] })), "freeUnits[0].trays[0].onBase");

        // Refused: a shelf the unit does not have, a Dikko board's rows, a standing tray on a counter (no back panel) or on a base.
        await ExpectFieldErrorAsync(sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"),
            WithCounter(counter with { Trays = [counter.Trays![0] with { Shelf = 3 }] })), "freeUnits[0].trays[0].shelf");
        await ExpectFieldErrorAsync(sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"),
            WithCounter(counter with { Trays = [counter.Trays![0] with { Standing = true }] })), "freeUnits[0].trays[0].standing");
        await ExpectFieldErrorAsync(sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"),
            WithCounter(counter with { Trays = [counter.Trays![1] with { Standing = true }] })), "freeUnits[0].trays[0].standing");
        await ExpectFieldErrorAsync(sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"),
            Save(created) with { Walls = [Save(created).Walls[0] with { Units = [ToSave(created.Walls[0].Units[0]) with { Trays = [ToSave(created.Walls[0].Units[0]).Trays![0] with { FromFrontMm = 10 }] }] }, .. Save(created).Walls.Skip(1)] }),
            "walls[0].units[0].trays[0].fromFrontMm"); // task F.14: a standing tray stays against the back
        var dikko = Unit(options.UnitTypes.Single(t => t.Name == "Dikko board"), "W2", 1490, 0) with { FromLeftMm = 2000, RailGapMm = 50, Trays = [From(earring, 1, 1, 0m)] };
        await ExpectFieldErrorAsync(sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"),
            Save(created) with { Walls = [Save(created).Walls[0] with { Units = [ToSave(created.Walls[0].Units[0]), dikko] }, .. Save(created).Walls.Skip(1)] }), "walls[0].units[1].trays[0].shelf");

        // Drawn on the sheets.
        foreach (var sheet in new[] { "WallElevation", "PropLayout", "DesignSheet" })
        {
            using var response = await sales.GetAsync(Uri($"/api/site-designs/{created.Id}/sheets/{sheet}"));
            Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        }

        // A new revision copies them; the quotation lists one line per tray kind (pads priced in the tray).
        var revB = await SendAsync<ShopDesignDto>(sales, HttpMethod.Post, $"/api/site-designs/{created.Id}/new-revision", new ShopDesignActionRequest(created.Version));
        Assert.Equal(created.FreeUnits[0].Trays!.Select(t => (t.Shelf, t.Count, t.Rate, t.OnBase, t.FromFrontMm)), revB.FreeUnits[0].Trays!.Select(t => (t.Shelf, t.Count, t.Rate, t.OnBase, t.FromFrontMm)));
        Assert.Equal([(true, (int?)100)], revB.Walls[0].Units[0].Trays!.Select(t => (t.Standing, t.FromLeftMm)));
        var quote = await SendAsync<QuotationDto>(sales, HttpMethod.Post, $"/api/quotations/from-design/{revB.Id}", new { });
        var trayLines = quote.Lines.Where(l => l.Description.StartsWith("Tray:", StringComparison.Ordinal)).ToList(); // a standing tray counts the same
        Assert.Equal([(3m, 0m), (4m, 1200m)], trayLines.Select(l => (l.Quantity, l.Rate))); // wall units first, then the counters
        Assert.StartsWith("Tray: Earring tray 4 × 3 – 4 × 3 earring pads, 300 × 350 × 30 mm", trayLines[0].Description, StringComparison.Ordinal);
        Assert.StartsWith("Tray: Ring tray 4 × 5 – 4 × 5 ring slots, 350 × 250 × 40 mm", trayLines[1].Description, StringComparison.Ordinal);
    }

    /// <summary>
    /// Task F.36: a base with a sub-base, trays and props on a showcase shelf: saved, moved, refused where it cannot stand, drawn
    /// on the sheets, copied to a new revision; its level never shows on the quotation or as "Design changed".
    /// </summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Bases_on_a_shelf(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using (var db = await databases.CreateContextAsync(provider))
        {
            MasterSeeder.AddStartingItems(db, company.CompanyId);
            db.TaxRates.Add(new TaxRate(company.CompanyId, 18m, 1, true));
            await db.SaveChangesAsync();
        }

        await using var api = await StartApiAsync(provider);
        using var sales = await SignInAsync(api, company.Salesperson);
        var lead = await LeadAsync(sales, "CMR Jewellery", "9847012345");
        var options = (await sales.GetFromJsonAsync<ShopDesignOptionsDto>(Uri("/api/site-designs/options")))!;
        var tray = options.TrayTypes![0];
        var w1 = Unit(options.UnitTypes.Single(t => t.Name == "Wall showcase"), "W1", 1490, 0) with
        {
            FromLeftMm = 100, ShelfHeights = [400, 800],
            Bases = [new SaveShopBaseRequest(null, 0, "Rectangle", 500, 300, 60, Rate: 100m, Shelf: 2), new SaveShopBaseRequest(null, 1, "Rectangle", 100, 100, 50), new SaveShopBaseRequest(null, 0, "Oval", 300, 200, 40)],
            Trays = [new SaveShopTrayRequest(null, 0, 1, tray.PadType, tray.WidthMm, tray.DepthMm, tray.HeightMm, tray.Rows, tray.Columns, TrayTypeId: tray.Id, OnBase: 1)],
        };
        var created = await SendAsync<ShopDesignDto>(sales, HttpMethod.Post, "/api/site-designs", new SaveShopDesignRequest(null, lead.Id, null, "First floor", null, null,
            [Wall(null, "A", 6000) with { Units = [w1] }, Wall(null, "B", 4000), Wall(null, "C", 6000)], null, []));
        Assert.Equal([(2, 0), (0, 1), (0, 0)], created.Walls[0].Units[0].Bases!.Select(b => (b.Shelf, b.OnBase)));

        SaveShopDesignRequest With(ShopDesignDto d, Func<SaveShopUnitRequest, SaveShopUnitRequest> change) =>
            Save(d) with { Walls = [Save(d).Walls[0] with { Units = [change(ToSave(d.Walls[0].Units[0]))] }, .. Save(d).Walls.Skip(1)] };
        Task Refused(Func<SaveShopBaseRequest, SaveShopBaseRequest> change, int index, string field, Func<SaveShopUnitRequest, SaveShopUnitRequest>? unit = null) =>
            ExpectFieldErrorAsync(sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"), With(created, u => (unit?.Invoke(u) ?? u) with { Bases = [.. u.Bases!.Select((b, i) => i == index ? change(b) : b)] })),
                $"walls[0].units[0].bases[{index}].{field}");
        await Refused(b => b with { Shelf = 3 }, 0, "shelf");
        await Refused(b => b with { Shelf = 1 }, 1, "shelf"); // a sub-base goes where its base goes
        await Refused(b => b with { HeightMm = 900 }, 0, "heightMm");
        await Refused(b => b with { DepthMm = 2000 }, 0, "depthMm");
        await Refused(b => b with { FromLeftMm = 1300 }, 0, "fromLeftMm");
        await Refused(b => b, 0, "shelf", u => u with { RailGapMm = 50 });
        await Refused(b => b with { WidthMm = 900 }, 1, "widthMm"); // wider than its base's top
        await ExpectFieldErrorAsync(sales.PutAsJsonAsync(Uri($"/api/site-designs/{created.Id}"), With(created, u => u with { Bases = [u.Bases![0] with { HeightMm = 300 }, .. u.Bases.Skip(1)], Trays = [u.Trays![0] with { HeightMm = 200 }] })),
            "walls[0].units[0].trays[0].heightMm"); // fits the shelf, not the room above its base

        // A niche panel's second row holds a base and trays, as on the screen.
        var niche = Unit(options.UnitTypes.First(t => t.NichesAcross > 1), "W2", 1200, 0) with
        {
            FromLeftMm = 2000, NichesAcross = 2, NichesDown = 2, Bases = [new SaveShopBaseRequest(null, 0, "Rectangle", 300, 200, 60, FromLeftMm: 100, Shelf: 1)],
            Trays = [new SaveShopTrayRequest(null, 1, 1, tray.PadType, 200, 150, tray.HeightMm, tray.Rows, tray.Columns, FromLeftMm: 700)],
        };
        var both = await SendAsync<ShopDesignDto>(sales, HttpMethod.Put, $"/api/site-designs/{created.Id}", Save(created) with { Walls = [Save(created).Walls[0] with { Units = [ToSave(created.Walls[0].Units[0]), niche] }, .. Save(created).Walls.Skip(1)] });
        Assert.Equal((1, 1), (both.Walls[0].Units[1].Bases![0].Shelf, both.Walls[0].Units[1].Trays![0].Shelf));
        created = both with { Walls = [both.Walls[0] with { Units = [both.Walls[0].Units[0]] }, .. both.Walls.Skip(1)] };

        // The deck may be stepped when the bases stand on shelves only; a tray on such a base is not on the deck.
        var stepped = await SendAsync<ShopDesignDto>(sales, HttpMethod.Put, $"/api/site-designs/{created.Id}", With(created, u => u with { DeckStyle = "Stepped", Bases = [.. u.Bases!.Take(2)] }));
        Assert.Equal(1, stepped.Walls[0].Units[0].Trays![0].OnBase);

        foreach (var sheet in new[] { "WallElevation", "PropLayout", "DesignSheet" })
        {
            using var response = await sales.GetAsync(Uri($"/api/site-designs/{created.Id}/sheets/{sheet}"));
            Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        }

        var quote = await SendAsync<QuotationDto>(sales, HttpMethod.Post, $"/api/quotations/from-design/{created.Id}", new { });
        Assert.Contains(quote.Lines, l => l is { Quantity: 1m, Rate: 100m } && l.Description.StartsWith("Base:", StringComparison.Ordinal));
        var quoted = (await sales.GetFromJsonAsync<ShopDesignDto>(Uri($"/api/site-designs/{created.Id}")))!;
        var revB = await SendAsync<ShopDesignDto>(sales, HttpMethod.Post, $"/api/site-designs/{created.Id}/new-revision", new ShopDesignActionRequest(quoted.Version));
        Assert.Equal([(2, 0), (0, 1)], revB.Walls[0].Units[0].Bases!.Select(b => (b.Shelf, b.OnBase)));
        var lower = await SendAsync<ShopDesignDto>(sales, HttpMethod.Put, $"/api/site-designs/{revB.Id}", With(revB, u => u with { Bases = [u.Bases![0] with { Shelf = 1 }, u.Bases[1]] }));
        Assert.Equal(1, lower.Walls[0].Units[0].Bases![0].Shelf);
        var after = (await sales.GetFromJsonAsync<QuotationDto>(Uri($"/api/quotations/{quote.Id}")))!;
        Assert.False(after.ShopDesign!.Changed); // another shelf counts and costs the same
    }

    /// <summary>How often a size stands in a drawing: a drawing's text comes letter by letter, the page's own headings in whole pieces.</summary>
    private static int TimesDrawn(byte[] pdf, string size) => string.Concat(PdfText.Of(pdf).Where(x => x.Length <= 1)).Split(size).Length - 1;

    /// <summary>
    /// Task K.2: one counter designed on its own (no walls, one free unit), each level with its own look: saved, opened again, looks
    /// moved between shelves, refused inputs, stale version, own data scope, sheets, quotation, the customer's link and a new revision.
    /// </summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task One_counter_with_a_look_per_shelf(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        await using (var db = await databases.CreateContextAsync(provider))
        {
            MasterSeeder.AddStartingItems(db, company.CompanyId);
            db.TaxRates.Add(new TaxRate(company.CompanyId, 18m, 1, true));
            await db.SaveChangesAsync();
        }

        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);
        using var sales = await SignInAsync(api, company.Salesperson);
        using var anyone = api.CreateClient();
        var whole = await AddBackdropAsync(sales, "Fluted beige", "PerSqFt");
        var own = await AddBackdropAsync(sales, "Arch, gold line", "PerSqFt");
        var print = await AddBackdropAsync(sales, "Logo");
        var lead = await LeadAsync(sales, "CMR Jewellery", "9847012345");
        var options = (await sales.GetFromJsonAsync<ShopDesignOptionsDto>(Uri("/api/site-designs/options")))!;
        var back = options.Colours.First(c => c.UsedFor.Contains("Backdrop"));
        var notBack = options.Colours.First(c => !c.UsedFor.Contains("Backdrop"));
        var showcase = Unit(options.UnitTypes.Single(t => t.Name == "Wall showcase"), "W1", 1490, 0) with
        {
            ShelfHeights = [400, 800], GlassHeightMm = 1200, MirrorBack = true, TopSpotlight = true, LitShelves = true, TopShape = "ShallowArch", BackdropId = whole.Id,
            Bases = [new SaveShopBaseRequest(null, 0, "Rectangle", 500, 300, 60, Rate: 100m, Shelf: 1, PrintOn: "Top", PrintBackdropId: print.Id)],
            ShelfLooks = [new ShelfLookDto(0, "Fluted"), new ShelfLookDto(1, BackdropId: own.Id, DepthMm: 400), new ShelfLookDto(2, "Arch", back.Id, Lit: false)],
        };
        var request = new SaveShopDesignRequest(null, lead.Id, null, "Wall showcase", null, null, [], null, [showcase], IsCounter: true);
        const string Path = "/api/site-designs";

        // Refused: walls, no unit, two units, two looks for one shelf, a shelf that is not there, a depth of the deck, too shallow or too deep, a wrong colour.
        await ExpectFieldErrorAsync(sales.PostAsJsonAsync(Uri(Path), request with { Walls = [Wall(null, "A", 4000)] }), "walls");
        await ExpectFieldErrorAsync(sales.PostAsJsonAsync(Uri(Path), request with { FreeUnits = [] }), "freeUnits");
        await ExpectFieldErrorAsync(sales.PostAsJsonAsync(Uri(Path), request with { FreeUnits = [showcase, showcase] }), "freeUnits");
        async Task RefusedAsync(string field, params ShelfLookDto[] looks) =>
            await ExpectFieldErrorAsync(sales.PostAsJsonAsync(Uri(Path), request with { FreeUnits = [showcase with { ShelfLooks = looks }] }), $"freeUnits[0].{field}");
        await RefusedAsync("shelfLooks", new(1, "Arch"), new(1, "Fluted"));
        await RefusedAsync("shelfLooks[0].shelf", new ShelfLookDto(3, "Arch"));
        await RefusedAsync("shelfLooks[0].backPanel", new ShelfLookDto(1, "Curtain"));
        await RefusedAsync("shelfLooks[0].depthMm", new ShelfLookDto(0, DepthMm: 300));
        await RefusedAsync("shelfLooks[0].depthMm", new ShelfLookDto(1, DepthMm: 49));
        await RefusedAsync("shelfLooks[1].depthMm", new(0, "Arch"), new(1, DepthMm: 601));
        await RefusedAsync("shelfLooks[0].backColourId", new ShelfLookDto(1, BackColourId: notBack.Id));
        await RefusedAsync("bases[0].depthMm", new ShelfLookDto(1, DepthMm: 250)); // the base no longer fits the shallower shelf
        var glassCounter = Unit(options.UnitTypes.Single(t => t.Name == "Counter"), "C1", 2000, 0);
        await ExpectFieldErrorAsync(sales.PostAsJsonAsync(Uri(Path), request with { FreeUnits = [glassCounter with { ShelfLooks = [new ShelfLookDto(0, BackdropId: own.Id)] }] }), "freeUnits[0].shelfLooks[0].backdropId");
        Assert.Equal(0, (await ListAsync(sales, Path)).Total);

        // Saved and opened again with nothing lost.
        var created = await SendAsync<ShopDesignDto>(sales, HttpMethod.Post, Path, request);
        var unit = created.FreeUnits.Single();
        Assert.True(created.IsCounter);
        Assert.Empty(created.Walls);
        Assert.Equal((true, true, true, "ShallowArch", (long?)whole.Id), (unit.MirrorBack, unit.TopSpotlight, unit.LitShelves, unit.TopShape, unit.BackdropId));
        Assert.Equal([400, 800], unit.ShelfHeights);
        Assert.Equal(showcase.ShelfLooks, unit.ShelfLooks);

        SaveShopDesignRequest With(ShopDesignDto d, params ShelfLookDto[] looks) => Save(d) with { FreeUnits = [ToSave(d.FreeUnits[0]) with { ShelfLooks = looks }] };

        // A colour and a picture switched off since stay, also when a shelf put below gives their level another number; a plain look is not kept.
        await using (var db = await databases.CreateContextAsync(provider))
        {
            await db.PaletteColours.IgnoreQueryFilters().Where(c => c.Id == back.Id).ExecuteUpdateAsync(u => u.SetProperty(c => c.IsActive, false));
            await db.Backdrops.IgnoreQueryFilters().Where(b => b.Id == own.Id).ExecuteUpdateAsync(u => u.SetProperty(b => b.IsActive, false));
        }

        var moved = await SendAsync<ShopDesignDto>(sales, HttpMethod.Put, $"{Path}/{created.Id}", Save(created) with
        {
            FreeUnits = [ToSave(unit) with { ShelfHeights = [200, 400, 800], Bases = [], ShelfLooks = [new(1), new(2, BackdropId: own.Id), new(3, "Arch", back.Id)] }],
        });
        Assert.Equal([new(2, BackdropId: own.Id), new(3, "Arch", back.Id)], moved.FreeUnits[0].ShelfLooks!);
        Assert.True(moved.IsCounter); // the request did not say so
        Assert.Equal(HttpStatusCode.Conflict, (await sales.PutAsJsonAsync(Uri($"{Path}/{created.Id}"), With(created, new ShelfLookDto(1, "Fluted")))).StatusCode);
        var again = await SendAsync<ShopDesignDto>(sales, HttpMethod.Put, $"{Path}/{created.Id}", Save(moved) with { FreeUnits = [ToSave(unit) with { Bases = [showcase.Bases![0]] }] });
        Assert.Equal(showcase.ShelfLooks, again.FreeUnits[0].ShelfLooks);
        Assert.Equal(moved.Version + 1, again.Version);
        await ExpectFieldErrorAsync(sales.PutAsJsonAsync(Uri($"{Path}/{created.Id}"), Save(again) with { Walls = [Wall(null, "A", 4000)] }), "walls");

        // In use: neither the picture nor the colour can be deleted.
        var library = (await owner.GetFromJsonAsync<DesignLibraryDto>(Uri("/api/design/library")))!;
        Assert.True(library.Backdrops.Single(b => b.Id == own.Id).InUse && library.Colours.Single(c => c.Id == back.Id).InUse);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await owner.DeleteAsync(Uri($"/api/design/backdrops/{own.Id}"))).StatusCode);

        // The list: counters and shops apart; a shop design never becomes a counter; the salesperson sees only their own.
        var shop = await SendAsync<ShopDesignDto>(owner, HttpMethod.Post, Path, new SaveShopDesignRequest(null, lead.Id, null, "Ground floor", null, null, [Wall(null, "A", 4000)], null));
        await ExpectFieldErrorAsync(owner.PutAsJsonAsync(Uri($"{Path}/{shop.Id}"), Save(shop) with { IsCounter = true }), "isCounter");
        Assert.Equal([(created.Id, true)], (await ListAsync(owner, $"{Path}?kind=counters")).Items.Select(d => (d.Id, d.IsCounter)));
        Assert.Equal([(shop.Id, false)], (await ListAsync(owner, $"{Path}?kind=shops")).Items.Select(d => (d.Id, d.IsCounter)));
        Assert.Equal(2, (await ListAsync(owner, $"{Path}?kind=all")).Total);
        Assert.Equal(0, (await ListAsync(sales, $"{Path}?kind=shops")).Total);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.GetAsync(Uri($"{Path}?kind=boats"))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await owner.GetAsync(Uri($"{Path}/export?kind=counters&columns=number,isCounter"))).StatusCode);

        // The sheets show the counter itself.
        var keep = Environment.GetEnvironmentVariable("MOSTRAR_SHEETS_DIR");
        foreach (var sheet in new[] { "WallElevation", "PropLayout", "DesignSheet" })
        {
            var pdf = await sales.GetByteArrayAsync(Uri($"{Path}/{created.Id}/sheets/{sheet}"));
            Assert.Equal("%PDF"u8.ToArray(), pdf[..4]);
            if (sheet == "WallElevation")
            {
                Assert.Equal((1, 1), (TimesDrawn(pdf, "1,490"), TimesDrawn(pdf, "2,225"))); // its width and its height, once each
            }

            var text = string.Join(" ", PdfText.Of(pdf));
            Assert.Contains("WALL SHOWCASE", text, StringComparison.Ordinal);
            Assert.DoesNotContain("FLOOR PLAN", text, StringComparison.Ordinal);
            Assert.DoesNotContain("Add the walls", text, StringComparison.Ordinal);
            if (sheet == "DesignSheet")
            {
                // A counter has no theme; its standing panels are listed as the quotation below lists them.
                Assert.Contains("Standard colour", text, StringComparison.Ordinal);
                Assert.DoesNotContain("Theme", text, StringComparison.Ordinal);
                Assert.Contains("Standing backdrop: Arch", text, StringComparison.Ordinal);
                Assert.Contains("Standing backdrop: Fluted panel", text, StringComparison.Ordinal);
            }

            if (keep is not null)
            {
                Directory.CreateDirectory(keep);
                await File.WriteAllBytesAsync(System.IO.Path.Combine(keep, $"{provider}-Counter-{sheet}.pdf"), pdf);
            }
        }

        // Quotation: shelf 1's own picture by its own area (1,454 × 388 mm), taken off the unit's (1,490 × 1,475 mm); each kind of standing panel at no price yet.
        var quote = await SendAsync<QuotationDto>(sales, HttpMethod.Post, $"/api/quotations/from-design/{created.Id}", new { });
        Assert.Equal(
            [("Backdrop: Arch, gold line (per sq ft, 1 shelf)", 6.07m), ("Backdrop: Fluted beige (per sq ft, 1 unit)", 17.58m), ("Base: Base – Rectangle 500 × 300 × 60 mm, printed on the top: Logo", 1m),
                ("Standing backdrop: Arch", 1m), ("Standing backdrop: Fluted panel", 1m)],
            quote.Lines.Select(l => (l.Description, l.Quantity)).OrderBy(l => l.Description, StringComparer.Ordinal));
        Assert.All(quote.Lines.Where(l => l.Description.StartsWith("Standing", StringComparison.Ordinal)), l => Assert.Equal((0m, 18m, true), (l.Rate, l.GstPercent, l.FromDesign)));

        // The customer's link carries the looks and opens the pictures they use.
        var share = (await sales.GetFromJsonAsync<QuotationShareDto>(Uri($"/api/quotations/{quote.Id}/share")))!;
        var link = $"/{DesignLinks.PublicPath}{share.Link[(share.Link.LastIndexOf('/') + 1)..]}";
        await SendAsync<QuotationDto>(sales, HttpMethod.Post, $"/api/quotations/{quote.Id}/send", new QuotationActionRequest(null, quote.Version));
        var shared = (await anyone.GetFromJsonAsync<SharedDesignDto>(Uri(link)))!;
        Assert.True(shared.IsCounter);
        Assert.Equal(showcase.ShelfLooks, shared.FreeUnits[0].ShelfLooks);
        Assert.Equal([whole.Id, own.Id, print.Id], shared.Backdrops.Select(b => b.Id).Order());
        Assert.Equal(HttpStatusCode.OK, (await anyone.GetAsync(Uri($"{link}/backdrops/{own.Id}/image"))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await anyone.GetAsync(Uri($"{link}/sheet"))).StatusCode);

        // A new revision copies it all. Light alone changes nothing on the quotation; another panel shows "Design changed".
        var quoted = (await sales.GetFromJsonAsync<ShopDesignDto>(Uri($"{Path}/{created.Id}")))!;
        var revB = await SendAsync<ShopDesignDto>(sales, HttpMethod.Post, $"{Path}/{created.Id}/new-revision", new ShopDesignActionRequest(quoted.Version));
        Assert.True(revB.IsCounter);
        Assert.Equal(showcase.ShelfLooks, revB.FreeUnits[0].ShelfLooks);
        async Task<bool> ChangedAsync() => (await sales.GetFromJsonAsync<QuotationDto>(Uri($"/api/quotations/{quote.Id}")))!.ShopDesign!.Changed;
        var looks = revB.FreeUnits[0].ShelfLooks!;
        revB = await SendAsync<ShopDesignDto>(sales, HttpMethod.Put, $"{Path}/{revB.Id}", With(revB, looks[0], looks[1], looks[2] with { Lit = true }));
        Assert.False(await ChangedAsync());
        revB = await SendAsync<ShopDesignDto>(sales, HttpMethod.Put, $"{Path}/{revB.Id}", With(revB, looks[0], looks[1], looks[2] with { BackPanel = "ThreeArches" }));
        Assert.True(await ChangedAsync());

        // Every level with its own picture hides the unit's: it is not counted; the same picture as the unit is part of the unit.
        // (Another design, so the picture is on again.)
        await using (var db = await databases.CreateContextAsync(provider))
        {
            await db.Backdrops.IgnoreQueryFilters().Where(b => b.Id == own.Id).ExecuteUpdateAsync(u => u.SetProperty(b => b.IsActive, true));
        }

        async Task<string[]> LinesAsync(params ShelfLookDto[] levels)
        {
            var d = await SendAsync<ShopDesignDto>(sales, HttpMethod.Post, Path, request with { FreeUnits = [showcase with { Bases = [], ShelfLooks = levels }] });
            return [.. (await SendAsync<QuotationDto>(sales, HttpMethod.Post, $"/api/quotations/from-design/{d.Id}", new { })).Lines.Select(l => $"{l.Description} {l.Quantity:0.00}")];
        }

        Assert.Equal(["Backdrop: Arch, gold line (per sq ft, 3 shelves) 18.37"], await LinesAsync(new(0, BackdropId: own.Id), new(1, BackdropId: own.Id), new(2, BackdropId: own.Id)));
        Assert.Equal(["Backdrop: Fluted beige (per sq ft, 1 unit) 23.66"], await LinesAsync(new ShelfLookDto(1, BackdropId: whole.Id)));

        // Deleted with its looks.
        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync(Uri($"{Path}/{revB.Id}"))).StatusCode);
        await using (var db = await databases.CreateContextAsync(provider))
        {
            Assert.False(await db.ShopShelfLooks.IgnoreQueryFilters().AnyAsync(l => l.ShopUnitId == revB.FreeUnits[0].Id && !l.IsDeleted));
        }
    }

    /// <summary>
    /// Task K.2, review: a request without shelf looks (an older browser tab) keeps the ones that still fit; props are not put on a
    /// shelf that is not there; standing panels are quoted at no price (which the order then asks about, task J.1); and a unit
    /// type turned into a glass counter does not break the quotation of a level with its own picture.
    /// </summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Shelf_looks_from_an_older_screen_and_on_the_quotation(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        long propId;
        await using (var db = await databases.CreateContextAsync(provider))
        {
            MasterSeeder.AddStartingItems(db, company.CompanyId);
            db.TaxRates.Add(new TaxRate(company.CompanyId, 18m, 1, true));
            await db.SaveChangesAsync();
            var hsn = new HsnCode(company.CompanyId, "9403", "Display fixtures", null);
            db.HsnCodes.Add(hsn);
            await db.SaveChangesAsync();
            var items = await db.MasterItems.IgnoreQueryFilters().Where(m => m.CompanyId == company.CompanyId).ToListAsync();
            var product = new Product("RING-SQ", "Ring square", items.First(m => m.List == MasterList.ProductCategory).Id, null, items.First(m => m.List == MasterList.Unit).Id, hsn.Id,
                await db.TaxRates.IgnoreQueryFilters().Where(r => r.CompanyId == company.CompanyId).Select(r => r.Id).FirstAsync(), null);
            SetCompany(product, company.CompanyId);
            db.Products.Add(product);
            await db.SaveChangesAsync();
            var variant = new ProductVariant(product.Id, "5 cm", 50, 50, 50, 100m, null, true);
            SetCompany(variant, company.CompanyId);
            db.ProductVariants.Add(variant);
            await db.SaveChangesAsync();
            await Infrastructure.Design.DesignLibraryDefaults.EnsureAsync(db, default, company.CompanyId);
            var prop = new DesignProp(variant.Id, (await db.MasterItems.IgnoreQueryFilters().FirstAsync(m => m.CompanyId == company.CompanyId && m.List == MasterList.PropType)).Id, null);
            SetCompany(prop, company.CompanyId);
            db.DesignProps.Add(prop);
            await db.SaveChangesAsync();
            propId = prop.Id;
        }

        await using var api = await StartApiAsync(provider);
        using var owner = await SignInAsync(api, company.Owner);
        var picture = await AddBackdropAsync(owner, "Arch, gold line", "PerSqFt");
        var other = await AddBackdropAsync(owner, "Beige", "PerSqFt");
        var lead = await LeadAsync(owner, "CMR Jewellery", "9847012345");
        var type = (await owner.GetFromJsonAsync<ShopDesignOptionsDto>(Uri("/api/site-designs/options")))!.UnitTypes.Single(t => t.Name == "Wall showcase");
        const string Path = "/api/site-designs";
        Task<ShopDesignDto> PutAsync(ShopDesignDto d, SaveShopUnitRequest unit) => SendAsync<ShopDesignDto>(owner, HttpMethod.Put, $"{Path}/{d.Id}", Save(d) with { FreeUnits = [unit] });
        Task<QuotationDto> QuoteAsync(long id) => SendAsync<QuotationDto>(owner, HttpMethod.Post, $"/api/quotations/from-design/{id}", new { });

        // Not sent = kept: the look above the new top shelf goes and a depth the unit no longer has is cleared; [] removes them all.
        var showcase = Unit(type, "W1", 1490, 0) with
        {
            ShelfHeights = [400, 800], ShelfLooks = [new(0, "Arch"), new(1, "Arch", DepthMm: 500), new(2, "Fluted", BackdropId: picture.Id)],
        };
        var design = await SendAsync<ShopDesignDto>(owner, HttpMethod.Post, Path, new SaveShopDesignRequest(null, lead.Id, null, "Wall showcase", null, null, [], null, [showcase], IsCounter: true));
        design = await PutAsync(design, ToSave(design.FreeUnits[0]) with { ShelfLooks = null });
        Assert.Equal(showcase.ShelfLooks, design.FreeUnits[0].ShelfLooks);
        design = await PutAsync(design, ToSave(design.FreeUnits[0]) with { ShelfLooks = null, ShelfHeights = [400], DepthMm = 450 });
        Assert.Equal([new(0, "Arch"), new(1, "Arch")], design.FreeUnits[0].ShelfLooks!);
        design = await PutAsync(design, ToSave(design.FreeUnits[0]) with { ShelfLooks = [] });
        Assert.Empty(design.FreeUnits[0].ShelfLooks!);

        // Props: refused on a shelf that is not there, new or moved; the ones left behind by a removed shelf still save.
        var unit = ToSave(design.FreeUnits[0]);
        SaveShopUnitRequest On(int shelf, long? id = null) => unit with { ShelfHeights = [400, 800], Placements = [new SaveShopPlacementRequest(id, propId, shelf, 0, 2)] };
        await ExpectFieldErrorAsync(owner.PutAsJsonAsync(Uri($"{Path}/{design.Id}"), Save(design) with { FreeUnits = [On(3)] }), "freeUnits[0].placements[0].shelf");
        design = await PutAsync(design, On(2));
        var placed = design.FreeUnits[0].Placements[0].Id;
        await ExpectFieldErrorAsync(owner.PutAsJsonAsync(Uri($"{Path}/{design.Id}"), Save(design) with { FreeUnits = [On(3, placed)] }), "freeUnits[0].placements[0].shelf");
        design = await PutAsync(design, On(2, placed) with { ShelfHeights = [400] });
        Assert.Equal(2, design.FreeUnits[0].Placements[0].Shelf);

        // Only standing panels, on a wall of a normal shop: one line per kind at no price.
        var shop = await SendAsync<ShopDesignDto>(owner, HttpMethod.Post, Path, new SaveShopDesignRequest(null, lead.Id, null, "Ground floor", null, null,
            [Wall(null, "A", 4000) with { Units = [showcase with { ShelfLooks = [new(0, "Arch"), new(1, "Arch"), new(2, "ThreeArches")] }] }], null));
        var quote = await QuoteAsync(shop.Id);
        Assert.Equal([("Standing backdrop: Arch", 2m, 0m), ("Standing backdrop: Three arches", 1m, 0m)], quote.Lines.Select(l => (l.Description, l.Quantity, l.Rate)));

        // A price typed on it stays when the design changes.
        quote = await SendAsync<QuotationDto>(owner, HttpMethod.Put, $"/api/quotations/{quote.Id}", new SaveQuotationRequest(null, null, null, quote.ValidTill, quote.PlaceOfSupply, null,
            quote.Terms, null, [ToSave(quote.Lines[0]) with { Rate = 750m }, ToSave(quote.Lines[1])], [], quote.Version));
        shop = (await owner.GetFromJsonAsync<ShopDesignDto>(Uri($"{Path}/{shop.Id}")))!;
        shop = await SendAsync<ShopDesignDto>(owner, HttpMethod.Post, $"{Path}/{shop.Id}/new-revision", new ShopDesignActionRequest(shop.Version));
        await SendAsync<ShopDesignDto>(owner, HttpMethod.Put, $"{Path}/{shop.Id}", Save(shop) with
        {
            Walls = [Save(shop).Walls[0] with { Units = [ToSave(shop.Walls[0].Units[0]) with { ShelfLooks = [new(0, "Arch"), new(1, "ThreeArches")] }] }],
        });
        quote = await SendAsync<QuotationDto>(owner, HttpMethod.Post, $"/api/quotations/{quote.Id}/update-from-design", new QuotationActionRequest(null, quote.Version));
        Assert.Equal([("Standing backdrop: Arch", 1m, 750m), ("Standing backdrop: Three arches", 1m, 0m)], quote.Lines.Select(l => (l.Description, l.Quantity, l.Rate)));

        // So does a price on a picture of the unit and some shelves, when the count in its text changes.
        SaveShopUnitRequest Both(params ShelfLookDto[] levels) => showcase with { BackdropId = other.Id, ShelfLooks = levels };
        SaveShopDesignRequest Two(SaveShopUnitRequest second) => new(null, lead.Id, null, "Two", null, null, [], null, [Both(), second with { Code = "W2", BackdropId = picture.Id }]);
        var two = await SendAsync<ShopDesignDto>(owner, HttpMethod.Post, Path, Two(Both(new ShelfLookDto(1, BackdropId: other.Id))));
        quote = await QuoteAsync(two.Id);
        var mixed = quote.Lines.Single(l => l.Description == "Backdrop: Beige (per sq ft, 1 unit, 1 shelf)");
        quote = await SendAsync<QuotationDto>(owner, HttpMethod.Put, $"/api/quotations/{quote.Id}", new SaveQuotationRequest(null, null, null, quote.ValidTill, quote.PlaceOfSupply, null,
            quote.Terms, null, [.. quote.Lines.Select(l => l == mixed ? ToSave(l) with { Rate = 321m } : ToSave(l))], [], quote.Version));
        two = (await owner.GetFromJsonAsync<ShopDesignDto>(Uri($"{Path}/{two.Id}")))!;
        two = await SendAsync<ShopDesignDto>(owner, HttpMethod.Post, $"{Path}/{two.Id}/new-revision", new ShopDesignActionRequest(two.Version));
        await SendAsync<ShopDesignDto>(owner, HttpMethod.Put, $"{Path}/{two.Id}", Save(two) with
        {
            FreeUnits = [ToSave(two.FreeUnits[0]), ToSave(two.FreeUnits[1]) with { ShelfLooks = [new(1, BackdropId: other.Id), new(2, BackdropId: other.Id)] }],
        });
        quote = await SendAsync<QuotationDto>(owner, HttpMethod.Post, $"/api/quotations/{quote.Id}/update-from-design", new QuotationActionRequest(null, quote.Version));
        Assert.Equal(321m, quote.Lines.Single(l => l.Description == "Backdrop: Beige (per sq ft, 1 unit, 2 shelves)").Rate);

        // The unit type becomes a glass counter in the library: the quotation opens, says what changed, and one can be made.
        SaveShopDesignRequest Pictured(string name) => new(null, lead.Id, null, name, null, null, [], null,
            [showcase with { ShelfLooks = [new(0, "Arch"), new(1, BackdropId: picture.Id)] }], IsCounter: true);
        var before = await SendAsync<ShopDesignDto>(owner, HttpMethod.Post, Path, Pictured("Quoted before"));
        var after = await SendAsync<ShopDesignDto>(owner, HttpMethod.Post, Path, Pictured("Quoted after"));
        var made = await QuoteAsync(before.Id);
        Assert.Equal(["Standing backdrop: Arch", "Backdrop: Arch, gold line (per sq ft, 1 shelf)"], made.Lines.Select(l => l.Description));
        await SendAsync<UnitTypeDto>(owner, HttpMethod.Put, $"/api/design/unit-types/{type.Id}", new SaveUnitTypeRequest(
            type.Name, type.WidthMm, type.HeightMm, type.DepthMm, type.BaseHeightMm, type.GlassHeightMm, type.ShelfHeights, type.PlanColour, true, type.Version, Glass: "Box"));

        Assert.True((await owner.GetFromJsonAsync<QuotationDto>(Uri($"/api/quotations/{made.Id}")))!.ShopDesign!.Changed);
        Assert.Equal(HttpStatusCode.OK, (await owner.GetAsync(Uri($"{Path}/{after.Id}/sheets/DesignSheet"))).StatusCode);
        after = await PutAsync(after, ToSave(after.FreeUnits[0])); // the picture saved before stays
        Assert.Equal(picture.Id, after.FreeUnits[0].ShelfLooks![1].BackdropId);
        Assert.Equal(["Standing backdrop: Arch"], (await QuoteAsync(after.Id)).Lines.Select(l => l.Description));
    }

    /// <summary>
    /// Task D.9: the quotation made from a design shares the design sheet and a 3D link. Both need no sign-in, open only once
    /// the quotation is sent, show no prices or notes, hand out only the files the design uses, and stop after Valid till.
    /// </summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Share_from_the_shop(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        long propId, otherPropId;
        await using (var db = await databases.CreateContextAsync(provider))
        {
            MasterSeeder.AddStartingItems(db, company.CompanyId);
            var rate = new TaxRate(company.CompanyId, 18m, 1, true);
            var hsn = new HsnCode(company.CompanyId, "9403", "Display fixtures", null);
            db.TaxRates.Add(rate);
            db.HsnCodes.Add(hsn);
            await db.SaveChangesAsync();
            var items = await db.MasterItems.IgnoreQueryFilters().Where(m => m.CompanyId == company.CompanyId).ToListAsync();
            long Id(MasterList list, string name) => items.Single(m => m.List == list && m.Name == name).Id;
            var product = new Product("UVI-NECK", "UVI neck bust", Id(MasterList.ProductCategory, "Necklace bust"), null, Id(MasterList.Unit, "Nos"), hsn.Id, rate.Id, null);
            SetCompany(product, company.CompanyId);
            db.Products.Add(product);
            await db.SaveChangesAsync();
            var bust = new ProductVariant(product.Id, "H 30 cm", 200, 120, 300, 1234.56m, null, true);
            var small = new ProductVariant(product.Id, "H 23 cm", 150, 100, 230, 800m, null, true);
            SetCompany(bust, company.CompanyId);
            SetCompany(small, company.CompanyId);
            db.ProductVariants.AddRange(bust, small);
            await db.SaveChangesAsync();
            await Infrastructure.Design.DesignLibraryDefaults.EnsureAsync(db, default, company.CompanyId);
            var necklace = await db.MasterItems.IgnoreQueryFilters().SingleAsync(m => m.CompanyId == company.CompanyId && m.List == MasterList.PropType && m.Name == "Necklace");
            var prop = new DesignProp(bust.Id, necklace.Id, null);
            var other = new DesignProp(small.Id, necklace.Id, null);
            SetCompany(prop, company.CompanyId);
            SetCompany(other, company.CompanyId);
            db.DesignProps.AddRange(prop, other);
            await db.SaveChangesAsync();
            (propId, otherPropId) = (prop.Id, other.Id);
        }

        await using var api = await StartApiAsync(provider);
        using var sales = await SignInAsync(api, company.Salesperson);
        using var anyone = api.CreateClient();
        var used = await AddBackdropAsync(sales, "Arch, gold line");
        var unused = await AddBackdropAsync(sales, "Fluted beige");
        var lead = await LeadAsync(sales, "CMR Jewellery", "9847012345");
        var options = (await sales.GetFromJsonAsync<ShopDesignOptionsDto>(Uri("/api/site-designs/options")))!;
        var showcase = options.UnitTypes.Single(t => t.Name == "Wall showcase");
        var w1 = Unit(showcase, "W1", 1490, 0) with
        {
            BackdropId = used.Id,
            Placements = [new SaveShopPlacementRequest(null, propId, 1, 0, 18)],
            Bases = [new SaveShopBaseRequest(null, 0, "Oval", 300, 200, 40, Rate: 4321m)], // task F.50: our prices stay with us
            Trays = [new SaveShopTrayRequest(null, 2, 1, "RingSlot", 350, 250, 40, 4, 5, Rate: 4321m)],
        };
        var design = await SendAsync<ShopDesignDto>(sales, HttpMethod.Post, "/api/site-designs",
            new SaveShopDesignRequest(null, lead.Id, null, "First floor", null, "Owner gives 10% off if pushed",
                [Wall(null, "A", 6000) with { Units = [w1] }, Wall(null, "B", 4000), Wall(null, "C", 6000)], null));
        var quote = await SendAsync<QuotationDto>(sales, HttpMethod.Post, $"/api/quotations/from-design/{design.Id}", new { });

        // The Send box texts carry the design sheet and the 3D view below the template text, on the quotation's key.
        var share = (await sales.GetFromJsonAsync<QuotationShareDto>(Uri($"/api/quotations/{quote.Id}/share")))!;
        var token = share.Link[(share.Link.LastIndexOf('/') + 1)..];
        Assert.Contains($"Design sheet: http://localhost/{DesignLinks.PublicPath}{token}/sheet", share.WhatsAppText, StringComparison.Ordinal);
        Assert.Contains($"See your shop in 3D: http://localhost/view/{token}", share.WhatsAppText, StringComparison.Ordinal);
        Assert.Contains($"/view/{token}", share.EmailBody, StringComparison.Ordinal);
        var view = Uri($"/{DesignLinks.PublicPath}{token}");
        var sheet = Uri($"/{DesignLinks.PublicPath}{token}/sheet");
        var image = Uri($"/{DesignLinks.PublicPath}{token}/backdrops/{used.Id}/image");

        // Not sent yet: nothing opens.
        Assert.Equal(HttpStatusCode.NotFound, (await anyone.GetAsync(view)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await anyone.GetAsync(sheet)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await anyone.GetAsync(image)).StatusCode);

        // Sent: the 3D data with only what the design uses, and no prices or notes anywhere in it.
        await SendAsync<QuotationDto>(sales, HttpMethod.Post, $"/api/quotations/{quote.Id}/send", new QuotationActionRequest(null, quote.Version));
        using (var opened = await anyone.GetAsync(view))
        {
            Assert.Equal(HttpStatusCode.OK, opened.StatusCode);
            Assert.True(opened.Headers.CacheControl?.NoStore);
            var json = await opened.Content.ReadAsStringAsync();
            Assert.DoesNotContain("rate", json, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("1234", json, StringComparison.Ordinal);
            Assert.DoesNotContain("4321", json, StringComparison.Ordinal);
            Assert.DoesNotContain("10% off", json, StringComparison.Ordinal);
            var shared = (await opened.Content.ReadFromJsonAsync<SharedDesignDto>())!;
            Assert.Equal(("CMR Jewellery", "First floor", "A", quote.ValidTill), (shared.PartyName, shared.FloorName, shared.Revision, shared.ValidTill));
            Assert.Null(shared.CompanyPhone); // blank in Settings
            Assert.Equal([used.Id], shared.Backdrops.Select(b => b.Id));
            Assert.Equal([propId], shared.Props.Select(p => p.Id));
            Assert.Equal(18, shared.Walls[0].Units[0].Placements[0].Quantity);
            Assert.Equal((300, 350), (shared.Walls[0].Units[0].Bases!.Single().WidthMm, shared.Walls[0].Units[0].Trays!.Single().WidthMm));
        }

        // Task H.10: the company's own phone, once Settings has one.
        await using (var db = await databases.CreateContextAsync(provider))
        {
            await db.Companies.IgnoreQueryFilters().Where(c => db.Quotations.IgnoreQueryFilters().Any(q => q.Id == quote.Id && q.CompanyId == c.Id)).ExecuteUpdateAsync(u => u.SetProperty(c => c.Phone, "0422 255 0101"));
        }

        Assert.Equal("0422 255 0101", (await anyone.GetFromJsonAsync<SharedDesignDto>(view))!.CompanyPhone);

        using (var pdf = await anyone.GetAsync(sheet))
        {
            Assert.Equal(HttpStatusCode.OK, pdf.StatusCode);
            Assert.Equal("%PDF"u8.ToArray(), (await pdf.Content.ReadAsByteArrayAsync())[..4]);
        }

        // Files: only the ones this design uses (the prop here has no model yet).
        System.Net.Http.Headers.EntityTagHeaderValue tag;
        using (var picture = await anyone.GetAsync(image))
        {
            Assert.Equal((HttpStatusCode.OK, true), (picture.StatusCode, picture.Headers.CacheControl!.NoCache));
            tag = picture.Headers.ETag!;
        }

        async Task<HttpStatusCode> AskAgainAsync()
        {
            using var ask = new HttpRequestMessage(HttpMethod.Get, image);
            ask.Headers.IfNoneMatch.Add(tag);
            using var answer = await anyone.SendAsync(ask);
            return answer.StatusCode;
        }

        Assert.Equal(HttpStatusCode.NotModified, await AskAgainAsync()); // task H.6
        Assert.Equal(HttpStatusCode.NotFound, (await anyone.GetAsync(Uri($"/{DesignLinks.PublicPath}{token}/backdrops/{unused.Id}/image"))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await anyone.GetAsync(Uri($"/{DesignLinks.PublicPath}{token}/props/{propId}/model"))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await anyone.GetAsync(Uri($"/{DesignLinks.PublicPath}{token}/props/{otherPropId}/model"))).StatusCode);

        // Past Valid till: the page says expired, the sheet too, and files stop.
        await using (var db = await databases.CreateContextAsync(provider))
        {
            await db.Quotations.IgnoreQueryFilters().Where(q => q.Id == quote.Id).ExecuteUpdateAsync(u => u.SetProperty(q => q.ValidTill, Today.AddDays(-1)));
        }

        using (var expired = await anyone.GetAsync(view))
        {
            Assert.Equal(HttpStatusCode.Gone, expired.StatusCode);
            Assert.Contains("expired", (await expired.Content.ReadFromJsonAsync<ProblemDetails>())!.Detail, StringComparison.Ordinal);
        }

        Assert.Equal(HttpStatusCode.Gone, (await anyone.GetAsync(sheet)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await anyone.GetAsync(image)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, await AskAgainAsync()); // no 304 for a picture kept from before
        Assert.Equal(HttpStatusCode.NotFound, (await anyone.GetAsync(Uri($"/{DesignLinks.PublicPath}{new string('x', 43)}"))).StatusCode);
    }

    private static async Task<BackdropDto> AddBackdropAsync(HttpClient client, string name, string pricing = "PerPiece")
    {
        using var form = new MultipartFormDataContent
        {
            { new StringContent(name), "name" },
            { new StringContent(pricing), "pricing" },
            { new StringContent("2500"), "rate" },
            { new StringContent("true"), "isActive" },
        };
        var png = new ByteArrayContent(Convert.FromBase64String("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="));
        png.Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue("image/png");
        form.Add(png, "image", "backdrop.png");
        using var response = await client.PostAsync(Uri("/api/design/backdrops"), form);
        Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<BackdropDto>())!;
    }

    private static SaveQuotationLineRequest ToSave(QuotationLineDto l) =>
        new(l.ProductVariantId, l.Description, l.FinishId, l.ColourId, l.Quantity, l.UnitId, l.Rate, l.DiscountPercent, l.TaxRateId, null, l.FromDesign);

    private static void SetCompany(object entity, long companyId) =>
        entity.GetType().GetProperty("CompanyId")!.SetValue(entity, companyId);

    private static SaveShopUnitRequest Unit(UnitTypeDto type, string code, int width, int pillar) =>
        new(null, type.Id, type.Name, code, width, type.HeightMm, type.DepthMm, type.BaseHeightMm, type.GlassHeightMm, type.ShelfHeights, pillar, 0, 0, 0, 0, 0, null, null);

    private static SaveShopUnitRequest ToSave(ShopUnitDto u) =>
        new SaveShopUnitRequest(u.Id, u.UnitTypeId, u.Name, u.Code, u.WidthMm, u.HeightMm, u.DepthMm, u.BaseHeightMm, u.GlassHeightMm, u.ShelfHeights, u.PillarAfterMm,
            u.FromLeftMm, u.XMm, u.YMm, u.RotationDegrees, u.BoardCount, u.BoardLengthMm, u.BoardWidthMm,
            u.BackdropId, u.CabinetColourId, u.ShelfColourId, u.PillarColourId, u.GlassColourId, u.BoardColourId,
            [.. u.Placements.Select(p => new SaveShopPlacementRequest(p.Id, p.PropId, p.Shelf, p.Board, p.Quantity, p.Positions, p.BodyColourId, p.MetalColourId, p.MarginLeftMm, p.MarginRightMm, p.GapMm, p.OnBase))],
            u.TopShape) with { MirrorBack = u.MirrorBack, LitShelves = u.LitShelves, DrawerCount = u.DrawerCount, TopSpotlight = u.TopSpotlight, DeckStyle = u.DeckStyle, DeckSteps = u.DeckSteps, DeckRiseMm = u.DeckRiseMm,
                Arm1DepthMm = u.Arm1DepthMm, Arm2DepthMm = u.Arm2DepthMm, CornerSide = u.CornerSide, RailGapMm = u.RailGapMm, NichesAcross = u.NichesAcross, NichesDown = u.NichesDown,
                Bases = [.. (u.Bases ?? []).Select(b => new SaveShopBaseRequest(b.Id, b.OnBase, b.Shape, b.WidthMm, b.DepthMm, b.HeightMm, b.Tiers, b.StepMm, b.ColourId, b.PrintBackdropId, b.PrintOn, b.BaseTypeId, b.Rate, b.FromLeftMm, b.Shelf, b.FromFrontMm, b.TurnDegrees, b.RaiseMm))],
                Trays = [.. (u.Trays ?? []).Select(t => new SaveShopTrayRequest(t.Id, t.Shelf, t.Count, t.PadType, t.WidthMm, t.DepthMm, t.HeightMm, t.Rows, t.Columns, t.ColourId, t.PadColourId, t.TrayTypeId, t.Rate, t.Standing, t.FromLeftMm, t.OnBase, t.FromFrontMm, t.Positions))],
                ShelfLooks = u.ShelfLooks, NicheMerges = u.NicheMerges, FromFloorMm = u.FromFloorMm };

    private static SaveShopWallRequest Wall(long? id, string name, int length, params SaveShopOpeningRequest[] openings) =>
        new(id, name, length, 3000, 90, openings);

    private static SaveShopDesignRequest Save(ShopDesignDto d) =>
        new(null, null, d.ShowroomId, d.FloorName, d.AssignedToId, d.Notes,
            [.. d.Walls.Select(w => new SaveShopWallRequest(w.Id, w.Name, w.LengthMm, w.HeightMm, w.CornerDegrees,
                [.. w.Openings.Select(o => new SaveShopOpeningRequest(o.Id, o.Type, o.Name, o.FromLeftMm, o.WidthMm, o.FromFloorMm, o.HeightMm))],
                [.. w.Units.Select(ToSave)], w.ColourId, w.PanelStyle, w.PanelFromLeftMm, w.PanelWidthMm, w.PanelSizeMm))],
            d.Version,
            [.. d.FreeUnits.Select(ToSave)],
            d.ThemeId, d.FloorColourId, d.CeilingColourId, d.WallColourId, d.WallThicknessMm,
            d.FloorTileMm, d.FloorBorderMm, d.FloorInlayMm, d.FloorAccentColourId, d.PlanPicture);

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
