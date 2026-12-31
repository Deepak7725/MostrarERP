using System.Text.Json.Serialization;
using FluentValidation;
using Mostrar.Application.Catalogue;
using Mostrar.Application.Crm;
using Mostrar.Application.Exporting;
using Mostrar.Application.Paging;
using Mostrar.Domain.Design;

namespace Mostrar.Application.Design;

// Shop designs (task D.2, docs/06 §3–4). Decided 26 Nov 2026 with the owner: see Domain/Design/ShopDesign.
// Status values travel as their keys ("Draft", "Superseded"), opening types as their names ("Door", "Entrance"…).

public sealed record ShopDesignListItemDto(
    long Id,
    string Number,
    string Revision,
    string FloorName,
    string PartyName,
    bool IsLead,
    string? AssignedTo,
    int WallCount,
    DateTime UpdatedAtUtc,
    string Status,
    bool IsCounter = false,
    bool IsShared = false);

/// <summary><see cref="Status"/>: a status key, "current" (default: all but Superseded) or "all". <see cref="Kind"/> (task K.2): "counters", "shops" or "all" (default); "shared" (task K.4) = the ready-made counters without a customer, which the others leave out.</summary>
public sealed record ShopDesignListFilter(string? Status, long? AssignedToId, long? CustomerId, long? LeadId, string? Kind = null);

public static class ShopDesignExport
{
    public static IReadOnlyList<ExportColumn<ShopDesignListItemDto>> Columns(Func<string, string> statusName) =>
    [
        new("number", "Design no.", d => d.Number),
        new("revision", "Revision", d => d.Revision),
        new("isCounter", "Type", d => d.IsCounter ? "Counter" : "Shop"),
        new("floorName", "Floor", d => d.FloorName),
        new("partyName", "Customer / lead", d => d.PartyName),
        new("assignedTo", "Salesperson", d => d.AssignedTo),
        new("wallCount", "Walls", d => d.WallCount, ExportFormat.Number),
        new("updatedAtUtc", "Last saved", d => d.UpdatedAtUtc, ExportFormat.DateTime),
        new("status", "Status", d => statusName(d.Status)),
    ];
}

public sealed record ShopOpeningDto(long Id, string Type, string? Name, int FromLeftMm, int WidthMm, int FromFloorMm, int? HeightMm);

/// <summary>A unit (task D.3). Wall units use <see cref="FromLeftMm"/>; free-standing ones <see cref="XMm"/>, <see cref="YMm"/>, <see cref="RotationDegrees"/>.</summary>
public sealed record ShopUnitDto(
    long Id, long UnitTypeId, string Name, string? Code, int WidthMm, int HeightMm, int DepthMm, int BaseHeightMm, int GlassHeightMm,
    IReadOnlyList<int> ShelfHeights, int PillarAfterMm, int FromLeftMm, int XMm, int YMm, int RotationDegrees,
    int BoardCount, int? BoardLengthMm, int? BoardWidthMm,
    long? BackdropId, long? CabinetColourId, long? ShelfColourId, long? PillarColourId, long? GlassColourId, long? BoardColourId,
    IReadOnlyList<ShopPlacementDto> Placements, string TopShape, int? FromFloorMm = null, bool MirrorBack = false, bool LitShelves = false, int DrawerCount = 0,
    string DeckStyle = "Flat", int DeckSteps = ShopUnit.DefaultDeckSteps, int DeckRiseMm = ShopUnit.DefaultDeckRiseMm,
    int Arm1DepthMm = ShopUnit.DefaultArmMm, int Arm2DepthMm = ShopUnit.DefaultArmMm, string CornerSide = "Left", bool TopSpotlight = false,
    int RailGapMm = 0, int NichesAcross = 1, int NichesDown = 1, IReadOnlyList<ShopBaseDto>? Bases = null, IReadOnlyList<ShopTrayDto>? Trays = null,
    IReadOnlyList<ShelfLookDto>? ShelfLooks = null, IReadOnlyList<NicheMergeDto>? NicheMerges = null);

/// <summary>
/// Task K.5: <see cref="Rows"/> × <see cref="Columns"/> niche openings joined into one box, from the bottom-left one (row 0 = lowest,
/// column 0 = left). A unit's list null = its levels are its rows (in a save: keep what is saved); any list = its levels are its
/// boxes, numbered row × openings across + column.
/// </summary>
public sealed record NicheMergeDto(int Row, int Column, int Rows, int Columns);

/// <summary>
/// Task K.2: one level's own look (read and saved alike): the deck (<see cref="Shelf"/> 0) or a shelf (1…, from the bottom); no row = as the whole unit.
/// <see cref="BackPanel"/>: None, Arch, ThreeArches, Fluted. A null = the unit's. A row with nothing of its own is not kept.
/// </summary>
public sealed record ShelfLookDto(int Shelf, string BackPanel = "None", long? BackColourId = null, long? BackdropId = null, bool? Lit = null, int? DepthMm = null)
{
    public bool IsPlain() => this with { Shelf = 0 } == new ShelfLookDto(0);
}

/// <summary>
/// Task E.8a: a base on the deck or (task F.36) a shelf (<see cref="OnBase"/> 0, <see cref="Shelf"/> 0 = the deck) or a sub-base on base number <see cref="OnBase"/> of the same unit.
/// <see cref="Shape"/>: Rectangle, Rounded, Round, Oval, Hexagon; <see cref="PrintOn"/>: None, Top, Sides, TopAndSides.
/// </summary>
public sealed record ShopBaseDto(
    long Id, int OnBase, string Shape, int WidthMm, int DepthMm, int HeightMm, int Tiers, int StepMm, long? ColourId, long? PrintBackdropId, string PrintOn,
    long? BaseTypeId = null, [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] decimal Rate = 0m, int? FromLeftMm = null, int Shelf = 0,
    int? FromFrontMm = null, int TurnDegrees = 0, int RaiseMm = 0);

