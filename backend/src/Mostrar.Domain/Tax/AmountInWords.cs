namespace Mostrar.Domain.Tax;

/// <summary>
/// Amounts in Indian words for prints (lakh, crore; no "and" inside the rupees, as in our sample quotation):
/// 125000 → "Rupees One Lakh Twenty-Five Thousand Only"; 1200.50 → "Rupees One Thousand Two Hundred and Fifty Paise Only"
/// (paise wording chosen by the owner, 26 Nov 2026).
/// </summary>
public static class AmountInWords
{
    private static readonly string[] Ones =
    [
        "Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
        "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen",
    ];

    private static readonly string[] Tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

    public static string Rupees(decimal amount)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(amount);
        amount = Math.Round(amount, 2, MidpointRounding.AwayFromZero);
        var rupees = (long)decimal.Truncate(amount);
        var paise = (int)((amount - rupees) * 100);
        return paise == 0
            ? $"Rupees {Words(rupees)} Only"
            : $"Rupees {Words(rupees)} and {Words(paise)} Paise Only";
    }

    private static string Words(long n)
    {
        if (n < 20)
        {
            return Ones[n];
        }

        if (n < 100)
        {
            return n % 10 == 0 ? Tens[n / 10] : $"{Tens[n / 10]}-{Ones[n % 10]}";
        }

        // Crores keep counting past 99 ("One Hundred Twenty-Five Crore").
        var (unit, name) = n switch
        {
            >= 10_000_000 => (10_000_000L, "Crore"),
            >= 100_000 => (100_000L, "Lakh"),
            >= 1_000 => (1_000L, "Thousand"),
            _ => (100L, "Hundred"),
        };
        var head = $"{Words(n / unit)} {name}";
        return n % unit == 0 ? head : $"{head} {Words(n % unit)}";
    }
}
