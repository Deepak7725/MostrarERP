using Mostrar.Domain.Common;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Organisation;

namespace Mostrar.Domain.Crm;

/// <summary>
/// A jeweller or brand we sell to (spec §3, task 1.4). Decided 25 Nov 2026: payment terms (days) and notes are kept;
/// credit limit and tags are left out until billing needs them. Customers are switched off, never deleted.
/// </summary>
public class Customer : BranchEntity, IAssignable
{
    public const string RecordKey = "customer";
    public const int CodeMaxLength = 30;
    public const int BusinessNameMaxLength = 150;
    public const int NotesMaxLength = 2000;
    public const int MaxPaymentTermDays = 365;

    /// <summary>From Settings → Numbering (for example CU/0001). Set once, inside the save transaction.</summary>
    public string Code { get; private set; } = string.Empty;

    public string BusinessName { get; private set; } = string.Empty;

    /// <summary>Optional, 15 characters with a valid check digit. The state is read from its first two digits.</summary>
    public string? Gstin { get; private set; }

    /// <summary>Optional; when a GSTIN is given and the PAN is left blank, it is read from the GSTIN.</summary>
    public string? Pan { get; private set; }

    public string AddressLine1 { get; private set; } = string.Empty;

    public string? AddressLine2 { get; private set; }

    public string City { get; private set; } = string.Empty;

    public string? PinCode { get; private set; }

    /// <summary>GST state code; decides CGST+SGST or IGST on quotations and invoices.</summary>
    public string StateCode { get; private set; } = string.Empty;

    /// <summary>The salesperson responsible. Required; the Own data scope uses it.</summary>
    public long? AssignedToId { get; private set; }

    /// <summary>Days after the invoice date that payment is due; 0 = on delivery.</summary>
    public int PaymentTermDays { get; private set; }

    public string? Notes { get; private set; }

    public bool IsActive { get; private set; } = true;

    private Customer()
    {
    }

    public Customer(string businessName, string? gstin, string? pan, PostalAddress billing, string stateCode,
        long assignedToId, int paymentTermDays, string? notes)
    {
        Update(businessName, gstin, pan, billing, stateCode, assignedToId, paymentTermDays, notes, isActive: true);
    }

    public void SetNumber(string code)
    {
        if (Code.Length > 0)
        {
            throw new InvalidOperationException("The customer already has a code.");
        }

        Code = TextRules.Required(code, CodeMaxLength, nameof(code));
    }

    public void Update(string businessName, string? gstin, string? pan, PostalAddress billing, string stateCode,
        long assignedToId, int paymentTermDays, string? notes, bool isActive)
    {
        ArgumentNullException.ThrowIfNull(billing);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(assignedToId);
        if (paymentTermDays is < 0 or > MaxPaymentTermDays)
        {
            throw new ArgumentException($"Payment terms are 0 to {MaxPaymentTermDays} days.", nameof(paymentTermDays));
        }

        var normalised = TextRules.Optional(gstin, 15)?.ToUpperInvariant();
        if (normalised is not null)
        {
            if (!Tax.Gstin.IsValid(normalised))
            {
                throw new ArgumentException("GSTIN is not valid.", nameof(gstin));
            }

            stateCode = normalised[..2]; // the state is read from the GSTIN
        }

        if (!Tax.IndianStates.IsValidCode(stateCode))
        {
            throw new ArgumentException("Choose the state.", nameof(stateCode));
        }

        var panNumber = TextRules.Optional(pan, 10)?.ToUpperInvariant();
        if (normalised is not null)
        {
            panNumber ??= normalised[2..12];
            if (normalised[2..12] != panNumber)
            {
                throw new ArgumentException("The PAN must match characters 3–12 of the GSTIN.", nameof(pan));
            }
        }

        BusinessName = TextRules.Required(businessName, BusinessNameMaxLength, nameof(businessName));
        Gstin = normalised;
        Pan = panNumber;
        AddressLine1 = TextRules.Required(billing.Line1, PostalAddress.LineMaxLength, nameof(billing));
        AddressLine2 = billing.Line2;
        City = TextRules.Required(billing.City, PostalAddress.CityMaxLength, nameof(billing));
        PinCode = billing.PinCode;
        StateCode = stateCode;
        AssignedToId = assignedToId;
        PaymentTermDays = paymentTermDays;
        Notes = TextRules.Optional(notes, NotesMaxLength);
        IsActive = isActive;
    }
}

