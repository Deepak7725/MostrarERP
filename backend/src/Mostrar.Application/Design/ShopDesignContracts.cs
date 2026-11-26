using FluentValidation;
using Mostrar.Application.Crm;
using Mostrar.Application.Exporting;
using Mostrar.Application.Paging;
using Mostrar.Domain.Design;

namespace Mostrar.Application.Design;

// Shop designs (task D.2, docs/06 §3–4). Decided 26 Nov 2026 with the owner: see Domain/Design/ShopDesign.
// Status values travel as their keys ("Draft", "Superseded"), opening types as their names ("Door", "Entrance"…).

public sealed record ShopDesignListItemDto(
    long Id,
    string Number,
    string Revision,
    string FloorName,
    string PartyName,
    bool IsLead,
    string? AssignedTo,
    int WallCount,
    DateTime UpdatedAtUtc,
    string Status);

/// <summary><see cref="Status"/>: a status key, "current" (default: all but Superseded) or "all".</summary>
public sealed record ShopDesignListFilter(string? Status, long? AssignedToId, long? CustomerId, long? LeadId);

public static class ShopDesignExport
{
    public static IReadOnlyList<ExportColumn<ShopDesignListItemDto>> Columns(Func<string, string> statusName) =>
    [
        new("number", "Design no.", d => d.Number),
        new("revision", "Revision", d => d.Revision),
        new("floorName", "Floor", d => d.FloorName),
        new("partyName", "Customer / lead", d => d.PartyName),
        new("assignedTo", "Salesperson", d => d.AssignedTo),
        new("wallCount", "Walls", d => d.WallCount, ExportFormat.Number),
        new("updatedAtUtc", "Last saved", d => d.UpdatedAtUtc, ExportFormat.DateTime),
        new("status", "Status", d => statusName(d.Status)),
    ];
}

public sealed record ShopOpeningDto(long Id, string Type, string? Name, int FromLeftMm, int WidthMm, int FromFloorMm, int? HeightMm);

public sealed record ShopWallDto(long Id, string Name, int LengthMm, int HeightMm, int CornerDegrees, IReadOnlyList<ShopOpeningDto> Openings);

public sealed record ShopDesignRevisionDto(long Id, string Revision, string Status, DateTime UpdatedAtUtc);

public sealed record ShopDesignDto(
    long Id,
    string Number,
    string Revision,
    long? CustomerId,
    long? LeadId,
    string PartyName,
    string? PartyCode,
    long? ShowroomId,
    string? Showroom,
    string FloorName,
    long AssignedToId,
    string? AssignedTo,
    string? Notes,
    string Status,
    IReadOnlyList<ShopWallDto> Walls,
    IReadOnlyList<ShopDesignRevisionDto> Revisions,
    DateTime CreatedAtUtc,
    string? CreatedBy,
    DateTime UpdatedAtUtc,
    bool CanEdit,
    bool CanDelete,
    bool CanRevise,
    int Version);

/// <summary><see cref="Id"/> null = a new opening.</summary>
public sealed record SaveShopOpeningRequest(long? Id, string Type, string? Name, int FromLeftMm, int WidthMm, int FromFloorMm, int? HeightMm);

/// <summary><see cref="Id"/> null = a new wall. Walls are saved in the order sent.</summary>
public sealed record SaveShopWallRequest(long? Id, string Name, int LengthMm, int HeightMm, int CornerDegrees, IReadOnlyList<SaveShopOpeningRequest> Openings);

/// <summary>Create: <see cref="CustomerId"/> or <see cref="LeadId"/>. Update: those two are ignored; <see cref="Version"/> is needed.</summary>
public sealed record SaveShopDesignRequest(
    long? CustomerId,
    long? LeadId,
    long? ShowroomId,
    string FloorName,
    long? AssignedToId,
    string? Notes,
    IReadOnlyList<SaveShopWallRequest> Walls,
    int? Version);

public sealed record ShopDesignActionRequest(int? Version);

/// <param name="CanAssign">False for people who see only their own designs.</param>
public sealed record ShopDesignOptionsDto(IReadOnlyList<OptionDto> People, IReadOnlyList<StatusOptionDto> Statuses, bool CanAssign);

public interface IShopDesignService
{
    Task<PagedResult<ShopDesignListItemDto>> ListAsync(PageRequest request, ShopDesignListFilter filter, CancellationToken cancellationToken);

    Task<ExportFile> ExportAsync(PageRequest request, ShopDesignListFilter filter, string? columns, CancellationToken cancellationToken);

    Task<ShopDesignOptionsDto> OptionsAsync(CancellationToken cancellationToken);

    Task<ShopDesignDto> GetAsync(long id, CancellationToken cancellationToken);