/// <summary><see cref="Id"/> null = a new base. Saved in the order sent; a sub-base comes after its base.</summary>
public sealed record SaveShopBaseRequest(
    long? Id, int OnBase, string Shape, int WidthMm, int DepthMm, int HeightMm, int Tiers = 1, int StepMm = ShopBase.DefaultStepMm,
    long? ColourId = null, long? PrintBackdropId = null, string PrintOn = "None", long? BaseTypeId = null, decimal Rate = 0m, int? FromLeftMm = null, int Shelf = 0,
    int? FromFrontMm = null, int TurnDegrees = 0, int RaiseMm = 0);

/// <summary>
/// Task E.9: <see cref="Count"/> identical trays on the deck (<see cref="Shelf"/> 0), a shelf or (21 Dec 2026) the top of base <see cref="OnBase"/>, each <see cref="Rows"/> ×
/// <see cref="Columns"/> pads. <see cref="PadType"/>: RingSlot, EarringPad, PendantPad.
/// </summary>
public sealed record ShopTrayDto(
    long Id, int Shelf, int Count, string PadType, int WidthMm, int DepthMm, int HeightMm, int Rows, int Columns,
    long? ColourId, long? PadColourId, long? TrayTypeId, [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] decimal Rate, bool Standing = false, int? FromLeftMm = null, int OnBase = 0, int? FromFrontMm = null,
    IReadOnlyList<PiecePositionDto>? Positions = null);

/// <summary><see cref="Id"/> null = a new group of trays.</summary>
public sealed record SaveShopTrayRequest(
    long? Id, int Shelf, int Count, string PadType, int WidthMm, int DepthMm, int HeightMm, int Rows, int Columns,
    long? ColourId = null, long? PadColourId = null, long? TrayTypeId = null, decimal Rate = 0m, bool Standing = false, int? FromLeftMm = null, int OnBase = 0, int? FromFrontMm = null,
    IReadOnlyList<PiecePositionDto>? Positions = null);

/// <summary>
/// A piece's centre in mm in the unit's own frame: x across the width from the unit's centre, z to the front. Task K.3: turned
/// <see cref="Turn"/> degrees (0–359, clockwise from above), on a step <see cref="RaiseMm"/> high.
/// </summary>
public sealed record PiecePositionDto(int X, int Z, int Turn = 0, int RaiseMm = 0);

/// <summary>
/// Props of one kind on one level of a unit (task D.5): <see cref="Shelf"/> 0 = the deck, 1… = a shelf; <see cref="Board"/> 1… = a board.
/// <see cref="Positions"/> null = Auto (an even arrangement the screen works out), otherwise one per piece (Manual).
/// Task E.8c: <see cref="OnBase"/> 1… = on the top of that base or sub-base of the unit (shelf and board 0).
/// </summary>
public sealed record ShopPlacementDto(
    long Id, long PropId, int Shelf, int Board, int Quantity, IReadOnlyList<PiecePositionDto>? Positions, long? BodyColourId, long? MetalColourId,
    int? MarginLeftMm = null, int? MarginRightMm = null, int? GapMm = null, int OnBase = 0);

/// <summary><see cref="Id"/> null = a new placement. Saved in the order sent.</summary>
public sealed record SaveShopPlacementRequest(
    long? Id, long PropId, int Shelf, int Board, int Quantity, IReadOnlyList<PiecePositionDto>? Positions = null, long? BodyColourId = null, long? MetalColourId = null,
    int? MarginLeftMm = null, int? MarginRightMm = null, int? GapMm = null, int OnBase = 0);

/// <param name="ColourId">The wall's own finish; null = the shop's (task D.4).</param>
public sealed record ShopWallDto(
    long Id, string Name, int LengthMm, int HeightMm, int CornerDegrees, IReadOnlyList<ShopOpeningDto> Openings, IReadOnlyList<ShopUnitDto> Units, long? ColourId,
    string PanelStyle = "None", int PanelFromLeftMm = 0, int PanelWidthMm = 0, int PanelSizeMm = 0);

public sealed record ShopDesignRevisionDto(long Id, string Revision, string Status, DateTime UpdatedAtUtc);

public sealed record ShopDesignDto(
    long Id,
    string Number,
    string Revision,
    long? CustomerId,
    long? LeadId,
    string PartyName,
    string? PartyCode,
    long? ShowroomId,
    string? Showroom,
    string FloorName,
    long AssignedToId,
    string? AssignedTo,
    string? Notes,
    string Status,
    long? ThemeId,
    long? FloorColourId,
    long? CeilingColourId,
    long? WallColourId,
    int WallThicknessMm,
    IReadOnlyList<ShopWallDto> Walls,
    IReadOnlyList<ShopUnitDto> FreeUnits,
    IReadOnlyList<ShopDesignRevisionDto> Revisions,
    DateTime CreatedAtUtc,
    string? CreatedBy,
    DateTime UpdatedAtUtc,
    bool CanEdit,
    bool CanDelete,
    bool CanRevise,
    int Version,
    bool CanMarkShown = false,
    ShopDesignQuotationDto? Quotation = null,
    bool CanMakeQuotation = false,
    int FloorTileMm = 0,
    int FloorBorderMm = 0,
    int FloorInlayMm = 0,
    long? FloorAccentColourId = null,
    PlanPictureDto? PlanPicture = null,
    bool IsCounter = false,
    bool IsShared = false,
    bool CanChangeParty = false,
    bool CounterLook = false);

/// <summary>
/// Task E.10: the plan picture's scale (mm per picture pixel, 0 = not set), where its top-left corner sits on the plan (mm),
/// its turn (degrees clockwise on screen) and the Show switch. In the DTO only when the design has a picture; in a save,
/// null removes the picture.
/// </summary>
public sealed record PlanPictureDto(decimal MmPerPx, int XMm, int YMm, decimal AngleDegrees, bool Shown);

/// <summary>The quotation made from this revision (task D.7), when the person may see it.</summary>
public sealed record ShopDesignQuotationDto(long Id, string Number, int VersionNumber, string Status);

