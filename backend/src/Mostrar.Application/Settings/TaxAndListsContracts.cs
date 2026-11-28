using FluentValidation;
using Mostrar.Application.Paging;
using Mostrar.Domain.Masters;

namespace Mostrar.Application.Settings;

// Settings → Tax and Settings → Lists (task 0.10, spec §2.6 and §2.7). Permission: Permissions.SettingsMasters.

/// <summary>A GST rate. <paramref name="InUse"/>: used somewhere, so its % is locked and it cannot be deleted.</summary>
public sealed record TaxRateDto(long Id, string Name, decimal RatePercent, bool IsActive, bool InUse, int Version);

/// <param name="Version">Required when editing; leave out when adding.</param>
public sealed record SaveTaxRateRequest(decimal RatePercent, bool IsActive, int? Version);

/// <summary>An HSN (goods) or SAC (services) code. SAC codes start with 99.</summary>
public sealed record HsnCodeDto(
    long Id,
    string Code,
    string Description,
    bool IsService,
    long? DefaultTaxRateId,
    string? DefaultTaxRateName,
    bool IsActive,
    bool InUse,
    int Version);

public sealed record SaveHsnCodeRequest(string Code, string Description, long? DefaultTaxRateId, bool IsActive, int? Version);

public sealed record HsnListFilter(bool IncludeInactive);

/// <summary>Rounding of grand totals on quotations, orders and invoices. Rule: "NearestRupee" or "None".</summary>
public sealed record RoundingDto(string Rule, int Version);

public sealed record SaveRoundingRequest(string Rule, int? Version);

public interface ITaxSettingsService
{
    /// <summary>All rates, active first, then by %.</summary>
    Task<IReadOnlyList<TaxRateDto>> ListRatesAsync(CancellationToken cancellationToken);

    Task<TaxRateDto> CreateRateAsync(SaveTaxRateRequest request, CancellationToken cancellationToken);

    /// <summary>The % may change only while the rate is unused; switching on/off is always allowed.</summary>
    Task<TaxRateDto> UpdateRateAsync(long id, SaveTaxRateRequest request, CancellationToken cancellationToken);

    /// <summary>Only an unused rate can be deleted (422 otherwise: switch it off instead).</summary>
    Task DeleteRateAsync(long id, CancellationToken cancellationToken);

    /// <summary>Sortable keys: code, description, isActive. Search: code and description.</summary>
    Task<PagedResult<HsnCodeDto>> ListHsnAsync(PageRequest request, HsnListFilter filter, CancellationToken cancellationToken);

    Task<HsnCodeDto> CreateHsnAsync(SaveHsnCodeRequest request, CancellationToken cancellationToken);

    Task<HsnCodeDto> UpdateHsnAsync(long id, SaveHsnCodeRequest request, CancellationToken cancellationToken);

    Task DeleteHsnAsync(long id, CancellationToken cancellationToken);

    Task<RoundingDto> GetRoundingAsync(CancellationToken cancellationToken);

    Task<RoundingDto> SaveRoundingAsync(SaveRoundingRequest request, CancellationToken cancellationToken);
}

/// <summary>One of the simple lists, with the plain names the screens show.</summary>
/// <param name="Key">The <see cref="MasterList"/> name, used in URLs (for example "LeadSource").</param>
/// <param name="ItemName">One item, lower case, for buttons such as "Add lead source".</param>
public sealed record MasterListDto(string Key, string Name, string ItemName, int ActiveCount, int TotalCount);

/// <param name="InUse">Used somewhere, so it can only be switched off, not deleted.</param>
public sealed record MasterItemDto(long Id, string Name, string? Code, int SortOrder, bool IsActive, bool InUse, int Version);

public sealed record SaveMasterItemRequest(string Name, string? Code, bool IsActive, int? Version);

/// <param name="Direction">"up" or "down".</param>
/// <param name="IncludeInactive">Whether switched-off items are shown, so the item swaps with the neighbour the user sees.</param>
public sealed record MoveMasterItemRequest(string Direction, bool IncludeInactive);

