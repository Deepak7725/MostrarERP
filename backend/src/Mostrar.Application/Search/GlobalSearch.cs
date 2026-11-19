namespace Mostrar.Application.Search;

/// <summary>One thing found by the top-bar search. <see cref="Url"/> is the front-end page that opens it.</summary>
public sealed record SearchHitDto(string Title, string? Subtitle, string Url);

/// <summary>Results of one kind ("Customers", "Leads", "Quotations"…), at most <see cref="GlobalSearchRules.PerGroup"/>.</summary>
public sealed record SearchGroupDto(string Group, IReadOnlyList<SearchHitDto> Hits);

/// <summary>
/// One searchable kind of record for the top-bar search (spec §0 "Global": customer, lead, mobile, document number).
/// Each module registers one. It must check the user's View right and data scope itself, and return nothing when
/// the user may not see that kind of record.
/// </summary>
public interface IGlobalSearchProvider
{
    /// <summary>Group heading shown in the results ("Leads").</summary>
    string Group { get; }

    /// <summary>Order of the group in the results (lower first).</summary>
    int Order { get; }

    Task<IReadOnlyList<SearchHitDto>> SearchAsync(string term, int take, CancellationToken cancellationToken);
}

public interface IGlobalSearchService
{
    Task<IReadOnlyList<SearchGroupDto>> SearchAsync(string? term, CancellationToken cancellationToken);
}

public static class GlobalSearchRules
{
    public const int MinLength = 2;
    public const int MaxLength = 100;
    public const int PerGroup = 5;
}