/// <summary><see cref="Id"/> null = a new opening.</summary>
public sealed record SaveShopOpeningRequest(long? Id, string Type, string? Name, int FromLeftMm, int WidthMm, int FromFloorMm, int? HeightMm);

/// <summary><see cref="Id"/> null = a new unit. Units are saved in the order sent; placement fields of the other kind are ignored.</summary>
public sealed record SaveShopUnitRequest(
    long? Id, long UnitTypeId, string Name, string? Code, int WidthMm, int HeightMm, int DepthMm, int BaseHeightMm, int GlassHeightMm,
    IReadOnlyList<int>? ShelfHeights, int PillarAfterMm, int FromLeftMm, int XMm, int YMm, int RotationDegrees,
    int BoardCount, int? BoardLengthMm, int? BoardWidthMm,
    long? BackdropId = null, long? CabinetColourId = null, long? ShelfColourId = null, long? PillarColourId = null, long? GlassColourId = null, long? BoardColourId = null,
    IReadOnlyList<SaveShopPlacementRequest>? Placements = null, string? TopShape = null, int? FromFloorMm = null, bool MirrorBack = false, bool LitShelves = false, int DrawerCount = 0,
    string DeckStyle = "Flat", int DeckSteps = ShopUnit.DefaultDeckSteps, int DeckRiseMm = ShopUnit.DefaultDeckRiseMm,
    int Arm1DepthMm = ShopUnit.DefaultArmMm, int Arm2DepthMm = ShopUnit.DefaultArmMm, string CornerSide = "Left", bool TopSpotlight = false,
    int RailGapMm = 0, int NichesAcross = 1, int NichesDown = 1, IReadOnlyList<SaveShopBaseRequest>? Bases = null, IReadOnlyList<SaveShopTrayRequest>? Trays = null,
    IReadOnlyList<ShelfLookDto>? ShelfLooks = null, IReadOnlyList<NicheMergeDto>? NicheMerges = null);

/// <summary><see cref="Id"/> null = a new wall. Walls are saved in the order sent. Removing a wall removes its units.</summary>
public sealed record SaveShopWallRequest(
    long? Id, string Name, int LengthMm, int HeightMm, int CornerDegrees, IReadOnlyList<SaveShopOpeningRequest> Openings, IReadOnlyList<SaveShopUnitRequest>? Units = null,
    long? ColourId = null, string PanelStyle = "None", int PanelFromLeftMm = 0, int PanelWidthMm = 0, int PanelSizeMm = 0);

/// <summary>Create: <see cref="CustomerId"/> or <see cref="LeadId"/>. Neither = a counter for the shared list (<see cref="IsShared"/>, task K.4). Update: a Draft moves to another customer or lead when one of the two is new, null keeps it; <see cref="Version"/> is needed; <see cref="IsCounter"/> cannot turn a shop into a counter.</summary>
public sealed record SaveShopDesignRequest(
    long? CustomerId,
    long? LeadId,
    long? ShowroomId,
    string FloorName,
    long? AssignedToId,
    string? Notes,
    IReadOnlyList<SaveShopWallRequest> Walls,
    int? Version,
    IReadOnlyList<SaveShopUnitRequest>? FreeUnits = null,
    long? ThemeId = null,
    long? FloorColourId = null,
    long? CeilingColourId = null,
    long? WallColourId = null,
    int? WallThicknessMm = null,
    int FloorTileMm = 0,
    int FloorBorderMm = 0,
    int FloorInlayMm = 0,
    long? FloorAccentColourId = null,
    PlanPictureDto? PlanPicture = null,
    Guid? ClientKey = null,
    bool IsCounter = false,
    bool IsShared = false);

/// <summary>Task K.4: a counter copied as a new Draft for one of a customer, a lead or the shared list.</summary>
public sealed record CopyCounterRequest(long? CustomerId, long? LeadId, long? ShowroomId, string FloorName, bool IsShared = false, Guid? ClientKey = null);

/// <summary>Task K.6: <see cref="Count"/> copies of the counter design <see cref="DesignId"/>.</summary>
public sealed record JoinPieceRequest(long DesignId, int Count = 1);

/// <summary>Task K.6: a new shop needs a customer or a lead and a floor; joining into a Draft shop needs <see cref="Version"/> only.</summary>
public sealed record JoinCountersRequest(
    IReadOnlyList<JoinPieceRequest> Pieces, long? CustomerId = null, long? LeadId = null, long? ShowroomId = null, string? FloorName = null, Guid? ClientKey = null, int? Version = null)
{
    public const int MaxRows = 50;
    public const int MaxCount = 50;
    public const int MaxPieces = 100;
}

public sealed record ShopDesignActionRequest(int? Version);

/// <param name="CanAssign">False for people who see only their own designs.</param>
/// <param name="UnitTypes">All unit types (switched-off ones too, for units that still use them); new units pick active ones.</param>
/// <param name="Colours">The palette, themes and backdrops the 3D view and the swatch pickers use (switched-off ones too, for designs that still use them).</param>
/// <param name="Props">The prop library (switched-off ones too, for placements that still use them); new placements pick active ones.</param>
/// <param name="PropTypes">Names of the prop types (Necklace, Earring…).</param>
public sealed record ShopDesignOptionsDto(
    IReadOnlyList<OptionDto> People, IReadOnlyList<StatusOptionDto> Statuses, bool CanAssign, IReadOnlyList<UnitTypeDto> UnitTypes,
    IReadOnlyList<PaletteColourDto> Colours, IReadOnlyList<DesignThemeDto> Themes, IReadOnlyList<BackdropDto> Backdrops,
    IReadOnlyList<DesignPropDto> Props, IReadOnlyList<ListOptionDto> PropTypes, int EyeHeightMm,
    IReadOnlyList<BaseTypeDto>? BaseTypes = null, IReadOnlyList<TrayTypeDto>? TrayTypes = null);

public interface IShopDesignService
{
    Task<PagedResult<ShopDesignListItemDto>> ListAsync(PageRequest request, ShopDesignListFilter filter, CancellationToken cancellationToken);

