using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Files;
using Mostrar.Domain.Catalogue;
using Mostrar.Domain.Inventory;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Infrastructure.Documents;

/// <summary>
/// The small item photos printed left of the item name on every PDF that lists items (tasks E.2, J.8): the product's main photo,
/// else its oldest, as on the product page. An item without a product or a readable photo is left out. Always today's photo.
/// </summary>
internal static class ItemPhotos
{
    /// <summary>By product variant id.</summary>
    public static async Task<Dictionary<long, byte[]>> ForVariantsAsync(AppDbContext db, IFileStore files, IEnumerable<long?> variantIds, CancellationToken cancellationToken)
    {
        var ids = variantIds.OfType<long>().Distinct().ToList();
        var keys = await (
            from v in db.ProductVariants.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter])
            join p in db.Products.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]) on v.ProductId equals p.Id
            where ids.Contains(v.Id)
            select new
            {
                v.Id,
                Key = db.Attachments.Where(a => a.RecordType == Product.RecordKey && a.RecordId == p.Id && a.ContentType.StartsWith("image/"))
                    .OrderBy(a => a.Id == p.MainPhotoId ? 0 : 1).ThenBy(a => a.Id).Select(a => a.StorageKey).FirstOrDefault(),
            }).ToListAsync(cancellationToken).ConfigureAwait(false);
        return await ReadAsync(files, keys.Select(k => (k.Id, (string?)k.Key)), cancellationToken).ConfigureAwait(false);
    }

    /// <summary>By sales order line id: invoices, credit notes, challans and job cards all come from an order line.</summary>
    public static async Task<Dictionary<long, byte[]>> ForOrderLinesAsync(AppDbContext db, IFileStore files, IEnumerable<long?> orderLineIds, CancellationToken cancellationToken)
    {
        var ids = orderLineIds.OfType<long>().Distinct().ToList();
        var lines = await db.SalesOrderLines.AsNoTracking().Where(l => ids.Contains(l.Id) && l.ProductVariantId != null)
            .Select(l => new { l.Id, l.ProductVariantId }).ToListAsync(cancellationToken).ConfigureAwait(false);
        var photos = await ForVariantsAsync(db, files, lines.Select(l => l.ProductVariantId), cancellationToken).ConfigureAwait(false);
        return lines.Where(l => photos.ContainsKey(l.ProductVariantId!.Value)).ToDictionary(l => l.Id, l => photos[l.ProductVariantId!.Value]);
    }

    /// <summary>By material id, for purchase orders. A material has no chosen main photo, so it is the oldest picture in its Files.</summary>
    public static async Task<Dictionary<long, byte[]>> ForMaterialsAsync(AppDbContext db, IFileStore files, List<long> materialIds, CancellationToken cancellationToken)
    {
        var pictures = await db.Attachments.AsNoTracking()
            .Where(a => a.RecordType == Material.RecordKey && materialIds.Contains(a.RecordId) && a.ContentType.StartsWith("image/"))
            .OrderBy(a => a.Id).Select(a => new { a.RecordId, a.StorageKey }).ToListAsync(cancellationToken).ConfigureAwait(false);
        return await ReadAsync(files, pictures.DistinctBy(p => p.RecordId).Select(p => (p.RecordId, (string?)p.StorageKey)), cancellationToken).ConfigureAwait(false);
    }

    /// <summary>Reads each file once; a missing or damaged one is left out.</summary>
    private static async Task<Dictionary<long, byte[]>> ReadAsync(IFileStore files, IEnumerable<(long Id, string? Key)> keys, CancellationToken cancellationToken)
    {
        Dictionary<string, byte[]?> read = [];
        Dictionary<long, byte[]> photos = [];
        foreach (var (id, key) in keys)
        {
            if (key is null)
            {
                continue;
            }

            if (!read.TryGetValue(key, out var bytes))
            {
                read[key] = bytes = await Pdf.ImageAsync(files, key, cancellationToken).ConfigureAwait(false);
            }

            if (bytes is not null)
            {
                photos[id] = bytes;
            }
        }

        return photos;
    }
}
