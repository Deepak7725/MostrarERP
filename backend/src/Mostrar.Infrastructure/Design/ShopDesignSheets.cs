using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Design;
using Mostrar.Application.Files;
using Mostrar.Domain.Common;
using Mostrar.Domain.Design;
using Mostrar.Domain.Organisation;
using Mostrar.Infrastructure.Documents;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Infrastructure.Design;

/// <summary>Loads a shop design revision for its printed sheets (task D.8) and draws them. Rules: see <see cref="IShopDesignSheets"/>.</summary>
internal sealed class ShopDesignSheets(IShopDesignService designs, AppDbContext db, IFileStore files, IClock clock, Files.DocumentCopies copies) : IShopDesignSheets
{
    /// <summary>Snapshots on the customer's sheet; more stay in the revision's Files.</summary>
    private const int MaxSnapshots = 12;

    public async Task<ShopDesignSheetFile> PdfAsync(long id, ShopDesignSheet sheet, LengthUnit unit, CancellationToken cancellationToken)
    {
        // GetAsync checks the data scope (404 for a design the person may not see).
        var design = await designs.GetAsync(id, cancellationToken).ConfigureAwait(false);
        return await RenderAsync(design, sheet, unit, cancellationToken).ConfigureAwait(false);
    }

    public async Task<ShopDesignSheetFile> CustomerSheetAsync(long id, CancellationToken cancellationToken)
    {
        var design = await designs.GetForLinkAsync(id, cancellationToken).ConfigureAwait(false);
        return await RenderAsync(design, ShopDesignSheet.DesignSheet, LengthUnit.Mm, cancellationToken).ConfigureAwait(false);
    }

    private async Task<ShopDesignSheetFile> RenderAsync(ShopDesignDto design, ShopDesignSheet sheet, LengthUnit unit, CancellationToken cancellationToken)
    {
        var id = design.Id;
        var options = await designs.OptionsAsync(cancellationToken).ConfigureAwait(false);
        var company = await db.Companies.AsNoTracking().Where(c => c.Id == db.CurrentCompanyId).Select(c => c.Name).FirstAsync(cancellationToken).ConfigureAwait(false);
        var logo = await db.CompanyImages.AsNoTracking().Where(i => i.Kind == CompanyImageKind.Logo).Select(i => i.Data)
            .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);

        List<byte[]> snapshots = [];
        if (sheet == ShopDesignSheet.DesignSheet)
        {
            var keys = await db.Attachments.AsNoTracking()
                .Where(a => a.RecordType == ShopDesign.RecordKey && a.RecordId == id && a.FileName.StartsWith("Snapshot ") && (a.ContentType == Application.Records.AttachmentTypes.Png || a.ContentType == Application.Records.AttachmentTypes.Jpeg))
                .OrderByDescending(a => a.Id).Take(MaxSnapshots).Select(a => a.StorageKey)
                .ToListAsync(cancellationToken).ConfigureAwait(false);
            foreach (var key in keys)
            {
                await using var stream = files.OpenRead(key);
                using var copy = new MemoryStream();
                await stream.CopyToAsync(copy, cancellationToken).ConfigureAwait(false);
                var bytes = copy.ToArray();
                if (IsImage(bytes))
                {
                    snapshots.Add(bytes);
                }
            }
        }

        // Only the design sheet lists the props one by one.
        var placed = sheet == ShopDesignSheet.DesignSheet
            ? design.Walls.SelectMany(w => w.Units).Concat(design.FreeUnits).SelectMany(u => u.Placements).Select(p => p.PropId).ToHashSet()
            : [];
        var photos = await ItemPhotos.ForVariantsAsync(db, files, options.Props.Where(p => placed.Contains(p.Id)).Select(p => (long?)p.VariantId), cancellationToken).ConfigureAwait(false);

        var print = new ShopDesignPrint(design, options, company, logo, snapshots, photos, Pdf.Date(IndiaTime.DateOf(clock.UtcNow)), unit);
        var name = sheet switch
        {
            ShopDesignSheet.WallElevation => "wall-elevation",
            ShopDesignSheet.PropLayout => "prop-layout",
            _ => "design-sheet",
        };
        var file = new ShopDesignSheetFile(ShopDesignPdf.Render(print, sheet), $"{design.Number.Replace('/', '-')}-{design.Revision}-{name}.pdf");
        await copies.KeepAsync(file.Content, file.FileName, Files.DocumentCopies.SiteDesigns, design.Number, "Rev-" + design.Revision).ConfigureAwait(false);
        return file;
    }

    /// <summary>A damaged file is left out rather than failing the whole sheet.</summary>
    private static bool IsImage(byte[] bytes)
    {
        Pdf.EnsureReady();
        try
        {
            QuestPDF.Infrastructure.Image.FromBinaryData(bytes).Dispose();
            return true;
        }
        catch (QuestPDF.Drawing.Exceptions.DocumentComposeException)
        {
            return false;
        }
    }
}
