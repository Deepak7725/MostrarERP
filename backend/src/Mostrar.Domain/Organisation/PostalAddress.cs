using Mostrar.Domain.Common;

namespace Mostrar.Domain.Organisation;

/// <summary>
/// An Indian postal address as printed on documents: two lines, city and PIN code (all optional).
/// Entities store it as four plain columns, so the audit log records each change.
/// </summary>
public sealed record PostalAddress
{
    public const int LineMaxLength = 200;
    public const int CityMaxLength = 100;

    public static PostalAddress Empty { get; } = new(null, null, null, null);

    public PostalAddress(string? line1, string? line2, string? city, string? pinCode)
    {
        Line1 = TextRules.Optional(line1, LineMaxLength);
        Line2 = TextRules.Optional(line2, LineMaxLength);
        City = TextRules.Optional(city, CityMaxLength);
        PinCode = TextRules.Optional(pinCode, 6);
    }

    public string? Line1 { get; init; }

    public string? Line2 { get; init; }

    public string? City { get; init; }

    /// <summary>Six digits, not starting with 0.</summary>
    public string? PinCode { get; init; }
}

/// <summary>Lengths shared by contact fields on companies, branches and (later) customers.</summary>
public static class ContactRules
{
    public const int PhoneMaxLength = 20;
    public const int EmailMaxLength = 200;
    public const int WebsiteMaxLength = 200;
}
