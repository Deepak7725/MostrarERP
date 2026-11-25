using FluentValidation;
using Mostrar.Application.Exporting;
using Mostrar.Application.Paging;
using Mostrar.Application.Validation;
using Mostrar.Domain.Crm;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Organisation;

namespace Mostrar.Application.Crm;

// Customers (task 1.4, spec §3). Decided 25 Nov 2026: converting a lead opens a pre-filled customer form; a matching
// mobile or GSTIN asks "link or create new"; payment terms and notes are kept (no credit limit, tags); code CU/0001;
// contacts have no separate WhatsApp box; the first showroom comes from the lead; only working tabs on Customer 360.

/// <summary>One row of the Customers list.</summary>
public sealed record CustomerListItemDto(
    long Id,
    string Code,
    string BusinessName,
    string City,
    string? Gstin,
    string? ContactName,
    string? ContactMobile,
    string? AssignedTo,
    bool IsActive);

/// <summary>Filters of the Customers list. Switched-off customers are hidden unless <see cref="ShowInactive"/>.</summary>
public sealed record CustomerListFilter(long? AssignedToId, bool ShowInactive);

/// <summary>Columns of the Customers export; keys match the list's columns on screen.</summary>
public static class CustomerExport
{
    public static IReadOnlyList<ExportColumn<CustomerListItemDto>> Columns { get; } =
    [
        new("code", "Customer code", c => c.Code),
        new("businessName", "Business name", c => c.BusinessName),
        new("city", "City", c => c.City),
        new("gstin", "GSTIN", c => c.Gstin),
        new("contactName", "Contact", c => c.ContactName),
        new("contactMobile", "Mobile", c => c.ContactMobile),
        new("assignedTo", "Salesperson", c => c.AssignedTo),
        new("isActive", "Active", c => c.IsActive ? "Yes" : "No"),
    ];
}

public sealed record ContactDto(long Id, string Name, string? Role, string Mobile, string? Email, bool IsPrimary, int Version);

public sealed record ShowroomDto(
    long Id,
    string Name,
    string AddressLine1,
    string? AddressLine2,
    string City,
    string? PinCode,
    string StateCode,
    string? ContactName,
    string? ContactMobile,
    int Version);

/// <summary>A customer with its contacts and showrooms, as Customer 360 and the form show it.</summary>
public sealed record CustomerDto(
    long Id,
    string Code,
    string BusinessName,
    string? Gstin,
    string? Pan,
    string AddressLine1,
    string? AddressLine2,
    string City,
    string? PinCode,
    string StateCode,
    long AssignedToId,
    string? AssignedTo,
    int PaymentTermDays,
    string? Notes,
    bool IsActive,
    DateTime CreatedAtUtc,
    string? CreatedBy,
    bool CanEdit,
    int Version,
    IReadOnlyList<ContactDto> Contacts,
    IReadOnlyList<ShowroomDto> Showrooms);

/// <summary>
/// Edit a customer's own details. The state is read from the GSTIN when there is one; a blank PAN is read from it too.
/// Contacts and showrooms have their own requests.
/// </summary>
public sealed record SaveCustomerRequest(
    string BusinessName,
    string? Gstin,
    string? Pan,
    string AddressLine1,
    string? AddressLine2,
    string City,
    string? PinCode,
    string StateCode,
    long? AssignedToId,
    int PaymentTermDays,
    string? Notes,
    bool IsActive,
    int? Version);

public sealed record SaveContactRequest(string Name, string? Role, string Mobile, string? Email, bool IsPrimary, int? Version);

public sealed record SaveShowroomRequest(
    string Name,
    string AddressLine1,
    string? AddressLine2,
    string City,
    string? PinCode,
    string StateCode,
    string? ContactName,
    string? ContactMobile,
    int? Version);

/// <summary>A new customer: its details, its first (primary) contact and, optionally, its first showroom.</summary>
public sealed record NewCustomerRequest(SaveCustomerRequest Customer, SaveContactRequest Contact, SaveShowroomRequest? Showroom);

/// <summary>
/// Convert a lead: either link it to <see cref="ExistingCustomerId"/> or create <see cref="NewCustomer"/> (exactly one).
/// The lead becomes Won either way.
/// </summary>
public sealed record ConvertLeadRequest(long? ExistingCustomerId, NewCustomerRequest? NewCustomer, int? Version);