    Task<ExportFile> ExportAsync(PageRequest request, ShopDesignListFilter filter, string? columns, CancellationToken cancellationToken);

    Task<ShopDesignOptionsDto> OptionsAsync(CancellationToken cancellationToken);

    Task<ShopDesignDto> GetAsync(long id, CancellationToken cancellationToken);

    /// <summary>The customer's link only (task D.9): no rights check and no notes for the screen's buttons; call it in the link's company scope.</summary>
    Task<ShopDesignDto> GetForLinkAsync(long id, CancellationToken cancellationToken);

    /// <summary>Revision A with its walls; a New or Contacted lead moves to Requirement taken.</summary>
    Task<ShopDesignDto> CreateAsync(SaveShopDesignRequest request, CancellationToken cancellationToken);

    Task<ShopDesignDto> UpdateAsync(long id, SaveShopDesignRequest request, CancellationToken cancellationToken);

    /// <summary>Task K.4: this counter as a new Draft for a customer, a lead or the shared list; the original stays as it is.</summary>
    Task<ShopDesignDto> CopyCounterAsync(long id, CopyCounterRequest request, CancellationToken cancellationToken);

    /// <summary>Task K.6: copies of counters side by side in a new shop (<paramref name="shopId"/> null) or in a Draft one.</summary>
    Task<ShopDesignDto> JoinAsync(long? shopId, JoinCountersRequest request, CancellationToken cancellationToken);

    /// <summary>Copies this Draft or Shown revision into the next letter and returns it; this one becomes Superseded.</summary>
    Task<ShopDesignDto> NewRevisionAsync(long id, ShopDesignActionRequest request, CancellationToken cancellationToken);

    /// <summary>A Draft becomes Shown to customer (task D.6) and is locked; changes need a new revision.</summary>
    Task<ShopDesignDto> MarkShownAsync(long id, ShopDesignActionRequest request, CancellationToken cancellationToken);

    /// <summary>Only the newest revision while it is a Draft; the one before it becomes the Draft again.</summary>
    Task DeleteAsync(long id, CancellationToken cancellationToken);

    /// <summary>Task E.10: stores a JPG, PNG or WebP plan picture on a Draft (its place and scale come with Save).</summary>
    Task<ShopDesignDto> SetPlanPictureAsync(long id, int? version, long length, Stream image, CancellationToken cancellationToken);

    /// <summary>Task E.10: the plan picture, for people who may see the design.</summary>
    Task<DesignFileContent> OpenPlanPictureAsync(long id, CancellationToken cancellationToken);
}

