using FluentValidation;
using Mostrar.Application.Catalogue;
using Mostrar.Domain.Design;

namespace Mostrar.Application.Design;

// The Design library page (task D.1, docs/06 §5 and §10). Read: Permissions.SiteDesignLibraries View. Changes: the same
// row's Create / Edit / Delete, except adding a backdrop, which is Permissions.SiteDesignBackdrops Create (salespeople).
// The libraries are short, so the page loads them whole in one call (like Settings → Lists).

/// <summary>Everything the Design library page shows, plus the choices its forms offer.</summary>
public sealed record DesignLibraryDto(
    IReadOnlyList<PaletteColourDto> Colours,
    IReadOnlyList<DesignThemeDto> Themes,
    IReadOnlyList<UnitTypeDto> UnitTypes,
    IReadOnlyList<BackdropDto> Backdrops,
    IReadOnlyList<DesignPropDto> Props,
    IReadOnlyList<ExtraChargeDto> Charges,
    DesignLibraryOptionsDto Options,
    WalkSettingsDto Walk,
    IReadOnlyList<BaseTypeDto> BaseTypes,
    IReadOnlyList<TrayTypeDto> TrayTypes);

/// <summary>Walk mode (task D.6): the eye height in mm, 1,000 to 2,000 (default 1,600).</summary>
public sealed record WalkSettingsDto(int EyeHeightMm);

/// <param name="CatalogueOptions">Items of the Finishes and Colours lists, named "Finish: Velvet" / "Colour: Gold".</param>
public sealed record DesignLibraryOptionsDto(
    IReadOnlyList<ListOptionDto> PropTypes,
    IReadOnlyList<ListOptionDto> CatalogueOptions,
    IReadOnlyList<TaxOptionDto> TaxRates,
    IReadOnlyList<HsnOptionDto> HsnCodes);

/// <param name="Material">A <see cref="MaterialType"/> name.</param>
/// <param name="UsedFor"><see cref="DesignSurface"/> names (Prop, Backdrop, Board, Cabinet, Wall, Floor, Ceiling).</param>
/// <param name="InUse">Picked in a theme, so it can only be switched off.</param>
public sealed record PaletteColourDto(
    long Id, string Name, string? Code, string Material, string Hex, IReadOnlyList<string> UsedFor,
    long? CatalogueOptionId, bool IsActive, bool InUse, int Version);

public sealed record SavePaletteColourRequest(
    string? Name, string? Code, string? Material, string? Hex, IReadOnlyList<string>? UsedFor, long? CatalogueOptionId, bool IsActive, int? Version);

/// <param name="Picks">Palette colour per <see cref="ThemeSlot"/> name; slots left out are blank.</param>
public sealed record DesignThemeDto(long Id, string Name, IReadOnlyDictionary<string, long> Picks, long? BackdropId, bool IsActive, int Version);

public sealed record SaveDesignThemeRequest(string? Name, IReadOnlyDictionary<string, long?>? Picks, long? BackdropId, bool IsActive, int? Version);

public sealed record UnitTypeDto(
    long Id, string Name, int WidthMm, int HeightMm, int DepthMm, int BaseHeightMm, int GlassHeightMm,
    IReadOnlyList<int> ShelfHeights, string PlanColour, bool IsActive, int Version, string Glass, string Shape = "Flat", int? FromFloorMm = null, bool MirrorBack = false, bool LitShelves = false, int DrawerCount = 0,
    string DeckStyle = "Flat", int DeckSteps = ShopUnit.DefaultDeckSteps, int DeckRiseMm = ShopUnit.DefaultDeckRiseMm,
    int Arm1DepthMm = ShopUnit.DefaultArmMm, int Arm2DepthMm = ShopUnit.DefaultArmMm, string CornerSide = "Left", bool TopSpotlight = false,
    int RailGapMm = 0, int NichesAcross = 1, int NichesDown = 1);