public sealed record ConvertLeadResultDto(long CustomerId, string Code);

/// <summary>A customer with the same mobile (one of its contacts) or GSTIN: a warning with the choice to link or carry on.</summary>
/// <param name="MatchedOn">"Mobile", "GSTIN" or "Mobile and GSTIN".</param>
/// <param name="CanOpen">False when the customer belongs to someone whose customers the person may not see; it cannot be linked.</param>
public sealed record CustomerMatchDto(long Id, string Code, string BusinessName, string? AssignedTo, string MatchedOn, bool IsActive, bool CanOpen);

/// <summary>Everything the Customers pages need for their drop-downs.</summary>
/// <param name="CanAssign">False for people who see only their own customers: their customers are always assigned to them.</param>
public sealed record CustomerOptionsDto(IReadOnlyList<OptionDto> People, bool CanAssign, string? DefaultStateCode);

/// <summary>One lead of the customer, for the Leads tab (only leads the person may see).</summary>
public sealed record CustomerLeadDto(long Id, string Number, DateTime CreatedAtUtc, string ContactName, string Status, string StatusName, string? AssignedTo);

public interface ICustomerService
{
    Task<PagedResult<CustomerListItemDto>> ListAsync(PageRequest request, CustomerListFilter filter, CancellationToken cancellationToken);

    Task<ExportFile> ExportAsync(PageRequest request, CustomerListFilter filter, string? columns, CancellationToken cancellationToken);

    Task<CustomerOptionsDto> OptionsAsync(CancellationToken cancellationToken);

    /// <summary>Customers with a contact on this mobile or this GSTIN (either may be blank). Empty when nothing is given.</summary>
    Task<IReadOnlyList<CustomerMatchDto>> FindMatchesAsync(string? mobile, string? gstin, long? exceptId, CancellationToken cancellationToken);

    Task<CustomerDto> GetAsync(long id, CancellationToken cancellationToken);

    Task<IReadOnlyList<CustomerLeadDto>> LeadsAsync(long id, CancellationToken cancellationToken);

    Task<CustomerDto> CreateAsync(NewCustomerRequest request, CancellationToken cancellationToken);

    Task<CustomerDto> UpdateAsync(long id, SaveCustomerRequest request, CancellationToken cancellationToken);

    Task<CustomerDto> AddContactAsync(long id, SaveContactRequest request, CancellationToken cancellationToken);

    Task<CustomerDto> UpdateContactAsync(long id, long contactId, SaveContactRequest request, CancellationToken cancellationToken);

    /// <summary>Removes (hides) a contact. The last contact cannot be removed; removing the primary promotes the oldest other one.</summary>
    Task<CustomerDto> DeleteContactAsync(long id, long contactId, CancellationToken cancellationToken);

    Task<CustomerDto> AddShowroomAsync(long id, SaveShowroomRequest request, CancellationToken cancellationToken);

    Task<CustomerDto> UpdateShowroomAsync(long id, long showroomId, SaveShowroomRequest request, CancellationToken cancellationToken);

    Task<CustomerDto> DeleteShowroomAsync(long id, long showroomId, CancellationToken cancellationToken);

    /// <summary>Links the lead to a customer (new or existing) and marks it Won, in one save.</summary>
    Task<ConvertLeadResultDto> ConvertLeadAsync(long leadId, ConvertLeadRequest request, CancellationToken cancellationToken);
}

public sealed class SaveCustomerRequestValidator : AbstractValidator<SaveCustomerRequest>
{
    public SaveCustomerRequestValidator()
    {
        RuleFor(x => x.BusinessName).NotEmpty().WithMessage("Enter the business name.")
            .MaximumLength(Customer.BusinessNameMaxLength).WithMessage($"Keep it under {Customer.BusinessNameMaxLength} characters.");
        RuleFor(x => x.Gstin).OptionalGstin();
        RuleFor(x => x.Pan).OptionalPan();
        RuleFor(x => x.AddressLine1).NotEmpty().WithMessage("Enter the billing address.")
            .MaximumLength(PostalAddress.LineMaxLength).WithMessage($"Keep it under {PostalAddress.LineMaxLength} characters.");
        RuleFor(x => x.AddressLine2).MaximumLength(PostalAddress.LineMaxLength).WithMessage($"Keep it under {PostalAddress.LineMaxLength} characters.");
        RuleFor(x => x.City).NotEmpty().WithMessage("Enter the city.")
            .MaximumLength(PostalAddress.CityMaxLength).WithMessage($"Keep it under {PostalAddress.CityMaxLength} characters.");
        RuleFor(x => x.PinCode).OptionalPinCode();
        RuleFor(x => x.StateCode).Must(Domain.Tax.IndianStates.IsValidCode).WithMessage("Choose the state.");
        RuleFor(x => x.PaymentTermDays).InclusiveBetween(0, Customer.MaxPaymentTermDays)
            .WithMessage($"Enter 0 to {Customer.MaxPaymentTermDays} days.");
        RuleFor(x => x.Notes).MaximumLength(Customer.NotesMaxLength).WithMessage($"Keep it under {Customer.NotesMaxLength} characters.");
    }
}

