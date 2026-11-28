using FluentValidation;
using Mostrar.Application.Exporting;
using Mostrar.Application.Paging;
using Mostrar.Domain.Purchase;
using Mostrar.Domain.Tax;

namespace Mostrar.Application.Purchase;

// Suppliers (task 3.2, spec §8). Decided 28 Nov 2026: switched off, never deleted; "materials supplied" is a plain note;
// no cost fields (a supplier holds no rates).

public sealed record SupplierListItemDto(
    long Id,
    string Name,
    string? ContactPerson,
    string? Mobile,
    string? City,
    string State,
    int? PaymentTermsDays,
    bool IsActive);

public sealed record SupplierListFilter(bool ShowInactive);

public static class SupplierExport
{
    public static IReadOnlyList<ExportColumn<SupplierListItemDto>> Columns { get; } =
    [
        new("name", "Name", s => s.Name),
        new("contactPerson", "Contact person", s => s.ContactPerson),
        new("mobile", "Mobile", s => s.Mobile),
        new("city", "City", s => s.City),
        new("state", "State", s => s.State),
        new("paymentTermsDays", "Payment terms (days)", s => s.PaymentTermsDays, ExportFormat.Number),
        new("isActive", "Active", s => s.IsActive ? "Yes" : "No"),
    ];
}

public sealed record SupplierDto(
    long Id,
    string Name,
    string? Gstin,
    string? ContactPerson,
    string? Mobile,
    string? Email,
    string? AddressLine1,
    string? AddressLine2,
    string? City,
    string? PinCode,
    string StateCode,
    string State,
    int? PaymentTermsDays,
    string? MaterialsSupplied,
    bool IsActive,
    bool CanEdit,
    int Version);

/// <summary>A supplier (create when <see cref="Version"/> is blank).</summary>
public sealed record SaveSupplierRequest(
    string Name,
    string? Gstin,
    string? ContactPerson,
    string? Mobile,
    string? Email,
    string? AddressLine1,
    string? AddressLine2,
    string? City,
    string? PinCode,
    string StateCode,
    int? PaymentTermsDays,
    string? MaterialsSupplied,
    bool IsActive,
    int? Version);

public interface ISupplierService
{
    Task<PagedResult<SupplierListItemDto>> ListAsync(PageRequest request, SupplierListFilter filter, CancellationToken cancellationToken);

    Task<ExportFile> ExportAsync(PageRequest request, SupplierListFilter filter, string? columns, CancellationToken cancellationToken);

    Task<SupplierDto> GetAsync(long id, CancellationToken cancellationToken);

    Task<SupplierDto> CreateAsync(SaveSupplierRequest request, CancellationToken cancellationToken);

    Task<SupplierDto> UpdateAsync(long id, SaveSupplierRequest request, CancellationToken cancellationToken);
}

public sealed class SaveSupplierRequestValidator : AbstractValidator<SaveSupplierRequest>
{
    public SaveSupplierRequestValidator()
    {
        RuleFor(x => x.Name).NotEmpty().WithMessage("Enter the supplier's name.")
            .MaximumLength(Supplier.NameMaxLength).WithMessage($"Keep it under {Supplier.NameMaxLength} characters.");
        RuleFor(x => x.StateCode).Must(IndianStates.IsValidCode).WithMessage("Choose the state.");
        RuleFor(x => x.Gstin).Must((r, g) => string.IsNullOrWhiteSpace(g) || (Gstin.IsValid(g.Trim().ToUpperInvariant()) && g.Trim().StartsWith(r.StateCode ?? string.Empty, StringComparison.Ordinal)))
            .WithMessage("Enter a valid GSTIN whose first two digits match the state.");
        RuleFor(x => x.Mobile).Must(m => string.IsNullOrWhiteSpace(m) || Domain.Identity.User.TryNormalizeMobile(m) is not null)
            .WithMessage("Enter a 10-digit mobile number.");
        RuleFor(x => x.Email).EmailAddress().When(x => !string.IsNullOrWhiteSpace(x.Email)).WithMessage("Enter a valid email address.")
            .MaximumLength(Supplier.TextMaxLength).WithMessage($"Keep it under {Supplier.TextMaxLength} characters.");
        RuleFor(x => x.PaymentTermsDays).InclusiveBetween(0, Supplier.MaxPaymentDays).When(x => x.PaymentTermsDays is not null)
            .WithMessage($"Enter 0 to {Supplier.MaxPaymentDays} days.");
        RuleFor(x => x.ContactPerson).MaximumLength(Supplier.TextMaxLength).WithMessage($"Keep it under {Supplier.TextMaxLength} characters.");
        RuleFor(x => x.AddressLine1).MaximumLength(Supplier.TextMaxLength).WithMessage($"Keep it under {Supplier.TextMaxLength} characters.");
        RuleFor(x => x.AddressLine2).MaximumLength(Supplier.TextMaxLength).WithMessage($"Keep it under {Supplier.TextMaxLength} characters.");
        RuleFor(x => x.City).MaximumLength(100).WithMessage("Keep it under 100 characters.");
        RuleFor(x => x.PinCode).Matches("^[0-9]{6}$").When(x => !string.IsNullOrWhiteSpace(x.PinCode)).WithMessage("Enter a 6-digit PIN code.");
        RuleFor(x => x.MaterialsSupplied).MaximumLength(Supplier.NotesMaxLength).WithMessage($"Keep it under {Supplier.NotesMaxLength} characters.");
    }
}