public sealed class SaveShopDesignRequestValidator : AbstractValidator<SaveShopDesignRequest>
{
    public SaveShopDesignRequestValidator()
    {
        RuleFor(x => x.FloorName).NotEmpty().WithMessage("Enter the floor, for example First floor.")
            .MaximumLength(ShopDesign.FloorNameMaxLength).WithMessage($"Keep it under {ShopDesign.FloorNameMaxLength} characters.");
        RuleFor(x => x.Notes).MaximumLength(ShopDesign.NotesMaxLength).WithMessage($"Keep it under {ShopDesign.NotesMaxLength} characters.");
        RuleFor(x => x.WallThicknessMm).InclusiveBetween(1, ShopDesign.MaxWallThicknessMm).When(x => x.WallThicknessMm is not null)
            .WithMessage($"Enter a wall thickness from 1 to {ShopDesign.MaxWallThicknessMm:N0} mm.");
        RuleFor(x => x.PlanPicture!.MmPerPx).InclusiveBetween(0, ShopDesign.MaxPlanPictureMmPerPx).When(x => x.PlanPicture is not null)
            .WithMessage("Set the plan picture's scale again.");
        RuleFor(x => x.PlanPicture!.AngleDegrees).InclusiveBetween(-360, 360).When(x => x.PlanPicture is not null)
            .WithMessage("Line up the plan picture again.");
        RuleFor(x => x.FloorTileMm).Must(d => d == 0 || d is >= ShopDesign.MinFloorTileMm and <= ShopDesign.MaxFloorTileMm)
            .WithMessage($"Enter a tile size from {ShopDesign.MinFloorTileMm} to {ShopDesign.MaxFloorTileMm:N0} mm, or 0 for a plain floor.");
        RuleFor(x => x.FloorBorderMm).Must(d => d == 0 || d is >= ShopDesign.MinFloorBorderMm and <= ShopDesign.MaxFloorBorderMm)
            .WithMessage($"Enter a border width from {ShopDesign.MinFloorBorderMm} to {ShopDesign.MaxFloorBorderMm:N0} mm, or 0 for none.");
        RuleFor(x => x.FloorInlayMm).Must(d => d == 0 || d is >= ShopDesign.MinFloorInlayMm and <= ShopDesign.MaxFloorInlayMm)
            .WithMessage($"Enter an inlay width from {ShopDesign.MinFloorInlayMm} to {ShopDesign.MaxFloorInlayMm:N0} mm, or 0 for none.");
        RuleFor(x => x.FloorAccentColourId).NotNull().When(x => (x.FloorTileMm | x.FloorBorderMm | x.FloorInlayMm) != 0).WithMessage("Choose the second floor colour.");
        RuleFor(x => x.Walls).NotNull().Must(w => w.Count <= ShopDesign.MaxWalls).WithMessage($"A design has at most {ShopDesign.MaxWalls} walls.");
        RuleForEach(x => x.Walls).ChildRules(wall =>
        {
            wall.RuleFor(w => w.Name).NotEmpty().WithMessage("Enter the wall's name.")
                .MaximumLength(ShopWall.NameMaxLength).WithMessage($"Keep it under {ShopWall.NameMaxLength} characters.");
            wall.RuleFor(w => w.LengthMm).InclusiveBetween(1, ShopWall.MaxLengthMm).WithMessage("Enter the length in mm.");
            wall.RuleFor(w => w.HeightMm).InclusiveBetween(1, ShopWall.MaxHeightMm).WithMessage("Enter the height in mm.");
            wall.RuleFor(w => w.CornerDegrees).InclusiveBetween(1, 359).WithMessage("Enter a corner angle from 1 to 359.");
            wall.RuleFor(w => w.PanelStyle).Must(t => Enum.TryParse<WallPanelStyle>(t, ignoreCase: false, out var v) && Enum.IsDefined(v) && !int.TryParse(t, out _))
                .WithMessage("Choose the wall finish.");
            wall.RuleFor(w => w.PanelWidthMm).Must((w, width) => w.PanelFromLeftMm >= 0 && width >= 1 && w.PanelFromLeftMm + width <= w.LengthMm)
                .When(w => w.PanelStyle != nameof(WallPanelStyle.None)).WithMessage("The fluted or panelled stretch must fit on the wall.");
            wall.RuleFor(w => w.PanelSizeMm).InclusiveBetween(ShopWall.MinPanelSizeMm, ShopWall.MaxPanelSizeMm).When(w => w.PanelStyle != nameof(WallPanelStyle.None))
                .WithMessage($"Enter a width from {ShopWall.MinPanelSizeMm} to {ShopWall.MaxPanelSizeMm:N0} mm.");
            wall.RuleFor(w => w.Openings).NotNull().Must(o => o.Count <= ShopWall.MaxOpenings)
                .WithMessage($"A wall has at most {ShopWall.MaxOpenings} openings.");
            wall.RuleForEach(w => w.Openings).ChildRules(opening =>
            {
                opening.RuleFor(o => o.Type).Must(t => Enum.TryParse<OpeningType>(t, ignoreCase: false, out var v) && Enum.IsDefined(v))
                    .WithMessage("Choose the type of opening.");
                opening.RuleFor(o => o.Name).MaximumLength(ShopOpening.NameMaxLength).WithMessage($"Keep it under {ShopOpening.NameMaxLength} characters.");
                opening.RuleFor(o => o.FromLeftMm).GreaterThanOrEqualTo(0).WithMessage("Enter the mm from the wall's left end.");
                opening.RuleFor(o => o.WidthMm).GreaterThanOrEqualTo(1).WithMessage("Enter the width in mm.");
                opening.RuleFor(o => o.FromFloorMm).GreaterThanOrEqualTo(0).WithMessage("Enter the mm from the floor.");
                opening.RuleFor(o => o.HeightMm).GreaterThanOrEqualTo(1).When(o => o.HeightMm is not null).WithMessage("Enter the height in mm, or leave it blank.");
            });
            wall.RuleForEach(w => w.Openings)
                .Must((w, o) => o.FromLeftMm + o.WidthMm <= w.LengthMm).WithMessage("The opening runs past the end of the wall.")
                .Must((w, o) => (o.HeightMm is { } h ? o.FromFloorMm + h : o.FromFloorMm + 1) <= w.HeightMm).WithMessage("The opening is taller than the wall.")
                .Must((w, o) => !w.Openings.Any(other => !ReferenceEquals(other, o) && ShopOpening.Overlap(Box(o, w), Box(other, w))))
                .WithMessage("This opening overlaps another one on the same wall.");
            wall.RuleFor(w => w.Units).Must(u => u is null || u.Count <= ShopUnit.MaxPerWall).WithMessage($"A wall has at most {ShopUnit.MaxPerWall} units.");
            wall.RuleForEach(w => w.Units).SetValidator(new SaveShopUnitRequestValidator());
        });
        RuleFor(x => x.FreeUnits).Must(u => u is null || u.Count <= ShopUnit.MaxFree).WithMessage($"A design has at most {ShopUnit.MaxFree} free-standing units.");
        RuleForEach(x => x.FreeUnits).SetValidator(new SaveShopUnitRequestValidator());
    }

    private static (int Left, int Width, int Floor, int Top) Box(SaveShopOpeningRequest o, SaveShopWallRequest wall) =>
        (o.FromLeftMm, o.WidthMm, o.FromFloorMm, o.HeightMm is { } h ? o.FromFloorMm + h : wall.HeightMm);
}

public sealed class CopyCounterRequestValidator : AbstractValidator<CopyCounterRequest>
{
    public CopyCounterRequestValidator()
    {
        RuleFor(x => x.FloorName).NotEmpty().WithMessage("Enter a name for the copy.")
            .MaximumLength(ShopDesign.FloorNameMaxLength).WithMessage($"Keep it under {ShopDesign.FloorNameMaxLength} characters.");
        RuleFor(x => x.IsShared).Must((x, _) => x.CustomerId is null && x.LeadId is null).When(x => x.IsShared)
            .WithMessage("A counter in the shared list has no customer.");
    }
}

public sealed class JoinCountersRequestValidator : AbstractValidator<JoinCountersRequest>
{
    public JoinCountersRequestValidator()
    {
        RuleFor(x => x.FloorName).MaximumLength(ShopDesign.FloorNameMaxLength).WithMessage($"Keep it under {ShopDesign.FloorNameMaxLength} characters.");
        RuleFor(x => x.Pieces).Cascade(CascadeMode.Stop).NotEmpty().WithMessage("Choose the counters to join.")
            .Must(p => p.Count <= JoinCountersRequest.MaxRows).WithMessage($"Choose at most {JoinCountersRequest.MaxRows} counters at once.")
            .Must(p => p.Sum(x => (long)x.Count) <= JoinCountersRequest.MaxPieces).WithMessage($"Join at most {JoinCountersRequest.MaxPieces} pieces at once.");
        RuleForEach(x => x.Pieces).ChildRules(p =>
        {
            p.RuleFor(x => x.DesignId).GreaterThan(0).WithMessage("Choose a counter.");
            p.RuleFor(x => x.Count).InclusiveBetween(1, JoinCountersRequest.MaxCount).WithMessage($"Enter 1 to {JoinCountersRequest.MaxCount}.");
        });
    }
}

