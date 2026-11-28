using Mostrar.Domain.Common;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Tax;

namespace Mostrar.Domain.Purchase;

/// <summary>
/// Someone Mostrar buys from (spec §8, task 3.2). Decided 28 Nov 2026: switched off, never deleted; "materials supplied" is a
/// plain note (not a link to the materials); the state decides CGST + SGST or IGST on a purchase order.
/// </summary>
public class Supplier : CompanyEntity
{
    public const string RecordKey = "supplier";
    public const int NameMaxLength = 150;
    public const int TextMaxLength = 200;
    public const int NotesMaxLength = 500;
    public const int MaxPaymentDays = 365;

    public string Name { get; private set; } = string.Empty;

    public string? Gstin { get; private set; }

    public string? ContactPerson { get; private set; }

    /// <summary>10 digits.</summary>
    public string? Mobile { get; private set; }

    public string? Email { get; private set; }

    public string? AddressLine1 { get; private set; }

    public string? AddressLine2 { get; private set; }

    public string? City { get; private set; }

    public string? PinCode { get; private set; }

    /// <summary>GST state code.</summary>
    public string StateCode { get; private set; } = string.Empty;

    public int? PaymentTermsDays { get; private set; }

    public string? MaterialsSupplied { get; private set; }

    public bool IsActive { get; private set; } = true;

    private Supplier()
    {
    }

    public Supplier(string name, string stateCode) => Update(name, null, null, null, null, null, null, null, null, stateCode, null, null, isActive: true);

    public void Update(string name, string? gstin, string? contactPerson, string? mobile, string? email, string? addressLine1, string? addressLine2,
        string? city, string? pinCode, string stateCode, int? paymentTermsDays, string? materialsSupplied, bool isActive)
    {
        if (!IndianStates.IsValidCode(stateCode))
        {
            throw new ArgumentException("Choose the state.", nameof(stateCode));
        }

        if (paymentTermsDays is < 0 or > MaxPaymentDays)
        {
            throw new ArgumentException($"Payment terms are 0 to {MaxPaymentDays} days.", nameof(paymentTermsDays));
        }

        Name = TextRules.Required(name, NameMaxLength, nameof(name));
        Gstin = Tax.Gstin.Normalize(gstin, stateCode);
        ContactPerson = TextRules.Optional(contactPerson, TextMaxLength);
        Mobile = string.IsNullOrWhiteSpace(mobile)
            ? null
            : User.TryNormalizeMobile(mobile) ?? throw new ArgumentException("Enter a 10-digit mobile number.", nameof(mobile));
        Email = TextRules.Optional(email, TextMaxLength)?.ToLowerInvariant();
        AddressLine1 = TextRules.Optional(addressLine1, TextMaxLength);
        AddressLine2 = TextRules.Optional(addressLine2, TextMaxLength);
        City = TextRules.Optional(city, 100);
        PinCode = TextRules.Optional(pinCode, 6);
        StateCode = stateCode;
        PaymentTermsDays = paymentTermsDays;
        MaterialsSupplied = TextRules.Optional(materialsSupplied, NotesMaxLength);
        IsActive = isActive;
    }
}