public interface IMasterListService
{
    Task<IReadOnlyList<MasterListDto>> ListsAsync(CancellationToken cancellationToken);

    /// <summary>All items of one list in drop-down order (lists are short: at most <see cref="MasterLists.MaxItems"/>).</summary>
    Task<IReadOnlyList<MasterItemDto>> ItemsAsync(MasterList list, string? search, bool includeInactive, CancellationToken cancellationToken);

    /// <summary>New items go to the end of the list.</summary>
    Task<MasterItemDto> CreateAsync(MasterList list, SaveMasterItemRequest request, CancellationToken cancellationToken);

    Task<MasterItemDto> UpdateAsync(MasterList list, long id, SaveMasterItemRequest request, CancellationToken cancellationToken);

    /// <summary>Only an unused item can be deleted (422 otherwise: switch it off instead).</summary>
    Task DeleteAsync(MasterList list, long id, CancellationToken cancellationToken);

    /// <summary>Swaps the item with its visible neighbour and returns the list in its new order.</summary>
    Task<IReadOnlyList<MasterItemDto>> MoveAsync(MasterList list, long id, MoveMasterItemRequest request, CancellationToken cancellationToken);
}

/// <summary>
/// Tells whether records are used somewhere (an item in use cannot be deleted, only switched off). Later modules add one
/// implementation per place that points at the record, for example "quotation lines use this unit".
/// </summary>
public interface IUsageCheck<TEntity>
{
    /// <summary>The ids among <paramref name="ids"/> that are in use.</summary>
    Task<IReadOnlySet<long>> FindUsedAsync(IReadOnlyCollection<long> ids, CancellationToken cancellationToken);
}

/// <summary>Display names of the lists of spec §2.7, in screen order.</summary>
public static class MasterLists
{
    /// <summary>The most items one list may hold (the lists are short drop-downs, shown whole).</summary>
    public const int MaxItems = 500;

    public static IReadOnlyList<(MasterList List, string Name, string ItemName)> All { get; } =
    [
        (MasterList.Unit, "Units", "unit"),
        (MasterList.ProductCategory, "Product categories", "product category"),
        (MasterList.ProductModel, "Models", "model"),
        (MasterList.Finish, "Finishes", "finish"),
        (MasterList.Colour, "Colours", "colour"),
        (MasterList.LeadSource, "Lead sources", "lead source"),
        (MasterList.LostReason, "Lost reasons", "lost reason"),
        (MasterList.PaymentMode, "Payment modes", "payment mode"),
        (MasterList.ExpenseHead, "Expense heads", "expense head"),
        (MasterList.MaterialCategory, "Material categories", "material category"),
        (MasterList.Transporter, "Transporters", "transporter"),
        (MasterList.PropType, "Prop types", "prop type"),
    ];

