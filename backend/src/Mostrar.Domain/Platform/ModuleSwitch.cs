using Mostrar.Domain.Common;

namespace Mostrar.Domain.Platform;

/// <summary>
/// Whether one optional module is on for a company (System → Feature switches, task 0.12). A module with no row is
/// on (decided 19 Nov 2026: everything starts on). Set only by the Super Admin; audited like any company record.
/// </summary>
public class ModuleSwitch : CompanyEntity
{
    public const int ModuleKeyMaxLength = 50;

    /// <summary>A key from Application/Modules.cs, for example "inventory".</summary>
    public string ModuleKey { get; private set; } = string.Empty;

    public bool IsOn { get; private set; }

    private ModuleSwitch()
    {
    }

    public ModuleSwitch(long companyId, string moduleKey, bool isOn)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(companyId);
        ArgumentException.ThrowIfNullOrWhiteSpace(moduleKey);
        if (moduleKey.Length > ModuleKeyMaxLength)
        {
            throw new ArgumentException($"Module key is longer than {ModuleKeyMaxLength} characters.", nameof(moduleKey));
        }

        CompanyId = companyId;
        ModuleKey = moduleKey;
        IsOn = isOn;
    }

    public void Set(bool isOn) => IsOn = isOn;
}
