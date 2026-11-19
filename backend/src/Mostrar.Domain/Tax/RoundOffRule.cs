namespace Mostrar.Domain.Tax;

/// <summary>
/// How grand totals are rounded on quotations, orders and invoices (spec §2.6; decided 19 Nov 2026: one rule for all three,
/// shown as a "Round off" line). Applies to documents saved after a change.
/// </summary>
public enum RoundOffRule
{
    /// <summary>To the nearest rupee (50 paise goes up). The starting choice.</summary>
    NearestRupee = 0,

    /// <summary>Totals keep their paise.</summary>
    None = 1,
}
