namespace Mostrar.Application.Design;

/// <summary>
/// The printed sheets of a shop design revision (task D.8, docs/06 §8). Decided 27 Nov 2026 with the owner: props are simple
/// outlines at their real size; the prop layout is a floor-plan page, then one row of units per wall and one for counters,
/// with a product key; wall elevation and prop layout on A3 landscape, the customer's design sheet on A4 portrait with every
/// snapshot of the revision (newest first). No sheet shows a price.
/// </summary>
public enum ShopDesignSheet
{
    WallElevation = 1,
    PropLayout = 2,
    DesignSheet = 3,
}

/// <summary>The unit a sheet prints its sizes in (30 Nov 2026). Sizes are stored in whole mm; this only changes the text on the page.</summary>
public enum LengthUnit
{
    Mm = 0,
    Cm = 1,
    Inch = 2,
}

public static class LengthUnits
{
    /// <summary>"mm", "cm" or "inch".</summary>
    public static string Name(LengthUnit unit) => unit switch { LengthUnit.Cm => "cm", LengthUnit.Inch => "inch", _ => "mm" };

    /// <summary>A size in whole mm as a number in the unit: cm to 0.1, inch to 0.01, no trailing zeros.</summary>
    public static decimal Convert(double mm, LengthUnit unit) => unit switch
    {
        LengthUnit.Cm => Math.Round((decimal)mm / 10m, 1),
        LengthUnit.Inch => Math.Round((decimal)mm / 25.4m, 2),
        _ => Math.Round((decimal)mm),
    };
}

public sealed record ShopDesignSheetFile(byte[] Content, string FileName)
{
    public const string ContentType = "application/pdf";
}

public interface IShopDesignSheets
{
    /// <summary>Anyone who may view the design may print it (the same data scope as opening it).</summary>
    Task<ShopDesignSheetFile> PdfAsync(long id, ShopDesignSheet sheet, LengthUnit unit, CancellationToken cancellationToken);

    /// <summary>The customer's design sheet for their link (task D.9): no rights check; call it in the link's company scope.</summary>
    Task<ShopDesignSheetFile> CustomerSheetAsync(long id, CancellationToken cancellationToken);
}
