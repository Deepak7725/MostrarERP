namespace Mostrar.Domain.Tax;

/// <summary>GST state codes (the first two digits of a GSTIN). Same list as the front end's states.ts.</summary>
public static class IndianStates
{
    public static readonly IReadOnlyDictionary<string, string> ByCode = new Dictionary<string, string>
    {
        ["01"] = "Jammu and Kashmir",
        ["02"] = "Himachal Pradesh",
        ["03"] = "Punjab",
        ["04"] = "Chandigarh",
        ["05"] = "Uttarakhand",
        ["06"] = "Haryana",
        ["07"] = "Delhi",
        ["08"] = "Rajasthan",
        ["09"] = "Uttar Pradesh",
        ["10"] = "Bihar",
        ["11"] = "Sikkim",
        ["12"] = "Arunachal Pradesh",
        ["13"] = "Nagaland",
        ["14"] = "Manipur",
        ["15"] = "Mizoram",
        ["16"] = "Tripura",
        ["17"] = "Meghalaya",
        ["18"] = "Assam",
        ["19"] = "West Bengal",
        ["20"] = "Jharkhand",
        ["21"] = "Odisha",
        ["22"] = "Chhattisgarh",
        ["23"] = "Madhya Pradesh",
        ["24"] = "Gujarat",
        ["26"] = "Dadra and Nagar Haveli and Daman and Diu",
        ["27"] = "Maharashtra",
        ["29"] = "Karnataka",
        ["30"] = "Goa",
        ["31"] = "Lakshadweep",
        ["32"] = "Kerala",
        ["33"] = "Tamil Nadu",
        ["34"] = "Puducherry",
        ["35"] = "Andaman and Nicobar Islands",
        ["36"] = "Telangana",
        ["37"] = "Andhra Pradesh",
        ["38"] = "Ladakh",
        ["97"] = "Other Territory",
    };

    public static bool IsValidCode(string? code) => code is not null && ByCode.ContainsKey(code);
}

/// <summary>GSTIN checks: 15 characters, the right shape, and the check digit.</summary>
public static class Gstin
{
    private const string Chars = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

    /// <summary>True when the GSTIN has the official format and its last character is the correct check digit.</summary>
    public static bool IsValid(string? gstin)
    {
        if (gstin is not { Length: 15 } || !System.Text.RegularExpressions.Regex.IsMatch(gstin, "^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$"))
        {
            return false;
        }

        var sum = 0;
        for (var i = 0; i < 14; i++)
        {
            var product = Chars.IndexOf(gstin[i], StringComparison.Ordinal) * (i % 2 == 0 ? 1 : 2);
            sum += (product / 36) + (product % 36);
        }

        return gstin[14] == Chars[(36 - (sum % 36)) % 36];
    }

    /// <summary>
    /// Trimmed and upper-cased; blank becomes null. Throws when it is not a valid GSTIN or its first two digits
    /// are not <paramref name="stateCode"/>.
    /// </summary>
    public static string? Normalize(string? gstin, string? stateCode)
    {
        if (string.IsNullOrWhiteSpace(gstin))
        {
            return null;
        }

        gstin = gstin.Trim().ToUpperInvariant();
        if (!IsValid(gstin))
        {
            throw new ArgumentException("GSTIN is not valid.", nameof(gstin));
        }

        if (stateCode is null || !gstin.StartsWith(stateCode, StringComparison.Ordinal))
        {
            throw new ArgumentException("The GSTIN's first two digits must match the state code.", nameof(gstin));
        }

        return gstin;
    }
}
