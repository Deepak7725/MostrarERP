namespace Mostrar.Domain.Common;

/// <summary>Indian Standard Time (UTC+5:30, no daylight saving). Dates people see and type are IST dates.</summary>
public static class IndiaTime
{
    public static readonly TimeSpan Offset = new(5, 30, 0);

    /// <summary>The IST calendar date at the given UTC moment ("today" for a person in India).</summary>
    public static DateOnly DateOf(DateTime utc) => DateOnly.FromDateTime(utc + Offset);
}
