using FluentValidation;
using Mostrar.Application.Crm;
using Mostrar.Application.Exporting;
using Mostrar.Application.Paging;
using Mostrar.Domain.Production;

namespace Mostrar.Application.Production;

// Job cards (task 2.3, spec §7). Decided 28 Nov 2026 with the owner: see Domain/Production/JobCard.
// Status values travel as their keys ("Open", "InProduction"…), the same keys Settings → Workflow renames.

/// <summary>One row of the Job cards list.</summary>
public sealed record JobCardListItemDto(
    long Id,
    string Number,
    string Title,
    long OrderId,
    string OrderNumber,
    string CustomerName,
    DateOnly TargetDate,
    string Status);

/// <summary>Filters of the Job cards list. <see cref="Status"/>: a status key or blank/"all".</summary>
public sealed record JobCardListFilter(string? Status, long? OrderId);

public static class JobCardListFilters
{
    public const string All = "all";
}

public static class JobCardExport
{
    public static IReadOnlyList<ExportColumn<JobCardListItemDto>> Columns(Func<string, string> statusName) =>
    [
        new("number", "Job card no.", j => j.Number),
        new("title", "Title", j => j.Title),
        new("customerName", "Customer", j => j.CustomerName),
        new("orderNumber", "Order", j => j.OrderNumber),
        new("targetDate", "Target date", j => j.TargetDate, ExportFormat.Date),
        new("status", "Status", j => statusName(j.Status)),
    ];
}

public sealed record JobCardComponentDto(string Name, string? Size, int Quantity, string? Material, string? Finish, string? Notes);

public sealed record JobCardStageDto(string Name, decimal PlannedDays);

/// <summary>A job card as its page shows it, with what the person may do next.</summary>
public sealed record JobCardDto(
    long Id,
    string Number,
    string Title,
    long OrderId,
    string OrderNumber,
    string OrderStatus,
    long CustomerId,
    string CustomerName,
    string? Showroom,
    DateOnly TargetDate,
    string? Notes,
    string Status,
    string? AssignedTo,
    IReadOnlyList<JobCardComponentDto> Components,
    IReadOnlyList<JobCardStageDto> Stages,
    DateTime CreatedAtUtc,
    string? CreatedBy,
    bool CanEdit,
    bool CanDelete,
    int Version);

/// <summary>What a new card starts with: the target date is the order's promised date minus the last stage's days (never before today).</summary>
public sealed record JobCardDefaultsDto(DateOnly TargetDate);

public sealed record JobCardOptionsDto(IReadOnlyList<StatusOptionDto> Statuses);

public sealed record JobCardComponentRequest(string? Name, string? Size, int Quantity, string? Material, string? Finish, string? Notes);

public sealed record CreateJobCardRequest(long OrderId, string? Title, DateOnly TargetDate, string? Notes, IReadOnlyList<JobCardComponentRequest>? Components);

public sealed record SaveJobCardRequest(string? Title, DateOnly TargetDate, string? Notes, IReadOnlyList<JobCardComponentRequest>? Components, int? Version);

public sealed record JobCardFile(byte[] Content, string FileName)
{
    public const string ContentType = "application/pdf";
}

public interface IJobCardService
{
    Task<PagedResult<JobCardListItemDto>> ListAsync(PageRequest request, JobCardListFilter filter, CancellationToken cancellationToken);

    Task<ExportFile> ExportAsync(PageRequest request, JobCardListFilter filter, string? columns, CancellationToken cancellationToken);

    Task<JobCardOptionsDto> OptionsAsync(CancellationToken cancellationToken);

    Task<JobCardDefaultsDto> DefaultsAsync(long orderId, CancellationToken cancellationToken);

    Task<JobCardDto> GetAsync(long id, CancellationToken cancellationToken);

    /// <summary>Makes a card on a Confirmed or In production order: number, components and the stages copied from Settings, in one transaction.</summary>
    Task<JobCardDto> CreateAsync(CreateJobCardRequest request, CancellationToken cancellationToken);

