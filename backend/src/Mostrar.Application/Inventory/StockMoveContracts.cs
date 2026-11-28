using FluentValidation;
using Mostrar.Application.Authorization;
using Mostrar.Domain.Inventory;

namespace Mostrar.Application.Inventory;

// Issue / return to a job card and stock adjustment (task 3.4, spec §8). Decided 28 Nov 2026: no issue document or number; each
// line goes straight into the stock ledger with the job card on it. Issue/return need Edit on Materials; adjustment is Owner only
// with a reason. Issue while the job is not Packed or Done; return also while Packed. A return cannot exceed the job's net
// issued quantity and goes back at the job's own average issue rate. Negative stock follows Settings → Workflow.

/// <param name="Issued">Total issued to the job.</param>
/// <param name="Returned">Total returned from the job.</param>
/// <param name="Cost">Net cost on the job (issued × rate − returned × rate).</param>
public sealed record JobMaterialLineDto(
    long MaterialId,
    string Code,
    string Name,
    string Unit,
    decimal Issued,
    decimal Returned,
    decimal Net,
    [property: CostField] decimal Cost);

/// <summary>An active material that can be issued, with its stock now.</summary>
public sealed record IssueChoiceDto(long Id, string Code, string Name, string Unit, decimal StockOnHand);

public sealed record JobMaterialsDto(
    IReadOnlyList<JobMaterialLineDto> Lines,
    [property: CostField] decimal TotalCost,
    bool CanIssue,
    bool CanReturn,
    IReadOnlyList<IssueChoiceDto> Choices);

public sealed record StockMoveLineRequest(long MaterialId, decimal Quantity);

/// <summary>Issue to or return from a job card: one or more materials, each once.</summary>
public sealed record JobStockMoveRequest(IReadOnlyList<StockMoveLineRequest> Lines, string? Note);

/// <param name="Quantity">Above 0: stock added; below 0: stock removed.</param>
/// <param name="Rate">Only for stock added; blank = the current average cost.</param>
public sealed record StockAdjustmentRequest(decimal Quantity, decimal? Rate, string Reason);

public interface IStockMoveService
{
    Task<JobMaterialsDto> JobMaterialsAsync(long jobCardId, CancellationToken cancellationToken);

    Task<JobMaterialsDto> IssueAsync(long jobCardId, JobStockMoveRequest request, CancellationToken cancellationToken);

    Task<JobMaterialsDto> ReturnAsync(long jobCardId, JobStockMoveRequest request, CancellationToken cancellationToken);

    Task AdjustAsync(long materialId, StockAdjustmentRequest request, CancellationToken cancellationToken);
}

public sealed class JobStockMoveRequestValidator : AbstractValidator<JobStockMoveRequest>
{
    public JobStockMoveRequestValidator()
    {
        RuleFor(x => x.Lines).NotEmpty().WithMessage("Add at least one material.")
            .Must(l => l is null || l.Select(x => x.MaterialId).Distinct().Count() == l.Count).WithMessage("Each material only once.");
        RuleForEach(x => x.Lines).ChildRules(line =>
        {
            line.RuleFor(l => l.MaterialId).GreaterThan(0).WithMessage("Choose the material.");
            line.RuleFor(l => l.Quantity).GreaterThan(0m).WithMessage("Enter a quantity above 0.")
                .LessThanOrEqualTo(Material.MaxQuantity).WithMessage("That quantity is too large.")
                .Must(q => decimal.Round(q, 3) == q).WithMessage("Use at most three decimals.");
        });
        RuleFor(x => x.Note).MaximumLength(StockMovement.NoteMaxLength).WithMessage($"Keep it under {StockMovement.NoteMaxLength} characters.");
    }
}

public sealed class StockAdjustmentRequestValidator : AbstractValidator<StockAdjustmentRequest>
{
    public StockAdjustmentRequestValidator()
    {
        RuleFor(x => x.Quantity).NotEqual(0m).WithMessage("Enter the quantity to add or remove.")
            .InclusiveBetween(-Material.MaxQuantity, Material.MaxQuantity).WithMessage("That quantity is too large.")
            .Must(q => decimal.Round(q, 3) == q).WithMessage("Use at most three decimals.");
        RuleFor(x => x.Rate!.Value).InclusiveBetween(0m, Material.MaxRate).When(x => x.Rate is not null).WithMessage("Enter a rate of 0 or more.")
            .Must(r => decimal.Round(r, 2) == r).When(x => x.Rate is not null).WithMessage("Use at most two decimals.");
        RuleFor(x => x.Reason).NotEmpty().WithMessage("Enter the reason.")
            .MaximumLength(StockMovement.NoteMaxLength).WithMessage($"Keep it under {StockMovement.NoteMaxLength} characters.");
    }
}