/// <param name="Glass">A <see cref="GlassStyle"/> name; null = Front for a new type, unchanged otherwise.</param>
/// <param name="Shape">Task D.11: a <see cref="UnitTopShape"/> name a new unit starts with; null = Flat for a new type, unchanged otherwise.</param>
/// <param name="FromFloorMm">Task D.11: new units hang on the wall this high; null = they stand on the floor.</param>
/// <param name="MirrorBack">Task D.14: new units start with a mirror back, lit shelves and this many drawers.</param>
public sealed record SaveUnitTypeRequest(
    string? Name, int WidthMm, int HeightMm, int DepthMm, int BaseHeightMm, int GlassHeightMm,
    IReadOnlyList<int>? ShelfHeights, string? PlanColour, bool IsActive, int? Version, string? Glass = null, string? Shape = null, int? FromFloorMm = null, bool MirrorBack = false, bool LitShelves = false, int DrawerCount = 0,
    string DeckStyle = "Flat", int DeckSteps = ShopUnit.DefaultDeckSteps, int DeckRiseMm = ShopUnit.DefaultDeckRiseMm,
    int Arm1DepthMm = ShopUnit.DefaultArmMm, int Arm2DepthMm = ShopUnit.DefaultArmMm, string CornerSide = "Left", bool TopSpotlight = false,
    int RailGapMm = 0, int NichesAcross = 1, int NichesDown = 1);

/// <param name="Source">"Own" or "Reference".</param>
/// <param name="Pricing">"PerPiece", "PerSqFt" or "LumpSum".</param>
/// <param name="InUse">The default backdrop of a theme, so it can only be switched off.</param>
public sealed record BackdropDto(
    long Id, string Name, string? Tags, int? RepeatWidthMm, int? RepeatHeightMm, string Source, string? SourceLink,
    string Pricing, decimal Rate, bool IsActive, bool InUse, string AddedBy, DateTime AddedAtUtc, int Version, long? HsnCodeId);

/// <summary>Sent as form fields (with the picture as "image" when adding).</summary>
public sealed record SaveBackdropRequest(
    string? Name, string? Tags, int? RepeatWidthMm, int? RepeatHeightMm, string? Source, string? SourceLink,
    string? Pricing, decimal Rate, bool IsActive, int? Version, long? HsnCodeId = null);

/// <param name="PhotoId">The product's main photo (an attachment), shown on the card and beside the 3D view.</param>
/// <param name="Source">"PhotoCard" (no model yet: a grey block in the design) or "Uploaded".</param>
/// <param name="ModelLengthMm">The uploaded model's own size, read from the file (also width and height).</param>
/// <param name="SizeWarning">Set when the model, scaled to the catalogue height, is more than 10% off in length or depth.</param>
/// <param name="SizeActive">False when the product or the size is switched off in the catalogue.</param>
public sealed record DesignPropDto(
    long Id, long VariantId, long ProductId, string ProductCode, string ProductName, string VariantLabel,
    int? LengthMm, int? WidthMm, int? HeightMm, long? PhotoId, long PropTypeId, int? DefaultPerUnit,
    string Source, long? ModelBytes, int? Triangles, int? ModelLengthMm, int? ModelWidthMm, int? ModelHeightMm, string? SizeWarning,
    bool IsActive, bool SizeActive, int Version);

public sealed record SaveDesignPropRequest(long VariantId, long PropTypeId, int? DefaultPerUnit, bool IsActive, int? Version);

public sealed record ExtraChargeDto(
    long Id, string Name, decimal? DefaultAmount, decimal? DefaultPercent, long TaxRateId, long? HsnCodeId, bool IsActive, int Version);

public sealed record SaveExtraChargeRequest(
    string? Name, decimal? DefaultAmount, decimal? DefaultPercent, long TaxRateId, long? HsnCodeId, bool IsActive, int? Version);

/// <summary>Task E.8b: a one-tap base and its price. <see cref="Shape"/>: Rectangle, Rounded, Round, Oval, Hexagon.</summary>
public sealed record BaseTypeDto(
    long Id, string Name, bool IsSubBase, string Shape, int WidthMm, int DepthMm, int HeightMm, int Tiers, int StepMm, decimal Rate, bool IsActive, int Version, long? HsnCodeId);

public sealed record SaveBaseTypeRequest(
    string? Name, bool IsSubBase, string Shape, int WidthMm, int DepthMm, int HeightMm, int Tiers, int StepMm, decimal Rate, bool IsActive, int? Version, long? HsnCodeId = null);

/// <summary>Task E.9: a one-tap tray and its price. <see cref="PadType"/>: RingSlot, EarringPad, PendantPad.</summary>
public sealed record TrayTypeDto(
    long Id, string Name, string PadType, int WidthMm, int DepthMm, int HeightMm, int Rows, int Columns, bool HasLid, decimal Rate, bool IsActive, int Version, long? HsnCodeId);