    /// <summary>Revision A with its walls; a New or Contacted lead moves to Requirement taken.</summary>
    Task<ShopDesignDto> CreateAsync(SaveShopDesignRequest request, CancellationToken cancellationToken);

    Task<ShopDesignDto> UpdateAsync(long id, SaveShopDesignRequest request, CancellationToken cancellationToken);

    /// <summary>Copies this Draft into the next letter and returns it; this one becomes Superseded.</summary>
    Task<ShopDesignDto> NewRevisionAsync(long id, ShopDesignActionRequest request, CancellationToken cancellationToken);

    /// <summary>Only the newest revision while it is a Draft; the one before it becomes the Draft again.</summary>
    Task DeleteAsync(long id, CancellationToken cancellationToken);
}

public sealed class SaveShopDesignRequestValidator : AbstractValidator<SaveShopDesignRequest>
{
    public SaveShopDesignRequestValidator()
    {
        RuleFor(x => x.FloorName).NotEmpty().WithMessage("Enter the floor, for example First floor.")
            .MaximumLength(ShopDesign.FloorNameMaxLength).WithMessage($"Keep it under {ShopDesign.FloorNameMaxLength} characters.");
        RuleFor(x => x.Notes).MaximumLength(ShopDesign.NotesMaxLength).WithMessage($"Keep it under {ShopDesign.NotesMaxLength} characters.");
        RuleFor(x => x.Walls).NotNull().Must(w => w.Count <= ShopDesign.MaxWalls).WithMessage($"A design has at most {ShopDesign.MaxWalls} walls.");
        RuleForEach(x => x.Walls).ChildRules(wall =>
        {
            wall.RuleFor(w => w.Name).NotEmpty().WithMessage("Enter the wall's name.")
                .MaximumLength(ShopWall.NameMaxLength).WithMessage($"Keep it under {ShopWall.NameMaxLength} characters.");
            wall.RuleFor(w => w.LengthMm).InclusiveBetween(1, ShopWall.MaxLengthMm).WithMessage("Enter the length in mm.");
            wall.RuleFor(w => w.HeightMm).InclusiveBetween(1, ShopWall.MaxHeightMm).WithMessage("Enter the height in mm.");
            wall.RuleFor(w => w.CornerDegrees).InclusiveBetween(1, 359).WithMessage("Enter a corner angle from 1 to 359.");
            wall.RuleFor(w => w.Openings).NotNull().Must(o => o.Count <= ShopWall.MaxOpenings)
                .WithMessage($"A wall has at most {ShopWall.MaxOpenings} openings.");
            wall.RuleForEach(w => w.Openings).ChildRules(opening =>
            {
                opening.RuleFor(o => o.Type).Must(t => Enum.TryParse<OpeningType>(t, ignoreCase: false, out var v) && Enum.IsDefined(v))
                    .WithMessage("Choose the type of opening.");
                opening.RuleFor(o => o.Name).MaximumLength(ShopOpening.NameMaxLength).WithMessage($"Keep it under {ShopOpening.NameMaxLength} characters.");
                opening.RuleFor(o => o.FromLeftMm).GreaterThanOrEqualTo(0).WithMessage("Enter the mm from the wall's left end.");
                opening.RuleFor(o => o.WidthMm).GreaterThanOrEqualTo(1).WithMessage("Enter the width in mm.");
                opening.RuleFor(o => o.FromFloorMm).GreaterThanOrEqualTo(0).WithMessage("Enter the mm from the floor.");
                opening.RuleFor(o => o.HeightMm).GreaterThanOrEqualTo(1).When(o => o.HeightMm is not null).WithMessage("Enter the height in mm, or leave it blank.");
            });
            wall.RuleForEach(w => w.Openings)
                .Must((w, o) => o.FromLeftMm + o.WidthMm <= w.LengthMm).WithMessage("The opening runs past the end of the wall.")
                .Must((w, o) => (o.HeightMm is { } h ? o.FromFloorMm + h : o.FromFloorMm + 1) <= w.HeightMm).WithMessage("The opening is taller than the wall.")
                .Must((w, o) => !w.Openings.Any(other => !ReferenceEquals(other, o) && ShopOpening.Overlap(Box(o, w), Box(other, w))))
                .WithMessage("This opening overlaps another one on the same wall.");
        });
    }

    private static (int Left, int Width, int Floor, int Top) Box(SaveShopOpeningRequest o, SaveShopWallRequest wall) =>
        (o.FromLeftMm, o.WidthMm, o.FromFloorMm, o.HeightMm is { } h ? o.FromFloorMm + h : wall.HeightMm);
}

public sealed class ShopDesignActionRequestValidator : AbstractValidator<ShopDesignActionRequest>
{
    public ShopDesignActionRequestValidator() =>
        RuleFor(x => x.Version).NotNull().WithMessage("The version of the record you edited is missing. Reload and try again.");
}
