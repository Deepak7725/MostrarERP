using Mostrar.Domain.Common;

namespace Mostrar.Domain.Organisation;

/// <summary>A branch of a company (for example Coimbatore studio). Settings → Branches (task 0.7) adds the rest of spec §2.2.</summary>
public class Branch : CompanyEntity
{
    public const int NameMaxLength = 150;
    public const int CodeMaxLength = 20;

    public string Name { get; private set; } = string.Empty;

    /// <summary>Short code used in document numbers ({BR}), unique within the company.</summary>
    public string Code { get; private set; } = string.Empty;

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

    public void SetCode(string code)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(code);
        code = code.Trim().ToUpperInvariant();
        if (code.Length > CodeMaxLength)
        {
            throw new ArgumentException($"Code is longer than {CodeMaxLength} characters.", nameof(code));
        }

        Code = code;
    }

    public void SetActive(bool isActive) => IsActive = isActive;
}
