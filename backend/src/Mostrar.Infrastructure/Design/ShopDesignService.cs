using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Authorization;
using Mostrar.Application.Crm;
using Mostrar.Application.Design;
using Mostrar.Application.Errors;
using Mostrar.Application.Exporting;
using Mostrar.Application.Files;
using Mostrar.Application.Numbering;
using Mostrar.Application.Paging;
using Mostrar.Application.Records;
using Mostrar.Application.Search;
using Mostrar.Domain.Crm;
using Mostrar.Domain.Design;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Numbering;
using Mostrar.Domain.Records;
using Mostrar.Domain.Sales;
using Mostrar.Domain.Workflow;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Sales;
using Mostrar.Infrastructure.Settings;

namespace Mostrar.Infrastructure.Design;

/// <summary>
/// Shop designs with their walls, openings and units (tasks D.2–D.3, docs/06 §3–4). Rules decided 26 Nov 2026: see
/// <see cref="ShopDesign"/> and <see cref="ShopUnit"/>. The header, walls, openings and units are saved together and keep
/// their ids, so a save updates them by id, adds new ones and removes the rest.
/// </summary>
internal sealed class ShopDesignService(
    AppDbContext db,
    ICurrentUser currentUser,
    ICurrentPermissions permissions,
    INumberingService numbering,
    IActivityRecorder activity,
    IClock clock,
    ITextSearch search,
    IExcelExporter exporter,
    IDesignLibraryService library,
    IFileStore files) : IShopDesignService
{
    private static readonly Dictionary<string, Expression<Func<ShopDesign, object?>>> Sortable = new(StringComparer.OrdinalIgnoreCase)
    {
        ["number"] = d => d.Id, // numbers are given in order
        ["floorName"] = d => d.FloorName,
        ["updatedAtUtc"] = d => d.UpdatedAtUtc,
        ["status"] = d => d.Status,
    };

    private const string DefaultSort = "-updatedAtUtc";
    private const string Current = "current";
    private const string All = "all";

    private sealed record Row(
        long Id, string Number, string Revision, string FloorName, string? CustomerName, string? LeadName, string? AssignedTo,
        int WallCount, DateTime UpdatedAtUtc, ShopDesignStatus Status, bool IsCounter, bool IsShared)
    {
        public ShopDesignListItemDto ToDto() => new(Id, Number, Revision, FloorName, CustomerName ?? LeadName ?? string.Empty,
            CustomerName is null && !IsShared, AssignedTo, WallCount, UpdatedAtUtc, Status.ToString(), IsCounter, IsShared);
    }

    public async Task<PagedResult<ShopDesignListItemDto>> ListAsync(PageRequest request, ShopDesignListFilter filter, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var page = await Rows(me, request, filter).ToPagedResultAsync(request, cancellationToken).ConfigureAwait(false);
        return new PagedResult<ShopDesignListItemDto>([.. page.Items.Select(r => r.ToDto())], page.Total, page.Page, page.PageSize);
    }

    public async Task<ExportFile> ExportAsync(PageRequest request, ShopDesignListFilter filter, string? columns, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var names = await StatusNamesAsync(StatusRecord.ShopDesign, cancellationToken).ConfigureAwait(false);
        var picked = ExportRules.Pick(ShopDesignExport.Columns(key => names.GetValueOrDefault(key, key)), columns);
        var rows = await Rows(me, request, filter).ToExportRowsAsync(cancellationToken).ConfigureAwait(false);
        return exporter.Build("Site designs", picked, [.. rows.Select(r => r.ToDto())]);
    }

    private IQueryable<Row> Rows(EffectivePermissions me, PageRequest request, ShopDesignListFilter filter)
    {
        ArgumentNullException.ThrowIfNull(request);
        ArgumentNullException.ThrowIfNull(filter);
        var query = Visible(me).AsNoTracking();
        var customers = db.Customers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        var leads = db.Leads.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);

        var status = string.IsNullOrWhiteSpace(filter.Status) ? Current : filter.Status;
        if (string.Equals(status, Current, StringComparison.OrdinalIgnoreCase))
        {
            query = query.Where(d => d.Status != ShopDesignStatus.Superseded);
        }
        else if (!string.Equals(status, All, StringComparison.OrdinalIgnoreCase))
        {
            var wanted = Enum.TryParse<ShopDesignStatus>(status, ignoreCase: true, out var s) && Enum.IsDefined(s)
                ? s
                : throw new InputValidationException("status", "Choose a status.");
            query = query.Where(d => d.Status == wanted);
        }

        if (filter.AssignedToId is { } assignedToId)
        {
            query = query.Where(d => d.AssignedToId == assignedToId);
        }

        if (filter.CustomerId is { } customerId)
        {
            query = query.Where(d => d.CustomerId == customerId || leads.Any(l => l.Id == d.LeadId && l.CustomerId == customerId));
        }

        if (filter.LeadId is { } leadId)
        {
            query = query.Where(d => d.LeadId == leadId);
        }

        // Task K.4: the shared list is asked for by name; the other lists show customers' and leads' designs, as before.
        query = filter.Kind?.ToUpperInvariant() switch
        {
            "SHARED" => query.Where(d => d.CustomerId == null && d.LeadId == null),
            null or "" or "ALL" => query.Where(d => d.CustomerId != null || d.LeadId != null),
            "COUNTERS" => query.Where(d => d.IsCounter && (d.CustomerId != null || d.LeadId != null)),
            "SHOPS" => query.Where(d => !d.IsCounter),
            _ => throw new InputValidationException("kind", "Choose counters, shops, shared or all."),
        };

        query = search.Apply(query, request.Search, d => d.Number, d => d.FloorName,
                d => customers.Where(c => c.Id == d.CustomerId).Select(c => c.BusinessName).FirstOrDefault(),
                d => leads.Where(l => l.Id == d.LeadId).Select(l => l.BusinessName).FirstOrDefault())
            .ApplySort(request.Sort, Sortable, DefaultSort);

        var users = db.Users.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        return query.Select(d => new Row(
            d.Id,
            d.Number,
            d.Revision,
            d.FloorName,
            customers.Where(c => c.Id == d.CustomerId).Select(c => c.BusinessName).FirstOrDefault(),
            leads.Where(l => l.Id == d.LeadId).Select(l => l.BusinessName).FirstOrDefault(),
            users.Where(u => u.Id == d.AssignedToId).Select(u => u.FullName).FirstOrDefault(),
            db.ShopWalls.Count(w => w.ShopDesignId == d.Id),
            d.UpdatedAtUtc,
            d.Status,
            d.IsCounter,
            d.CustomerId == null && d.LeadId == null));
    }

    public async Task<ShopDesignOptionsDto> OptionsAsync(CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var people = CanAssign(me)
            ? await db.Users.AsNoTracking()
                .Where(u => u.CompanyId == db.CurrentCompanyId && !u.IsSuperAdmin && u.IsActive)
                .OrderBy(u => u.FullName)
                .Select(u => new OptionDto(u.Id, u.FullName))
                .ToListAsync(cancellationToken).ConfigureAwait(false)
            : [];
        var names = await StatusNamesAsync(StatusRecord.ShopDesign, cancellationToken).ConfigureAwait(false);
        var statuses = Enum.GetValues<ShopDesignStatus>()
            .Select(s => new StatusOptionDto(s.ToString(), names.GetValueOrDefault(s.ToString(), s.ToString()), s != ShopDesignStatus.Superseded, false))
            .ToList();
        // The library's own read (it makes sure the starting rows exist); the screen needs its unit types, palette, themes and backdrops.
        var lib = await library.GetAsync(cancellationToken).ConfigureAwait(false);
        return new ShopDesignOptionsDto(people, statuses, CanAssign(me), lib.UnitTypes, lib.Colours, lib.Themes, lib.Backdrops, lib.Props, lib.Options.PropTypes, lib.Walk.EyeHeightMm, lib.BaseTypes, lib.TrayTypes);
    }

    public async Task<ShopDesignDto> GetAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var design = await Visible(me).AsNoTracking().SingleOrDefaultAsync(d => d.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That shop design was not found.");
        return await ToDtoAsync(me, design, cancellationToken).ConfigureAwait(false);
    }

    public async Task<ShopDesignDto> GetForLinkAsync(long id, CancellationToken cancellationToken)
    {
        // No rights check: only the customer's link calls this, in the company's own scope (task D.9).
        var design = await db.ShopDesigns.AsNoTracking().SingleOrDefaultAsync(d => d.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That shop design was not found.");
        return await ToDtoAsync(EffectivePermissions.None, design, cancellationToken).ConfigureAwait(false);
    }

    public async Task<ShopDesignDto> CreateAsync(SaveShopDesignRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        if (request.IsShared && (!request.IsCounter || request.CustomerId is not null || request.LeadId is not null))
        {
            throw new InputValidationException("isShared", "The shared list holds counters without a customer."); // task K.4
        }

        await CheckPartyAsync(me, request.CustomerId, request.LeadId, request.IsShared, cancellationToken).ConfigureAwait(false);
        var assignedToId = CanAssign(me) ? request.AssignedToId ?? me.UserId!.Value : me.UserId!.Value;
        await PartyChecks.CheckPersonAsync(db, assignedToId, null, cancellationToken).ConfigureAwait(false);
        await PartyChecks.CheckShowroomAsync(db, request.CustomerId, request.ShowroomId, cancellationToken).ConfigureAwait(false);

        // Task F.33: the same new design saved again because the first answer got lost: it is updated, not made twice.
        // shortcut: two requests at the very same moment could still both add; a unique key per company if that ever happens.
        if (await MadeBeforeAsync(me, request.ClientKey, request.CustomerId, request.LeadId, cancellationToken).ConfigureAwait(false) is { } made)
        {
            return await UpdateAsync(made.Id, request with { Version = made.Version }, cancellationToken).ConfigureAwait(false);
        }

        var design = new ShopDesign(request.CustomerId, request.LeadId, request.ClientKey, request.IsCounter);
        CheckCounter(design, request);
        DomainRules.Apply(() => design.Update(request.FloorName, request.ShowroomId, assignedToId, request.Notes));
        var look = await LookRules.LoadAsync(db, cancellationToken).ConfigureAwait(false);
        ApplyLook(design, request, look);

        // The number is taken inside the save's transaction: a failed save gives it back (no gaps).
        await using (var tx = await db.Database.BeginTransactionAsync(cancellationToken).ConfigureAwait(false))
        {
            await AddNewAsync(design, cancellationToken).ConfigureAwait(false);
            var walls = await SyncWallsAsync(design.Id, request.Walls, look, cancellationToken).ConfigureAwait(false);
            await SyncUnitsAsync(design.Id, walls, request.FreeUnits ?? [], look, cancellationToken).ConfigureAwait(false);
            await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
            await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        }

        return await GetAsync(design.Id, cancellationToken).ConfigureAwait(false);
    }

    /// <summary>Task K.4: a counter for the shared list needs no customer; anything else needs a customer or an open lead the person may see.</summary>
    private Task CheckPartyAsync(EffectivePermissions me, long? customerId, long? leadId, bool shared, CancellationToken cancellationToken) =>
        shared ? Task.CompletedTask
            : PartyChecks.CheckPartyAsync(db, me, customerId, leadId, "This lead is now a customer. Make the design for the customer instead.", cancellationToken);

    private async Task<ShopDesign?> MadeBeforeAsync(EffectivePermissions me, Guid? clientKey, long? customerId, long? leadId, CancellationToken cancellationToken) =>
        clientKey is { } key
            ? await db.ShopDesigns.AsNoTracking().Where(d => d.ClientKey == key && d.CreatedById == me.UserId && d.CustomerId == customerId && d.LeadId == leadId)
                .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
            : null;

    public async Task<ShopDesignDto> CopyCounterAsync(long id, CopyCounterRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var from = await Visible(me).AsNoTracking().SingleOrDefaultAsync(d => d.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That shop design was not found.");
        if (!from.IsCounter)
        {
            throw new BusinessRuleException("Only a counter can be copied as new.");
        }

        await CheckPartyAsync(me, request.CustomerId, request.LeadId, request.IsShared, cancellationToken).ConfigureAwait(false);
        await PartyChecks.CheckShowroomAsync(db, request.CustomerId, request.ShowroomId, cancellationToken).ConfigureAwait(false);
        if (await MadeBeforeAsync(me, request.ClientKey, request.CustomerId, request.LeadId, cancellationToken).ConfigureAwait(false) is { } made)
        {
            return await GetAsync(made.Id, cancellationToken).ConfigureAwait(false);
        }

        // Notes and files stay behind: they may be about the other customer.
        var copy = new ShopDesign(request.CustomerId, request.LeadId, request.ClientKey, isCounter: true);
        DomainRules.Apply(() => copy.Update(request.FloorName, request.ShowroomId, me.UserId!.Value, null));
        copy.SetLook(from.ThemeId, from.FloorColourId, from.CeilingColourId, from.WallColourId, from.WallThicknessMm);
        copy.SetFloorPattern(from.FloorTileMm, from.FloorBorderMm, from.FloorInlayMm, from.FloorAccentColourId);
        await using (var tx = await db.Database.BeginTransactionAsync(cancellationToken).ConfigureAwait(false))
        {
            await AddNewAsync(copy, cancellationToken).ConfigureAwait(false);
            await CopyUnitsAsync(id, u => [u.CopyTo(copy.Id, null)], cancellationToken).ConfigureAwait(false);
            // Someone else's customer is not named to a person who may only see the shared list.
            activity.Add(ShopDesign.RecordKey, copy.Id, ActivityKind.Note, $"Copied from {from.Number} Rev {from.Revision}.");
            await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
            await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        }

        return await GetAsync(copy.Id, cancellationToken).ConfigureAwait(false);
    }

    /// <summary>Saves a new design's header as Rev A with the next number (inside the caller's transaction) and moves its lead on.</summary>
    private async Task AddNewAsync(ShopDesign design, CancellationToken cancellationToken)
    {
        db.ShopDesigns.Add(design);
        design.SetNumber(await numbering.NextAsync(DocumentType.ShopDesign, currentUser.BranchId, cancellationToken).ConfigureAwait(false), QuotationDesign.LetterFor(1));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        if (design.LeadId is { } leadId)
        {
            await MarkLeadRequirementTakenAsync(leadId, design.Number, cancellationToken).ConfigureAwait(false);
        }
    }

    public async Task<ShopDesignDto> JoinAsync(long? shopId, JoinCountersRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        ShopDesign shop;
        if (shopId is { } id)
        {
            shop = await FindAsync(me, id, request.Version, cancellationToken).ConfigureAwait(false);
            if (shop.IsCounter)
            {
                throw new BusinessRuleException("Join counters into a shop, not into another counter.");
            }
        }
        else
        {
            if (string.IsNullOrWhiteSpace(request.FloorName))
            {
                throw new InputValidationException("floorName", "Enter the floor, for example First floor.");
            }

            await CheckPartyAsync(me, request.CustomerId, request.LeadId, false, cancellationToken).ConfigureAwait(false);
            await PartyChecks.CheckShowroomAsync(db, request.CustomerId, request.ShowroomId, cancellationToken).ConfigureAwait(false);
            if (await MadeBeforeAsync(me, request.ClientKey, request.CustomerId, request.LeadId, cancellationToken).ConfigureAwait(false) is { } made)
            {
                return await GetAsync(made.Id, cancellationToken).ConfigureAwait(false);
            }

            shop = new ShopDesign(request.CustomerId, request.LeadId, request.ClientKey, counterLook: true);
            DomainRules.Apply(() => shop.Update(request.FloorName, request.ShowroomId, me.UserId!.Value, null));
        }

        // The counters asked for, one entry per piece.
        var wanted = request.Pieces.Select(p => p.DesignId).Distinct().ToList();
        var counters = await Visible(me).AsNoTracking().Where(d => d.IsCounter && wanted.Contains(d.Id)).ToDictionaryAsync(d => d.Id, cancellationToken).ConfigureAwait(false);
        for (var i = 0; i < request.Pieces.Count; i++)
        {
            if (!counters.ContainsKey(request.Pieces[i].DesignId))
            {
                throw new InputValidationException($"pieces[{i}].designId", "Choose a counter.");
            }
        }

        var units = await db.ShopUnits.AsNoTracking().Where(u => wanted.Contains(u.ShopDesignId)).ToDictionaryAsync(u => u.ShopDesignId, cancellationToken).ConfigureAwait(false);
        var types = await db.UnitTypes.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Select(t => new { t.Id, t.Name, t.Glass })
            .ToDictionaryAsync(t => t.Id, cancellationToken).ConfigureAwait(false);
        var pieces = request.Pieces.SelectMany(p => Enumerable.Repeat(counters[p.DesignId], p.Count))
            .Select(d => new Piece(d, units[d.Id], DesignLayout.IsWallType(types[units[d.Id].UnitTypeId].Glass))).ToList();

        var walls = shopId is null ? [] : await db.ShopWalls.Where(w => w.ShopDesignId == shop.Id).OrderBy(w => w.SortOrder).ToListAsync(cancellationToken).ConfigureAwait(false);
        var there = shopId is null ? [] : await db.ShopUnits.AsNoTracking().Where(u => u.ShopDesignId == shop.Id).ToListAsync(cancellationToken).ConfigureAwait(false);
        var wallIds = walls.Select(w => w.Id).ToList();
        var openings = await db.ShopOpenings.AsNoTracking().Where(o => wallIds.Contains(o.ShopWallId)).ToListAsync(cancellationToken).ConfigureAwait(false);
        var (placed, room) = shopId is null ? NewRoom(pieces) : (PlaceIn(walls, openings, there, pieces), null);
        if (there.Count(u => u.IsFree) + placed.Count(p => p.Wall is null) > ShopUnit.MaxFree
            || placed.Where(p => p.Wall is not null).GroupBy(p => p.Wall!.Value).Any(g => g.Count() + there.Count(u => walls.Count > 0 && u.ShopWallId == walls[g.Key].Id) > ShopUnit.MaxPerWall))
        {
            throw new BusinessRuleException($"A shop holds at most {ShopUnit.MaxFree} free-standing units and {ShopUnit.MaxPerWall} on a wall. Join fewer.");
        }

        await using (var tx = await db.Database.BeginTransactionAsync(cancellationToken).ConfigureAwait(false))
        {
            if (room is { } size)
            {
                await AddNewAsync(shop, cancellationToken).ConfigureAwait(false);
                walls = [.. RoomWalls(size).Select((w, i) =>
                {
                    var wall = new ShopWall(shop.Id);
                    wall.Set(i + 1, w.Name, w.LengthMm, size.HeightMm, ShopWall.DefaultCorner);
                    return wall;
                })];
                db.ShopWalls.AddRange(walls);
                await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
                var entrance = new ShopOpening(walls[FrontWall].Id);
                entrance.Set(OpeningType.Entrance, null, EntranceFromLeft(size), EntranceMm, 0, null, walls[FrontWall].LengthMm, walls[FrontWall].HeightMm);
                db.ShopOpenings.Add(entrance);
            }
            else
            {
                // New units only must still check and bump the shop's version.
                db.Entry(shop).Property(d => d.UpdatedAtUtc).IsModified = true;
                await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
            }

            var codes = there.Select(u => u.Code).ToList();
            var order = there.Select(u => u.SortOrder).DefaultIfEmpty(0).Max();
            foreach (var group in placed.GroupBy(p => p.Piece.From.Id))
            {
                await CopyUnitsAsync(group.Key, unit => [.. group.Select(p =>
                {
                    var copy = unit.CopyTo(shop.Id, null);
                    if (p.Wall is { } w)
                    {
                        copy.PlaceOnWall(walls[w].Id, p.FromLeftMm);
                    }
                    else
                    {
                        copy.PlaceFree(p.XMm, p.YMm, 0);
                    }

                    var code = NextCode(types[unit.UnitTypeId].Name, codes);
                    codes.Add(code);
                    copy.SetLabel(++order, NameOf(p.Piece), code);
                    return copy;
                })], cancellationToken).ConfigureAwait(false);
            }

            var names = placed.GroupBy(p => p.Piece.From.Id).Select(g => $"{g.Count()} × {NameOf(g.First().Piece)} ({g.First().Piece.From.Number})").ToList();
            activity.Add(ShopDesign.RecordKey, shop.Id, ActivityKind.Note, $"Joined: {string.Join(", ", names.Take(5))}{(names.Count > 5 ? $" and {names.Count - 5} more" : string.Empty)}.");
            await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
            await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        }

        return await GetAsync(shop.Id, cancellationToken).ConfigureAwait(false);

        // Owner, 31 Dec 2026: another customer's counter may carry their name, and this customer sees the names on the 3D link.
        string NameOf(Piece p) => p.From.IsShared || (p.From.CustomerId == shop.CustomerId && (shop.CustomerId is not null || p.From.LeadId == shop.LeadId))
            ? p.From.FloorName
            : types[p.Unit.UnitTypeId].Name;
    }

    private sealed record Piece(ShopDesign From, ShopUnit Unit, bool OnWall);

    /// <summary>Where a joined piece stands: wall number (0…) and mm from its left end, or free at x, y.</summary>
    private sealed record PlacedPiece(Piece Piece, int? Wall, int FromLeftMm, int XMm, int YMm);

    private readonly record struct RoomSize(int WidthMm, int DepthMm, int HeightMm);

    private const int FrontWall = 2;
    private const int EntranceMm = 1200;
    private const int DefaultRoomHeightMm = 3000;

    private static int EntranceFromLeft(RoomSize size) => (size.WidthMm - EntranceMm) / 2;

    /// <summary>The editor's "shop front" room (rooms.ts): Back, Right, Front with the entrance, Left.</summary>
    private static (string Name, int LengthMm)[] RoomWalls(RoomSize size) => [("Back", size.WidthMm), ("Right", size.DepthMm), ("Front", size.WidthMm), ("Left", size.DepthMm)];

    /// <summary>A plain room for a new shop, made larger until every piece has its place.</summary>
    private static (List<PlacedPiece> Placed, RoomSize? Room) NewRoom(List<Piece> pieces)
    {
        var onWall = pieces.Where(p => p.OnWall).ToList();
        var width = onWall.Sum(p => (long)p.Unit.WidthMm);
        var floor = pieces.Where(p => !p.OnWall).Sum(p => (double)(p.Unit.WidthMm + (2 * RoomPlacer.AisleMm)) * (p.Unit.DepthMm + (2 * RoomPlacer.AisleMm)));
        var widest = Math.Max(pieces.Max(p => p.Unit.WidthMm), pieces.Max(p => p.Unit.DepthMm));
        static int Round(double mm) => (int)Math.Ceiling(mm / 100) * 100;
        // Wall for all of them: the entrance, and up to one unit's width lost on each of the five stretches of wall.
        var wall = onWall.Count == 0 ? 0.0 : width + EntranceMm + (5.0 * onWall.Max(p => p.Unit.WidthMm));
        // About square when there are many: a room, not a corridor.
        var w = Round(new[] { Math.Clamp(width, 4000, 12_000), widest + 200.0, Math.Sqrt(floor), wall / 4 }.Max());
        var d = Round(new[] { 4000, onWall.Select(p => p.Unit.DepthMm).DefaultIfEmpty(0).Max() + RoomPlacer.DoorwayMm + (floor / w), (wall / 2) - w }.Max());
        var height = Math.Min(ShopWall.MaxHeightMm, Math.Max(DefaultRoomHeightMm, pieces.Max(p => p.Unit.HeightMm + (p.Unit.FromFloorMm ?? 0))));
        for (var (grow, tries) = (1000, 0); tries < 40; tries++, w += grow, d += grow)
        {
            var size = new RoomSize(w, d, height);
            if (Math.Max(w, d) > ShopWall.MaxLengthMm)
            {
                break;
            }

            var placer = new RoomPlacer(RoomWalls(size).Select(r => (r.LengthMm, ShopWall.DefaultCorner))) { AlwaysAisle = true };
            placer.TakeOnWall(FrontWall, EntranceFromLeft(size), EntranceMm, RoomPlacer.DoorwayMm);
            if (PlaceAll(placer, pieces, out var placed) is null)
            {
                return (placed, size);
            }
        }

        throw new BusinessRuleException("These pieces are too many for one room. Join fewer.");
    }

    private static List<PlacedPiece> PlaceIn(List<ShopWall> walls, List<ShopOpening> openings, List<ShopUnit> there, List<Piece> pieces)
    {
        var placer = new RoomPlacer(walls.Select(w => (w.LengthMm, w.CornerDegrees)));
        for (var i = 0; i < walls.Count; i++)
        {
            foreach (var o in openings.Where(o => o.ShopWallId == walls[i].Id))
            {
                placer.TakeOnWall(i, o.FromLeftMm, o.WidthMm, o.Type is OpeningType.Door or OpeningType.Entrance or OpeningType.Gap ? RoomPlacer.DoorwayMm : 10);
            }

            foreach (var u in there.Where(u => u.ShopWallId == walls[i].Id))
            {
                placer.TakeOnWall(i, u.FromLeftMm, u.WidthMm + u.PillarAfterMm, u.DepthMm);
            }
        }

        foreach (var u in there.Where(u => u.IsFree))
        {
            placer.TakeFree(u.XMm, u.YMm, u.WidthMm, u.DepthMm, u.RotationDegrees);
        }

        return PlaceAll(placer, pieces, out var placed) is { } left
            ? throw new BusinessRuleException(walls.Count == 0 && left.OnWall && left.Unit.FromFloorMm is not null
                ? $"{left.From.FloorName} hangs on a wall, and this shop has no walls yet. Draw the walls first, then join again."
                : $"There is no room left for {left.From.FloorName}. Make the room bigger or take something out, then join again.")
            : placed;
    }

    /// <summary>Wall pieces first, along the walls (one that stands on the floor may also stand free when they are full), then the counters. Returns the piece without a place; null = all have one.</summary>
    private static Piece? PlaceAll(RoomPlacer placer, List<Piece> pieces, out List<PlacedPiece> placed)
    {
        placed = [];
        foreach (var p in pieces.OrderBy(p => p.OnWall ? 0 : 1))
        {
            if (p.OnWall && placer.OnWall(p.Unit.WidthMm, p.Unit.DepthMm) is var (wall, fromLeft))
            {
                placed.Add(new(p, wall, fromLeft, 0, 0));
            }
            else if (!(p.OnWall && p.Unit.FromFloorMm is not null) && placer.OnFloor(p.Unit.WidthMm, p.Unit.DepthMm) is var (x, y))
            {
                placed.Add(new(p, null, 0, x, y));
            }
            else
            {
                return p;
            }
        }

        return null;
    }

    /// <summary>The next free code of a unit type: its first letter and one more than the highest used (units.ts nextCode).</summary>
    private static string NextCode(string typeName, List<string?> used)
    {
        var letter = char.ToUpperInvariant(typeName.FirstOrDefault(char.IsAsciiLetter, 'U'));
        var highest = used.Select(c => c?.Trim() ?? string.Empty).Where(c => c.Length > 1 && char.ToUpperInvariant(c[0]) == letter)
            .Select(c => int.TryParse(c.AsSpan(1), System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out var n) ? n : 0).DefaultIfEmpty(0).Max();
        return string.Create(System.Globalization.CultureInfo.InvariantCulture, $"{letter}{highest + 1}");
    }

    /// <summary>Task K.4: a Draft made for the wrong customer or lead moves to the right one; not once it was quoted or has other revisions.</summary>
    private async Task ChangePartyAsync(EffectivePermissions me, ShopDesign design, SaveShopDesignRequest request, CancellationToken cancellationToken)
    {
        if (design.IsShared)
        {
            throw new BusinessRuleException("Copy this counter for the customer instead; the one in the shared list stays as it is.");
        }

        await CheckPartyAsync(me, request.CustomerId, request.LeadId, false, cancellationToken).ConfigureAwait(false);
        var others = db.ShopDesigns.Where(d => d.Number == design.Number).Select(d => d.Id);
        var quotes = db.Quotations.Where(q => q.ShopDesignId != null && others.Contains(q.ShopDesignId.Value));
        if (await quotes.AnyAsync(cancellationToken).ConfigureAwait(false))
        {
            // The number only for who may see that quotation.
            var number = me.Can(Permissions.Quotations, PermissionActions.View)
                ? await quotes.WithinScope(me, Permissions.Quotations).Select(q => q.Number).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
                : null;
            throw new BusinessRuleException($"{(number is null ? "A quotation" : $"Quotation {number}")} was already made from this design, so its customer cannot change. Make a new design for the other customer.");
        }

        if (await others.CountAsync(cancellationToken).ConfigureAwait(false) > 1)
        {
            throw new BusinessRuleException("This design has earlier revisions for this customer, so the customer cannot change. Make a new design for the other customer.");
        }

        var was = await PartyAsync(design, cancellationToken).ConfigureAwait(false);
        DomainRules.Apply(() => design.ChangeParty(request.CustomerId, request.LeadId));
        var now = await PartyAsync(design, cancellationToken).ConfigureAwait(false);
        activity.Add(ShopDesign.RecordKey, design.Id, ActivityKind.Note, $"Moved from {was.Name} ({was.Code}) to {now.Name} ({now.Code}).");
        if (design.LeadId is { } leadId)
        {
            await MarkLeadRequirementTakenAsync(leadId, design.Number, cancellationToken).ConfigureAwait(false);
        }
    }

    private async Task<(string Name, string? Code)> PartyAsync(ShopDesign d, CancellationToken cancellationToken)
    {
        if (d.IsShared)
        {
            return (string.Empty, null);
        }

        if (d.CustomerId is { } customerId)
        {
            var c = await db.Customers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(x => x.Id == customerId)
                .Select(x => new { x.Code, x.BusinessName }).FirstAsync(cancellationToken).ConfigureAwait(false);
            return (c.BusinessName, c.Code);
        }

        var l = await db.Leads.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(x => x.Id == d.LeadId)
            .Select(x => new { x.Number, x.BusinessName }).FirstAsync(cancellationToken).ConfigureAwait(false);
        return (l.BusinessName, l.Number);
    }

    public async Task<ShopDesignDto> UpdateAsync(long id, SaveShopDesignRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var design = await FindAsync(me, id, request.Version, cancellationToken).ConfigureAwait(false);
        CheckCounter(design, request);
        if ((request.CustomerId is { } customer && customer != design.CustomerId) || (request.LeadId is { } lead && lead != design.LeadId))
        {
            await ChangePartyAsync(me, design, request, cancellationToken).ConfigureAwait(false);
        }

        var assignedToId = CanAssign(me) ? request.AssignedToId ?? design.AssignedToId!.Value : design.AssignedToId!.Value;
        await PartyChecks.CheckPersonAsync(db, assignedToId, design.AssignedToId, cancellationToken).ConfigureAwait(false);
        await PartyChecks.CheckShowroomAsync(db, design.CustomerId, request.ShowroomId, cancellationToken).ConfigureAwait(false);
        DomainRules.Apply(() => design.Update(request.FloorName, request.ShowroomId, assignedToId, request.Notes));
        var look = await LookRules.LoadAsync(db, cancellationToken).ConfigureAwait(false);
        ApplyLook(design, request, look);

        await using (var tx = await db.Database.BeginTransactionAsync(cancellationToken).ConfigureAwait(false))
        {
            // A change to walls only must still check and bump the design's version.
            db.Entry(design).Property(d => d.UpdatedAtUtc).IsModified = true;
            await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
            var walls = await SyncWallsAsync(design.Id, request.Walls, look, cancellationToken).ConfigureAwait(false);
            await SyncUnitsAsync(design.Id, walls, request.FreeUnits ?? [], look, cancellationToken).ConfigureAwait(false);
            await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        }

        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<ShopDesignDto> NewRevisionAsync(long id, ShopDesignActionRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        if (await Visible(me).AnyAsync(d => d.Id == id && d.CustomerId == null && d.LeadId == null, cancellationToken).ConfigureAwait(false))
        {
            throw new BusinessRuleException("A counter in the shared list has no revisions: change it and save."); // task K.4
        }

        var design = await FindAsync(me, id, request.Version, cancellationToken, forRevision: true).ConfigureAwait(false);
        // Letters are never reused: deleted revisions count too.
        var count = await db.ShopDesigns.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter])
            .CountAsync(d => d.Number == design.Number, cancellationToken).ConfigureAwait(false);
        var next = DomainRules.Apply(() => design.NewRevision(QuotationDesign.LetterFor(count + 1)));
        var walls = await db.ShopWalls.AsNoTracking().Where(w => w.ShopDesignId == id).OrderBy(w => w.SortOrder)
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var wallIds = walls.Select(w => w.Id).ToList();
        var openings = await db.ShopOpenings.AsNoTracking().Where(o => wallIds.Contains(o.ShopWallId))
            .ToListAsync(cancellationToken).ConfigureAwait(false);

        await using (var tx = await db.Database.BeginTransactionAsync(cancellationToken).ConfigureAwait(false))
        {
            db.ShopDesigns.Add(next);
            await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
            var copies = walls.Select(w => (Old: w, New: w.CopyTo(next.Id))).ToList();
            db.ShopWalls.AddRange(copies.Select(c => c.New));
            await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
            foreach (var (old, copy) in copies)
            {
                db.ShopOpenings.AddRange(openings.Where(o => o.ShopWallId == old.Id).Select(o => o.CopyTo(copy.Id, copy.LengthMm, copy.HeightMm)));
            }

            var newWallIds = copies.ToDictionary(c => c.Old.Id, c => c.New.Id);
            await CopyUnitsAsync(id, u => [u.CopyTo(next.Id, u.ShopWallId is { } w ? newWallIds[w] : null)], cancellationToken).ConfigureAwait(false);
            activity.Add(ShopDesign.RecordKey, next.Id, ActivityKind.Note, $"Rev {next.Revision} made from Rev {design.Revision}.");
            activity.Add(ShopDesign.RecordKey, design.Id, ActivityKind.Note, $"Superseded by Rev {next.Revision}.");
            await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
            await tx.CommitAsync(cancellationToken).ConfigureAwait(false);
        }

        return await GetAsync(next.Id, cancellationToken).ConfigureAwait(false);
    }

    /// <summary>
    /// Copies every unit of a design to another one with all that stands on it: props, bases, trays and shelf looks.
    /// <paramref name="copiesOf"/> gives a unit's copies, already in their place. Saves the units (inside the caller's
    /// transaction); the caller saves the rest.
    /// </summary>
    private async Task CopyUnitsAsync(long fromDesignId, Func<ShopUnit, List<ShopUnit>> copiesOf, CancellationToken cancellationToken)
    {
        var units = await db.ShopUnits.AsNoTracking().Where(u => u.ShopDesignId == fromDesignId).ToListAsync(cancellationToken).ConfigureAwait(false);
        var unitIds = units.Select(u => u.Id).ToList();
        var placements = await db.ShopPlacements.AsNoTracking().Where(p => unitIds.Contains(p.ShopUnitId)).ToListAsync(cancellationToken).ConfigureAwait(false);
        var bases = await db.ShopBases.AsNoTracking().Where(b => unitIds.Contains(b.ShopUnitId)).ToListAsync(cancellationToken).ConfigureAwait(false);
        var trays = await db.ShopTrays.AsNoTracking().Where(t => unitIds.Contains(t.ShopUnitId)).ToListAsync(cancellationToken).ConfigureAwait(false);
        var looks = await db.ShopShelfLooks.AsNoTracking().Where(l => unitIds.Contains(l.ShopUnitId)).ToListAsync(cancellationToken).ConfigureAwait(false);

        var copies = units.SelectMany(u => copiesOf(u).Select(copy => (Old: u, New: copy))).ToList();
        db.ShopUnits.AddRange(copies.Select(c => c.New));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        foreach (var (old, copy) in copies)
        {
            db.ShopPlacements.AddRange(placements.Where(p => p.ShopUnitId == old.Id).Select(p => p.CopyTo(copy.Id)));
            db.ShopBases.AddRange(bases.Where(b => b.ShopUnitId == old.Id).Select(b => b.CopyTo(copy.Id)));
            db.ShopTrays.AddRange(trays.Where(t => t.ShopUnitId == old.Id).Select(t => t.CopyTo(copy.Id)));
            db.ShopShelfLooks.AddRange(looks.Where(l => l.ShopUnitId == old.Id).Select(l => l.CopyTo(copy.Id)));
        }
    }

    public async Task<ShopDesignDto> MarkShownAsync(long id, ShopDesignActionRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var design = await FindAsync(me, id, request.Version, cancellationToken).ConfigureAwait(false);
        DomainRules.Apply(design.MarkShown);
        activity.Add(ShopDesign.RecordKey, design.Id, ActivityKind.Note, "Shown to the customer.");
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task DeleteAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var design = await Visible(me).SingleOrDefaultAsync(d => d.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That shop design was not found.");
        if (!design.IsEditable)
        {
            throw new BusinessRuleException("Only the newest revision can be deleted.");
        }

        var previous = await db.ShopDesigns.Where(d => d.Number == design.Number && d.Id != id)
            .OrderByDescending(d => d.Id).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        var walls = await db.ShopWalls.Where(w => w.ShopDesignId == id).ToListAsync(cancellationToken).ConfigureAwait(false);
        var wallIds = walls.Select(w => w.Id).ToList();
        db.ShopOpenings.RemoveRange(await db.ShopOpenings.Where(o => wallIds.Contains(o.ShopWallId)).ToListAsync(cancellationToken).ConfigureAwait(false));
        var units = await db.ShopUnits.Where(u => u.ShopDesignId == id).ToListAsync(cancellationToken).ConfigureAwait(false);
        var unitIds = units.Select(u => u.Id).ToList();
        db.ShopPlacements.RemoveRange(await db.ShopPlacements.Where(p => unitIds.Contains(p.ShopUnitId)).ToListAsync(cancellationToken).ConfigureAwait(false));
        db.ShopBases.RemoveRange(await db.ShopBases.Where(b => unitIds.Contains(b.ShopUnitId)).ToListAsync(cancellationToken).ConfigureAwait(false));
        db.ShopTrays.RemoveRange(await db.ShopTrays.Where(t => unitIds.Contains(t.ShopUnitId)).ToListAsync(cancellationToken).ConfigureAwait(false));
        db.ShopShelfLooks.RemoveRange(await db.ShopShelfLooks.Where(l => unitIds.Contains(l.ShopUnitId)).ToListAsync(cancellationToken).ConfigureAwait(false));
        db.ShopUnits.RemoveRange(units);
        db.ShopWalls.RemoveRange(walls);
        db.ShopDesigns.Remove(design); // soft delete: hidden, never erased; the number and letter are not given again
        if (previous is not null)
        {
            previous.Reopen();
            if (await db.Quotations.AnyAsync(q => q.ShopDesignId == previous.Id, cancellationToken).ConfigureAwait(false))
            {
                previous.MarkQuoted(); // task F.47: what the customer was quoted stays locked
            }

            activity.Add(ShopDesign.RecordKey, previous.Id, ActivityKind.Note, $"Rev {design.Revision} was deleted; this is the working revision again.");
        }

        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
    }

    /// <summary>
    /// Saves the walls in the order sent and their openings: known ids are updated, new ones added, missing ones removed.
    /// Runs inside the caller's transaction; walls are saved first so new openings can point at new walls.
    /// Returns the walls kept, in order, with what was sent for each (units are saved next).
    /// </summary>
    private async Task<List<(ShopWall Wall, SaveShopWallRequest Request)>> SyncWallsAsync(long designId, IReadOnlyList<SaveShopWallRequest> requested, LookRules look, CancellationToken cancellationToken)
    {
        var walls = await db.ShopWalls.Where(w => w.ShopDesignId == designId).ToListAsync(cancellationToken).ConfigureAwait(false);
        var wallIds = walls.Select(w => w.Id).ToList();
        var openings = await db.ShopOpenings.Where(o => wallIds.Contains(o.ShopWallId)).ToListAsync(cancellationToken).ConfigureAwait(false);

        var kept = new List<(ShopWall Wall, SaveShopWallRequest Request)>();
        for (var i = 0; i < requested.Count; i++)
        {
            var r = requested[i];
            var wall = r.Id is { } wallId
                ? walls.FirstOrDefault(w => w.Id == wallId) ?? throw new InputValidationException($"walls[{i}]", "This wall is no longer on the design. Reload and try again.")
                : db.ShopWalls.Add(new ShopWall(designId)).Entity;
            DomainRules.Apply(() => wall.Set(i + 1, r.Name, r.LengthMm, r.HeightMm, r.CornerDegrees));
            wall.SetColour(look.Colour(r.ColourId, wall.ColourId, DesignSurface.Wall, $"walls[{i}].colourId"));
            DomainRules.Apply(() => wall.SetPanel(Enum.Parse<WallPanelStyle>(r.PanelStyle), r.PanelFromLeftMm, r.PanelWidthMm, r.PanelSizeMm));
            kept.Add((wall, r));
        }

        foreach (var gone in walls.Where(w => !kept.Any(k => k.Wall == w)))
        {
            db.ShopOpenings.RemoveRange(openings.Where(o => o.ShopWallId == gone.Id));
            db.ShopWalls.Remove(gone);
        }

        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);

        foreach (var (wall, r) in kept)
        {
            var mine = openings.Where(o => o.ShopWallId == wall.Id).ToList();
            var keptOpenings = new List<ShopOpening>();
            foreach (var o in r.Openings)
            {
                var opening = o.Id is { } openingId
                    ? mine.FirstOrDefault(x => x.Id == openingId) ?? throw new InputValidationException("walls", "An opening is no longer on the design. Reload and try again.")
                    : db.ShopOpenings.Add(new ShopOpening(wall.Id)).Entity;
                DomainRules.Apply(() => opening.Set(Enum.Parse<OpeningType>(o.Type), o.Name, o.FromLeftMm, o.WidthMm, o.FromFloorMm, o.HeightMm, wall.LengthMm, wall.HeightMm));
                keptOpenings.Add(opening);
            }

            db.ShopOpenings.RemoveRange(mine.Where(x => !keptOpenings.Contains(x)));
        }

        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return kept;
    }

    /// <summary>
    /// Saves the units of every kept wall and the free-standing ones: known ids are updated (a unit may move to another
    /// wall or onto the floor), new ones added, the rest removed (so a removed wall takes its units with it).
    /// What the saved design already has (unit types, props, base and tray types, colours, pictures) may be used again on any of its
    /// units after it was switched off, so a unit can be copied and a thing moved; anything else must be switched on.
    /// </summary>
    private async Task SyncUnitsAsync(long designId, List<(ShopWall Wall, SaveShopWallRequest Request)> walls, IReadOnlyList<SaveShopUnitRequest> free, LookRules look, CancellationToken cancellationToken)
    {
        var existing = await db.ShopUnits.Where(u => u.ShopDesignId == designId).ToListAsync(cancellationToken).ConfigureAwait(false);
        var unitTypes = (await db.UnitTypes.Where(t => t.IsActive).Select(t => t.Id).ToListAsync(cancellationToken).ConfigureAwait(false)).ToHashSet();
        var glassOf = await db.UnitTypes.Select(t => new { t.Id, t.Glass }).ToDictionaryAsync(t => t.Id, t => t.Glass, cancellationToken).ConfigureAwait(false);
        var counterTypes = glassOf.Where(t => t.Value is GlassStyle.Box or GlassStyle.AllRound).Select(t => t.Key).ToHashSet();
        var existingIds = existing.Select(u => u.Id).ToList();
        var placements = await db.ShopPlacements.Where(p => existingIds.Contains(p.ShopUnitId)).ToListAsync(cancellationToken).ConfigureAwait(false);
        var bases = await db.ShopBases.Where(b => existingIds.Contains(b.ShopUnitId)).ToListAsync(cancellationToken).ConfigureAwait(false);
        var baseTypes = (await db.BaseTypes.Where(t => t.IsActive).Select(t => t.Id).ToListAsync(cancellationToken).ConfigureAwait(false)).ToHashSet();
        var trays = await db.ShopTrays.Where(t => existingIds.Contains(t.ShopUnitId)).ToListAsync(cancellationToken).ConfigureAwait(false);
        var looks = await db.ShopShelfLooks.Where(l => existingIds.Contains(l.ShopUnitId)).ToListAsync(cancellationToken).ConfigureAwait(false);
        var trayTypes = (await db.TrayTypes.Where(t => t.IsActive).Select(t => t.Id).ToListAsync(cancellationToken).ConfigureAwait(false)).ToHashSet();
        var props = (await db.DesignProps.Where(p => p.IsActive).Select(p => p.Id).ToListAsync(cancellationToken).ConfigureAwait(false)).ToHashSet();
        unitTypes.UnionWith(existing.Select(u => u.UnitTypeId));
        props.UnionWith(placements.Select(p => p.PropId));
        baseTypes.UnionWith(bases.Select(b => b.BaseTypeId).OfType<long>());
        trayTypes.UnionWith(trays.Select(t => t.TrayTypeId).OfType<long>());
        look.Remember(existing, placements, bases, trays, looks);
        var propSizes = await db.DesignProps.Join(db.ProductVariants, p => p.VariantId, v => v.Id, (p, v) => new { p.Id, v.LengthMm, v.WidthMm, v.HeightMm })
            .ToDictionaryAsync(p => p.Id, p => (WidthMm: p.LengthMm ?? 0, DepthMm: p.WidthMm ?? 0, HeightMm: p.HeightMm ?? 0), cancellationToken).ConfigureAwait(false);
        var requested = walls
            .SelectMany((w, i) => (w.Request.Units ?? []).Select((u, j) => (Wall: (ShopWall?)w.Wall, Request: u, Order: j + 1, Field: $"walls[{i}].units[{j}]")))
            .Concat(free.Select((u, j) => (Wall: (ShopWall?)null, Request: u, Order: j + 1, Field: $"freeUnits[{j}]")))
            .ToList();

        var kept = new List<(ShopUnit Unit, SaveShopUnitRequest Request, string Field)>();
        foreach (var (wall, r, order, field) in requested)
        {
            var unit = r.Id is { } unitId
                ? existing.FirstOrDefault(u => u.Id == unitId) ?? throw new InputValidationException(field, "This unit is no longer on the design. Reload and try again.")
                : db.ShopUnits.Add(new ShopUnit(designId)).Entity;
            if (!unitTypes.Contains(r.UnitTypeId))
            {
                throw new InputValidationException($"{field}.unitTypeId", "Choose a unit type that is switched on.");
            }

            // Task D.16: a free-standing counter may be round, oval or a hexagon seen from above; a round one is as deep as it is wide.
            var counter = counterTypes.Contains(r.UnitTypeId);
            var shape = DesignLayout.SavedShape(r.TopShape is null ? UnitTopShape.Flat : Enum.Parse<UnitTopShape>(r.TopShape), counter ? GlassStyle.Box : GlassStyle.Front, wall is null);
            var outline = counter && shape != UnitTopShape.Flat;
            var depthMm = outline && shape == UnitTopShape.Circle ? r.WidthMm : r.DepthMm;
            DomainRules.Apply(() =>
            {
                unit.Set(order, r.UnitTypeId, r.Name, r.Code, r.WidthMm, r.HeightMm, depthMm, r.BaseHeightMm, r.GlassHeightMm, r.ShelfHeights ?? [],
                    r.PillarAfterMm, r.BoardCount, r.BoardLengthMm, r.BoardWidthMm);
                if (wall is not null)
                {
                    unit.PlaceOnWall(wall.Id, r.FromLeftMm);
                }
                else
                {
                    unit.PlaceFree(r.XMm, r.YMm, r.RotationDegrees);
                }
            });
            unit.SetTopShape(shape);
            DomainRules.Apply(() => unit.SetFromFloor(counter ? null : r.FromFloorMm)); // counters stand on the floor, with no back to mirror
            DomainRules.Apply(() => unit.SetFittings(!counter && r.MirrorBack, r.LitShelves, outline ? 0 : r.DrawerCount, !counter && r.TopSpotlight)); // no drawers on a curved front; spotlights in wall units only
            DomainRules.Apply(() => unit.SetDeck(shape == UnitTopShape.Hexagon || outline ? DeckStyle.Flat : Enum.Parse<DeckStyle>(r.DeckStyle), r.DeckSteps, r.DeckRiseMm));
            DomainRules.Apply(() => unit.SetArms(r.Arm1DepthMm, r.Arm2DepthMm, Enum.Parse<CornerSide>(r.CornerSide))); // task D.17: an L counter's arms
            DomainRules.Apply(() => unit.SetRailsAndNiches(counter ? 0 : r.RailGapMm, counter ? 1 : r.NichesAcross, counter ? 1 : r.NichesDown)); // task E.6: wall units only
            SetNicheMerges(unit, counter ? null : r.NicheMerges, counter, field);
            unit.SetFinishes(new UnitFinishes(
                look.Backdrop(r.BackdropId, LookUse.Unit, $"{field}.backdropId"),
                look.Colour(r.CabinetColourId, LookUse.Cabinet, DesignSurface.Cabinet, $"{field}.cabinetColourId"),
                look.Colour(r.ShelfColourId, LookUse.Shelf, DesignSurface.Cabinet, $"{field}.shelfColourId"),
                look.Colour(r.PillarColourId, LookUse.Pillar, DesignSurface.Cabinet, $"{field}.pillarColourId"),
                look.Colour(r.GlassColourId, LookUse.Glass, DesignSurface.Cabinet, $"{field}.glassColourId"),
                look.Colour(r.BoardColourId, LookUse.Board, DesignSurface.Board, $"{field}.boardColourId")));
            kept.Add((unit, r, field));
        }

        var gone = existing.Where(u => !kept.Any(k => k.Unit == u)).ToList();
        db.ShopPlacements.RemoveRange(placements.Where(p => gone.Any(u => u.Id == p.ShopUnitId)));
        db.ShopBases.RemoveRange(bases.Where(b => gone.Any(u => u.Id == b.ShopUnitId)));
        db.ShopTrays.RemoveRange(trays.Where(t => gone.Any(u => u.Id == t.ShopUnitId)));
        db.ShopShelfLooks.RemoveRange(looks.Where(l => gone.Any(u => u.Id == l.ShopUnitId)));
        db.ShopUnits.RemoveRange(gone);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);

        // Props on each unit (task D.5): known ids updated, new ones added, the rest removed.
        foreach (var (unit, r, field) in kept)
        {
            var mine = placements.Where(p => p.ShopUnitId == unit.Id).ToList();
            var keptPlacements = new List<ShopPlacement>();
            var list = r.Placements ?? [];
            var glass = glassOf.GetValueOrDefault(r.UnitTypeId, GlassStyle.Front);
            var shelves = ShelvesOf(unit, glass);
            var arranged = new List<Arranged>();
            for (var i = 0; i < list.Count; i++)
            {
                var p = list[i];
                var at = $"{field}.placements[{i}]";
                var placement = p.Id is { } placementId
                    ? mine.FirstOrDefault(x => x.Id == placementId) ?? throw new InputValidationException(at, "These props are no longer on the design. Reload and try again.")
                    : db.ShopPlacements.Add(new ShopPlacement(unit.Id)).Entity;
                if (!props.Contains(p.PropId))
                {
                    throw new InputValidationException($"{at}.propId", "Choose a prop that is switched on.");
                }

                // Only new or moved props: an older design may hold props on a shelf taken out since, and must still save.
                // A niche case's boxes (task K.5) have no such older designs.
                if (!shelves.Contains(p.Shelf) && (p.Shelf != placement.Shelf || unit.NicheMerges is not null))
                {
                    throw new InputValidationException($"{at}.shelf", NoSuchShelf(unit));
                }

                var (before, size) = ((placement.PropId, placement.Shelf, placement.Board, placement.OnBase) == (p.PropId, p.Shelf, p.Board, p.OnBase) ? placement.PositionList : null, propSizes.GetValueOrDefault(p.PropId));
                arranged.AddRange(NewlyArranged(p.Positions, before, k => new($"{at}.positions[{k}]", p.Shelf, p.Board, p.OnBase, size.WidthMm, size.DepthMm, size.HeightMm)));

                var body = look.Colour(p.BodyColourId, LookUse.Prop, DesignSurface.Prop, $"{at}.bodyColourId");
                var metal = look.Colour(p.MetalColourId, LookUse.Prop, DesignSurface.Prop, $"{at}.metalColourId");
                var order = i + 1;
                DomainRules.Apply(() => placement.Set(order, p.PropId, p.Shelf, p.Board, p.Quantity, ToPlaces(p.Positions), body, metal));
                DomainRules.Apply(() => placement.SetSpacing(p.MarginLeftMm, p.MarginRightMm, p.GapMm));
                if (p.OnBase > (r.Bases?.Count ?? 0))
                {
                    throw new InputValidationException($"{at}.onBase", "Choose a base of this unit."); // task E.8c
                }

                DomainRules.Apply(() => placement.SetOnBase(p.OnBase));
                keptPlacements.Add(placement);
            }

            db.ShopPlacements.RemoveRange(mine.Where(x => !keptPlacements.Contains(x)));
            var shape = SyncShelfLooks(unit, r.ShelfLooks, looks.Where(l => l.ShopUnitId == unit.Id).ToList(), look, field, glass);
            if (shape.Merges is not null && (r.Bases ?? []).Index().FirstOrDefault(b => !shelves.Contains(b.Item.Shelf), (-1, null!)) is { Index: >= 0 } lost)
            {
                throw new InputValidationException($"{field}.bases[{lost.Index}].shelf", DesignLayout.NoSuchBox);
            }

            var sizes = SyncBases(unit, r.Bases ?? [], bases.Where(b => b.ShopUnitId == unit.Id).ToList(), look, baseTypes, field, glass, shape);
            SyncTrays(unit, r, trays.Where(t => t.ShopUnitId == unit.Id).ToList(), look, trayTypes, field, counterTypes.Contains(r.UnitTypeId), glass, arranged);
            CheckOnShelfBases(shape, r, sizes, propSizes.ToDictionary(p => p.Key, p => p.Value.HeightMm), field, glass);
            CheckArranged(shape, glass, sizes, arranged);
        }

        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
    }

    /// <summary>Task K.3: a prop or tray turned or raised by hand, to check once the unit's bases are known.</summary>
    private sealed record Arranged(string Field, int Shelf, int Board, int OnBase, int WidthMm, int DepthMm, int HeightMm)
    {
        public PiecePlace At { get; init; }
    }

    private static List<PiecePlace>? ToPlaces(IReadOnlyList<PiecePositionDto>? positions) => positions?.Select(p => new PiecePlace(p.X, p.Z, p.Turn, p.RaiseMm)).ToList();

    private static List<PiecePositionDto>? ToPositions(IReadOnlyList<PiecePlace>? places) => places?.Select(p => new PiecePositionDto(p.X, p.Z, p.Turn, p.RaiseMm)).ToList();

    /// <summary>The turned or raised pieces that were not saved exactly like this before: the unit may have been made smaller round the others, which the screen shows.</summary>
    private static IEnumerable<Arranged> NewlyArranged(IReadOnlyList<PiecePositionDto>? positions, IReadOnlyList<PiecePlace>? before, Func<int, Arranged> piece) =>
        (ToPlaces(positions) ?? []).Index().Where(p => p.Item.IsArranged && before?.Contains(p.Item) != true).Select(p => piece(p.Index) with { At = p.Item });

    private static void CheckArranged(DesignLayout.UnitShape shape, GlassStyle glass, List<DesignLayout.BaseSize> sizes, List<Arranged> arranged)
    {
        var levels = arranged.Count == 0 ? [] : DesignLayout.Levels(shape, glass, sizes);
        foreach (var a in arranged)
        {
            if (levels.FirstOrDefault(l => l.Matches(a.Shelf, a.Board, a.OnBase)) is { } level && DesignLayout.PieceProblem(level, a.WidthMm, a.DepthMm, a.HeightMm, a.At) is { } why)
            {
                throw new InputValidationException(a.Field, why);
            }
        }
    }

    /// <summary>The unit's level numbers: the deck and its shelves, a niche panel's rows or (task K.5) a niche case's boxes.</summary>
    private static HashSet<int> ShelvesOf(ShopUnit unit, GlassStyle glass) => [.. DesignLayout.Levels(ShapeOf(unit), glass).Select(l => l.ShelfNo).DefaultIfEmpty(0)];

    private static string NoSuchShelf(ShopUnit unit) => unit.NicheMerges is null ? "Choose the deck or a shelf of this unit." : DesignLayout.NoSuchBox;

    /// <summary>Task K.5: a niche case's joined boxes. None sent (null: an older browser tab) keeps the saved ones that still fit.</summary>
    private static void SetNicheMerges(ShopUnit unit, IReadOnlyList<NicheMergeDto>? sent, bool counter, string field)
    {
        var merges = sent?.Select(m => new NicheMerge(m.Row, m.Column, m.Rows, m.Columns)).ToList();
        for (var i = 0; i < merges?.Count; i++)
        {
            if (NicheMerge.Problem(merges, i, unit.NichesAcross, unit.NichesDown) is { } why)
            {
                throw new InputValidationException($"{field}.nicheMerges[{i}]", why);
            }
        }

        unit.SetNicheMerges(counter ? null : merges ?? unit.MergeList?.Where(m => m.Row + m.Rows <= unit.NichesDown && m.Column + m.Columns <= unit.NichesAcross).ToList());
    }

    /// <summary>Task K.2: a counter is designed on its own (no walls, exactly one free unit), and a design never switches kind.</summary>
    private static void CheckCounter(ShopDesign design, SaveShopDesignRequest request)
    {
        if (!design.IsCounter)
        {
            if (request.IsCounter)
            {
                throw new InputValidationException("isCounter", "This is a shop design. Start a new design for one counter.");
            }

            return;
        }

        if (request.Walls.Count > 0)
        {
            throw new InputValidationException("walls", "A counter is designed on its own, without walls.");
        }

        if (request.FreeUnits?.Count != 1)
        {
            throw new InputValidationException("freeUnits", "A counter design holds exactly one counter.");
        }
    }

    /// <summary>
    /// Task K.2: each level's own look on a unit, matched by shelf; a look with nothing of its own is not kept. No list at all
    /// (null: a browser tab opened before the looks existed) keeps the saved ones that still fit; an empty list removes them.
    /// Returns the unit's shape with its looks, for the checks of what stands on the levels.
    /// </summary>
    private DesignLayout.UnitShape SyncShelfLooks(ShopUnit unit, IReadOnlyList<ShelfLookDto>? sent, List<ShopShelfLook> mine, LookRules look, string field, GlassStyle glass)
    {
        var shelves = ShelvesOf(unit, glass);
        var list = sent ?? [.. mine.Where(l => shelves.Contains(l.Shelf))
            .Select(l => new ShelfLookDto(l.Shelf, l.BackPanel.ToString(), l.BackColourId, l.BackdropId, l.Lit, l.DepthMm > unit.DepthMm ? null : l.DepthMm))];
        var hadBackdrops = mine.Select(l => l.BackdropId).ToHashSet();
        var kept = new List<ShopShelfLook>();
        for (var i = 0; i < list.Count; i++)
        {
            var l = list[i];
            var at = $"{field}.shelfLooks[{i}]";
            if (!shelves.Contains(l.Shelf))
            {
                throw new InputValidationException($"{at}.shelf", NoSuchShelf(unit));
            }

            if (l.IsPlain())
            {
                continue;
            }

            // A saved picture stays when the unit's type has turned into a glass counter since; it is not drawn or priced there.
            if (l.BackdropId is not null && !hadBackdrops.Contains(l.BackdropId) && !DesignLayout.IsWallType(glass))
            {
                throw new InputValidationException($"{at}.backdropId", "A glass counter has no back panel for a picture.");
            }

            if (l.DepthMm is { } depth && (depth < ShopShelfLook.MinDepthMm || depth > unit.DepthMm))
            {
                throw new InputValidationException($"{at}.depthMm", $"Enter {ShopShelfLook.MinDepthMm} to {unit.DepthMm:N0} mm.");
            }

            var item = mine.FirstOrDefault(x => x.Shelf == l.Shelf) ?? db.ShopShelfLooks.Add(new ShopShelfLook(unit.Id)).Entity;
            var colour = look.Colour(l.BackColourId, LookUse.Level, DesignSurface.Backdrop, $"{at}.backColourId");
            var backdrop = look.Backdrop(l.BackdropId, LookUse.Level, $"{at}.backdropId");
            DomainRules.Apply(() => item.Set(l.Shelf, Enum.Parse<BackPanel>(l.BackPanel), colour, backdrop, l.Lit, l.DepthMm));
            kept.Add(item);
        }

        db.ShopShelfLooks.RemoveRange(mine.Where(x => !kept.Contains(x)));
        return ShapeOf(unit) with { Looks = [.. kept.Select(l => new DesignLayout.LevelLook(l.Shelf, l.BackPanel != BackPanel.None, l.DepthMm))] };
    }

    /// <summary>
    /// Task E.8a: the bases on a unit, in the order sent (known ids updated, new ones added, the rest removed). They stand on a
    /// flat deck or (task F.36) a shelf that has the room (beside trays, props and boards since 21 Dec 2026); a sub-base stands on a base listed before it that itself stands on the deck.
    /// </summary>
    private List<DesignLayout.BaseSize> SyncBases(ShopUnit unit, IReadOnlyList<SaveShopBaseRequest> list, List<ShopBase> mine, LookRules look, HashSet<long> baseTypes, string field, GlassStyle glass, DesignLayout.UnitShape shape)
    {
        if (list.Any(b => b is { OnBase: 0, Shelf: 0 }) && ShopBase.NotAllowedOn(unit.DeckStyle) is { } why)
        {
            throw new InputValidationException($"{field}.bases", why);
        }

        var kept = new List<ShopBase>();
        for (var i = 0; i < list.Count; i++)
        {
            var b = list[i];
            var at = $"{field}.bases[{i}]";
            if (b.OnBase < 0 || (b.OnBase != 0 && (b.OnBase > i || list[b.OnBase - 1].OnBase != 0)))
            {
                throw new InputValidationException($"{at}.onBase", "A sub-base stands on a base listed before it, not on another sub-base.");
            }

            var item = b.Id is { } baseId
                ? mine.FirstOrDefault(x => x.Id == baseId) ?? throw new InputValidationException(at, "This base is no longer on the design. Reload and try again.")
                : db.ShopBases.Add(new ShopBase(unit.Id)).Entity;
            var colour = look.Colour(b.ColourId, LookUse.Base, DesignSurface.Board, $"{at}.colourId");
            var print = look.Backdrop(b.PrintBackdropId, LookUse.Base, $"{at}.printBackdropId");
            var order = i + 1;
            DomainRules.Apply(() => item.Set(order, b.OnBase, Enum.Parse<BaseShape>(b.Shape), b.WidthMm, b.DepthMm, b.HeightMm, b.Tiers, b.StepMm, colour, print, Enum.Parse<BasePrint>(b.PrintOn)));
            if (b.BaseTypeId is { } typeId && !baseTypes.Contains(typeId))
            {
                throw new InputValidationException($"{at}.baseTypeId", "Choose a base type that is on.");
            }

            DomainRules.Apply(() => item.SetPrice(b.BaseTypeId, b.Rate)); // task E.8b
            DomainRules.Apply(() => item.SetPosition(b.Shelf, b.FromLeftMm)); // tasks E.8c, F.36
            DomainRules.Apply(() => item.SetArrangement(b.FromFrontMm, b.TurnDegrees, b.RaiseMm)); // task K.3
            kept.Add(item);
        }

        // Task F.36: a base on a shelf fits there, by the same maths as the screen and the sheets.
        var sizes = kept.Select(b => new DesignLayout.BaseSize(b.OnBase, b.WidthMm, b.DepthMm, b.HeightMm, b.Tiers, b.StepMm, b.FromLeftMm, b.Shelf, b.FromFrontMm, b.TurnDegrees, b.RaiseMm)).ToList();
        for (var i = 0; i < sizes.Count; i++)
        {
            if (DesignLayout.ShelfProblem(shape, glass, sizes, i) is { } problem)
            {
                throw new InputValidationException($"{field}.bases[{i}].{char.ToLowerInvariant(problem.Property[0])}{problem.Property[1..]}", problem.Message);
            }
        }

        db.ShopBases.RemoveRange(mine.Where(x => !kept.Contains(x)));
        return sizes;
    }

    /// <summary>Task F.36: trays and props on a base that stands on a shelf fit under the next shelf, as on the screen (trays.ts trayWarnings, props.ts fitWarnings).</summary>
    private static void CheckOnShelfBases(DesignLayout.UnitShape shape, SaveShopUnitRequest r, List<DesignLayout.BaseSize> sizes, Dictionary<long, int> propHeights, string field, GlassStyle glass)
    {
        if (shape.Merges is null && sizes.All(b => b.Shelf == 0))
        {
            return;
        }

        var things = (r.Trays ?? []).Select((t, i) => (t.OnBase, t.HeightMm, Field: $"trays[{i}].heightMm"))
            .Concat((r.Placements ?? []).Select((p, i) => (p.OnBase, HeightMm: propHeights.GetValueOrDefault(p.PropId), Field: $"placements[{i}].propId")));
        foreach (var (onBase, heightMm, at) in things)
        {
            if (DesignLayout.TooTallOnShelfBase(shape, glass, sizes, onBase, heightMm) is { } why)
            {
                throw new InputValidationException($"{field}.{at}", why);
            }
        }
    }

    /// <summary>
    /// Task E.9: the trays on a unit, in the order sent (known ids updated, new ones added, the rest removed). Trays stand on a
    /// flat deck or a shelf (not a Dikko board's rows). Since 21 Dec 2026 they share a level with props and bases (the screen
    /// checks that nothing overlaps), and a tray may stand against a back panel (not on a counter). Trays have no lid and may
    /// lie flat on the top of a base or sub-base (<see cref="ShopTray.OnBase"/>, like props).
    /// </summary>
    private void SyncTrays(ShopUnit unit, SaveShopUnitRequest r, List<ShopTray> mine, LookRules look, HashSet<long> trayTypes, string field, bool counter, GlassStyle glass, List<Arranged> arranged)
    {
        var list = r.Trays ?? [];
        var shelves = ShelvesOf(unit, glass); // a niche panel's rows count too (task F.36)
        var kept = new List<ShopTray>();
        for (var i = 0; i < list.Count; i++)
        {
            var t = list[i];
            var at = $"{field}.trays[{i}]";
            var why = t is { Shelf: 0, OnBase: 0 } && ShopTray.NotOnDeck(unit.DeckStyle) is { } deck ? deck
                : t.Shelf > 0 && unit.RailGapMm > 0 ? "A Dikko board's rows cannot hold trays."
                : !shelves.Contains(t.Shelf) ? NoSuchShelf(unit)
                : null;
            if (t.OnBase > (r.Bases?.Count ?? 0))
            {
                throw new InputValidationException($"{at}.onBase", "Choose a base of this unit.");
            }

            if (why is not null)
            {
                throw new InputValidationException($"{at}.shelf", why);
            }

            if (t.Standing && counter)
            {
                throw new InputValidationException($"{at}.standing", ShopTray.NeedsBackPanel);
            }

            if (t.Standing && t.FromFrontMm is not null)
            {
                throw new InputValidationException($"{at}.fromFrontMm", "Standing trays stand against the back: leave From front blank."); // task F.14
            }

            var item = t.Id is { } trayId
                ? mine.FirstOrDefault(x => x.Id == trayId) ?? throw new InputValidationException(at, "These trays are no longer on the design. Reload and try again.")
                : db.ShopTrays.Add(new ShopTray(unit.Id)).Entity;
            var colour = look.Colour(t.ColourId, LookUse.Tray, DesignSurface.Board, $"{at}.colourId");
            var pads = look.Colour(t.PadColourId, LookUse.Pad, DesignSurface.Prop, $"{at}.padColourId");
            if (t.TrayTypeId is { } typeId && !trayTypes.Contains(typeId))
            {
                throw new InputValidationException($"{at}.trayTypeId", "Choose a tray type that is on.");
            }

            var before = (item.Shelf, item.OnBase, item.WidthMm, item.DepthMm, item.HeightMm) == (t.Shelf, t.OnBase, t.WidthMm, t.DepthMm, t.HeightMm) ? item.PositionList : null;
            arranged.AddRange(NewlyArranged(t.Positions, before, k => new($"{at}.positions[{k}]", t.Shelf, 0, t.OnBase, t.WidthMm, t.DepthMm, t.HeightMm)));
            var order = i + 1;
            DomainRules.Apply(() => item.Set(order, t.Shelf, t.Count, Enum.Parse<PadType>(t.PadType), t.WidthMm, t.DepthMm, t.HeightMm, t.Rows, t.Columns, t.OnBase, colour, pads));
            DomainRules.Apply(() => item.SetPrice(t.TrayTypeId, t.Rate));
            DomainRules.Apply(() => item.SetPlace(t.Standing, t.FromLeftMm, t.FromFrontMm));
            DomainRules.Apply(() => item.SetPositions(ToPlaces(t.Positions))); // task K.3
            kept.Add(item);
        }

        db.ShopTrays.RemoveRange(mine.Where(x => !kept.Contains(x)));
    }

    /// <summary>Process map §1 step 2: a lead's first shop design moves it from New or Contacted to Requirement taken.</summary>
    private async Task MarkLeadRequirementTakenAsync(long leadId, string number, CancellationToken cancellationToken)
    {
        var lead = await db.Leads.SingleOrDefaultAsync(l => l.Id == leadId, cancellationToken).ConfigureAwait(false);
        if (lead is null || lead.Status is not (LeadStatus.New or LeadStatus.Contacted))
        {
            return;
        }

        var names = await StatusNamesAsync(StatusRecord.Lead, cancellationToken).ConfigureAwait(false);
        var from = lead.Status;
        lead.ChangeStatus(LeadStatus.RequirementTaken, null, null, clock.UtcNow);
        activity.Add(Lead.RecordKey, lead.Id, ActivityKind.StatusChange,
            $"{names[from.ToString()]} → {names[nameof(LeadStatus.RequirementTaken)]} ({number} shop design made)");
    }

    public async Task<ShopDesignDto> SetPlanPictureAsync(long id, int? version, long length, Stream image, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var design = await FindAsync(me, id, version, cancellationToken).ConfigureAwait(false);
        var (key, type) = await DesignImages.SaveAsync(db, files, length, image, FileKeys.Folder("site-designs", design.Number, $"Rev-{design.Revision}"), "plan", cancellationToken).ConfigureAwait(false);
        DomainRules.Apply(() => design.SetPlanPicture(key, type));
        try
        {
            await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        }
        catch
        {
            files.Delete(key);
            throw;
        }

        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<DesignFileContent> OpenPlanPictureAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        var d = await Visible(me).AsNoTracking().Where(x => x.Id == id).Select(x => new { x.PlanPictureKey, x.PlanPictureType })
            .SingleOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        return d?.PlanPictureKey is null
            ? throw new NotFoundException("This design has no plan picture.")
            : new DesignFileContent(d.PlanPictureType!, $"plan-{id}{AttachmentTypes.ExtensionFor(d.PlanPictureType!)}", files.OpenRead(d.PlanPictureKey), d.PlanPictureKey);
    }

    private async Task<ShopDesign> FindAsync(EffectivePermissions me, long id, int? version, CancellationToken cancellationToken, bool forRevision = false)
    {
        var design = await Visible(me).SingleOrDefaultAsync(d => d.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That shop design was not found.");
        if (!(forRevision ? design.CanRevise : design.IsEditable))
        {
            throw new BusinessRuleException(design.LockedMessage);
        }

        Concurrency.Expect(db, design, version);
        return design;
    }

    internal static DesignLayout.UnitShape ShapeOf(ShopUnit u) =>
        new(u.WidthMm, u.HeightMm, u.DepthMm, u.BaseHeightMm, u.GlassHeightMm, u.Shelves, u.BoardCount, u.BoardLengthMm, u.BoardWidthMm, u.FromFloorMm ?? 0, u.TopShape,
            u.DeckStyle, u.DeckSteps, u.DeckRiseMm, u.Arm1DepthMm, u.Arm2DepthMm, u.CornerSide, u.RailGapMm, u.NichesAcross, u.NichesDown, Merges: u.MergeList);

    private static ShopUnitDto ToDto(ShopUnit u, ILookup<long, ShopPlacement> placements, ILookup<long, ShopBase> bases, ILookup<long, ShopTray> trays, ILookup<long, ShopShelfLook> looks) => new(
        u.Id, u.UnitTypeId, u.Name, u.Code, u.WidthMm, u.HeightMm, u.DepthMm, u.BaseHeightMm, u.GlassHeightMm, u.Shelves, u.PillarAfterMm,
        u.FromLeftMm, u.XMm, u.YMm, u.RotationDegrees, u.BoardCount, u.BoardLengthMm, u.BoardWidthMm,
        u.BackdropId, u.CabinetColourId, u.ShelfColourId, u.PillarColourId, u.GlassColourId, u.BoardColourId,
        [.. placements[u.Id].OrderBy(p => p.SortOrder).Select(p => new ShopPlacementDto(
            p.Id, p.PropId, p.Shelf, p.Board, p.Quantity, ToPositions(p.PositionList), p.BodyColourId, p.MetalColourId,
            p.MarginLeftMm, p.MarginRightMm, p.GapMm, p.OnBase))],
        u.TopShape.ToString(), u.FromFloorMm, u.MirrorBack, u.LitShelves, u.DrawerCount, u.DeckStyle.ToString(), u.DeckSteps, u.DeckRiseMm,
        u.Arm1DepthMm, u.Arm2DepthMm, u.CornerSide.ToString(), u.TopSpotlight, u.RailGapMm, u.NichesAcross, u.NichesDown,
        [.. bases[u.Id].OrderBy(b => b.SortOrder).Select(b => new ShopBaseDto(
            b.Id, b.OnBase, b.Shape.ToString(), b.WidthMm, b.DepthMm, b.HeightMm, b.Tiers, b.StepMm, b.ColourId, b.PrintBackdropId, b.PrintOn.ToString(), b.BaseTypeId, b.Rate, b.FromLeftMm, b.Shelf, b.FromFrontMm, b.TurnDegrees, b.RaiseMm))],
        [.. trays[u.Id].OrderBy(t => t.SortOrder).Select(t => new ShopTrayDto(
            t.Id, t.Shelf, t.Count, t.PadType.ToString(), t.WidthMm, t.DepthMm, t.HeightMm, t.Rows, t.Columns, t.ColourId, t.PadColourId, t.TrayTypeId, t.Rate, t.Standing, t.FromLeftMm, t.OnBase, t.FromFrontMm, ToPositions(t.PositionList)))],
        [.. looks[u.Id].OrderBy(l => l.Shelf).Select(l => new ShelfLookDto(l.Shelf, l.BackPanel.ToString(), l.BackColourId, l.BackdropId, l.Lit, l.DepthMm))],
        u.MergeList?.Select(m => new NicheMergeDto(m.Row, m.Column, m.Rows, m.Columns)).ToList());

    /// <summary>Theme, shop surfaces and wall thickness from the request (a blank thickness keeps the current one).</summary>
    private static void ApplyLook(ShopDesign design, SaveShopDesignRequest r, LookRules look)
    {
        DomainRules.Apply(() => design.SetLook(
            look.Theme(r.ThemeId, design.ThemeId),
            look.Colour(r.FloorColourId, design.FloorColourId, DesignSurface.Floor, "floorColourId"),
            look.Colour(r.CeilingColourId, design.CeilingColourId, DesignSurface.Ceiling, "ceilingColourId"),
            look.Colour(r.WallColourId, design.WallColourId, DesignSurface.Wall, "wallColourId"),
            r.WallThicknessMm ?? design.WallThicknessMm));
        DomainRules.Apply(() =>
        {
            if (r.PlanPicture is { } p)
            {
                design.PlacePlanPicture(p.MmPerPx, p.XMm, p.YMm, p.AngleDegrees, p.Shown);
            }
            else
            {
                design.RemovePlanPicture();
            }
        });
        DomainRules.Apply(() => design.SetFloorPattern(r.FloorTileMm, r.FloorBorderMm, r.FloorInlayMm,
            look.Colour(r.FloorAccentColourId, design.FloorAccentColourId, DesignSurface.Floor, "floorAccentColourId")));
    }

    /// <summary>What a colour or picture is for: once switched off, it may be used again in its design only for the same thing.</summary>
    private enum LookUse
    {
        Unit,
        Cabinet,
        Shelf,
        Pillar,
        Glass,
        Board,
        Prop,
        Base,
        Tray,
        Pad,
        Level,
    }

    /// <summary>
    /// Checks a design's picks (task D.4): a new pick must be an active palette colour allowed on that surface, an active
    /// backdrop or an active theme; a pick that is kept stays even if it was switched off since (as themes do).
    /// </summary>
    private sealed class LookRules(Dictionary<long, (DesignSurface UsedFor, bool Active)> colours, Dictionary<long, bool> backdrops, Dictionary<long, bool> themes)
    {
        public static async Task<LookRules> LoadAsync(AppDbContext db, CancellationToken cancellationToken) => new(
            await db.PaletteColours.AsNoTracking().ToDictionaryAsync(c => c.Id, c => (c.UsedFor, c.IsActive), cancellationToken).ConfigureAwait(false),
            await db.Backdrops.AsNoTracking().ToDictionaryAsync(b => b.Id, b => b.IsActive, cancellationToken).ConfigureAwait(false),
            await db.DesignThemes.AsNoTracking().ToDictionaryAsync(t => t.Id, t => t.IsActive, cancellationToken).ConfigureAwait(false));

        private readonly HashSet<(LookUse, long?)> hadColours = [], hadBackdrops = [];

        /// <summary>What the saved design has on its units; call it before any row changes.</summary>
        public void Remember(List<ShopUnit> units, List<ShopPlacement> props, List<ShopBase> bases, List<ShopTray> trays, List<ShopShelfLook> levels)
        {
            hadColours.UnionWith(units.SelectMany(u => new[]
            {
                (LookUse.Cabinet, u.CabinetColourId), (LookUse.Shelf, u.ShelfColourId), (LookUse.Pillar, u.PillarColourId), (LookUse.Glass, u.GlassColourId), (LookUse.Board, u.BoardColourId),
            }));
            hadColours.UnionWith(props.SelectMany(p => new[] { (LookUse.Prop, p.BodyColourId), (LookUse.Prop, p.MetalColourId) }));
            hadColours.UnionWith(bases.Select(b => (LookUse.Base, b.ColourId)));
            hadColours.UnionWith(trays.SelectMany(t => new[] { (LookUse.Tray, t.ColourId), (LookUse.Pad, t.PadColourId) }));
            hadColours.UnionWith(levels.Select(l => (LookUse.Level, l.BackColourId)));
            hadBackdrops.UnionWith(units.Select(u => (LookUse.Unit, u.BackdropId)));
            hadBackdrops.UnionWith(bases.Select(b => (LookUse.Base, b.PrintBackdropId)));
            hadBackdrops.UnionWith(levels.Select(l => (LookUse.Level, l.BackdropId)));
        }

        public long? Colour(long? wanted, long? kept, DesignSurface surface, string field) =>
            wanted is not { } id || id == kept || (colours.TryGetValue(id, out var c) && c.Active && c.UsedFor.HasFlag(surface))
                ? wanted
                : throw new InputValidationException(field, "Choose an active colour allowed here.");

        /// <summary>Also allowed: a colour the design had saved for the same use on any unit.</summary>
        public long? Colour(long? wanted, LookUse use, DesignSurface surface, string field) => Colour(wanted, hadColours.Contains((use, wanted)) ? wanted : null, surface, field);

        /// <summary>Also allowed: a picture the design had saved for the same use on any unit.</summary>
        public long? Backdrop(long? wanted, LookUse use, string field) =>
            wanted is not { } id || hadBackdrops.Contains((use, wanted)) || backdrops.GetValueOrDefault(id) ? wanted : throw new InputValidationException(field, "Choose an active backdrop.");

        public long? Theme(long? wanted, long? kept) =>
            wanted is not { } id || id == kept || themes.GetValueOrDefault(id) ? wanted : throw new InputValidationException("themeId", "Choose an active theme.");
    }

    /// <summary>Designs the person may see (company filter is automatic; data scope applied here).</summary>
    private IQueryable<ShopDesign> Visible(EffectivePermissions me) => db.ShopDesigns.VisibleTo(me);

    private static bool CanAssign(EffectivePermissions me) => me.ScopeFor(Permissions.SiteDesigns) != DataScope.Own;

    /// <summary>Status key → the name shown (Settings → Workflow renames; blank = standard name).</summary>
    private async Task<Dictionary<string, string>> StatusNamesAsync(StatusRecord record, CancellationToken cancellationToken)
    {
        var labels = await db.StatusLabels.AsNoTracking().Where(l => l.Record == record)
            .ToDictionaryAsync(l => l.StatusKey, l => l.DisplayName, cancellationToken).ConfigureAwait(false);
        return Statuses.Of(record).ToDictionary(s => s.Key, s => labels.GetValueOrDefault(s.Key, s.DefaultName));
    }

    private async Task<ShopDesignDto> ToDtoAsync(EffectivePermissions me, ShopDesign d, CancellationToken cancellationToken)
    {
        var walls = await db.ShopWalls.AsNoTracking().Where(w => w.ShopDesignId == d.Id).OrderBy(w => w.SortOrder)
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var wallIds = walls.Select(w => w.Id).ToList();
        var openings = await db.ShopOpenings.AsNoTracking().Where(o => wallIds.Contains(o.ShopWallId))
            .OrderBy(o => o.FromLeftMm).ThenBy(o => o.FromFloorMm).ToListAsync(cancellationToken).ConfigureAwait(false);
        var units = await db.ShopUnits.AsNoTracking().Where(u => u.ShopDesignId == d.Id).OrderBy(u => u.SortOrder)
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var unitIds = units.Select(u => u.Id).ToList();
        var placements = (await db.ShopPlacements.AsNoTracking().Where(p => unitIds.Contains(p.ShopUnitId))
            .ToListAsync(cancellationToken).ConfigureAwait(false)).ToLookup(p => p.ShopUnitId);
        var bases = (await db.ShopBases.AsNoTracking().Where(b => unitIds.Contains(b.ShopUnitId))
            .ToListAsync(cancellationToken).ConfigureAwait(false)).ToLookup(b => b.ShopUnitId);
        var trays = (await db.ShopTrays.AsNoTracking().Where(t => unitIds.Contains(t.ShopUnitId))
            .ToListAsync(cancellationToken).ConfigureAwait(false)).ToLookup(t => t.ShopUnitId);
        var looks = (await db.ShopShelfLooks.AsNoTracking().Where(l => unitIds.Contains(l.ShopUnitId))
            .ToListAsync(cancellationToken).ConfigureAwait(false)).ToLookup(l => l.ShopUnitId);

        var (partyName, partyCode) = await PartyAsync(d, cancellationToken).ConfigureAwait(false);
        var showroom = d.ShowroomId is { } showroomId
            ? await db.CustomerShowrooms.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking().Where(s => s.Id == showroomId)
                .Select(s => s.Name).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
            : null;
        var people = await db.Users.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking()
            .Where(u => u.Id == d.AssignedToId || u.Id == d.CreatedById)
            .ToDictionaryAsync(u => u.Id, u => u.FullName, cancellationToken).ConfigureAwait(false);
        var revisions = await Visible(me).AsNoTracking().Where(x => x.Number == d.Number).OrderBy(x => x.Id)
            .Select(x => new ShopDesignRevisionDto(x.Id, x.Revision, x.Status.ToString(), x.UpdatedAtUtc))
            .ToListAsync(cancellationToken).ConfigureAwait(false);

        // The quotation made from this design (any revision; its newest version), when the person may see quotations (task D.7).
        // A newer revision does not get a second quotation: its quotation offers Update quotation instead.
        var revisionIds = db.ShopDesigns.Where(x => x.Number == d.Number).Select(x => x.Id);
        var quotation = me.Can(Permissions.Quotations, PermissionActions.View)
            ? await db.Quotations.WithinScope(me, Permissions.Quotations).AsNoTracking()
                .Where(q => q.ShopDesignId != null && revisionIds.Contains(q.ShopDesignId.Value) && q.Status != QuotationStatus.Revised).OrderByDescending(q => q.Id)
                .Select(q => new ShopDesignQuotationDto(q.Id, q.Number, q.VersionNumber, q.Status.ToString()))
                .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
            : null;

        // Task F.47: its order was cancelled, so Make quotation makes the next version (that needs the Edit right too).
        var orderCancelled = quotation is not null && me.Can(Permissions.Quotations, PermissionActions.Edit)
            && await Sales.QuotationService.OrderCancelledAsync(db, quotation.Id, Enum.Parse<QuotationStatus>(quotation.Status), cancellationToken).ConfigureAwait(false);

        var canEdit = d.IsEditable && me.Can(Permissions.SiteDesigns, PermissionActions.Edit);
        var canChangeParty = canEdit && !d.IsShared
            && !await db.ShopDesigns.AnyAsync(x => x.Number == d.Number && x.Id != d.Id, cancellationToken).ConfigureAwait(false)
            && !await db.Quotations.AnyAsync(q => q.ShopDesignId == d.Id, cancellationToken).ConfigureAwait(false);
        return new ShopDesignDto(
            d.Id,
            d.Number,
            d.Revision,
            d.CustomerId,
            d.LeadId,
            partyName,
            partyCode,
            d.ShowroomId,
            showroom,
            d.FloorName,
            d.AssignedToId!.Value,
            people.GetValueOrDefault(d.AssignedToId!.Value),
            d.Notes,
            d.Status.ToString(),
            d.ThemeId,
            d.FloorColourId,
            d.CeilingColourId,
            d.WallColourId,
            d.WallThicknessMm,
            [
                .. walls.Select(w => new ShopWallDto(w.Id, w.Name, w.LengthMm, w.HeightMm, w.CornerDegrees,
                    [.. openings.Where(o => o.ShopWallId == w.Id).Select(o => new ShopOpeningDto(o.Id, o.Type.ToString(), o.Name, o.FromLeftMm, o.WidthMm, o.FromFloorMm, o.HeightMm))],
                    [.. units.Where(u => u.ShopWallId == w.Id).Select(u => ToDto(u, placements, bases, trays, looks))], w.ColourId,
                    w.PanelStyle.ToString(), w.PanelFromLeftMm, w.PanelWidthMm, w.PanelSizeMm)),
            ],
            [.. units.Where(u => u.IsFree).Select(u => ToDto(u, placements, bases, trays, looks))],
            revisions,
            d.CreatedAtUtc,
            d.CreatedById is { } by ? people.GetValueOrDefault(by) : null,
            d.UpdatedAtUtc,
            canEdit,
            d.IsEditable && me.Can(Permissions.SiteDesigns, PermissionActions.Delete),
            d.CanRevise && me.Can(Permissions.SiteDesigns, PermissionActions.Edit),
            d.Version,
            canEdit && !d.IsShared,
            quotation,
            !d.IsShared && (quotation is null || orderCancelled) && d.Status != ShopDesignStatus.Superseded && me.Can(Permissions.Quotations, PermissionActions.Create),
            d.FloorTileMm, d.FloorBorderMm, d.FloorInlayMm, d.FloorAccentColourId,
            d.PlanPictureKey is null ? null : new PlanPictureDto(d.PlanPictureMmPerPx, d.PlanPictureXMm, d.PlanPictureYMm, d.PlanPictureAngle, d.PlanPictureShown),
            d.IsCounter,
            d.IsShared,
            canChangeParty,
            d.CounterLook);
    }
}

