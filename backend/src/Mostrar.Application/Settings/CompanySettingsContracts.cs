using FluentValidation;
using Mostrar.Application.Paging;
using Mostrar.Application.Validation;
using Mostrar.Domain.Organisation;

namespace Mostrar.Application.Settings;

// Settings → Company, Branches (task 0.7, spec §2.1 and §2.2). No financial years (decided 18 Nov 2026).

public sealed record AddressDto(string? Line1, string? Line2, string? City, string? PinCode)
{
    public PostalAddress ToDomain() => new(Line1, Line2, City, PinCode);
}

public sealed record CompanyProfileDto(
    string Name,
    string? LegalName,
    string StateCode,
    string? Gstin,
    string? Pan,
    AddressDto Address,
    string? Phone,
    string? Email,
    string? Website,
    CompanyImageInfo? Logo,
    CompanyImageInfo? Signature,
    int Version);

public sealed record CompanyImageInfo(string FileName, int SizeBytes, string ContentType, DateTime UpdatedAtUtc);

public sealed record UpdateCompanyProfileRequest(
    string Name,
    string? LegalName,
    string StateCode,
    string? Gstin,
    string? Pan,
    AddressDto Address,
    string? Phone,
    string? Email,
    string? Website,
    int Version);

public sealed record BankAccountDto(long Id, string BankName, string AccountNumber, string Ifsc, string? BranchName, string? UpiId, bool IsPrintDefault, int Version);

/// <summary><paramref name="Version"/> is required when editing (stale = 409), ignored when adding.</summary>
public sealed record SaveBankAccountRequest(string BankName, string AccountNumber, string Ifsc, string? BranchName, string? UpiId, int? Version);

public sealed record BranchDto(long Id, string Name, string Code, AddressDto Address, string? StateCode, string? Gstin, string? Phone, bool IsActive, int Version);

public sealed record SaveBranchRequest(string Name, string Code, AddressDto Address, string? StateCode, string? Gstin, string? Phone, bool IsActive, int? Version);

/// <summary>A stored logo or signature, for showing and printing.</summary>
public sealed record ImageFile(byte[] Data, string ContentType, string FileName);

public interface ICompanySettingsService
{
    Task<CompanyProfileDto> GetProfileAsync(CancellationToken cancellationToken);

    Task<CompanyProfileDto> UpdateProfileAsync(UpdateCompanyProfileRequest request, CancellationToken cancellationToken);

    /// <summary>Null when none is uploaded.</summary>
    Task<ImageFile?> GetImageAsync(CompanyImageKind kind, CancellationToken cancellationToken);

    /// <summary>PNG or JPG (checked by its first bytes, not the file name), up to 1 MB. Replaces any earlier one.</summary>
    Task<CompanyProfileDto> SaveImageAsync(CompanyImageKind kind, string fileName, byte[] data, CancellationToken cancellationToken);

    Task<CompanyProfileDto> RemoveImageAsync(CompanyImageKind kind, CancellationToken cancellationToken);

    Task<IReadOnlyList<BankAccountDto>> ListBankAccountsAsync(CancellationToken cancellationToken);

    /// <summary>The first account becomes the one printed on documents.</summary>
    Task<BankAccountDto> AddBankAccountAsync(SaveBankAccountRequest request, CancellationToken cancellationToken);

    Task<BankAccountDto> UpdateBankAccountAsync(long id, SaveBankAccountRequest request, CancellationToken cancellationToken);

    /// <summary>Removing the printed account passes the mark to the oldest remaining one.</summary>
    Task RemoveBankAccountAsync(long id, CancellationToken cancellationToken);

    Task<IReadOnlyList<BankAccountDto>> SetPrintDefaultAsync(long id, CancellationToken cancellationToken);
}

public interface IBranchService
{
    /// <summary>Search (name, code, city), sort keys name, code, city, isActive; paged on the server.</summary>
    Task<PagedResult<BranchDto>> ListAsync(PageRequest request, CancellationToken cancellationToken);

    Task<BranchDto> GetAsync(long id, CancellationToken cancellationToken);

    Task<BranchDto> CreateAsync(SaveBranchRequest request, CancellationToken cancellationToken);