    /// <summary>Changes an Open card; the components list replaces the old one.</summary>
    Task<JobCardDto> UpdateAsync(long id, SaveJobCardRequest request, CancellationToken cancellationToken);

    /// <summary>Deletes an Open card (its number is not reused).</summary>
    Task DeleteAsync(long id, int? version, CancellationToken cancellationToken);

    /// <summary>The A4 workshop copy (no prices).</summary>
    Task<JobCardFile> PdfAsync(long id, CancellationToken cancellationToken);
}

public sealed class JobCardComponentRequestValidator : AbstractValidator<JobCardComponentRequest>
{
    public JobCardComponentRequestValidator()
    {
        RuleFor(x => x.Name).NotEmpty().WithMessage("Enter the component name.")
            .MaximumLength(JobCardComponent.NameMaxLength).WithMessage($"Keep it under {JobCardComponent.NameMaxLength} characters.");
        RuleFor(x => x.Size).MaximumLength(JobCardComponent.SizeMaxLength).WithMessage($"Keep it under {JobCardComponent.SizeMaxLength} characters.");
        RuleFor(x => x.Quantity).InclusiveBetween(1, JobCardComponent.MaxQuantity).WithMessage("Enter a quantity of 1 or more.");
        RuleFor(x => x.Material).MaximumLength(JobCardComponent.TextMaxLength).WithMessage($"Keep it under {JobCardComponent.TextMaxLength} characters.");
        RuleFor(x => x.Finish).MaximumLength(JobCardComponent.TextMaxLength).WithMessage($"Keep it under {JobCardComponent.TextMaxLength} characters.");
        RuleFor(x => x.Notes).MaximumLength(JobCardComponent.NotesMaxLength).WithMessage($"Keep it under {JobCardComponent.NotesMaxLength} characters.");
    }
}

public sealed class CreateJobCardRequestValidator : AbstractValidator<CreateJobCardRequest>
{
    public CreateJobCardRequestValidator()
    {
        RuleFor(x => x.OrderId).GreaterThan(0).WithMessage("Choose the order.");
        RuleFor(x => x.Title).NotEmpty().WithMessage("Enter a title, for example Counter 1, main showcase.")
            .MaximumLength(JobCard.TitleMaxLength).WithMessage($"Keep it under {JobCard.TitleMaxLength} characters.");
        RuleFor(x => x.TargetDate).NotEqual(default(DateOnly)).WithMessage("Enter the target date.");
        RuleFor(x => x.Notes).MaximumLength(JobCard.NotesMaxLength).WithMessage($"Keep it under {JobCard.NotesMaxLength} characters.");
        RuleFor(x => x.Components).NotEmpty().WithMessage("Add at least one component.");
        RuleFor(x => x.Components).Must(c => c is null || c.Count <= JobCard.MaxComponents)
            .WithMessage($"A job card can have up to {JobCard.MaxComponents} components.");
        RuleForEach(x => x.Components).SetValidator(new JobCardComponentRequestValidator());
    }
}

public sealed class SaveJobCardRequestValidator : AbstractValidator<SaveJobCardRequest>
{
    public SaveJobCardRequestValidator()
    {
        RuleFor(x => x.Title).NotEmpty().WithMessage("Enter a title, for example Counter 1, main showcase.")
            .MaximumLength(JobCard.TitleMaxLength).WithMessage($"Keep it under {JobCard.TitleMaxLength} characters.");
        RuleFor(x => x.TargetDate).NotEqual(default(DateOnly)).WithMessage("Enter the target date.");
        RuleFor(x => x.Notes).MaximumLength(JobCard.NotesMaxLength).WithMessage($"Keep it under {JobCard.NotesMaxLength} characters.");
        RuleFor(x => x.Components).NotEmpty().WithMessage("Add at least one component.");
        RuleFor(x => x.Components).Must(c => c is null || c.Count <= JobCard.MaxComponents)
            .WithMessage($"A job card can have up to {JobCard.MaxComponents} components.");
        RuleForEach(x => x.Components).SetValidator(new JobCardComponentRequestValidator());
        RuleFor(x => x.Version).NotNull().WithMessage("The version of the record you edited is missing. Reload and try again.");
    }
}
