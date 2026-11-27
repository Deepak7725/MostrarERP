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

public sealed record ShopDesignSheetFile(byte[] Content, string FileName)
{
    public const string ContentType = "application/pdf";
}

public interface IShopDesignSheets
{
    /// <summary>Anyone who may view the design may print it (the same data scope as opening it).</summary>
    Task<ShopDesignSheetFile> PdfAsync(long id, ShopDesignSheet sheet, CancellationToken cancellationToken);

    /// <summary>The customer's design sheet for their link (task D.9): no rights check; call it in the link's company scope.</summary>
    Task<ShopDesignSheetFile> CustomerSheetAsync(long id, CancellationToken cancellationToken);
}
