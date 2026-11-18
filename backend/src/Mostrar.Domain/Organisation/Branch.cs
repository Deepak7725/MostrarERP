using Mostrar.Domain.Common;

namespace Mostrar.Domain.Organisation;

/// <summary>
/// A branch of a company (for example the Coimbatore studio). Settings → Branches (task 0.7, spec §2.2).
/// Branches are switched off, never deleted; the company always keeps at least one active branch.
/// </summary>
public class Branch : CompanyEntity
{
    public const int NameMaxLength = 150;
    public const int CodeMaxLength = 20;

    public string Name { get; private set; } = string.Empty;

    /// <summary>Short code (letters and numbers), unique within the company.</summary>
    public string Code { get; private set; } = string.Empty;

    public string? AddressLine1 { get; private set; }

    public string? AddressLine2 { get; private set; }

    public string? City { get; private set; }

    /// <summary>Six digits, not starting with 0.</summary>
    public string? PinCode { get; private set; }

    /// <summary>Two-digit GST state code when the branch is in another state. Required with a branch GSTIN.</summary>
    public string? StateCode { get; private set; }

    /// <summary>The branch's own GSTIN, if it is registered separately.</summary>
    public string? Gstin { get; private set; }

    public string? Phone { get; private set; }

    public bool IsActive { get; private set; } = true;

    private Branch()
    {
    }

    /// <param name="companyId">0 = the current user's company (filled on save).</param>
    public Branch(long companyId, string name, string code)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(companyId);
        CompanyId = companyId;
        Rename(name);
        SetCode(code);
    }

    public void Rename(string name) => Name = TextRules.Required(name, NameMaxLength, nameof(name));

    public void SetCode(string code) => Code = TextRules.Required(code, CodeMaxLength, nameof(code)).ToUpperInvariant();

    /// <summary>Settings → Branches. Format checks happen in the input validator; these are the hard rules.</summary>
    public void Update(string name, string code, PostalAddress address, string? stateCode, string? gstin, string? phone)
    {
        ArgumentNullException.ThrowIfNull(address);
        if (stateCode is not null && !Tax.IndianStates.IsValidCode(stateCode))
        {
            throw new ArgumentException("State code is the two-digit GST state code, for example 33.", nameof(stateCode));
        }

        Rename(name);
        SetCode(code);
        AddressLine1 = address.Line1;
        AddressLine2 = address.Line2;
        City = address.City;
        PinCode = address.PinCode;
        StateCode = stateCode;
        Gstin = Tax.Gstin.Normalize(gstin, stateCode);
        Phone = TextRules.Optional(phone, ContactRules.PhoneMaxLength);
    }

    public void SetActive(bool isActive) => IsActive = isActive;
}

/// <summary>A company bank account for prints and payments (spec §2.1). One account is marked for printing.</summary>
public class BankAccount : CompanyEntity
{
    public const int BankNameMaxLength = 100;
    public const int BranchNameMaxLength = 100;
    public const int UpiIdMaxLength = 100;

    public string BankName { get; private set; } = string.Empty;

    public string AccountNumber { get; private set; } = string.Empty;

    public string Ifsc { get; private set; } = string.Empty;

    public string? BranchName { get; private set; }

    public string? UpiId { get; private set; }

    /// <summary>Printed on invoices and quotations. Exactly one account has it while any account exists.</summary>
    public bool IsPrintDefault { get; private set; }

    private BankAccount()
    {
    }

    public BankAccount(string bankName, string accountNumber, string ifsc, string? branchName, string? upiId) =>
        Update(bankName, accountNumber, ifsc, branchName, upiId);

    public void Update(string bankName, string accountNumber, string ifsc, string? branchName, string? upiId)
    {
        BankName = TextRules.Required(bankName, BankNameMaxLength, nameof(bankName));
        AccountNumber = TextRules.Required(accountNumber, 18, nameof(accountNumber));
        Ifsc = TextRules.Required(ifsc, 11, nameof(ifsc)).ToUpperInvariant();
        BranchName = TextRules.Optional(branchName, BranchNameMaxLength);
        UpiId = TextRules.Optional(upiId, UpiIdMaxLength);
    }

    public void SetPrintDefault(bool isDefault) => IsPrintDefault = isDefault;
}

public enum CompanyImageKind
{
    Logo = 1,
    Signature = 2,
}

/// <summary>The company logo or signature for prints (decided 18 Nov 2026: PNG or JPG, up to 1 MB, stored in the database).</summary>
public class CompanyImage : CompanyEntity
{
    public const int MaxBytes = 1024 * 1024;
    public const int FileNameMaxLength = 200;

    public CompanyImageKind Kind { get; private set; }

    /// <summary>"image/png" or "image/jpeg".</summary>
    public string ContentType { get; private set; } = string.Empty;

    public string FileName { get; private set; } = string.Empty;

    public int SizeBytes { get; private set; }

    /// <summary>The picture itself. Left out of the audit log (the log notes the file name and size).</summary>
    [NotAudited]
    public byte[] Data { get; private set; } = [];

    private CompanyImage()
    {
    }

    public CompanyImage(CompanyImageKind kind, string contentType, string fileName, byte[] data)
    {
        Kind = kind;
        Replace(contentType, fileName, data);
    }

    public void Replace(string contentType, string fileName, byte[] data)
    {
        ArgumentNullException.ThrowIfNull(data);
        if (data.Length is 0 or > MaxBytes)
        {
            throw new ArgumentException("The image must be between 1 byte and 1 MB.", nameof(data));
        }

        if (contentType is not ("image/png" or "image/jpeg"))
        {
            throw new ArgumentException("Only PNG and JPG images are allowed.", nameof(contentType));
        }

        ContentType = contentType;
        FileName = TextRules.Optional(Path.GetFileName(fileName), FileNameMaxLength) ?? "image";
        SizeBytes = data.Length;
        Data = data;
    }
}