public sealed class ShopDesignActionRequestValidator : AbstractValidator<ShopDesignActionRequest>
{
    public ShopDesignActionRequestValidator() =>
        RuleFor(x => x.Version).NotNull().WithMessage("The version of the record you edited is missing. Reload and try again.");
}

/// <summary>Shape and "on the wall" checks shared by a unit and a unit type (task D.11).</summary>
public static class ShopUnitRules
{
    public const string FromFloorMessage = "Enter 1 to 20,000 mm above the floor.";

    public static bool IsShape(string? shape) => shape is null || (Enum.TryParse<UnitTopShape>(shape, ignoreCase: false, out var v) && Enum.IsDefined(v));

    public static bool IsFromFloor(int? mm) => mm is null or (>= 1 and <= ShopWall.MaxHeightMm);

    public static readonly string DrawersMessage = $"Enter 0 to {ShopUnit.MaxDrawers} drawers.";

    public static readonly string RailGapMessage = $"Enter 0 (no rails) or {ShopUnit.MinRailGapMm} to {ShopUnit.MaxRailGapMm} mm between rails.";

    public static readonly string NichesMessage = $"Enter 1 to {ShopUnit.MaxNiches} openings.";

    public static readonly string DrawerBaseMessage = $"Drawers need a base of at least {ShopUnit.MinDrawerBaseMm} mm.";

    /// <summary>Task D.14: drawers are drawn on the base, so a unit with drawers needs a base.</summary>
    public static bool DrawersFit(int drawers, int baseHeightMm) => drawers == 0 || baseHeightMm >= ShopUnit.MinDrawerBaseMm;

    public static bool IsDeckStyle(string? style) => Enum.TryParse<DeckStyle>(style, ignoreCase: false, out var v) && Enum.IsDefined(v) && !int.TryParse(style, out _);

    public static readonly string DeckStepsMessage = $"Enter {ShopUnit.MinDeckSteps} to {ShopUnit.MaxDeckSteps} steps.";

    public static readonly string DeckRiseMessage = $"Enter {ShopUnit.MinDeckRiseMm} to {ShopUnit.MaxDeckRiseMm} mm.";

    public const string DeckTopMessage = "The deck would rise above the top of the unit.";

    public static readonly string ArmMessage = $"Enter {ShopUnit.MinArmMm} to {ShopUnit.MaxArmMm} mm.";

    public static bool IsCornerSide(string? side) => Enum.TryParse<CornerSide>(side, ignoreCase: false, out var v) && Enum.IsDefined(v) && !int.TryParse(side, out _);

    /// <summary>Task D.15: a tilted or stepped deck must stay below the unit's top.</summary>
    public static bool DeckFits(string? style, int riseMm, int heightMm, int baseHeightMm) => style == nameof(DeckStyle.Flat) || riseMm < heightMm - baseHeightMm;
}