/// <summary>
/// Which shop designs a person may see: their data scope, and (task K.4) every ready-made counter in the shared list, which
/// belongs to nobody's customer. Use it for every look-up of designs; the company filter still applies.
/// </summary>
internal static class ShopDesignScope
{
    public static IQueryable<ShopDesign> VisibleTo(this IQueryable<ShopDesign> designs, EffectivePermissions me)
    {
        if (me.ScopeFor(Permissions.SiteDesigns) == DataScope.All)
        {
            return designs;
        }

        var mine = designs.WithinScope(me, Permissions.SiteDesigns).Select(d => d.Id);
        return designs.Where(d => (d.IsCounter && d.CustomerId == null && d.LeadId == null) || mine.Contains(d.Id));
    }
}

/// <summary>Shop designs have Attachments (site photos) and an Activity timeline (task 1.1 page kit).</summary>
internal sealed class ShopDesignRecordType(AppDbContext db, ICurrentPermissions permissions) : IRecordType
{
    public string Key => ShopDesign.RecordKey;

    public string ScreenKey => Permissions.SiteDesigns;

    public async Task<bool> IsVisibleAsync(long id, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        return await db.ShopDesigns.VisibleTo(me).AnyAsync(d => d.Id == id, cancellationToken).ConfigureAwait(false);
    }
}

