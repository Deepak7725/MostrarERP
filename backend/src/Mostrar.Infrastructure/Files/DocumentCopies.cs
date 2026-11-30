using Microsoft.Extensions.Logging;
using Mostrar.Application.Files;

namespace Mostrar.Infrastructure.Files;

/// <summary>
/// Keeps a copy of every PDF the ERP makes (task 5.6), each time it is made, under documents/&lt;type&gt;/…, replacing the
/// previous copy of the same document (quotation versions and design revisions have their own names). A copy that cannot be
/// written is logged; the user still gets the PDF.
/// </summary>
internal sealed partial class DocumentCopies(IFileStore files, ILogger<DocumentCopies> logger)
{
    public const string Quotations = "documents/quotations";
    public const string Invoices = "documents/invoices";
    public const string CreditNotes = "documents/credit-notes";
    public const string Receipts = "documents/receipts";
    public const string PurchaseOrders = "documents/purchase-orders";
    public const string Challans = "documents/challans";
    public const string JobCards = "documents/job-cards";
    public const string SiteDesigns = "documents/site-designs";

    /// <summary>Writes <paramref name="pdf"/> as folder/&lt;file name&gt;.pdf. <paramref name="subFolders"/> are cleaned ("QT/0002" → "QT-0002").</summary>
    // shortcut: no company folder; if a second company is ever set up, add one so equal numbers cannot overwrite each other.
    public async Task KeepAsync(byte[] pdf, string fileName, string folder, params string?[] subFolders)
    {
        var key = $"{folder}/{(subFolders.Length > 0 ? FileKeys.Folder(subFolders) + "/" : string.Empty)}{FileKeys.Segment(fileName.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase) ? fileName[..^4] : fileName)}.pdf";
        try
        {
            using var content = new MemoryStream(pdf, writable: false);
            await files.WriteAsync(key, content, CancellationToken.None).ConfigureAwait(false); // not cut short by a closed tab
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            NotKept(logger, ex, key);
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Could not keep the document copy {Key}")]
    private static partial void NotKept(ILogger logger, Exception exception, string key);
}