public sealed record SaveTrayTypeRequest(
    string? Name, string PadType, int WidthMm, int DepthMm, int HeightMm, int Rows, int Columns, bool HasLid, decimal Rate, bool IsActive, int? Version, long? HsnCodeId = null);

/// <summary>A stored picture or model file.</summary>
public sealed record DesignFileContent(string ContentType, string FileName, Stream Content);

public interface IDesignLibraryService
{
    /// <summary>The whole library; on a database made before task D.1 the starting rows are added first.</summary>
    Task<DesignLibraryDto> GetAsync(CancellationToken cancellationToken);

    Task<PaletteColourDto> SaveColourAsync(long? id, SavePaletteColourRequest request, CancellationToken cancellationToken);

    /// <summary>Only a colour no theme uses can be deleted (422 otherwise: switch it off).</summary>
    Task DeleteColourAsync(long id, CancellationToken cancellationToken);

    Task<DesignThemeDto> SaveThemeAsync(long? id, SaveDesignThemeRequest request, CancellationToken cancellationToken);

    Task DeleteThemeAsync(long id, CancellationToken cancellationToken);

    Task<UnitTypeDto> SaveUnitTypeAsync(long? id, SaveUnitTypeRequest request, CancellationToken cancellationToken);

    Task DeleteUnitTypeAsync(long id, CancellationToken cancellationToken);

    /// <summary>Adds a backdrop with its picture (JPG, PNG or WebP within the attachment size limit).</summary>
    Task<BackdropDto> AddBackdropAsync(SaveBackdropRequest request, string fileName, long length, Stream image, CancellationToken cancellationToken);

    Task<BackdropDto> UpdateBackdropAsync(long id, SaveBackdropRequest request, CancellationToken cancellationToken);

    Task<BackdropDto> ReplaceBackdropImageAsync(long id, long length, Stream image, CancellationToken cancellationToken);

    /// <summary>Only a backdrop no theme uses can be deleted. The picture stays on disk (like removed attachments).</summary>
    Task DeleteBackdropAsync(long id, CancellationToken cancellationToken);

    Task<DesignFileContent> OpenBackdropImageAsync(long id, CancellationToken cancellationToken);

    Task<DesignPropDto> SavePropAsync(long? id, SaveDesignPropRequest request, CancellationToken cancellationToken);

    Task DeletePropAsync(long id, CancellationToken cancellationToken);

    /// <summary>Checks and stores a .glb (see <see cref="GlbFile"/>); a refused file is a 400 on "file" with the reason.</summary>
    Task<DesignPropDto> UploadModelAsync(long id, long length, Stream model, CancellationToken cancellationToken);

    /// <summary>Back to the photo card.</summary>
    Task<DesignPropDto> RemoveModelAsync(long id, CancellationToken cancellationToken);

    Task<DesignFileContent> OpenModelAsync(long id, CancellationToken cancellationToken);

    Task<ExtraChargeDto> SaveChargeAsync(long? id, SaveExtraChargeRequest request, CancellationToken cancellationToken);

    Task DeleteChargeAsync(long id, CancellationToken cancellationToken);

    Task<BaseTypeDto> SaveBaseTypeAsync(long? id, SaveBaseTypeRequest request, CancellationToken cancellationToken);

    Task DeleteBaseTypeAsync(long id, CancellationToken cancellationToken);

    Task<TrayTypeDto> SaveTrayTypeAsync(long? id, SaveTrayTypeRequest request, CancellationToken cancellationToken);

    Task DeleteTrayTypeAsync(long id, CancellationToken cancellationToken);

    /// <summary>Walk mode eye height (task D.6); the libraries Edit right.</summary>
    Task<WalkSettingsDto> SaveWalkAsync(WalkSettingsDto request, CancellationToken cancellationToken);
}

public sealed class WalkSettingsDtoValidator : AbstractValidator<WalkSettingsDto>
{
    public WalkSettingsDtoValidator() =>
        RuleFor(x => x.EyeHeightMm).InclusiveBetween(Domain.Workflow.WorkflowSettings.MinWalkEyeHeightMm, Domain.Workflow.WorkflowSettings.MaxWalkEyeHeightMm)
            .WithMessage($"Enter {Domain.Workflow.WorkflowSettings.MinWalkEyeHeightMm:N0} to {Domain.Workflow.WorkflowSettings.MaxWalkEyeHeightMm:N0} mm.");
}