/// <summary>Top-bar search: the working revision of shop designs by number, floor or customer/lead name.</summary>
internal sealed class ShopDesignSearchProvider(AppDbContext db, ICurrentPermissions permissions, ITextSearch search) : IGlobalSearchProvider
{
    public string Group => "Site designs";

    public int Order => 45;

    public async Task<IReadOnlyList<SearchHitDto>> SearchAsync(string term, int take, CancellationToken cancellationToken)
    {
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        if (!me.Can(Permissions.SiteDesigns, PermissionActions.View))
        {
            return [];
        }

        var customers = db.Customers.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        var leads = db.Leads.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]);
        var query = db.ShopDesigns.AsNoTracking().VisibleTo(me).Where(d => d.Status != ShopDesignStatus.Superseded);
        query = search.Apply(query, term, d => d.Number, d => d.FloorName,
            d => customers.Where(c => c.Id == d.CustomerId).Select(c => c.BusinessName).FirstOrDefault(),
            d => leads.Where(l => l.Id == d.LeadId).Select(l => l.BusinessName).FirstOrDefault());
        var rows = await query.OrderByDescending(d => d.Id).Take(take)
            .Select(d => new
            {
                d.Id,
                d.Number,
                d.Revision,
                d.FloorName,
                Name = customers.Where(c => c.Id == d.CustomerId).Select(c => c.BusinessName).FirstOrDefault()
                    ?? leads.Where(l => l.Id == d.LeadId).Select(l => l.BusinessName).FirstOrDefault(),
            })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        return [.. rows.Select(r => new SearchHitDto(r.Name ?? r.Number, $"{r.Number} · Rev {r.Revision} · {r.FloorName}", $"/site-designs/{r.Id}"))];
    }
}
