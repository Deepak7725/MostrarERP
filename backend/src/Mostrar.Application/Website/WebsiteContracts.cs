using FluentValidation;
using Mostrar.Application.Crm;
using Mostrar.Domain.Crm;
using Mostrar.Domain.Identity;

namespace Mostrar.Application.Website;

// Settings → Website (task 1.5 part; task 1.12 adds the rest) and website enquiries → leads (spec §3 rules, §2.12).

/// <summary>Who gets website leads (null = the first active Owner) and the key for the website form (null = none made yet).</summary>
public sealed record WebsiteSettingsDto(long? LeadsUserId, string? EnquiryKey, IReadOnlyList<OptionDto> People, int Version);

public sealed record SaveWebsiteSettingsRequest(long? LeadsUserId, int? Version);

public interface IWebsiteSettingsService
{
    Task<WebsiteSettingsDto> GetAsync(CancellationToken cancellationToken);

    Task<WebsiteSettingsDto> SaveAsync(SaveWebsiteSettingsRequest request, CancellationToken cancellationToken);

    /// <summary>Makes a new enquiry key; the old one stops working at once.</summary>
    Task<WebsiteSettingsDto> NewEnquiryKeyAsync(CancellationToken cancellationToken);
}

/// <summary>
/// What the website's Enquiry form sends (field names match the form on mostrarpack.com). <see cref="Website"/> is a
/// hidden trap box: people never see it, spam bots fill it in, and such posts are quietly dropped.
/// </summary>
public sealed record WebsiteEnquiryRequest(
    string? Name,
    string? Shop,
    string? Phone,
    string? Type,
    IReadOnlyList<string>? Want,
    string? Msg,
    string? Website);

public interface IWebsiteEnquiryService
{
    /// <summary>The company whose enquiry key this is, or null. Used before anyone is known (no sign-in).</summary>
    Task<long?> FindCompanyAsync(string key, CancellationToken cancellationToken);

    /// <summary>Creates a Website lead, or adds a note to the open lead with the same mobile (decided 25 Nov 2026).</summary>
    Task ReceiveAsync(WebsiteEnquiryRequest request, CancellationToken cancellationToken);
}

public sealed class WebsiteEnquiryRequestValidator : AbstractValidator<WebsiteEnquiryRequest>
{
    public const int ShortTextMaxLength = 100;
    public const int MaxWants = 10;

    public WebsiteEnquiryRequestValidator()
    {
        RuleFor(x => x.Name).NotEmpty().WithMessage("Enter your name.")
            .MaximumLength(Lead.ContactNameMaxLength).WithMessage($"Keep it under {Lead.ContactNameMaxLength} characters.");
        RuleFor(x => x.Shop).MaximumLength(Lead.BusinessNameMaxLength).WithMessage($"Keep it under {Lead.BusinessNameMaxLength} characters.");
        RuleFor(x => x.Phone).Must(m => User.TryNormalizeMobile(m) is not null).WithMessage("Enter a 10-digit mobile number.");
        RuleFor(x => x.Type).MaximumLength(ShortTextMaxLength).WithMessage($"Keep it under {ShortTextMaxLength} characters.");
        RuleFor(x => x.Want).Must(w => w is null || w.Count <= MaxWants).WithMessage("Too many choices.");
        RuleForEach(x => x.Want).NotEmpty().MaximumLength(ShortTextMaxLength).WithMessage("Choose from the list.");
        RuleFor(x => x.Msg).MaximumLength(1500).WithMessage("Keep it under 1,500 characters.");
    }
}

public sealed class SaveWebsiteSettingsRequestValidator : AbstractValidator<SaveWebsiteSettingsRequest>
{
    public SaveWebsiteSettingsRequestValidator()
    {
        RuleFor(x => x.LeadsUserId).GreaterThan(0).When(x => x.LeadsUserId is not null).WithMessage("Choose a person.");
    }
}