public sealed class SavePaletteColourRequestValidator : AbstractValidator<SavePaletteColourRequest>
{
    public SavePaletteColourRequestValidator()
    {
        RuleFor(x => x.Name).NotEmpty().WithMessage("Enter a name.").MaximumLength(PaletteColour.NameMaxLength);
        RuleFor(x => x.Code).MaximumLength(PaletteColour.CodeMaxLength);
        RuleFor(x => x.Material).Must(m => Enum.TryParse<MaterialType>(m, out var v) && Enum.IsDefined(v) && !int.TryParse(m, out _))
            .WithMessage("Choose the material.");
        RuleFor(x => x.Hex).Matches("^#[0-9A-Fa-f]{6}$").WithMessage("Enter a colour such as #1F2A44.");
        RuleFor(x => x.UsedFor).Must(u => u is { Count: > 0 } && u.All(DesignNames.IsSurface)).WithMessage("Tick at least one surface.");
    }
}

public sealed class SaveDesignThemeRequestValidator : AbstractValidator<SaveDesignThemeRequest>
{
    public SaveDesignThemeRequestValidator()
    {
        RuleFor(x => x.Name).NotEmpty().WithMessage("Enter a name.").MaximumLength(DesignTheme.NameMaxLength);
        RuleFor(x => x.Picks).Must(p => p is null || p.Keys.All(k => Enum.TryParse<ThemeSlot>(k, out var s) && Enum.IsDefined(s) && !int.TryParse(k, out _)))
            .WithMessage("Unknown theme part.");
    }
}

public sealed class SaveUnitTypeRequestValidator : AbstractValidator<SaveUnitTypeRequest>
{
    public SaveUnitTypeRequestValidator()
    {
        RuleFor(x => x.Name).NotEmpty().WithMessage("Enter a name.").MaximumLength(UnitType.NameMaxLength);
        RuleFor(x => x.WidthMm).InclusiveBetween(1, 100_000).WithMessage("Enter 1 to 1,00,000 mm.");
        RuleFor(x => x.HeightMm).InclusiveBetween(1, 100_000).WithMessage("Enter 1 to 1,00,000 mm.");
        RuleFor(x => x.DepthMm).InclusiveBetween(1, 100_000).WithMessage("Enter 1 to 1,00,000 mm.");
        RuleFor(x => x.BaseHeightMm).GreaterThanOrEqualTo(0).LessThan(x => x.HeightMm).WithMessage("The base must be lower than the unit.");
        RuleFor(x => x.GlassHeightMm).GreaterThanOrEqualTo(0).Must((x, g) => x.BaseHeightMm + g <= x.HeightMm)
            .WithMessage("Base and glass together cannot be taller than the unit.");
        RuleFor(x => x.ShelfHeights).Must((x, s) => s is null || IsShelfList(s, x.HeightMm - x.BaseHeightMm))
            .WithMessage("Shelf heights go from low to high, above the base and below the top.");
        RuleFor(x => x.PlanColour).Matches("^#[0-9A-Fa-f]{6}$").WithMessage("Choose a colour.");
        RuleFor(x => x.Glass).Must(g => g is null || (Enum.TryParse<GlassStyle>(g, ignoreCase: false, out var v) && Enum.IsDefined(v)))
            .WithMessage("Choose where the glass goes.");
        RuleFor(x => x.Shape).Must(ShopUnitRules.IsShape).WithMessage("Choose the shape.");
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
            .LessThan(x => x.DepthMm).When(x => x.Shape == nameof(UnitTopShape.LShape)).WithMessage(ShopUnit.ArmTooDeep);
        RuleFor(x => x.Arm2DepthMm).InclusiveBetween(ShopUnit.MinArmMm, ShopUnit.MaxArmMm).WithMessage(ShopUnitRules.ArmMessage)
            .LessThan(x => x.WidthMm).When(x => x.Shape == nameof(UnitTopShape.LShape)).WithMessage(ShopUnit.ArmTooDeep);
        RuleFor(x => x.CornerSide).Must(ShopUnitRules.IsCornerSide).WithMessage("Choose the corner side.");
    }