    /// <summary>Also switches it on or off; the last active branch cannot be switched off (422).</summary>
    Task<BranchDto> UpdateAsync(long id, SaveBranchRequest request, CancellationToken cancellationToken);
}

public sealed class AddressDtoValidator : AbstractValidator<AddressDto>
{
    public AddressDtoValidator()
    {
        RuleFor(x => x.Line1).MaximumLength(PostalAddress.LineMaxLength).WithMessage("Use at most 200 characters.");
        RuleFor(x => x.Line2).MaximumLength(PostalAddress.LineMaxLength).WithMessage("Use at most 200 characters.");
        RuleFor(x => x.City).MaximumLength(PostalAddress.CityMaxLength).WithMessage("Use at most 100 characters.");
        RuleFor(x => x.PinCode).OptionalPinCode();
    }
}

public sealed class UpdateCompanyProfileRequestValidator : AbstractValidator<UpdateCompanyProfileRequest>
{
    public UpdateCompanyProfileRequestValidator()
    {
        RuleFor(x => x.Name).NotEmpty().WithMessage("Enter the company name.").MaximumLength(Company.NameMaxLength);
        RuleFor(x => x.LegalName).MaximumLength(Company.NameMaxLength);
        RuleFor(x => x.StateCode).NotEmpty().WithMessage("Choose the state.").OptionalStateCode();
        RuleFor(x => x.Gstin).OptionalGstin()
            .Must((r, g) => string.IsNullOrWhiteSpace(g) || g.Trim().StartsWith(r.StateCode ?? "", StringComparison.Ordinal))
            .WithMessage("The GSTIN's first two digits must match the state.");
        RuleFor(x => x.Pan).OptionalPan()
            .Must((r, p) => string.IsNullOrWhiteSpace(p) || string.IsNullOrWhiteSpace(r.Gstin) || r.Gstin.Trim().Length != 15
                || string.Equals(r.Gstin.Trim()[2..12], p.Trim(), StringComparison.OrdinalIgnoreCase))
            .WithMessage("The PAN must match characters 3–12 of the GSTIN.");
        RuleFor(x => x.Address).NotNull().SetValidator(new AddressDtoValidator());
        RuleFor(x => x.Phone).OptionalPhone();
        RuleFor(x => x.Email).OptionalEmail();
        RuleFor(x => x.Website).OptionalWebsite();
    }
}

public sealed class SaveBankAccountRequestValidator : AbstractValidator<SaveBankAccountRequest>
{
    public SaveBankAccountRequestValidator()
    {
        RuleFor(x => x.BankName).NotEmpty().WithMessage("Enter the bank name.").MaximumLength(BankAccount.BankNameMaxLength);
        RuleFor(x => x.AccountNumber).BankAccountNumber();
        RuleFor(x => x.Ifsc).Ifsc();
        RuleFor(x => x.BranchName).MaximumLength(BankAccount.BranchNameMaxLength);
        RuleFor(x => x.UpiId).OptionalUpiId();
    }
}

public sealed class SaveBranchRequestValidator : AbstractValidator<SaveBranchRequest>
{
    public SaveBranchRequestValidator()
    {
        RuleFor(x => x.Name).NotEmpty().WithMessage("Enter the branch name.").MaximumLength(Branch.NameMaxLength);
        RuleFor(x => x.Code).NotEmpty().WithMessage("Enter a short code, like HO or TCR.")
            .Matches("^[A-Za-z0-9]{1,20}$").WithMessage("Use letters and numbers only (up to 20), like HO or TCR.");
        RuleFor(x => x.Address).NotNull().SetValidator(new AddressDtoValidator());
        RuleFor(x => x.StateCode).OptionalStateCode()
            .NotEmpty().When(x => !string.IsNullOrWhiteSpace(x.Gstin)).WithMessage("Choose the state of the branch's GSTIN.");
        RuleFor(x => x.Gstin).OptionalGstin()
            .Must((r, g) => string.IsNullOrWhiteSpace(g) || g.Trim().StartsWith(r.StateCode ?? "", StringComparison.Ordinal))
            .WithMessage("The GSTIN's first two digits must match the branch's state.");
        RuleFor(x => x.Phone).OptionalPhone();
    }
}
