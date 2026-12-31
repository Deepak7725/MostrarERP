using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Auth;
using Mostrar.Application.Crm;
using Mostrar.Application.Design;
using Mostrar.Application.Sales;
using Mostrar.Domain.Catalogue;
using Mostrar.Domain.Common;
using Mostrar.Domain.Design;
using Mostrar.Domain.Masters;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;
using Mostrar.Tests.Integration.Auth;
using Mostrar.Tests.Integration.Database;

namespace Mostrar.Tests.Integration.Design;

/// <summary>Tasks K.2b to K.6: niches and boards on their own, arranging by hand, the shared list, joined boxes, joining into a shop.</summary>
public partial class ShopDesignsTests
{
    private const string Designs = "/api/site-designs";

    private sealed record Setup(TestCompany Company, WebApplicationFactory<Program> Api, HttpClient Owner, HttpClient Sales, ShopDesignOptionsDto Options, long PropId) : IAsyncDisposable
    {
        public UnitTypeDto Type(string name) => Options.UnitTypes.Single(t => t.Name == name);

        public async ValueTask DisposeAsync()
        {
            Owner.Dispose();
            Sales.Dispose();
            await Api.DisposeAsync();
        }
    }

    /// <summary>A company with a bust of 200 × 120 × 300 mm.</summary>
    private async Task<Setup> SetupAsync(DatabaseProvider provider)
    {
        var company = await TestCompany.CreateAsync(databases, provider);
        long propId;
        await using (var db = await databases.CreateContextAsync(provider))
        {
            MasterSeeder.AddStartingItems(db, company.CompanyId);
            var rate = new TaxRate(company.CompanyId, 18m, 1, true);
            var hsn = new HsnCode(company.CompanyId, "9403", "Display fixtures", null);
            db.HsnCodes.Add(hsn);
            db.TaxRates.Add(rate);
            await db.SaveChangesAsync();
            var items = await db.MasterItems.IgnoreQueryFilters().Where(m => m.CompanyId == company.CompanyId).ToListAsync();
            var product = new Product("UVI-NECK", "UVI neck bust", items.First(m => m.List == MasterList.ProductCategory).Id, null, items.First(m => m.List == MasterList.Unit).Id, hsn.Id, rate.Id, null);
            SetCompany(product, company.CompanyId);
            db.Products.Add(product);
            await db.SaveChangesAsync();
            var bust = new ProductVariant(product.Id, "H 30 cm", 200, 120, 300, 1000m, null, true);
            SetCompany(bust, company.CompanyId);
            db.ProductVariants.Add(bust);
            await db.SaveChangesAsync();
            await Infrastructure.Design.DesignLibraryDefaults.EnsureAsync(db, default, company.CompanyId);
            var necklace = await db.MasterItems.IgnoreQueryFilters().SingleAsync(m => m.CompanyId == company.CompanyId && m.List == MasterList.PropType && m.Name == "Necklace");
            var prop = new DesignProp(bust.Id, necklace.Id, 24);
            SetCompany(prop, company.CompanyId);
            db.DesignProps.Add(prop);
            await db.SaveChangesAsync();
            propId = prop.Id;
        }

        var api = await StartApiAsync(provider);
        var owner = await SignInAsync(api, company.Owner);
        var sales = await SignInAsync(api, company.Salesperson);
        return new(company, api, owner, sales, (await sales.GetFromJsonAsync<ShopDesignOptionsDto>(Uri($"{Designs}/options")))!, propId);
    }

    private static SaveShopDesignRequest Counter(long? leadId, string name, SaveShopUnitRequest unit) =>
        new(null, leadId, null, name, null, null, [], null, [unit], IsCounter: true, IsShared: leadId is null);

    private static Task<ShopDesignDto> MakeAsync(HttpClient client, long? leadId, string name, SaveShopUnitRequest unit) =>
        SendAsync<ShopDesignDto>(client, HttpMethod.Post, Designs, Counter(leadId, name, unit));

    private static async Task RefusedAsync(Task<HttpResponseMessage> call, string message, HttpStatusCode code = HttpStatusCode.UnprocessableEntity)
    {
        using var response = await call;
        var text = await response.Content.ReadAsStringAsync();
        Assert.True(response.StatusCode == code, text);
        Assert.Contains(message, (await response.Content.ReadFromJsonAsync<ProblemDetails>())!.Detail, StringComparison.Ordinal);
    }

    private static async Task KeepAsync(byte[] pdf, string name)
    {
        if (Environment.GetEnvironmentVariable("MOSTRAR_SHEETS_DIR") is { } keep)
        {
            Directory.CreateDirectory(keep);
            await File.WriteAllBytesAsync(Path.Combine(keep, name), pdf);
        }
    }

    /// <summary>Tasks K.2b and K.3: a niche and a Dikko board alone; props, a tray and a base arranged by hand, saved, refused, drawn.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task A_niche_and_a_board_alone_and_things_arranged_by_hand(DatabaseProvider provider)
    {
        await using var s = await SetupAsync(provider);
        var lead = await LeadAsync(s.Sales, "CMR Jewellery", "9847012345");
        var niche = await MakeAsync(s.Sales, lead.Id, "Arch niche", Unit(s.Type("Niche"), "N1", 600, 0) with { FromFloorMm = 900, TopShape = "RoundArch", TopSpotlight = true, MirrorBack = true });
        Assert.Equal((900, "RoundArch", true, true), (niche.FreeUnits[0].FromFloorMm, niche.FreeUnits[0].TopShape, niche.FreeUnits[0].TopSpotlight, niche.FreeUnits[0].MirrorBack));
        var sheet = await s.Sales.GetByteArrayAsync(Uri($"{Designs}/{niche.Id}/sheets/WallElevation"));
        Assert.Contains("Hangs", string.Join(" ", PdfText.Of(sheet)), StringComparison.Ordinal);
        Assert.Equal((1, 0), (TimesDrawn(sheet, "900"), TimesDrawn(sheet, "1,500"))); // drawn at its height above the floor; its own height (600) is not added to it
        await KeepAsync(sheet, $"{provider}-K2b-niche.pdf");

        var dikko = Unit(s.Type("Dikko board"), "D1", 1200, 0) with { RailGapMm = 50, ShelfHeights = [400] };
        SaveShopPlacementRequest Put(int shelf, params PiecePositionDto[] at) => new(null, s.PropId, shelf, 0, at.Length, at);
        var board = await MakeAsync(s.Sales, lead.Id, "Board", dikko with { Placements = [Put(1, new PiecePositionDto(0, 0, 45))] });
        Assert.Equal((50, 45), (board.FreeUnits[0].RailGapMm, board.FreeUnits[0].Placements[0].Positions![0].Turn));
        await ExpectFieldErrorAsync(s.Sales.PostAsJsonAsync(Uri(Designs), Counter(lead.Id, "Board", dikko with { Placements = [Put(1, new PiecePositionDto(0, 0, 0, 50))] })), "freeUnits[0].placements[0].positions[0]");
        await ExpectFieldErrorAsync(s.Sales.PostAsJsonAsync(Uri(Designs), Counter(lead.Id, "Board", dikko with { NicheMerges = [new(0, 0, 1, 2)] })), "freeUnits[0].nicheMerges[0]");

        // A glass counter: a turned bust on a step, two trays each their own way, a turned base on a step near the front.
        var tray = new SaveShopTrayRequest(null, 0, 2, "RingSlot", 200, 150, 30, 2, 3, Positions: [new(-700, 0, 30), new(-400, 0, 0, 40)]);
        var riser = new SaveShopBaseRequest(null, 0, "Rectangle", 300, 200, 60, FromLeftMm: 1400, FromFrontMm: 50, TurnDegrees: 15, RaiseMm: 20);
        var glass = Unit(s.Type("Counter"), "C1", 2000, 0) with { HeightMm = 1600, GlassHeightMm = 500, Placements = [Put(0, new PiecePositionDto(0, 0, 350, 100), new PiecePositionDto(0, 50))], Trays = [tray], Bases = [riser] };
        Task Bad(string field, SaveShopUnitRequest u) => ExpectFieldErrorAsync(s.Sales.PostAsJsonAsync(Uri(Designs), Counter(lead.Id, "C", u)), $"freeUnits[0].{field}");
        await Bad("placements[0].positions[0].turn", glass with { Placements = [Put(0, new PiecePositionDto(0, 0, 360))] });
        await Bad("placements[0].positions[0].raiseMm", glass with { Placements = [Put(0, new PiecePositionDto(0, 0, 0, 1001))] });
        await Bad("placements[0].positions[0]", glass with { Placements = [Put(0, new PiecePositionDto(990, 0, 10))] });
        await Bad("trays[0].positions", glass with { Trays = [tray with { Count = 3 }] });
        await Bad("trays[0].positions", glass with { Trays = [tray with { Standing = true }] });
        await Bad("trays[0].positions[1]", glass with { Trays = [tray with { Positions = [new(-700, 0), new(0, 290, 5)] }] });
        await Bad("bases[0].fromLeftMm", glass with { Bases = [riser with { FromFrontMm = 0, TurnDegrees = 45 }] });
        await Bad("bases[0].turnDegrees", glass with { Bases = [riser with { TurnDegrees = -1 }] });

        var made = await MakeAsync(s.Sales, lead.Id, "Front counter", glass);
        var unit = made.FreeUnits[0];
        Assert.Equal(glass.Placements![0].Positions, unit.Placements[0].Positions);
        Assert.Equal(tray.Positions, unit.Trays![0].Positions);
        Assert.Equal((50, 15, 20), (unit.Bases![0].FromFrontMm, unit.Bases[0].TurnDegrees, unit.Bases[0].RaiseMm));
        sheet = await s.Sales.GetByteArrayAsync(Uri($"{Designs}/{made.Id}/sheets/PropLayout"));
        await KeepAsync(sheet, $"{provider}-K3-arranged.pdf");

        // The counter made shorter later: what stood there is accepted as saved, moved to another wrong place it is not.
        var trayAt = ToSave(unit) with { WidthMm = 1500, Bases = [] };
        var shorter = await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Put, $"{Designs}/{made.Id}", Save(made) with { FreeUnits = [trayAt] });
        await ExpectFieldErrorAsync(s.Sales.PutAsJsonAsync(Uri($"{Designs}/{made.Id}"), Save(shorter) with
        {
            FreeUnits = [ToSave(shorter.FreeUnits[0]) with { Trays = [ToSave(shorter.FreeUnits[0]).Trays![0] with { Positions = [new(-701, 0, 30), new(-400, 0, 0, 40)] }] }],
        }), "freeUnits[0].trays[0].positions[0]");