/// <summary>A person at the customer (spec §3). One contact is the primary one.</summary>
public class CustomerContact : CompanyEntity
{
    public const int NameMaxLength = 100;
    public const int RoleMaxLength = 100;

    public long CustomerId { get; private set; }

    public string Name { get; private set; } = string.Empty;

    /// <summary>Designation, for example "Owner" or "Store manager".</summary>
    public string? Role { get; private set; }

    /// <summary>10 digits. WhatsApp uses the same number (decided 25 Nov 2026: no separate WhatsApp box).</summary>
    public string Mobile { get; private set; } = string.Empty;

    public string? Email { get; private set; }

    public bool IsPrimary { get; private set; }

    private CustomerContact()
    {
    }

    public CustomerContact(long customerId, string name, string? role, string mobile, string? email, bool isPrimary)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(customerId);
        CustomerId = customerId;
        Update(name, role, mobile, email);
        IsPrimary = isPrimary;
    }

    public void Update(string name, string? role, string mobile, string? email)
    {
        Name = TextRules.Required(name, NameMaxLength, nameof(name));
        Role = TextRules.Optional(role, RoleMaxLength);
        Mobile = User.TryNormalizeMobile(mobile) ?? throw new ArgumentException("Enter a 10-digit mobile number.", nameof(mobile));
        Email = TextRules.Optional(email, ContactRules.EmailMaxLength)?.ToLowerInvariant();
    }

    public void SetPrimary(bool isPrimary) => IsPrimary = isPrimary;
}

/// <summary>A delivery and installation site of the customer (spec §3).</summary>
public class CustomerShowroom : CompanyEntity
{
    public const int NameMaxLength = 150;
    public const int ContactNameMaxLength = 100;

    public long CustomerId { get; private set; }

    public string Name { get; private set; } = string.Empty;

    public string AddressLine1 { get; private set; } = string.Empty;

    public string? AddressLine2 { get; private set; }

    public string City { get; private set; } = string.Empty;

    public string? PinCode { get; private set; }

    public string StateCode { get; private set; } = string.Empty;

    /// <summary>The person to meet at the showroom, typed as a name and a mobile number (both optional).</summary>
    public string? ContactName { get; private set; }

    public string? ContactMobile { get; private set; }

    private CustomerShowroom()
    {
    }

    public CustomerShowroom(long customerId, string name, PostalAddress address, string stateCode, string? contactName, string? contactMobile)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(customerId);
        CustomerId = customerId;
        Update(name, address, stateCode, contactName, contactMobile);
    }

    public void Update(string name, PostalAddress address, string stateCode, string? contactName, string? contactMobile)
    {
        ArgumentNullException.ThrowIfNull(address);
        if (!Tax.IndianStates.IsValidCode(stateCode))
        {
            throw new ArgumentException("Choose the state.", nameof(stateCode));
        }

        Name = TextRules.Required(name, NameMaxLength, nameof(name));
        AddressLine1 = TextRules.Required(address.Line1, PostalAddress.LineMaxLength, nameof(address));
        AddressLine2 = address.Line2;
        City = TextRules.Required(address.City, PostalAddress.CityMaxLength, nameof(address));
        PinCode = address.PinCode;
        StateCode = stateCode;
        ContactName = TextRules.Optional(contactName, ContactNameMaxLength);
        ContactMobile = string.IsNullOrWhiteSpace(contactMobile)
            ? null
            : User.TryNormalizeMobile(contactMobile) ?? throw new ArgumentException("Enter a 10-digit mobile number.", nameof(contactMobile));
    }
}
