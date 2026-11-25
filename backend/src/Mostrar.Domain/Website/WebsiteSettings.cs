using Mostrar.Domain.Common;

namespace Mostrar.Domain.Website;

/// <summary>
/// Settings → Website (spec §2.12), one row per company. Task 1.5 needs only who gets website leads and the enquiry key;
/// (The address, contact details and publishing were dropped with the Website showcase module, 25 Nov 2026.)
/// </summary>
public class WebsiteSettings : CompanyEntity
{
    public const int EnquiryKeyMaxLength = 64;

    /// <summary>The person who gets every website lead (decided 25 Nov 2026: one default person, no round-robin).
    /// Null or switched off = the first active Owner.</summary>
    public long? LeadsUserId { get; private set; }

    /// <summary>The key the website form sends; it also tells which company the enquiry is for. Null = enquiries refused.
    /// It sits in the website's public page anyway, so it is shown in Settings; kept out of the audit log all the same.</summary>
    [NotAudited]
    public string? EnquiryKey { get; private set; }

    private WebsiteSettings()
    {
    }

    public WebsiteSettings(long companyId) => CompanyId = companyId;

    public void SetLeadsUser(long? userId)
    {
        if (userId is { } id)
        {
            ArgumentOutOfRangeException.ThrowIfNegativeOrZero(id);
        }

        LeadsUserId = userId;
    }

    /// <summary>A new key; the old one stops working at once.</summary>
    public void SetEnquiryKey(string key) => EnquiryKey = TextRules.Required(key, EnquiryKeyMaxLength, nameof(key));
}