/// <summary>One unit (task D.3): the same size rules as a unit type, plus pillar, placement and boards.</summary>
public sealed class SaveShopUnitRequestValidator : AbstractValidator<SaveShopUnitRequest>
{
    public SaveShopUnitRequestValidator()
    {
        RuleFor(x => x.UnitTypeId).GreaterThan(0).WithMessage("Choose the unit type.");
        RuleFor(x => x.Name).NotEmpty().WithMessage("Enter the unit's name.")
            .MaximumLength(ShopUnit.NameMaxLength).WithMessage($"Keep it under {ShopUnit.NameMaxLength} characters.");
        RuleFor(x => x.Code).MaximumLength(ShopUnit.CodeMaxLength).WithMessage($"Keep it under {ShopUnit.CodeMaxLength} characters.");
        RuleFor(x => x.WidthMm).InclusiveBetween(1, 100_000).WithMessage("Enter the width in mm.");
        RuleFor(x => x.HeightMm).InclusiveBetween(1, 100_000).WithMessage("Enter the height in mm.");
        RuleFor(x => x.DepthMm).InclusiveBetween(1, 100_000).WithMessage("Enter the depth in mm.");
        RuleFor(x => x.BaseHeightMm).GreaterThanOrEqualTo(0).LessThan(x => x.HeightMm).WithMessage("The base must be lower than the unit.");
        RuleFor(x => x.GlassHeightMm).GreaterThanOrEqualTo(0).Must((x, g) => x.BaseHeightMm + g <= x.HeightMm)
            .WithMessage("Base and glass together cannot be taller than the unit.");
        RuleFor(x => x.ShelfHeights).Must((x, s) => s is null || IsShelfList(s, x.HeightMm - x.BaseHeightMm))
            .WithMessage("Shelf heights go from low to high, above the base and below the top.");
        RuleFor(x => x.PillarAfterMm).InclusiveBetween(0, ShopUnit.MaxPillarMm).WithMessage("Enter the pillar in mm (0 for none).");
        RuleFor(x => x.TopShape).Must(ShopUnitRules.IsShape).WithMessage("Choose the shape.");
        RuleFor(x => x.FromFloorMm).Must(ShopUnitRules.IsFromFloor).WithMessage(ShopUnitRules.FromFloorMessage);
        RuleFor(x => x.DrawerCount).InclusiveBetween(0, ShopUnit.MaxDrawers).WithMessage(ShopUnitRules.DrawersMessage)
            .Must((x, d) => ShopUnitRules.DrawersFit(d, x.BaseHeightMm)).WithMessage(ShopUnitRules.DrawerBaseMessage);
        RuleFor(x => x.DeckStyle).Must(ShopUnitRules.IsDeckStyle).WithMessage("Choose the deck.");
        RuleFor(x => x.RailGapMm).Must(g => g == 0 || g is >= ShopUnit.MinRailGapMm and <= ShopUnit.MaxRailGapMm).WithMessage(ShopUnitRules.RailGapMessage); // task E.6
        RuleFor(x => x.NichesAcross).InclusiveBetween(1, ShopUnit.MaxNiches).WithMessage(ShopUnitRules.NichesMessage);
        RuleFor(x => x.NichesDown).InclusiveBetween(1, ShopUnit.MaxNiches).WithMessage(ShopUnitRules.NichesMessage);
        RuleFor(x => x.DeckSteps).InclusiveBetween(ShopUnit.MinDeckSteps, ShopUnit.MaxDeckSteps).WithMessage(ShopUnitRules.DeckStepsMessage);
        RuleFor(x => x.DeckRiseMm).InclusiveBetween(ShopUnit.MinDeckRiseMm, ShopUnit.MaxDeckRiseMm).WithMessage(ShopUnitRules.DeckRiseMessage)
            .Must((x, r) => ShopUnitRules.DeckFits(x.DeckStyle, r, x.HeightMm, x.BaseHeightMm)).WithMessage(ShopUnitRules.DeckTopMessage);
        RuleFor(x => x.Arm1DepthMm).InclusiveBetween(ShopUnit.MinArmMm, ShopUnit.MaxArmMm).WithMessage(ShopUnitRules.ArmMessage)
            .LessThan(x => x.DepthMm).When(x => x.TopShape == nameof(UnitTopShape.LShape)).WithMessage(ShopUnit.ArmTooDeep);
        RuleFor(x => x.Arm2DepthMm).InclusiveBetween(ShopUnit.MinArmMm, ShopUnit.MaxArmMm).WithMessage(ShopUnitRules.ArmMessage)
            .LessThan(x => x.WidthMm).When(x => x.TopShape == nameof(UnitTopShape.LShape)).WithMessage(ShopUnit.ArmTooDeep);
        RuleFor(x => x.CornerSide).Must(ShopUnitRules.IsCornerSide).WithMessage("Choose the corner side.");
        RuleFor(x => x.BoardCount).Equal(0).When(x => x.DeckStyle == nameof(DeckStyle.Stepped)).WithMessage("A stepped deck has no room for boards: set the boards to 0.");
        RuleFor(x => x.FromLeftMm).InclusiveBetween(0, 100_000).WithMessage("Enter the mm from the wall's left end.");
        RuleFor(x => x.XMm).InclusiveBetween(-100_000, 100_000).WithMessage("Enter the position in mm.");
        RuleFor(x => x.YMm).InclusiveBetween(-100_000, 100_000).WithMessage("Enter the position in mm.");
        RuleFor(x => x.BoardCount).InclusiveBetween(0, ShopUnit.MaxBoards).WithMessage($"Enter 0 to {ShopUnit.MaxBoards} boards.");
        RuleFor(x => x.BoardLengthMm).NotNull().InclusiveBetween(1, 100_000).When(x => x.BoardCount > 0).WithMessage("Enter the board length in mm.");
        RuleFor(x => x.BoardWidthMm).NotNull().InclusiveBetween(1, 100_000).When(x => x.BoardCount > 0).WithMessage("Enter the board width in mm.");
        RuleFor(x => x.Placements).Must(p => p is null || p.Count <= ShopPlacement.MaxPerUnit)
            .WithMessage($"A unit holds at most {ShopPlacement.MaxPerUnit} groups of props.");
        RuleForEach(x => x.Placements).ChildRules(p =>
        {
            p.RuleFor(x => x.PropId).GreaterThan(0).WithMessage("Choose the prop.");
            p.RuleFor(x => x.Shelf).InclusiveBetween(0, ShopUnit.MaxLevel).WithMessage("Choose the deck, a shelf or a board.");
            p.RuleFor(x => x.Board).InclusiveBetween(0, ShopUnit.MaxBoards).WithMessage("Choose the deck, a shelf or a board.");
            p.RuleFor(x => x.Shelf).Equal(0).When(x => x.Board > 0).WithMessage("Choose a shelf or a board, not both.");
            p.RuleFor(x => x.Quantity).InclusiveBetween(1, ShopPlacement.MaxQuantity).WithMessage($"Enter 1 to {ShopPlacement.MaxQuantity} props.");
            p.RuleFor(x => x.Positions).Must((x, pos) => pos is null || pos.Count == x.Quantity).WithMessage("Give one position for every prop.");
            p.RuleForEach(x => x.Positions).ChildRules(Arranged); // task K.3
            var spacing = $"Enter 0 to {ShopPlacement.MaxSpacingMm:N0} mm, or leave it blank."; // task E.7
            p.RuleFor(x => x.MarginLeftMm).InclusiveBetween(0, ShopPlacement.MaxSpacingMm).WithMessage(spacing);
            p.RuleFor(x => x.MarginRightMm).InclusiveBetween(0, ShopPlacement.MaxSpacingMm).WithMessage(spacing);
            p.RuleFor(x => x.GapMm).InclusiveBetween(0, ShopPlacement.MaxSpacingMm).WithMessage(spacing);
            p.RuleFor(x => x.OnBase).InclusiveBetween(0, ShopBase.MaxPerUnit).WithMessage("Choose a base of this unit."); // task E.8c
            p.RuleFor(x => x.OnBase).Equal(0).When(x => x.Shelf > 0 || x.Board > 0).WithMessage("Choose a shelf, a board or a base, not two.");
        });
        RuleFor(x => x.Bases).Must(b => b is null || b.Count <= ShopBase.MaxPerUnit)
            .WithMessage($"A unit holds at most {ShopBase.MaxPerUnit} bases.");
        RuleForEach(x => x.Bases).ChildRules(b => // task E.8a
        {
            var size = $"Enter {ShopBase.MinSizeMm} to {ShopBase.MaxSizeMm:N0} mm.";
            b.RuleFor(x => x.Shape).IsEnumName(typeof(BaseShape)).WithMessage("Choose the shape.");
            b.RuleFor(x => x.PrintOn).IsEnumName(typeof(BasePrint)).WithMessage("Choose where the design is printed.");
            b.RuleFor(x => x.WidthMm).InclusiveBetween(ShopBase.MinSizeMm, ShopBase.MaxSizeMm).WithMessage(size);
            b.RuleFor(x => x.DepthMm).InclusiveBetween(ShopBase.MinSizeMm, ShopBase.MaxSizeMm).WithMessage(size);
            b.RuleFor(x => x.HeightMm).InclusiveBetween(ShopBase.MinHeightMm, ShopBase.MaxHeightMm).WithMessage($"Enter {ShopBase.MinHeightMm} to {ShopBase.MaxHeightMm:N0} mm.");
            b.RuleFor(x => x.Tiers).InclusiveBetween(1, ShopBase.MaxTiers).WithMessage($"Enter 1 to {ShopBase.MaxTiers} tiers.");
            b.RuleFor(x => x.StepMm).InclusiveBetween(ShopBase.MinStepMm, ShopBase.MaxStepMm).WithMessage($"Enter {ShopBase.MinStepMm} to {ShopBase.MaxStepMm} mm.");
            b.RuleFor(x => x.PrintBackdropId).NotNull().When(x => x.PrintOn != nameof(BasePrint.None)).WithMessage("Choose the printed design.");
            b.RuleFor(x => x.FromLeftMm).InclusiveBetween(0, 100_000).WithMessage("Enter the mm from the left end, or leave it blank."); // task E.8c
            b.RuleFor(x => x.Shelf).InclusiveBetween(0, ShopUnit.MaxLevel).WithMessage("Choose the deck or a shelf."); // task F.36
            b.RuleFor(x => x.Shelf).Equal(0).When(x => x.OnBase > 0).WithMessage("A sub-base goes where its base goes: choose a shelf for the base.");
            b.RuleFor(x => x.FromFrontMm).InclusiveBetween(0, 100_000).WithMessage("Enter the mm from the front edge, or leave it blank."); // task K.3
            b.RuleFor(x => x.TurnDegrees).InclusiveBetween(0, 359).WithMessage(TurnMessage);
            b.RuleFor(x => x.RaiseMm).InclusiveBetween(0, PiecePlace.MaxRaiseMm).WithMessage(RaiseMessage);
            b.RuleFor(x => x.Rate).InclusiveBetween(0m, ExtraCharge.MaxAmount).Must(a => decimal.Round(a, 2) == a).WithMessage("Enter a price from 0 with at most two decimals."); // task E.8b
        });
        RuleFor(x => x.Trays).Must(t => t is null || t.Count <= ShopTray.MaxPerUnit)
            .WithMessage($"A unit holds at most {ShopTray.MaxPerUnit} groups of trays.");
        RuleForEach(x => x.Trays).ChildRules(t => // task E.9
        {
            t.RuleFor(x => x.Shelf).InclusiveBetween(0, ShopUnit.MaxLevel).WithMessage("Choose the deck or a shelf.");
            t.RuleFor(x => x.Count).InclusiveBetween(1, ShopTray.MaxCount).WithMessage($"Enter 1 to {ShopTray.MaxCount} trays.");
            TrayRules.Apply(t, x => x.PadType, x => x.WidthMm, x => x.DepthMm, x => x.HeightMm, x => x.Rows, x => x.Columns);
            t.RuleFor(x => x.Rate).InclusiveBetween(0m, ExtraCharge.MaxAmount).Must(a => decimal.Round(a, 2) == a).WithMessage("Enter a price from 0 with at most two decimals.");
            t.RuleFor(x => x.OnBase).InclusiveBetween(0, ShopBase.MaxPerUnit).WithMessage("Choose a base of this unit.");
            t.RuleFor(x => x.OnBase).Equal(0).When(x => x.Shelf > 0).WithMessage("Choose a shelf or a base, not both.");
            t.RuleFor(x => x.Standing).Must((x, standing) => !standing || x.OnBase == 0).WithMessage(ShopTray.FlatOnBase);
            t.RuleFor(x => x.FromLeftMm).InclusiveBetween(0, 100_000).WithMessage("Enter the mm from the left end, or leave it blank.");
            t.RuleFor(x => x.Positions).Must((x, pos) => pos is null || pos.Count == x.Count).WithMessage("Give one position for every tray."); // task K.3
            t.RuleFor(x => x.Positions).Null().When(x => x.Standing).WithMessage(ShopTray.StandingAgainstBack);
            t.RuleForEach(x => x.Positions).ChildRules(Arranged);
        });
        RuleFor(x => x.ShelfLooks).Must(l => l is null || l.DistinctBy(x => x.Shelf).Count() == l.Count).WithMessage("Each shelf has one look."); // task K.2
        RuleForEach(x => x.ShelfLooks).ChildRules(l =>
        {
            l.RuleFor(x => x.Shelf).InclusiveBetween(0, ShopUnit.MaxLevel).WithMessage("Choose the deck or a shelf.");
            l.RuleFor(x => x.BackPanel).NotNull().IsEnumName(typeof(BackPanel)).WithMessage("Choose the standing backdrop.");
            l.RuleFor(x => x.DepthMm).Null().When(x => x.Shelf == 0).WithMessage("Only a shelf has a depth of its own.");
        });
    }

    private const string TurnMessage = "Turn it 0 to 359 degrees.";

    private static readonly string RaiseMessage = $"Raise it 0 to {PiecePlace.MaxRaiseMm:N0} mm.";

    private static void Arranged(InlineValidator<PiecePositionDto> piece)
    {
        piece.RuleFor(x => x.X).InclusiveBetween(-100_000, 100_000).WithMessage("Enter the position in mm.");
        piece.RuleFor(x => x.Z).InclusiveBetween(-100_000, 100_000).WithMessage("Enter the position in mm.");
        piece.RuleFor(x => x.Turn).InclusiveBetween(0, 359).WithMessage(TurnMessage);
        piece.RuleFor(x => x.RaiseMm).InclusiveBetween(0, PiecePlace.MaxRaiseMm).WithMessage(RaiseMessage);
    }

    private static bool IsShelfList(IReadOnlyList<int> shelves, int space) =>
        shelves.Count <= UnitType.MaxShelves && shelves.Select((h, i) => h >= 1 && h < space && (i == 0 || h > shelves[i - 1])).All(ok => ok);
}
