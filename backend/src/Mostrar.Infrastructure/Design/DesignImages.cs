using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Errors;
using Mostrar.Application.Files;
using Mostrar.Application.Records;
using Mostrar.Domain.Workflow;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Infrastructure.Design;

/// <summary>Pictures for the Site designer (backdrops, task E.10 plan pictures): JPG, PNG or WebP up to Settings → Workflow's size.</summary>
internal static class DesignImages
{
    /// <summary>Checks the picture (type from its first bytes, size from Settings → Workflow) and stores it; returns its key and type.</summary>
    public static async Task<(string Key, string Type)> SaveAsync(AppDbContext db, IFileStore files, long length, Stream image, string folder, string name, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(image);
        var maxMb = await db.WorkflowSettings.AsNoTracking().Select(s => (int?)s.MaxAttachmentMb).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
            ?? WorkflowSettings.DefaultMaxAttachmentMb;
        if (length <= 0)
        {
            throw new InputValidationException("image", "Choose a picture.");
        }

        if (length > maxMb * 1024L * 1024L)
        {
            throw new InputValidationException("image", $"This picture is {length / 1024d / 1024d:0.#} MB. The largest allowed is {maxMb} MB.");
        }

        using var buffer = new MemoryStream();
        await image.CopyToAsync(buffer, cancellationToken).ConfigureAwait(false);
        var head = buffer.GetBuffer().AsSpan(0, (int)Math.Min(buffer.Length, AttachmentTypes.SniffLength));
        var type = AttachmentTypes.Detect(head);
        if (type is null or AttachmentTypes.Pdf)
        {
            throw new InputValidationException("image", "Only JPG, PNG and WebP pictures can be used here.");
        }

        buffer.Position = 0;
        return (await files.SaveAsync(buffer, folder, name, AttachmentTypes.ExtensionFor(type), cancellationToken).ConfigureAwait(false), type);
    }
}
