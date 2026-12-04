using Mostrar.Domain.Sales;

namespace Mostrar.Application.Design;

// Share from the shop (task D.9, docs/06 §3 step 9 and §6). Decided 27 Nov 2026 with the owner: the quotation's own Send on
// WhatsApp / Email box adds the design sheet and the 3D view links below the template text when the quotation was made from
// a design. Both links use the quotation's link key, so they open, expire and say "replaced" exactly like the quotation PDF
// link, and show the design revision on that quotation. The 3D page has 3D and Walk only, no prices and no editing;
// Reference backdrops carry a "Design reference" mark there.

/// <summary>A backdrop as the customer's 3D page needs it (no price, no source link).</summary>
public sealed record SharedBackdropDto(long Id, string Name, int? RepeatWidthMm, int? RepeatHeightMm, string Source, bool IsActive, int Version);

/// <summary>Everything the customer's 3D page draws. Only the theme, backdrops and props this design uses are listed.</summary>
/// <param name="Logo">The company logo as a data address, or null.</param>
public sealed record SharedDesignDto(
    string CompanyName, string? Logo, string PartyName, string? Showroom, string FloorName, string Number, string Revision, DateOnly ValidTill,
    long? ThemeId, long? FloorColourId, long? CeilingColourId, long? WallColourId, int WallThicknessMm,
    IReadOnlyList<ShopWallDto> Walls, IReadOnlyList<ShopUnitDto> FreeUnits,
    IReadOnlyList<UnitTypeDto> UnitTypes, IReadOnlyList<PaletteColourDto> Colours, IReadOnlyList<DesignThemeDto> Themes,
    IReadOnlyList<SharedBackdropDto> Backdrops, IReadOnlyList<DesignPropDto> Props, int EyeHeightMm,
    int CeilingDropMm = 0, int CeilingBandMm = 600, bool CoveLight = false, int PendantDropMm = 800, IReadOnlyList<ShopPointDto>? Pendants = null,
    int FloorTileMm = 0, int FloorBorderMm = 0, int FloorInlayMm = 0, long? FloorAccentColourId = null);

/// <summary>The link's state, and the value only while it is <see cref="QuotationLinkState.Open"/>.</summary>
public sealed record SharedLinkResult<T>(QuotationLinkState State, string CompanyName, T? Value)
    where T : class;

public interface ISharedDesigns
{
    /// <summary>No sign-in. Null when the key is unknown, the quotation was never sent or was not made from a design.</summary>
    Task<SharedLinkResult<SharedDesignDto>?> ViewAsync(string token, CancellationToken cancellationToken);

    /// <summary>The customer's design sheet PDF (same rules as <see cref="ViewAsync"/>).</summary>
    Task<SharedLinkResult<ShopDesignSheetFile>?> DesignSheetAsync(string token, CancellationToken cancellationToken);

    /// <summary>A backdrop picture of the linked design; null unless the link is open and the design uses it.</summary>
    Task<DesignFileContent?> BackdropImageAsync(string token, long backdropId, CancellationToken cancellationToken);

    /// <summary>A prop model of the linked design; null unless the link is open and the design uses it (and it has a model).</summary>
    Task<DesignFileContent?> ModelAsync(string token, long propId, CancellationToken cancellationToken);
}

public static class DesignLinks
{
    public const string PublicPath = "api/public/designs/";

    /// <summary>The design sheet PDF link (served by the API).</summary>
    public static string Sheet(string siteAddress, string token) => $"{Trim(siteAddress)}/{PublicPath}{token}/sheet";

    /// <summary>The 3D view page (a screen of the app that needs no sign-in).</summary>
    public static string View(string siteAddress, string token) => $"{Trim(siteAddress)}/view/{token}";

    private static string Trim(string siteAddress) => siteAddress.TrimEnd('/');
}