        // A revision keeps the arrangement.
        var revB = await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Post, $"{Designs}/{made.Id}/new-revision", new ShopDesignActionRequest(shorter.Version));
        Assert.Equal(tray.Positions, revB.FreeUnits[0].Trays![0].Positions);
    }

    /// <summary>Task K.5: a niche case with joined boxes, a prop, a look and a light per box; old niche units keep their rows.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Niche_case_with_joined_boxes(DatabaseProvider provider)
    {
        await using var s = await SetupAsync(provider);
        var lead = await LeadAsync(s.Sales, "CMR Jewellery", "9847012345");
        var picture = await AddBackdropAsync(s.Sales, "Arch, gold line", "PerSqFt");
        var type = s.Type("Niche case");
        var plain = Unit(type, "N1", 1200, 0) with { FromFloorMm = 900, NichesAcross = 2, NichesDown = 2 };
        SaveShopPlacementRequest Put(int box, int count) => new(null, s.PropId, box, 0, count);

        // Without joined boxes the rows stay the levels, as before.
        var old = await MakeAsync(s.Sales, lead.Id, "Old", plain with { Placements = [Put(1, 2)] });
        Assert.Null(old.FreeUnits[0].NicheMerges);
        await ExpectFieldErrorAsync(s.Sales.PostAsJsonAsync(Uri(Designs), Counter(lead.Id, "Old", plain with { Placements = [Put(2, 2)] })), "freeUnits[0].placements[0].shelf");

        var joined = plain with
        {
            NicheMerges = [new(0, 0, 1, 2)], Placements = [Put(0, 3), Put(3, 1)],
            ShelfLooks = [new(0, BackdropId: picture.Id), new(2, "Fluted", Lit: true)],
        };
        Task Bad(string field, SaveShopUnitRequest u) => ExpectFieldErrorAsync(s.Sales.PostAsJsonAsync(Uri(Designs), Counter(lead.Id, "N", u)), $"freeUnits[0].{field}");
        await Bad("nicheMerges[1]", joined with { NicheMerges = [new(0, 0, 1, 2), new(0, 1, 2, 1)] });
        await Bad("nicheMerges[0]", joined with { NicheMerges = [new(1, 0, 2, 1)] });
        await Bad("placements[0].shelf", joined with { Placements = [Put(1, 1)] }); // swallowed by the joined box
        await Bad("shelfLooks[0].shelf", joined with { ShelfLooks = [new(1, "Fluted")] });
        await Bad("bases[0].shelf", joined with { Bases = [new SaveShopBaseRequest(null, 0, "Rectangle", 200, 100, 50, Shelf: 1)] });
        await Bad("trays[0].shelf", joined with { Trays = [new SaveShopTrayRequest(null, 1, 1, "RingSlot", 200, 150, 30, 2, 3)] });
        await Bad("bases[0].fromLeftMm", joined with { Bases = [new SaveShopBaseRequest(null, 0, "Rectangle", 520, 100, 50, Shelf: 2)] });

        var made = await MakeAsync(s.Sales, lead.Id, "Niche case", joined);
        var unit = made.FreeUnits[0];
        Assert.Equal(joined.NicheMerges, unit.NicheMerges);
        Assert.Equal([(0, 3), (3, 1)], unit.Placements.Select(p => (p.Shelf, p.Quantity)));
        Assert.Equal(joined.ShelfLooks, unit.ShelfLooks);
        await KeepAsync(await s.Sales.GetByteArrayAsync(Uri($"{Designs}/{made.Id}/sheets/PropLayout")), $"{provider}-K5-boxes.pdf");

        // The joined box's picture: 1,080 × 510 mm = 5.93 sq ft.
        var quote = await SendAsync<QuotationDto>(s.Sales, HttpMethod.Post, $"/api/quotations/from-design/{made.Id}", new { });
        Assert.Contains(quote.Lines, l => l.Description.StartsWith("Backdrop: Arch, gold line", StringComparison.Ordinal) && l.Quantity == 5.93m);
        Assert.Equal(4m, quote.Lines.Where(l => l.ProductVariantId is not null).Sum(l => l.Quantity));

        // An older browser tab (no list sent) keeps the joined boxes, splitting sends an empty one; a revision copies them.
        var revB = await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Post, $"{Designs}/{made.Id}/new-revision",
            new ShopDesignActionRequest((await s.Sales.GetFromJsonAsync<ShopDesignDto>(Uri($"{Designs}/{made.Id}")))!.Version));
        revB = await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Put, $"{Designs}/{revB.Id}", Save(revB) with { FreeUnits = [ToSave(revB.FreeUnits[0]) with { NicheMerges = null }] });
        Assert.Equal(joined.NicheMerges, revB.FreeUnits[0].NicheMerges);
        revB = await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Put, $"{Designs}/{revB.Id}", Save(revB) with { FreeUnits = [ToSave(revB.FreeUnits[0]) with { NicheMerges = [], Placements = [Put(1, 1)] }] });
        Assert.Equal((0, 1), (revB.FreeUnits[0].NicheMerges!.Count, revB.FreeUnits[0].Placements[0].Shelf));
    }

    /// <summary>
    /// Task K.4: the shared list is seen by everyone of the company with Site designs and by no other company, stays out of the
    /// other lists, and is copied for a customer without changing.
    /// </summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Shared_counters_and_copies(DatabaseProvider provider)
    {
        await using var s = await SetupAsync(provider);
        await using var stranger = await SetupAsync(provider);
        var lead = await LeadAsync(s.Sales, "CMR Jewellery", "9847012345");
        var ownersLead = await LeadAsync(s.Owner, "Bhima", "9847012346");
        var unit = Unit(s.Type("Counter"), "C1", 2000, 0) with { Placements = [new SaveShopPlacementRequest(null, s.PropId, 0, 0, 2)] };

        // Never by accident: the word shared is needed, only for a counter, never with a customer.
        await ExpectFieldErrorAsync(s.Owner.PostAsJsonAsync(Uri(Designs), Counter(null, "L", unit) with { IsShared = false }), "customerId");
        await ExpectFieldErrorAsync(s.Owner.PostAsJsonAsync(Uri(Designs), Counter(null, "L", unit) with { IsCounter = false }), "isShared");
        await ExpectFieldErrorAsync(s.Owner.PostAsJsonAsync(Uri(Designs), Counter(lead.Id, "L", unit) with { IsShared = true }), "isShared");

        var shared = await MakeAsync(s.Owner, null, "Ring counter", unit);
        Assert.Equal((true, "", false, false, false, false), (shared.IsShared, shared.PartyName, shared.CanRevise, shared.CanMarkShown, shared.CanMakeQuotation, shared.CanChangeParty));
        var ownersOwn = await MakeAsync(s.Owner, ownersLead.Id, "Bhima counter", unit);

        // The salesperson (own designs only) sees the shared one and may change it, not the Owner's customer's.
        Assert.Equal([(shared.Id, true)], (await ListAsync(s.Sales, $"{Designs}?kind=shared")).Items.Select(d => (d.Id, d.IsShared)));
        Assert.Equal(0, (await ListAsync(s.Sales, Designs)).Total);
        Assert.Equal(ownersOwn.Id, (await ListAsync(s.Owner, Designs)).Items.Single().Id);
        Assert.Equal(ownersOwn.Id, (await ListAsync(s.Owner, $"{Designs}?kind=counters")).Items.Single().Id);
        Assert.Equal(HttpStatusCode.OK, (await s.Owner.GetAsync(Uri($"{Designs}/export?kind=shared"))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await s.Sales.GetAsync(Uri($"{Designs}/{ownersOwn.Id}"))).StatusCode);
        shared = await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Put, $"{Designs}/{shared.Id}", Save(shared) with { FloorName = "Ring counter 2 m" });
        foreach (var kind in new[] { "WallElevation", "PropLayout", "DesignSheet" })
        {
            Assert.Equal("%PDF"u8.ToArray(), (await s.Sales.GetByteArrayAsync(Uri($"{Designs}/{shared.Id}/sheets/{kind}")))[..4]);
        }

        // Another company never sees, copies or joins it.
        Assert.Equal(0, (await ListAsync(stranger.Owner, $"{Designs}?kind=shared")).Total);
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.Owner.GetAsync(Uri($"{Designs}/{shared.Id}"))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.Owner.PostAsJsonAsync(Uri($"{Designs}/{shared.Id}/copy"), new CopyCounterRequest(null, null, null, "X", true))).StatusCode);
        var strangersLead = await LeadAsync(stranger.Owner, "Other", "9847012349");
        await ExpectFieldErrorAsync(stranger.Owner.PostAsJsonAsync(Uri($"{Designs}/join"), new JoinCountersRequest([new(shared.Id)], LeadId: strangersLead.Id, FloorName: "G")), "pieces[0].designId");

        // Not for a customer yet.
        await RefusedAsync(s.Sales.PostAsJsonAsync(Uri($"/api/quotations/from-design/{shared.Id}"), new { }), ShopDesign.SharedHasNoCustomer);
        await RefusedAsync(s.Sales.PostAsJsonAsync(Uri($"{Designs}/{shared.Id}/mark-shown"), new ShopDesignActionRequest(shared.Version)), ShopDesign.SharedHasNoCustomer);
        await RefusedAsync(s.Sales.PostAsJsonAsync(Uri($"{Designs}/{shared.Id}/new-revision"), new ShopDesignActionRequest(shared.Version)), "no revisions");
        await RefusedAsync(s.Sales.PutAsJsonAsync(Uri($"{Designs}/{shared.Id}"), Save(shared) with { LeadId = lead.Id }), "Copy this counter");

        // Copied for the lead (once, however often it is sent); the original does not move, and the copy quotes.
        var request = new CopyCounterRequest(null, lead.Id, null, "Ground floor counter", ClientKey: Guid.NewGuid());
        await ExpectFieldErrorAsync(s.Sales.PostAsJsonAsync(Uri($"{Designs}/{shared.Id}/copy"), request with { LeadId = null }), "customerId");
        await ExpectFieldErrorAsync(s.Sales.PostAsJsonAsync(Uri($"{Designs}/{shared.Id}/copy"), request with { LeadId = ownersLead.Id }), "leadId");
        Assert.Equal(HttpStatusCode.NotFound, (await s.Sales.PostAsJsonAsync(Uri($"{Designs}/{ownersOwn.Id}/copy"), request)).StatusCode);
        var copy = await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Post, $"{Designs}/{shared.Id}/copy", request);
        Assert.Equal(copy.Id, (await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Post, $"{Designs}/{shared.Id}/copy", request)).Id);
        Assert.Equal((lead.Id, "A", true, false, "Ground floor counter", 2), (copy.LeadId, copy.Revision, copy.IsCounter, copy.IsShared, copy.FloorName, copy.FreeUnits[0].Placements[0].Quantity));
        Assert.NotEqual(shared.Number, copy.Number);
        await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Put, $"{Designs}/{copy.Id}", Save(copy) with { FreeUnits = [ToSave(copy.FreeUnits[0]) with { WidthMm = 1500, Placements = [new SaveShopPlacementRequest(null, s.PropId, 0, 0, 1)] }] });
        var untouched = (await s.Owner.GetFromJsonAsync<ShopDesignDto>(Uri($"{Designs}/{shared.Id}")))!;
        Assert.Equal((2000, 1, shared.Version), (untouched.FreeUnits[0].WidthMm, untouched.FreeUnits[0].Placements.Count, untouched.Version));
        await SendAsync<QuotationDto>(s.Sales, HttpMethod.Post, $"/api/quotations/from-design/{copy.Id}", new { });
        await RefusedAsync(s.Sales.PutAsJsonAsync(Uri($"{Designs}/{copy.Id}"), Save(copy) with { LeadId = ownersLead.Id }), "");

        // A customer's counter goes into the shared list as another one; deleting needs the delete right.
        var kept = await SendAsync<ShopDesignDto>(s.Owner, HttpMethod.Post, $"{Designs}/{ownersOwn.Id}/copy", new CopyCounterRequest(null, null, null, "Kept", true));
        Assert.Equal((true, 2), (kept.IsShared, (await ListAsync(s.Sales, $"{Designs}?kind=shared")).Total));
        Assert.Equal(HttpStatusCode.Forbidden, (await s.Sales.DeleteAsync(Uri($"{Designs}/{kept.Id}"))).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await s.Owner.DeleteAsync(Uri($"{Designs}/{kept.Id}"))).StatusCode);
        Assert.Equal(1, (await ListAsync(s.Sales, $"{Designs}?kind=shared")).Total);
    }

    /// <summary>Task K.4: a Draft made for the wrong customer or lead goes to the right one, until it is quoted or revised.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task A_draft_moves_to_the_right_customer(DatabaseProvider provider)
    {
        await using var s = await SetupAsync(provider);
        var wrong = await LeadAsync(s.Sales, "Wrong shop", "9847012345");
        var right = await LeadAsync(s.Sales, "Right shop", "9847012346");
        var ownersLead = await LeadAsync(s.Owner, "Bhima", "9847012347");
        var made = await MakeAsync(s.Sales, wrong.Id, "Counter", Unit(s.Type("Counter"), "C1", 2000, 0) with { Placements = [new SaveShopPlacementRequest(null, s.PropId, 0, 0, 2)] });
        Assert.True(made.CanChangeParty);
        var url = Uri($"{Designs}/{made.Id}");

        await ExpectFieldErrorAsync(s.Sales.PutAsJsonAsync(url, Save(made) with { LeadId = ownersLead.Id }), "leadId"); // not theirs
        var same = await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Put, url.ToString(), Save(made) with { LeadId = wrong.Id });
        Assert.Equal(wrong.Id, same.LeadId);
        var moved = await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Put, url.ToString(), Save(same) with { LeadId = right.Id });
        Assert.Equal((right.Id, "Right shop", made.Number, made.FreeUnits[0].Id), (moved.LeadId, moved.PartyName, moved.Number, moved.FreeUnits[0].Id));
        await using (var db = await databases.CreateContextAsync(provider))
        {
            Assert.Contains(await db.ActivityEntries.IgnoreQueryFilters().Where(a => a.RecordId == made.Id && a.RecordType == ShopDesign.RecordKey).Select(a => a.Text).ToListAsync(),
                t => t.Contains("Moved from Wrong shop", StringComparison.Ordinal) && t.Contains("Right shop", StringComparison.Ordinal));
        }

        var revised = await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Post, $"{Designs}/{made.Id}/new-revision", new ShopDesignActionRequest(moved.Version));
        Assert.False(revised.CanChangeParty);
        await RefusedAsync(s.Sales.PutAsJsonAsync(Uri($"{Designs}/{revised.Id}"), Save(revised) with { LeadId = wrong.Id }), "earlier revisions");
        await SendAsync<QuotationDto>(s.Sales, HttpMethod.Post, $"/api/quotations/from-design/{revised.Id}", new { });
        var quoted = await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Post, $"{Designs}/{revised.Id}/new-revision",
            new ShopDesignActionRequest((await s.Sales.GetFromJsonAsync<ShopDesignDto>(Uri($"{Designs}/{revised.Id}")))!.Version));
        await RefusedAsync(s.Sales.PutAsJsonAsync(Uri($"{Designs}/{quoted.Id}"), Save(quoted) with { LeadId = wrong.Id }), "was already made from this design");
    }

    /// <summary>Task K.6: four times one niche, a showcase with its look and two counters joined into a new shop, then more into it: copies, no overlaps, all quoted.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Join_counters_into_a_shop(DatabaseProvider provider)
    {
        await using var s = await SetupAsync(provider);
        var lead = await LeadAsync(s.Sales, "CMR Jewellery", "9847012345");
        var ownersLead = await LeadAsync(s.Owner, "Bhima", "9847012346");
        SaveShopPlacementRequest Busts(int shelf, int n) => new(null, s.PropId, shelf, 0, n);
        var niche = await MakeAsync(s.Owner, null, "Arch niche", Unit(s.Type("Niche"), "X", 600, 0) with { FromFloorMm = 900, TopShape = "RoundArch", Placements = [Busts(0, 1)] });
        var showcase = await MakeAsync(s.Sales, lead.Id, "Showcase", Unit(s.Type("Wall showcase"), "X", 1490, 0) with
        {
            ShelfHeights = [400], Placements = [Busts(1, 3)], ShelfLooks = [new ShelfLookDto(1, "Fluted")],
            Bases = [new SaveShopBaseRequest(null, 0, "Rectangle", 300, 200, 60, Rate: 100m, TurnDegrees: 10)],
        });
        var counter = await MakeAsync(s.Sales, lead.Id, "Front counter", Unit(s.Type("Counter"), "X", 2000, 0) with { Trays = [new SaveShopTrayRequest(null, 0, 2, "RingSlot", 200, 150, 30, 2, 3)] });
        var hidden = await MakeAsync(s.Owner, ownersLead.Id, "Not theirs", Unit(s.Type("Counter"), "X", 2000, 0));

        var join = new JoinCountersRequest([new(niche.Id, 4), new(showcase.Id), new(counter.Id, 2)], LeadId: lead.Id, FloorName: "Ground floor", ClientKey: Guid.NewGuid());
        Task Bad(string field, JoinCountersRequest r) => ExpectFieldErrorAsync(s.Sales.PostAsJsonAsync(Uri($"{Designs}/join"), r), field);
        await Bad("pieces", join with { Pieces = [] });
        await Bad("pieces", join with { Pieces = [new(niche.Id, 50), new(niche.Id, 50), new(niche.Id, 1)] });
        await Bad("pieces[0].count", join with { Pieces = [new(niche.Id, 0)] });
        await Bad("pieces[1].designId", join with { Pieces = [new(niche.Id), new(hidden.Id)] });
        await Bad("floorName", join with { FloorName = null });
        await Bad("customerId", join with { LeadId = null });
        await Bad("leadId", join with { LeadId = ownersLead.Id });

        var shop = await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Post, $"{Designs}/join", join);
        Assert.Equal(shop.Id, (await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Post, $"{Designs}/join", join)).Id);
        Assert.Equal((false, false, "A", 4), (shop.IsCounter, shop.IsShared, shop.Revision, shop.Walls.Count));
        Assert.Equal("Entrance", shop.Walls[2].Openings.Single().Type);
        var onWalls = shop.Walls.SelectMany(w => w.Units).ToList();
        Assert.Equal(["N1", "N2", "N3", "N4", "W1"], onWalls.Select(u => u.Code).Order(StringComparer.Ordinal));
        Assert.Equal(["C1", "C2"], shop.FreeUnits.Select(u => u.Code).Order(StringComparer.Ordinal));
        Assert.All(onWalls.Where(u => u.Name == "Arch niche"), u => Assert.Equal((900, "RoundArch", 1), (u.FromFloorMm, u.TopShape, u.Placements.Count)));
        var joinedCase = onWalls.Single(u => u.Name == "Showcase");
        Assert.Equal((1, 3, 10, 100m), (joinedCase.ShelfLooks!.Count, joinedCase.Placements[0].Quantity, joinedCase.Bases![0].TurnDegrees, joinedCase.Bases[0].Rate));
        Assert.All(shop.FreeUnits, u => Assert.Equal(2, u.Trays![0].Count));
        Assert.True(Math.Abs(shop.FreeUnits[0].YMm - shop.FreeUnits[1].YMm) >= 500 + RoomPlacer.AisleMm || Math.Abs(shop.FreeUnits[0].XMm - shop.FreeUnits[1].XMm) >= 2000 + RoomPlacer.AisleMm); // people walk between
        NothingOverlaps(shop);
        await KeepAsync(await s.Sales.GetByteArrayAsync(Uri($"{Designs}/{shop.Id}/sheets/WallElevation")), $"{provider}-K6-joined.pdf");
        await KeepAsync(await s.Sales.GetByteArrayAsync(Uri($"{Designs}/{shop.Id}/sheets/DesignSheet")), $"{provider}-K6-joined-sheet.pdf");
        await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Put, $"{Designs}/{shop.Id}", Save(shop)); // it saves as it is
        shop = (await s.Sales.GetFromJsonAsync<ShopDesignDto>(Uri($"{Designs}/{shop.Id}")))!;

        // More into the same Draft: only with its version; a counter or a shared one is no shop; no room = nothing saved.
        var url = Uri($"{Designs}/{shop.Id}/join");
        Assert.Equal(HttpStatusCode.Conflict, (await s.Sales.PostAsJsonAsync(url, new JoinCountersRequest([new(counter.Id)], Version: shop.Version - 1))).StatusCode);
        await RefusedAsync(s.Sales.PostAsJsonAsync(Uri($"{Designs}/{counter.Id}/join"), new JoinCountersRequest([new(niche.Id)], Version: counter.Version)), "into a shop");
        await ExpectFieldErrorAsync(s.Sales.PostAsJsonAsync(url, new JoinCountersRequest([new(shop.Id)], Version: shop.Version)), "pieces[0].designId");
        await RefusedAsync(s.Sales.PostAsJsonAsync(url, new JoinCountersRequest([new(showcase.Id, 50)], Version: shop.Version)), "no room left for Showcase");
        var before = shop;
        shop = await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Post, url.ToString(), new JoinCountersRequest([new(niche.Id, 2)], Version: shop.Version));
        Assert.Equal(["N1", "N2", "N3", "N4", "N5", "N6", "W1"], shop.Walls.SelectMany(w => w.Units).Select(u => u.Code).Order(StringComparer.Ordinal));
        Assert.All(before.Walls.SelectMany(w => w.Units), u => Assert.Equal(u.FromLeftMm, shop.Walls.SelectMany(w => w.Units).Single(x => x.Id == u.Id).FromLeftMm)); // nothing moved
        NothingOverlaps(shop);

        // A copy: the niche changes, the shop does not. All of it is on the quotation: 6 × 1 + 3 busts.
        await SendAsync<ShopDesignDto>(s.Owner, HttpMethod.Put, $"{Designs}/{niche.Id}", Save(niche) with { FreeUnits = [ToSave(niche.FreeUnits[0]) with { Placements = [] }] });
        var quote = await SendAsync<QuotationDto>(s.Sales, HttpMethod.Post, $"/api/quotations/from-design/{shop.Id}", new { });
        Assert.Equal(9m, quote.Lines.Where(l => l.ProductVariantId is not null).Sum(l => l.Quantity));
        await RefusedAsync(s.Sales.PostAsJsonAsync(url, new JoinCountersRequest([new(niche.Id)], Version: (await s.Sales.GetFromJsonAsync<ShopDesignDto>(Uri($"{Designs}/{shop.Id}")))!.Version)), "");

        // The most at once: a room is made for all of them, within a few seconds.
        var clock = System.Diagnostics.Stopwatch.StartNew();
        var full = await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Post, $"{Designs}/join", join with { Pieces = [new(counter.Id, 50), new(showcase.Id, 50)], ClientKey = null });
        Assert.True(clock.Elapsed < TimeSpan.FromSeconds(15), $"{clock.Elapsed}");
        Assert.Equal((50, 50), (full.Walls.Sum(w => w.Units.Count), full.FreeUnits.Count));
        NothingOverlaps(full);

        // Showcases only: all of them against a wall, none in the middle.
        full = await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Post, $"{Designs}/join", join with { Pieces = [new(showcase.Id, 50)], ClientKey = null });
        Assert.Equal((50, 0), (full.Walls.Sum(w => w.Units.Count), full.FreeUnits.Count));

        // Counters only: a room, not a corridor.
        full = await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Post, $"{Designs}/join", join with { Pieces = [new(counter.Id, 50), new(counter.Id, 50)], ClientKey = null });
        Assert.Equal(100, full.FreeUnits.Count);
        Assert.True(full.Walls.Max(w => w.LengthMm) <= 2 * full.Walls.Min(w => w.LengthMm), string.Join(" x ", full.Walls.Select(w => w.LengthMm)));
        NothingOverlaps(full);

        // A Draft without walls: counters stand beside each other, a hung niche waits for a wall.
        var empty = await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Post, Designs, new SaveShopDesignRequest(null, lead.Id, null, "Upstairs", null, null, [], null));
        await RefusedAsync(s.Sales.PostAsJsonAsync(Uri($"{Designs}/{empty.Id}/join"), new JoinCountersRequest([new(niche.Id)], Version: empty.Version)), "hangs on a wall");
        empty = await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Post, $"{Designs}/{empty.Id}/join", new JoinCountersRequest([new(counter.Id, 3), new(showcase.Id)], Version: empty.Version));
        Assert.Equal(4, empty.FreeUnits.Count);
        NothingOverlaps(empty);
        await KeepAsync(await s.Sales.GetByteArrayAsync(Uri($"{Designs}/{empty.Id}/sheets/WallElevation")), $"{provider}-K6-nowalls.pdf");
    }

    /// <summary>Task K.6 (owner, 31 Dec 2026): a shop made by joining keeps the counters' look, on every save, revision and link; no other shop has it.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task A_shop_made_by_joining_keeps_the_counter_look(DatabaseProvider provider)
    {
        await using var s = await SetupAsync(provider);
        var lead = await LeadAsync(s.Sales, "CMR Jewellery", "9847012345");
        var counter = await MakeAsync(s.Sales, lead.Id, "Front counter", Unit(s.Type("Counter"), "X", 2000, 0) with { Placements = [new(null, s.PropId, 0, 0, 1)] });
        Assert.False(counter.CounterLook);
        Task<ShopDesignDto> LoadAsync(long id) => s.Sales.GetFromJsonAsync<ShopDesignDto>(Uri($"{Designs}/{id}"))!;

        var plain = await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Post, Designs, new SaveShopDesignRequest(null, lead.Id, null, "Upstairs", null, null, [], null));
        Assert.False(plain.CounterLook);
        Assert.False((await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Post, $"{Designs}/{plain.Id}/join", new JoinCountersRequest([new(counter.Id)], Version: plain.Version))).CounterLook);

        var shop = await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Post, $"{Designs}/join", new JoinCountersRequest([new(counter.Id)], LeadId: lead.Id, FloorName: "Ground floor"));
        Assert.True(shop.CounterLook);
        Assert.True((await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Put, $"{Designs}/{shop.Id}", Save(shop))).CounterLook);
        shop = await LoadAsync(shop.Id);
        Assert.True((await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Post, $"{Designs}/{shop.Id}/join", new JoinCountersRequest([new(counter.Id)], Version: shop.Version))).CounterLook);
        shop = await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Post, $"{Designs}/{shop.Id}/new-revision", new ShopDesignActionRequest((await LoadAsync(shop.Id)).Version));
        Assert.Equal(("B", true), (shop.Revision, shop.CounterLook));

        // The customer's link says it too.
        using var anyone = s.Api.CreateClient();
        async Task<bool> OnLinkAsync(long designId)
        {
            var quote = await SendAsync<QuotationDto>(s.Sales, HttpMethod.Post, $"/api/quotations/from-design/{designId}", new { });
            var share = (await s.Sales.GetFromJsonAsync<QuotationShareDto>(Uri($"/api/quotations/{quote.Id}/share")))!;
            await SendAsync<QuotationDto>(s.Sales, HttpMethod.Post, $"/api/quotations/{quote.Id}/send", new QuotationActionRequest(null, quote.Version));
            return (await anyone.GetFromJsonAsync<SharedDesignDto>(Uri($"/{DesignLinks.PublicPath}{share.Link[(share.Link.LastIndexOf('/') + 1)..]}")))!.CounterLook;
        }

        Assert.True(await OnLinkAsync(shop.Id));
        Assert.False(await OnLinkAsync(plain.Id));
    }

    /// <summary>Task K.6 (owner, 31 Dec 2026): another customer's counter comes in under its type's name; the same customer's and a ready-made one keep theirs.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task A_joined_counter_does_not_name_another_customer(DatabaseProvider provider)
    {
        await using var s = await SetupAsync(provider);
        var (kumar, bhima) = (await LeadAsync(s.Sales, "Kumar Jewellery", "9847012345"), await LeadAsync(s.Sales, "Bhima", "9847012346"));
        var unit = Unit(s.Type("Counter"), "X", 1000, 0);
        var theirs = await MakeAsync(s.Sales, kumar.Id, "Kumar bridal wall", unit);
        var own = await MakeAsync(s.Sales, bhima.Id, "Bhima ring counter", unit);
        var ready = await MakeAsync(s.Owner, null, "Ready ring counter", unit);
        JoinPieceRequest[] pieces = [new(theirs.Id, 2), new(own.Id), new(ready.Id)];
        static string[] Names(ShopDesignDto d) => [.. d.FreeUnits.Select(u => u.Name).Order(StringComparer.Ordinal)];

        async Task NotNamedAsync(long shopId, string type)
        {
            await using var db = await databases.CreateContextAsync(provider);
            var line = (await db.ActivityEntries.IgnoreQueryFilters().Where(a => a.RecordId == shopId && a.RecordType == ShopDesign.RecordKey).Select(a => a.Text).ToListAsync())
                .Single(t => t.StartsWith("Joined:", StringComparison.Ordinal));
            Assert.Equal($"Joined: 2 × {type} ({theirs.Number}), 1 × Bhima ring counter ({own.Number}), 1 × Ready ring counter ({ready.Number}).", line);
        }

        var shop = await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Post, $"{Designs}/join", new JoinCountersRequest(pieces, LeadId: bhima.Id, FloorName: "Ground floor"));
        Assert.Equal(["Bhima ring counter", "Counter", "Counter", "Ready ring counter"], Names(shop));
        await NotNamedAsync(shop.Id, "Counter");

        // The same into a shop that is already there.
        var plain = await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Post, Designs, new SaveShopDesignRequest(null, bhima.Id, null, "Upstairs", null, null, [], null));
        plain = await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Post, $"{Designs}/{plain.Id}/join", new JoinCountersRequest(pieces, Version: plain.Version));
        Assert.Equal(Names(shop), Names(plain));
        await NotNamedAsync(plain.Id, "Counter");

        // Kumar becomes a customer: the counter made for the lead is still his, and still not Bhima's.
        var customer = await SendAsync<ConvertLeadResultDto>(s.Sales, HttpMethod.Post, $"/api/leads/{kumar.Id}/convert", new ConvertLeadRequest(null,
            new NewCustomerRequest(new SaveCustomerRequest("Kumar Jewellery", null, null, "12 Main Road", null, "Coimbatore", null, "33", null, 30, null, true, null),
                new SaveContactRequest("Mr Kumar", "Owner", "9847012345", null, true, null), null), (await s.Sales.GetFromJsonAsync<LeadDto>(Uri($"/api/leads/{kumar.Id}")))!.Version));
        var his = await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Post, $"{Designs}/join", new JoinCountersRequest(pieces, CustomerId: customer.CustomerId, FloorName: "Ground floor"));
        Assert.Equal(["Counter", "Kumar bridal wall", "Kumar bridal wall", "Ready ring counter"], Names(his));
    }

    /// <summary>
    /// A niche made as a counter carries a list of joined boxes, also an empty one; an older shop's niche has none (null) and keeps its old
    /// layout. Neither ever turns into the other: saving, opening, a revision, a copy, joining, or a request without the field.
    /// </summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task A_niche_keeps_the_rules_it_was_made_with(DatabaseProvider provider)
    {
        await using var s = await SetupAsync(provider);
        var lead = await LeadAsync(s.Sales, "CMR Jewellery", "9847012345");
        Task<ShopDesignDto> LoadAsync(long id) => s.Sales.GetFromJsonAsync<ShopDesignDto>(Uri($"{Designs}/{id}"))!;
        Task<ShopDesignDto> PutAsync(ShopDesignDto d, SaveShopDesignRequest r) => SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Put, $"{Designs}/{d.Id}", r);
        Task<ShopDesignDto> ReviseAsync(ShopDesignDto d) => SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Post, $"{Designs}/{d.Id}/new-revision", new ShopDesignActionRequest(d.Version));
        static bool?[] Marks(ShopDesignDto d) => [.. d.Walls.SelectMany(w => w.Units).Concat(d.FreeUnits).OrderBy(u => u.Id).Select(u => u.NicheMerges is null ? (bool?)null : u.NicheMerges.Count == 0)];

        // An older shop: a round niche with two busts, one of them where a counter's niche has its curve.
        SaveShopPlacementRequest two = new(null, s.PropId, 0, 0, 2, [new PiecePositionDto(-141, 6), new PiecePositionDto(141, 6)]);
        var round = Unit(s.Type("Niche"), "N1", 600, 0) with { FromFloorMm = 900, TopShape = "Circle", Placements = [two] };
        var old = await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Post, Designs, new SaveShopDesignRequest(null, lead.Id, null, "Ground floor", null, null,
            [Wall(null, "Back", 6000) with { Units = [round] }], null));
        Assert.Equal([null], Marks(old));
        old = await LoadAsync((await PutAsync(old, Save(old) with { Notes = "Again" })).Id);
        Assert.Equal([new PiecePositionDto(-141, 6), new PiecePositionDto(141, 6)], old.Walls[0].Units[0].Placements[0].Positions);

        // Raised by hand it is still only checked against the old, straight opening; the same in a counter touches the curve.
        SaveShopPlacementRequest raised = two with { Positions = [new PiecePositionDto(-141, 6, 0, 200), new PiecePositionDto(141, 6, 0, 200)] };
        old = await PutAsync(old, Save(old) with { Walls = [Save(old).Walls[0] with { Units = [ToSave(old.Walls[0].Units[0]) with { Placements = [raised] }] }] });
        await ExpectFieldErrorAsync(s.Sales.PostAsJsonAsync(Uri(Designs), Counter(lead.Id, "Round niche", round with { NicheMerges = [], Placements = [raised] })), "freeUnits[0].placements[0].positions[0]");

        // A counter: empty stays empty, also when the field is left out.
        var niche = await MakeAsync(s.Sales, lead.Id, "Round niche", round with { NicheMerges = [], Placements = [new(null, s.PropId, 0, 0, 1)] });
        foreach (var (unit, high) in new[] { ("Mm", "H 300 mm"), ("Cm", "H 30 cm"), ("Inch", "H 11.81 inch") }) // the size "H 30 cm" reads in the sheet's unit
        {
            Assert.Contains($"UVI neck bust · {high}", string.Join(" ", PdfText.Of(await s.Sales.GetByteArrayAsync(Uri($"{Designs}/{niche.Id}/sheets/DesignSheet?unit={unit}")))), StringComparison.Ordinal);
        }

        Assert.Equal([true], Marks(await LoadAsync(niche.Id)));
        niche = await PutAsync(niche, Save(niche));
        niche = await PutAsync(niche, Save(niche) with { FreeUnits = [ToSave(niche.FreeUnits[0]) with { NicheMerges = null }] });
        Assert.Equal([true], Marks(await LoadAsync(niche.Id)));
        var copy = await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Post, $"{Designs}/{niche.Id}/copy", new CopyCounterRequest(null, lead.Id, null, "Round niche 2"));
        Assert.Equal([true], Marks(copy));
        niche = await ReviseAsync(niche);
        Assert.Equal([true], Marks(niche));

        // Joined into a new shop and into the older one, saved there as the shop editor does, and revised: each keeps its own.
        var shop = await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Post, $"{Designs}/join", new JoinCountersRequest([new(niche.Id, 2)], LeadId: lead.Id, FloorName: "Upstairs"));
        Assert.Equal([true, true], Marks(await PutAsync(shop, Save(shop))));
        old = await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Post, $"{Designs}/{old.Id}/join", new JoinCountersRequest([new(niche.Id)], Version: old.Version));
        Assert.Equal([null, true], Marks(old));
        old = await PutAsync(old, Save(old));
        Assert.Equal([null, true], Marks(await LoadAsync(old.Id)));
        old = await ReviseAsync(old);
        Assert.Equal([null, true], Marks(old));
        Assert.Equal("%PDF"u8.ToArray(), (await s.Sales.GetByteArrayAsync(Uri($"{Designs}/{old.Id}/sheets/PropLayout")))[..4]);

        // Another shape keeps it; another kind of counter is a new unit (the editor starts one), without it; and back again.
        copy = await PutAsync(copy, Save(copy) with { FreeUnits = [ToSave(copy.FreeUnits[0]) with { TopShape = "RoundArch" }] });
        Assert.Equal([true], Marks(copy));
        copy = await PutAsync(copy, Save(copy) with { FreeUnits = [Unit(s.Type("Wall showcase"), "W1", 1490, 0)] });
        Assert.Equal([null], Marks(copy));
        copy = await PutAsync(copy, Save(copy) with { FreeUnits = [round with { NicheMerges = [], Placements = [] }] });
        Assert.Equal([true], Marks(copy));
    }

    /// <summary>A joined counter's own looks: a shelf taken out must take its look along (the unit box does so), then the shop saves.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task A_joined_counter_loses_a_shelf(DatabaseProvider provider)
    {
        await using var s = await SetupAsync(provider);
        var lead = await LeadAsync(s.Sales, "CMR Jewellery", "9847012345");
        var showcase = await MakeAsync(s.Sales, lead.Id, "Showcase", Unit(s.Type("Wall showcase"), "X", 1490, 0) with
        {
            ShelfHeights = [400, 800], ShelfLooks = [new ShelfLookDto(1, DepthMm: 400), new ShelfLookDto(2, "Fluted")],
        });
        var shop = await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Post, $"{Designs}/join", new JoinCountersRequest([new(showcase.Id)], LeadId: lead.Id, FloorName: "Ground floor"));
        var at = shop.Walls.ToList().FindIndex(w => w.Units.Count > 0);
        SaveShopDesignRequest With(params ShelfLookDto[] looks) => Save(shop) with
        {
            Walls = [.. Save(shop).Walls.Select((w, i) => i != at ? w : w with { Units = [ToSave(shop.Walls[at].Units[0]) with { ShelfHeights = [400], DepthMm = 300, ShelfLooks = looks }] })],
        };
        await ExpectFieldErrorAsync(s.Sales.PutAsJsonAsync(Uri($"{Designs}/{shop.Id}"), With(new ShelfLookDto(1), new ShelfLookDto(2, "Fluted"))), $"walls[{at}].units[0].shelfLooks[1].shelf");
        shop = await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Put, $"{Designs}/{shop.Id}", With(new ShelfLookDto(1, "Arch")));
        Assert.Equal([(1, "Arch", null)], shop.Walls[at].Units[0].ShelfLooks!.Select(l => (l.Shelf, l.BackPanel, l.DepthMm)));
    }

    /// <summary>A lead that became a customer: its counters keep both links, and are copied, joined and kept for the customer.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task A_counter_of_a_lead_that_became_a_customer(DatabaseProvider provider)
    {
        await using var s = await SetupAsync(provider);
        var lead = await LeadAsync(s.Sales, "Kumar Jewellery", "9847012345");
        var other = await LeadAsync(s.Sales, "Bhima", "9847012346");
        var unit = Unit(s.Type("Counter"), "X", 1000, 0) with { Placements = [new SaveShopPlacementRequest(null, s.PropId, 0, 0, 1)] };
        var made = await MakeAsync(s.Sales, lead.Id, "Ring counter", unit);
        var customer = (await SendAsync<ConvertLeadResultDto>(s.Sales, HttpMethod.Post, $"/api/leads/{lead.Id}/convert", new ConvertLeadRequest(null,
            new NewCustomerRequest(new SaveCustomerRequest("Kumar Jewellery", null, null, "12 Main Road", null, "Coimbatore", null, "33", null, 30, null, true, null),
                new SaveContactRequest("Mr Kumar", "Owner", "9847012345", null, true, null), null), (await s.Sales.GetFromJsonAsync<LeadDto>(Uri($"/api/leads/{lead.Id}")))!.Version))).CustomerId;
        made = (await s.Sales.GetFromJsonAsync<ShopDesignDto>(Uri($"{Designs}/{made.Id}")))!;
        Assert.Equal(((long?)customer, (long?)lead.Id), (made.CustomerId, made.LeadId));

        // As the screens send it: the customer counts.
        var copy = await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Post, $"{Designs}/{made.Id}/copy", new CopyCounterRequest(customer, null, null, "Ring counter 2"));
        Assert.Equal(((long?)customer, (long?)null), (copy.CustomerId, copy.LeadId));
        var shop = await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Post, $"{Designs}/join", new JoinCountersRequest([new(made.Id), new(copy.Id)], CustomerId: customer, FloorName: "Ground floor"));
        Assert.Equal(["Ring counter", "Ring counter 2"], shop.FreeUnits.Select(u => u.Name).Order(StringComparer.Ordinal));
        foreach (long? sentLead in new long?[] { lead.Id, null }) // the editor sends both, as saved
        {
            made = await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Put, $"{Designs}/{made.Id}", Save(made) with { CustomerId = customer, LeadId = sentLead });
            Assert.Equal(((long?)customer, (long?)lead.Id), (made.CustomerId, made.LeadId));
        }

        // Quoted: its customer stays. The number is only for who may see quotations.
        var quote = await SendAsync<QuotationDto>(s.Sales, HttpMethod.Post, $"/api/quotations/from-design/{made.Id}", new { });
        made = await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Post, $"{Designs}/{made.Id}/new-revision", new ShopDesignActionRequest((await s.Sales.GetFromJsonAsync<ShopDesignDto>(Uri($"{Designs}/{made.Id}")))!.Version));
        var move = Save(made) with { LeadId = other.Id };
        await RefusedAsync(s.Sales.PutAsJsonAsync(Uri($"{Designs}/{made.Id}"), move), $"Quotation {quote.Number} was already made");
        await using (var db = await databases.CreateContextAsync(provider))
        {
            await db.RolePermissions.IgnoreQueryFilters().Where(p => p.RoleId == s.Company.SalespersonRoleId && p.ScreenKey == Application.Permissions.Quotations).ExecuteDeleteAsync();
        }

        await RefusedAsync(s.Sales.PutAsJsonAsync(Uri($"{Designs}/{made.Id}"), move), "A quotation was already made");
    }

    /// <summary>What the saved design already has may be used again on any of its units after it was switched off in the library; what it never had must be on.</summary>
    [Theory, MemberData(nameof(BothDatabases.Providers), MemberType = typeof(BothDatabases))]
    public async Task Switched_off_things_can_be_used_again_in_the_design_that_has_them(DatabaseProvider provider)
    {
        await using var s = await SetupAsync(provider);
        var lead = await LeadAsync(s.Sales, "CMR Jewellery", "9847012345");
        long[] ColoursFor(string surface) => [.. s.Options.Colours.Where(c => c.IsActive && c.UsedFor.Contains(surface)).Select(c => c.Id)];
        var board = ColoursFor("Board")[0];
        var props = ColoursFor("Prop").Where(id => id != board).Take(3).ToArray();
        Assert.Equal(3, props.Length);
        long baseType, otherBaseType, trayType, otherTrayType, print, otherPropId;
        await using (var db = await databases.CreateContextAsync(provider))
        {
            var bases = await db.BaseTypes.IgnoreQueryFilters().Where(t => t.CompanyId == s.Company.CompanyId).OrderBy(t => t.Id).Select(t => t.Id).Take(2).ToListAsync();
            var trays = await db.TrayTypes.IgnoreQueryFilters().Where(t => t.CompanyId == s.Company.CompanyId).OrderBy(t => t.Id).Select(t => t.Id).Take(2).ToListAsync();
            (baseType, otherBaseType, trayType, otherTrayType) = (bases[0], bases[1], trays[0], trays[1]);
            var bust = await db.DesignProps.IgnoreQueryFilters().SingleAsync(p => p.Id == s.PropId);
            var productId = await db.ProductVariants.IgnoreQueryFilters().Where(v => v.Id == bust.VariantId).Select(v => v.ProductId).SingleAsync();
            var small = new ProductVariant(productId, "H 20 cm", 150, 100, 200, 800m, null, true);
            SetCompany(small, s.Company.CompanyId);
            var picture = new Backdrop("Logo", null, null, null, BackdropPricing.PerPiece, 0m);
            SetCompany(picture, s.Company.CompanyId);
            db.AddRange(small, picture);
            await db.SaveChangesAsync();
            var other = new DesignProp(small.Id, bust.PropTypeId, 1);
            SetCompany(other, s.Company.CompanyId);
            db.Add(other);
            await db.SaveChangesAsync();
            (print, otherPropId) = (picture.Id, other.Id);
        }

        SaveShopPlacementRequest Prop(long propId, long body, long metal) => new(null, propId, 0, 0, 1, BodyColourId: body, MetalColourId: metal);
        SaveShopBaseRequest Base(long type, long colour) => new(null, 0, "Rectangle", 200, 150, 40, ColourId: colour, PrintBackdropId: print, PrintOn: "Top", BaseTypeId: type);
        SaveShopTrayRequest Tray(long type, long colour, long pads) => new(null, 0, 1, "RingSlot", 200, 150, 30, 2, 3, ColourId: colour, PadColourId: pads, TrayTypeId: type);
        var made = await MakeAsync(s.Sales, lead.Id, "Front counter", Unit(s.Type("Counter"), "C1", 2000, 0) with
        {
            Placements = [Prop(s.PropId, props[0], props[1])], Bases = [Base(baseType, board)], Trays = [Tray(trayType, board, props[0])],
        });

        async Task SwitchAsync(bool on)
        {
            await using var db = await databases.CreateContextAsync(provider);
            await db.UnitTypes.IgnoreQueryFilters().Where(t => t.CompanyId == s.Company.CompanyId).ExecuteUpdateAsync(u => u.SetProperty(t => t.IsActive, on));
            await db.BaseTypes.IgnoreQueryFilters().Where(t => t.CompanyId == s.Company.CompanyId).ExecuteUpdateAsync(u => u.SetProperty(t => t.IsActive, on));
            await db.TrayTypes.IgnoreQueryFilters().Where(t => t.CompanyId == s.Company.CompanyId).ExecuteUpdateAsync(u => u.SetProperty(t => t.IsActive, on));
            await db.DesignProps.IgnoreQueryFilters().Where(p => p.CompanyId == s.Company.CompanyId).ExecuteUpdateAsync(u => u.SetProperty(p => p.IsActive, on));
            await db.PaletteColours.IgnoreQueryFilters().Where(c => c.CompanyId == s.Company.CompanyId).ExecuteUpdateAsync(u => u.SetProperty(c => c.IsActive, on));
            await db.Backdrops.IgnoreQueryFilters().Where(b => b.CompanyId == s.Company.CompanyId).ExecuteUpdateAsync(u => u.SetProperty(b => b.IsActive, on));
        }

        await SwitchAsync(false);
        var url = $"{Designs}/{made.Id}";
        var unit = ToSave(made.FreeUnits[0]);
        SaveShopDesignRequest With(SaveShopUnitRequest u) => Save(made) with { FreeUnits = [u] };

        // Never in this design: still refused, each beside its own field.
        Task RefusedOn(string field, SaveShopUnitRequest u) => ExpectFieldErrorAsync(s.Sales.PutAsJsonAsync(Uri(url), With(u)), $"freeUnits[0].{field}");
        await RefusedOn("placements[1].propId", unit with { Placements = [.. unit.Placements!, Prop(otherPropId, props[0], props[1])] });
        await RefusedOn("placements[1].bodyColourId", unit with { Placements = [.. unit.Placements!, Prop(s.PropId, props[2], props[1])] });
        await RefusedOn("bases[1].baseTypeId", unit with { Bases = [.. unit.Bases!, Base(otherBaseType, board)] });
        await RefusedOn("bases[1].colourId", unit with { Bases = [.. unit.Bases!, Base(baseType, props[0])] }); // the design has it, but on a prop
        await RefusedOn("trays[1].trayTypeId", unit with { Trays = [.. unit.Trays!, Tray(otherTrayType, board, props[0])] });
        await RefusedOn("trays[1].padColourId", unit with { Trays = [.. unit.Trays!, Tray(trayType, board, props[2])] });

        // One kind at a time, then all of them: a copy beside the first one, also when the first one changes in the same save.
        async Task<ShopUnitDto> SavedAsync(SaveShopUnitRequest u)
        {
            made = await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Put, url, With(u));
            unit = ToSave(made.FreeUnits[0]);
            return made.FreeUnits[0];
        }

        Assert.Equal(2, (await SavedAsync(unit with { Placements = [unit.Placements![0] with { BodyColourId = null, MetalColourId = null }, Prop(s.PropId, props[0], props[1])] })).Placements.Count);
        var bases2 = (await SavedAsync(unit with { Bases = [unit.Bases![0] with { BaseTypeId = null, ColourId = null, PrintBackdropId = null, PrintOn = "None" }, Base(baseType, board)] })).Bases!;
        Assert.Equal((2, baseType, board, print), (bases2.Count, bases2[1].BaseTypeId, bases2[1].ColourId, bases2[1].PrintBackdropId));
        var trays2 = (await SavedAsync(unit with { Trays = [unit.Trays![0] with { TrayTypeId = null, ColourId = null, PadColourId = null }, Tray(trayType, board, props[0])] })).Trays!;
        Assert.Equal((2, trayType, board, props[0]), (trays2.Count, trays2[1].TrayTypeId, trays2[1].ColourId, trays2[1].PadColourId));

        // A shop: a whole unit twice, then its things moved to another unit, with the unit type and every finish switched off too.
        await SwitchAsync(true);
        var joinery = ColoursFor("Cabinet");
        var full = Unit(s.Type("Wall showcase"), "W1", 1490, 0) with
        {
            XMm = 1000, YMm = 1000, ShelfHeights = [400], BackdropId = print, CabinetColourId = joinery[0], ShelfColourId = joinery[1], PillarColourId = joinery[2], GlassColourId = joinery[3], BoardColourId = board,
            Placements = [Prop(s.PropId, props[0], props[1])], Bases = [Base(baseType, board)], Trays = [Tray(trayType, board, props[0])],
            ShelfLooks = [new ShelfLookDto(1, "Arch", ColoursFor("Backdrop")[0], print)],
        };
        var bare = Unit(s.Type("Wall showcase"), "W2", 1490, 0) with { XMm = 4000, YMm = 1000, ShelfHeights = [400] };
        var shop = await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Post, Designs, new SaveShopDesignRequest(null, lead.Id, null, "Ground floor", null, null, [], null, [full, bare]));
        await SwitchAsync(false);
        SaveShopUnitRequest[] units = [.. shop.FreeUnits.Select(ToSave)];

        shop = await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Put, $"{Designs}/{shop.Id}", Save(shop) with { FreeUnits = [.. units, full with { Code = "W3", XMm = 7000 }] });
        var (one, copy) = (shop.FreeUnits[0], shop.FreeUnits[2]);
        Assert.Equal((one.UnitTypeId, one.BackdropId, one.CabinetColourId, one.ShelfColourId, one.PillarColourId, one.GlassColourId, one.BoardColourId),
            (copy.UnitTypeId, copy.BackdropId, copy.CabinetColourId, copy.ShelfColourId, copy.PillarColourId, copy.GlassColourId, copy.BoardColourId));
        Assert.Equal((s.PropId, baseType, trayType), (copy.Placements.Single().PropId, copy.Bases!.Single().BaseTypeId, copy.Trays!.Single().TrayTypeId));
        Assert.Equal(one.ShelfLooks, copy.ShelfLooks);

        // Everything leaves the first unit for the second, which never had any of it (the copy goes too).
        units = [.. shop.FreeUnits.Take(2).Select(ToSave)];
        shop = await SendAsync<ShopDesignDto>(s.Sales, HttpMethod.Put, $"{Designs}/{shop.Id}", Save(shop) with
        {
            FreeUnits = [units[0] with { Placements = [], Bases = [], Trays = [], ShelfLooks = [] },
                units[1] with { Placements = full.Placements, Bases = full.Bases, Trays = full.Trays, ShelfLooks = full.ShelfLooks }],
        });
        Assert.Empty(shop.FreeUnits[0].Placements);
        var second = shop.FreeUnits[1];
        Assert.Equal((s.PropId, (long?)props[0], baseType, trayType, 1), (second.Placements.Single().PropId, second.Placements[0].BodyColourId, second.Bases!.Single().BaseTypeId, second.Trays!.Single().TrayTypeId, second.ShelfLooks!.Count));
        await ExpectFieldErrorAsync(s.Sales.PutAsJsonAsync(Uri($"{Designs}/{shop.Id}"), Save(shop) with
        {
            FreeUnits = [ToSave(shop.FreeUnits[0]), ToSave(second), bare with { UnitTypeId = s.Type("Counter").Id, XMm = 7000 }],
        }), "freeUnits[2].unitTypeId"); // the design never had a counter
    }

    private static void NothingOverlaps(ShopDesignDto d)
    {
        var points = DesignLayout.TracePlan(d.Walls.Select(w => (w.LengthMm, w.CornerDegrees)));
        var all = d.Walls.SelectMany((w, i) => w.Units.Select(u => DesignLayout.WallUnitCorners(points[i], points[i + 1], u.FromLeftMm, u.WidthMm, u.DepthMm)))
            .Concat(d.FreeUnits.Select(u => DesignLayout.FreeUnitCorners(u.XMm, u.YMm, u.WidthMm, u.DepthMm, u.RotationDegrees))).ToList();
        Assert.All(d.Walls, w => Assert.All(w.Units, u => Assert.True(u.FromLeftMm >= 0 && u.FromLeftMm + u.WidthMm <= w.LengthMm)));
        for (var i = 0; i < all.Count; i++)
        {
            Assert.DoesNotContain(all.Skip(i + 1), other => DesignLayout.Overlap(all[i], other));
        }
    }
}