public sealed class SaveContactRequestValidator : AbstractValidator<SaveContactRequest>
{
    public SaveContactRequestValidator()
    {
        RuleFor(x => x.Name).NotEmpty().WithMessage("Enter the contact person's name.")
            .MaximumLength(CustomerContact.NameMaxLength).WithMessage($"Keep it under {CustomerContact.NameMaxLength} characters.");
        RuleFor(x => x.Role).MaximumLength(CustomerContact.RoleMaxLength).WithMessage($"Keep it under {CustomerContact.RoleMaxLength} characters.");
        RuleFor(x => x.Mobile).Must(m => User.TryNormalizeMobile(m) is not null).WithMessage("Enter a 10-digit mobile number.");
        RuleFor(x => x.Email).OptionalEmail();
    }
}

public sealed class SaveShowroomRequestValidator : AbstractValidator<SaveShowroomRequest>
{
    public SaveShowroomRequestValidator()
    {
        RuleFor(x => x.Name).NotEmpty().WithMessage("Enter the showroom name.")
            .MaximumLength(CustomerShowroom.NameMaxLength).WithMessage($"Keep it under {CustomerShowroom.NameMaxLength} characters.");
        RuleFor(x => x.AddressLine1).NotEmpty().WithMessage("Enter the address.")
            .MaximumLength(PostalAddress.LineMaxLength).WithMessage($"Keep it under {PostalAddress.LineMaxLength} characters.");
        RuleFor(x => x.AddressLine2).MaximumLength(PostalAddress.LineMaxLength).WithMessage($"Keep it under {PostalAddress.LineMaxLength} characters.");
        RuleFor(x => x.City).NotEmpty().WithMessage("Enter the city.")
            .MaximumLength(PostalAddress.CityMaxLength).WithMessage($"Keep it under {PostalAddress.CityMaxLength} characters.");
        RuleFor(x => x.PinCode).OptionalPinCode();
        RuleFor(x => x.StateCode).Must(Domain.Tax.IndianStates.IsValidCode).WithMessage("Choose the state.");
        RuleFor(x => x.ContactName).MaximumLength(CustomerShowroom.ContactNameMaxLength)
            .WithMessage($"Keep it under {CustomerShowroom.ContactNameMaxLength} characters.");
        RuleFor(x => x.ContactMobile).Must(m => string.IsNullOrWhiteSpace(m) || User.TryNormalizeMobile(m) is not null)
            .WithMessage("Enter a 10-digit mobile number, or leave it empty.");
    }
}

public sealed class NewCustomerRequestValidator : AbstractValidator<NewCustomerRequest>
{
    public NewCustomerRequestValidator()
    {
        RuleFor(x => x.Customer).NotNull().SetValidator(new SaveCustomerRequestValidator());
        RuleFor(x => x.Contact).NotNull().SetValidator(new SaveContactRequestValidator());
        RuleFor(x => x.Showroom!).SetValidator(new SaveShowroomRequestValidator()).When(x => x.Showroom is not null);
    }
}

public sealed class ConvertLeadRequestValidator : AbstractValidator<ConvertLeadRequest>
{
    public ConvertLeadRequestValidator()
    {
        RuleFor(x => x.ExistingCustomerId).Must((r, id) => (id is > 0) ^ (r.NewCustomer is not null))
            .WithMessage("Choose an existing customer, or fill in the new customer.");
        RuleFor(x => x.NewCustomer!).SetValidator(new NewCustomerRequestValidator()).When(x => x.NewCustomer is not null);
        RuleFor(x => x.Version).NotNull().WithMessage("The version of the record you edited is missing. Reload and try again.");
    }
}
