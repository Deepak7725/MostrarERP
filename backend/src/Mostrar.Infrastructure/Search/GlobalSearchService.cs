using Mostrar.Application.Search;

namespace Mostrar.Infrastructure.Search;

/// <summary>
/// The top-bar search: asks every registered provider (one per module) and keeps the groups that found something.
/// Providers check rights themselves, so a group the person may not see simply returns nothing.
/// </summary>
internal sealed class GlobalSearchService(IEnumerable<IGlobalSearchProvider> providers) : IGlobalSearchService
{
    public async Task<IReadOnlyList<SearchGroupDto>> SearchAsync(string? term, CancellationToken cancellationToken)
    {
        var text = term?.Trim() ?? string.Empty;
        if (text.Length < GlobalSearchRules.MinLength)
        {
            return [];
        }

        if (text.Length > GlobalSearchRules.MaxLength)
        {
            text = text[..GlobalSearchRules.MaxLength];
        }

        // One after another: providers share the request's DbContext, which cannot run two queries at once.
        var groups = new List<SearchGroupDto>();
        foreach (var provider in providers.OrderBy(p => p.Order))
        {
            var hits = await provider.SearchAsync(text, GlobalSearchRules.PerGroup, cancellationToken).ConfigureAwait(false);
            if (hits.Count > 0)
            {
                groups.Add(new SearchGroupDto(provider.Group, [.. hits.Take(GlobalSearchRules.PerGroup)]));
            }
        }

        return groups;
    }
}
