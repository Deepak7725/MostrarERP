using Mostrar.Domain.Common;

namespace Mostrar.Domain.Organisation;

/// <summary>
/// A company using the app (for example Mostrar Pack). Every business record points at one.
/// Settings → Company profile (task 0.7, spec §2.1) edits it; quotations and invoices print it.
/// </summary>
public class Company : AuditableEntity
{
    public const int NameMaxLength = 200;
    public const int MaxActiveUsersFrom = 1;
    public const int MaxActiveUsersTo = 1000;

    public string Name { get; private set; } = string.Empty;

    /// <summary>Registered name for prints, when it differs from the trading name.</summary>
    public string? LegalName { get; private set; }

    /// <summary>Two-digit GST state code, for example "33" for Tamil Nadu. Drives CGST+SGST vs IGST.</summary>
    public string StateCode { get; private set; } = string.Empty;

    /// <summary>15-character GSTIN; its first two digits must match <see cref="StateCode"/>. Optional.</summary>
    public string? Gstin { get; private set; }

    /// <summary>10-character PAN; when a GSTIN is set, it is the GSTIN's characters 3–12.</summary>
    public string? Pan { get; private set; }

    public string? AddressLine1 { get; private set; }

    public string? AddressLine2 { get; private set; }

    public string? City { get; private set; }

    /// <summary>Six digits, not starting with 0.</summary>
    public string? PinCode { get; private set; }

    public string? Phone { get; private set; }

    public string? Email { get; private set; }

    public string? Website { get; private set; }

    public bool IsActive { get; private set; } = true;

    /// <summary>Rounding of grand totals (Settings → Tax, task 0.10). Read by the GST calculator (task 1.7).</summary>
    public Tax.RoundOffRule RoundOff { get; private set; } = Tax.RoundOffRule.NearestRupee;

    /// <summary>Most users who can be active at once (task K.7): only our team changes it, in System → User limit. Null = no limit.</summary>
    public int? MaxActiveUsers { get; private set; } = 5;

    private Company()
    {
    }

    public Company(string name, string stateCode)
    {
        Rename(name);
        SetStateCode(stateCode);
    }

    public void Rename(string name) => Name = TextRules.Required(name, NameMaxLength, nameof(name));

    public void SetStateCode(string stateCode)
    {
        if (!Tax.IndianStates.IsValidCode(stateCode))
        {
            throw new ArgumentException("State code is the two-digit GST state code, for example 33.", nameof(stateCode));
        }

        StateCode = stateCode;
    }

    public void SetGstin(string? gstin) => Gstin = Tax.Gstin.Normalize(gstin, StateCode);

    /// <summary>Settings → Company profile. Format checks happen in the input validator; these are the hard rules.</summary>
    public void UpdateProfile(
        string name,
        string? legalName,
        string stateCode,
        string? gstin,
        string? pan,
        PostalAddress address,
        string? phone,
        string? email,
        string? website)
    {
        ArgumentNullException.ThrowIfNull(address);
        Rename(name);
        LegalName = TextRules.Optional(legalName, NameMaxLength);
        SetStateCode(stateCode);
        SetGstin(gstin);
        Pan = TextRules.Optional(pan, 10)?.ToUpperInvariant();
        if (Gstin is not null && Pan is not null && Gstin[2..12] != Pan)
        {
            throw new ArgumentException("The PAN must match characters 3–12 of the GSTIN.", nameof(pan));
        }

        AddressLine1 = address.Line1;
        AddressLine2 = address.Line2;
        City = address.City;
        PinCode = address.PinCode;
        Phone = TextRules.Optional(phone, ContactRules.PhoneMaxLength);
        Email = TextRules.Optional(email, ContactRules.EmailMaxLength)?.ToLowerInvariant();
        Website = TextRules.Optional(website, ContactRules.WebsiteMaxLength);
    }

    public void SetActive(bool isActive) => IsActive = isActive;

    public void SetMaxActiveUsers(int? most)
    {
        if (most is < MaxActiveUsersFrom or > MaxActiveUsersTo)
        {
            throw new ArgumentOutOfRangeException(nameof(most), "The user limit is 1 to 1000, or empty for no limit.");
        }

        MaxActiveUsers = most;
    }

    public void SetRoundOff(Tax.RoundOffRule rule)
    {
        if (!Enum.IsDefined(rule))
        {
            throw new ArgumentOutOfRangeException(nameof(rule), "Unknown rounding rule.");
        }

        RoundOff = rule;
    }
}
