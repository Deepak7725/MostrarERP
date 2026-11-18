using Mostrar.Domain.Common;

namespace Mostrar.Domain.Organisation;

/// <summary>
/// A company using the app (for example Mostrar Pack). Every business record points at one.
/// Only the basics for now; Settings → Company profile (task 0.7) adds the rest of spec §2.1.
/// </summary>
public class Company : AuditableEntity
{
    public const int NameMaxLength = 200;

    public string Name { get; private set; } = string.Empty;

    /// <summary>Two-digit GST state code, for example "33" for Tamil Nadu. Drives CGST+SGST vs IGST.</summary>
    public string StateCode { get; private set; } = string.Empty;

    /// <summary>15-character GSTIN; its first two digits must match <see cref="StateCode"/>. Optional.</summary>
    public string? Gstin { get; private set; }

    public bool IsActive { get; private set; } = true;

    private Company()
    {
    }

    public void SetGstin(string? gstin)
    {
        if (string.IsNullOrWhiteSpace(gstin))
        {
            Gstin = null;
            return;
        }

        gstin = gstin.Trim().ToUpperInvariant();
        if (!Tax.Gstin.IsValid(gstin))
        {
            throw new ArgumentException("GSTIN is not valid.", nameof(gstin));
        }

        if (!gstin.StartsWith(StateCode, StringComparison.Ordinal))
        {
            throw new ArgumentException("The GSTIN's first two digits must match the company's state code.", nameof(gstin));
        }

        Gstin = gstin;
    }

    public Company(string name, string stateCode)
    {
        Rename(name);
        SetStateCode(stateCode);
    }

    public void Rename(string name)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(name);
        name = name.Trim();
        if (name.Length > NameMaxLength)
        {
            throw new ArgumentException($"Name is longer than {NameMaxLength} characters.", nameof(name));
        }

        Name = name;
    }

    public void SetStateCode(string stateCode)
    {
        if (!Tax.IndianStates.IsValidCode(stateCode))
        {
            throw new ArgumentException("State code is the two-digit GST state code, for example 33.", nameof(stateCode));
        }

        StateCode = stateCode;
    }

    public void SetActive(bool isActive) => IsActive = isActive;
}
