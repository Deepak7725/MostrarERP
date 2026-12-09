using Mostrar.Domain.Sales;

namespace Mostrar.Application.Sales;

// Quotation PDF and sending (task 1.9, spec §5). Decided 25 Nov 2026 with the owner: Send on WhatsApp / Email open a box
// with the number or address and the Settings → Templates text (both can be changed), then WhatsApp or the person's own
// mail app; sending a Draft marks it Sent. The customer's link opens the PDF without signing in until the end of Valid
// till, and says "replaced" once the quotation is revised. A Draft's PDF carries a DRAFT mark.

public sealed record QuotationFile(byte[] Content, string FileName)
{
    public const string ContentType = "application/pdf";
}

/// <summary>What the Send box starts with. <see cref="Mobile"/> is 10 digits (or null); the texts already hold the link.</summary>
public sealed record QuotationShareDto(string Link, string? Mobile, string? Email, string WhatsAppText, string EmailSubject, string EmailBody);

/// <summary>The customer's link: the PDF while <see cref="QuotationLinkState.Open"/>, else only the state.</summary>
public sealed record PublicQuotationFile(QuotationLinkState State, string CompanyName, QuotationFile? File);

public interface IQuotationDocuments
{
    /// <summary>The PDF of a quotation the person may see.</summary>
    Task<QuotationFile> PdfAsync(long id, CancellationToken cancellationToken);

    /// <summary>
    /// Link and filled-in message texts for the Send box. <paramref name="apiAddress"/> is "https://host" of the API (PDF links),
    /// <paramref name="appAddress"/> that of the app's pages (the 3D view); the same address when both are served together.
    /// </summary>
    Task<QuotationShareDto> ShareAsync(long id, string apiAddress, string appAddress, CancellationToken cancellationToken);

    /// <summary>No sign-in: the quotation with this link key, or null when there is none (or it was never sent).</summary>
    Task<PublicQuotationFile?> PublicPdfAsync(string token, CancellationToken cancellationToken);
}

public static class QuotationLinks
{
    /// <summary>The customer's link is the app's address + this + the key.</summary>
    public const string PublicPath = "api/public/quotations/";
}