    private static bool IsShelfList(IReadOnlyList<int> shelves, int space) =>
        shelves.Count <= UnitType.MaxShelves && shelves.Select((h, i) => h >= 1 && h < space && (i == 0 || h > shelves[i - 1])).All(ok => ok);
}

public sealed class SaveBackdropRequestValidator : AbstractValidator<SaveBackdropRequest>
{
    public SaveBackdropRequestValidator()
    {
        RuleFor(x => x.Name).NotEmpty().WithMessage("Enter a name.").MaximumLength(Backdrop.NameMaxLength);
        RuleFor(x => x.Tags).MaximumLength(Backdrop.TagsMaxLength);
        RuleFor(x => x.RepeatWidthMm).NotNull().When(x => x.RepeatHeightMm is not null).WithMessage("Enter both repeat sizes, or neither.")
            .InclusiveBetween(1, 100_000).WithMessage("Enter 1 to 1,00,000 mm.");
        RuleFor(x => x.RepeatHeightMm).NotNull().When(x => x.RepeatWidthMm is not null).WithMessage("Enter both repeat sizes, or neither.")
            .InclusiveBetween(1, 100_000).WithMessage("Enter 1 to 1,00,000 mm.");
        RuleFor(x => x.Source).Must(s => s is "Own" or "Reference").WithMessage("Choose Own design or Reference.");
        RuleFor(x => x.SourceLink).MaximumLength(Backdrop.LinkMaxLength)
            .Must(l => string.IsNullOrWhiteSpace(l) || (Uri.TryCreate(l.Trim(), UriKind.Absolute, out var u) && (u.Scheme == Uri.UriSchemeHttps || u.Scheme == Uri.UriSchemeHttp)))
            .WithMessage("Paste a web address starting with https://.");
        RuleFor(x => x.Pricing).Must(p => p is "PerPiece" or "PerSqFt" or "LumpSum").WithMessage("Choose how it is priced.");
        RuleFor(x => x.Rate).InclusiveBetween(0m, Backdrop.MaxRate).Must(r => decimal.Round(r, 2) == r).WithMessage("Enter a rate from 0 with at most two decimals.");
    }
}

public sealed class SaveDesignPropRequestValidator : AbstractValidator<SaveDesignPropRequest>
{
    public SaveDesignPropRequestValidator()
    {
        RuleFor(x => x.VariantId).GreaterThan(0).WithMessage("Choose the product and size.");
        RuleFor(x => x.PropTypeId).GreaterThan(0).WithMessage("Choose the prop type.");
        RuleFor(x => x.DefaultPerUnit).InclusiveBetween(1, DesignProp.MaxDefaultPerUnit).WithMessage("Enter 1 to 999, or leave it blank.");
    }
}

public sealed class SaveExtraChargeRequestValidator : AbstractValidator<SaveExtraChargeRequest>
{
    public SaveExtraChargeRequestValidator()
    {
        RuleFor(x => x.Name).NotEmpty().WithMessage("Enter a name.").MaximumLength(ExtraCharge.NameMaxLength);
        RuleFor(x => x.DefaultAmount).NotNull().When(x => x.DefaultPercent is null).WithMessage("Enter an amount or a %.")
            .Null().When(x => x.DefaultPercent is not null).WithMessage("Enter an amount or a %, not both.")
            .InclusiveBetween(0m, ExtraCharge.MaxAmount).Must(a => a is null || decimal.Round(a.Value, 2) == a).WithMessage("Enter an amount from 0 with at most two decimals.");
        RuleFor(x => x.DefaultPercent).InclusiveBetween(0m, 100m).Must(p => p is null || decimal.Round(p.Value, 2) == p)
            .WithMessage("Enter a % from 0 to 100 with at most two decimals.");
        RuleFor(x => x.TaxRateId).GreaterThan(0).WithMessage("Choose the GST rate.");
    }
}