    /// <summary>Starting items for a new install (decided 19 Nov 2026). Other lists start empty.</summary>
    public static IReadOnlyList<(MasterList List, string Name, string? Code)> Starting { get; } =
    [
        (MasterList.Unit, "Nos", "NOS"),
        (MasterList.Unit, "Set", "SET"),
        (MasterList.Unit, "Pcs", "PCS"),
        (MasterList.Unit, "Sqft", "SQFT"),
        (MasterList.Unit, "Mtr", "MTR"),
        (MasterList.Unit, "Kg", "KG"),
        (MasterList.ProductCategory, "Necklace bust", null),
        (MasterList.ProductCategory, "Counter set part", null),
        (MasterList.ProductCategory, "Ring/bangle tray", null),
        (MasterList.ProductCategory, "Earring stand", null),
        (MasterList.ProductCategory, "Specialty stand", null),
        (MasterList.ProductCategory, "Box/packaging", null),
        (MasterList.ProductCategory, "Window display", null),
        (MasterList.ProductCategory, "Other", null),
        (MasterList.MaterialCategory, "Board", null),
        (MasterList.MaterialCategory, "Fabric", null),
        (MasterList.MaterialCategory, "Foam", null),
        (MasterList.MaterialCategory, "Metal", null),
        (MasterList.MaterialCategory, "Foil", null),
        (MasterList.MaterialCategory, "Adhesive", null),
        (MasterList.MaterialCategory, "Hardware", null),
        (MasterList.MaterialCategory, "Packing material", null),
        (MasterList.Finish, "Velvet", null),
        (MasterList.Finish, "Suede", null),
        (MasterList.Finish, "Leatherette", null),
        (MasterList.Finish, "Marble print", null),
        (MasterList.LeadSource, "Instagram", null),
        (MasterList.LeadSource, "WhatsApp", null),
        (MasterList.LeadSource, "Website", null),
        (MasterList.LeadSource, "Exhibition", null),
        (MasterList.LeadSource, "Referral", null),
        (MasterList.LeadSource, "Walk-in", null),
        (MasterList.LeadSource, "Other", null),
        (MasterList.PaymentMode, "Cash", null),
        (MasterList.PaymentMode, "UPI", null),
        (MasterList.PaymentMode, "Bank transfer", null),
        (MasterList.PaymentMode, "Cheque", null),
        (MasterList.PaymentMode, "Card", null),
        (MasterList.LostReason, "Price too high", null),
        (MasterList.LostReason, "Chose another supplier", null),
        (MasterList.LostReason, "Delivery time too long", null),
        (MasterList.LostReason, "No reply", null),
        (MasterList.LostReason, "Plan dropped", null),
    ];

    /// <summary>Case-insensitive match of a list key ("LeadSource", "leadsource"). Numbers are not accepted.</summary>
    public static bool TryParse(string? key, out MasterList list)
    {
        list = default;
        return !string.IsNullOrWhiteSpace(key) && !int.TryParse(key, out _)
            && Enum.TryParse(key, ignoreCase: true, out list) && Enum.IsDefined(list);
    }
}

public sealed class SaveTaxRateRequestValidator : AbstractValidator<SaveTaxRateRequest>
{
    public SaveTaxRateRequestValidator()
    {
        RuleFor(x => x.RatePercent).InclusiveBetween(0m, 100m).WithMessage("Enter a rate from 0 to 100.")
            .Must(r => decimal.Round(r, 2) == r).WithMessage("Use at most two decimals.");
    }
}

public sealed class SaveHsnCodeRequestValidator : AbstractValidator<SaveHsnCodeRequest>
{
    public SaveHsnCodeRequestValidator()
    {
        RuleFor(x => x.Code).Must(BeValidCode).WithMessage("Enter 4, 6 or 8 digits.");
        RuleFor(x => x.Description).NotEmpty().WithMessage("Enter a short description.").MaximumLength(HsnCode.DescriptionMaxLength);
    }

    private static bool BeValidCode(string? code)
    {
        try
        {
            HsnCode.NormalizeCode(code);
            return true;
        }
        catch (ArgumentException)
        {
            return false;
        }
    }
}

public sealed class SaveRoundingRequestValidator : AbstractValidator<SaveRoundingRequest>
{
    public SaveRoundingRequestValidator()
    {
        RuleFor(x => x.Rule).Must(r => r is "NearestRupee" or "None").WithMessage("Choose how totals are rounded.");
        RuleFor(x => x.Version).NotNull().WithMessage("The version of the record you edited is missing. Reload and try again.");
    }
}

public sealed class SaveMasterItemRequestValidator : AbstractValidator<SaveMasterItemRequest>
{
    public SaveMasterItemRequestValidator()
    {
        RuleFor(x => x.Name).NotEmpty().WithMessage("Enter a name.").MaximumLength(MasterItem.NameMaxLength);
        RuleFor(x => x.Code).MaximumLength(MasterItem.CodeMaxLength);
    }
}

public sealed class MoveMasterItemRequestValidator : AbstractValidator<MoveMasterItemRequest>
{
    public MoveMasterItemRequestValidator()
    {
        RuleFor(x => x.Direction).Must(d => d is "up" or "down").WithMessage("Move up or down.");
    }
}