public sealed class SaveBaseTypeRequestValidator : AbstractValidator<SaveBaseTypeRequest>
{
    public SaveBaseTypeRequestValidator()
    {
        var size = $"Enter {ShopBase.MinSizeMm} to {ShopBase.MaxSizeMm:N0} mm.";
        RuleFor(x => x.Name).NotEmpty().WithMessage("Enter a name.").MaximumLength(BaseType.NameMaxLength);
        RuleFor(x => x.Shape).IsEnumName(typeof(BaseShape)).WithMessage("Choose the shape.");
        RuleFor(x => x.WidthMm).InclusiveBetween(ShopBase.MinSizeMm, ShopBase.MaxSizeMm).WithMessage(size);
        RuleFor(x => x.DepthMm).InclusiveBetween(ShopBase.MinSizeMm, ShopBase.MaxSizeMm).WithMessage(size);
        RuleFor(x => x.HeightMm).InclusiveBetween(ShopBase.MinHeightMm, ShopBase.MaxHeightMm).WithMessage($"Enter {ShopBase.MinHeightMm} to {ShopBase.MaxHeightMm:N0} mm.");
        RuleFor(x => x.Tiers).InclusiveBetween(1, ShopBase.MaxTiers).WithMessage($"Enter 1 to {ShopBase.MaxTiers} tiers.");
        RuleFor(x => x.StepMm).InclusiveBetween(ShopBase.MinStepMm, ShopBase.MaxStepMm).WithMessage($"Enter {ShopBase.MinStepMm} to {ShopBase.MaxStepMm} mm.");
        RuleFor(x => x.Rate).InclusiveBetween(0m, ExtraCharge.MaxAmount).Must(a => decimal.Round(a, 2) == a).WithMessage("Enter a price from 0 with at most two decimals.");
    }
}

public sealed class SaveTrayTypeRequestValidator : AbstractValidator<SaveTrayTypeRequest>
{
    public SaveTrayTypeRequestValidator()
    {
        RuleFor(x => x.Name).NotEmpty().WithMessage("Enter a name.").MaximumLength(TrayType.NameMaxLength);
        TrayRules.Apply(this, x => x.PadType, x => x.WidthMm, x => x.DepthMm, x => x.HeightMm, x => x.Rows, x => x.Columns);
        RuleFor(x => x.Rate).InclusiveBetween(0m, ExtraCharge.MaxAmount).Must(a => decimal.Round(a, 2) == a).WithMessage("Enter a price from 0 with at most two decimals.");
    }
}

/// <summary>Task E.9: the size and pad rules a tray type and a design's tray share.</summary>
public static class TrayRules
{
    public static void Apply<T>(AbstractValidator<T> v, System.Linq.Expressions.Expression<Func<T, string>> pad, System.Linq.Expressions.Expression<Func<T, int>> width,
        System.Linq.Expressions.Expression<Func<T, int>> depth, System.Linq.Expressions.Expression<Func<T, int>> height, System.Linq.Expressions.Expression<Func<T, int>> rows,
        System.Linq.Expressions.Expression<Func<T, int>> columns)
    {
        ArgumentNullException.ThrowIfNull(v);
        var size = $"Enter {ShopTray.MinSizeMm} to {ShopTray.MaxSizeMm:N0} mm.";
        v.RuleFor(pad).IsEnumName(typeof(PadType)).WithMessage("Choose the pad type.");
        v.RuleFor(width).InclusiveBetween(ShopTray.MinSizeMm, ShopTray.MaxSizeMm).WithMessage(size);
        v.RuleFor(depth).InclusiveBetween(ShopTray.MinSizeMm, ShopTray.MaxSizeMm).WithMessage(size);
        v.RuleFor(height).InclusiveBetween(ShopTray.MinHeightMm, ShopTray.MaxHeightMm).WithMessage($"Enter {ShopTray.MinHeightMm} to {ShopTray.MaxHeightMm} mm.");
        v.RuleFor(rows).InclusiveBetween(1, ShopTray.MaxPads).WithMessage($"Enter 1 to {ShopTray.MaxPads} rows.");
        v.RuleFor(columns).InclusiveBetween(1, ShopTray.MaxPads).WithMessage($"Enter 1 to {ShopTray.MaxPads} columns.");
    }
}

/// <summary>Name lookups shared by the validators and the service.</summary>
public static class DesignNames
{
    public static bool IsSurface(string? name) =>
        !string.IsNullOrEmpty(name) && !int.TryParse(name, out _) && Enum.TryParse<DesignSurface>(name, out var s) && s != DesignSurface.None
        && (s & ~PaletteColour.AllSurfaces) == 0 && Enum.IsDefined(s);

    public static IReadOnlyList<string> Surfaces(DesignSurface surfaces) =>
        [.. Enum.GetValues<DesignSurface>().Where(s => s != DesignSurface.None && surfaces.HasFlag(s)).Select(s => s.ToString())];
}
