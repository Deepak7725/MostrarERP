using FluentValidation;
using Mostrar.Domain.Numbering;

namespace Mostrar.Application.Numbering;

// Settings → Numbering and the numbering engine (task 0.9, spec §2.5). Numbers never restart (no financial years).

/// <summary>
/// Gives out document numbers. The only way to number a document (CLAUDE.md "Document numbers").
/// Call it after BeginTransactionAsync and save the document in that same transaction:
/// <code>
/// await using var tx = await db.Database.BeginTransactionAsync(ct);
/// quotation.SetNumber(await numbering.NextAsync(DocumentType.Quotation, quotation.BranchId, ct));
/// await db.SaveChangesAsync(ct);
/// await tx.CommitAsync(ct);
/// </code>
/// The counter row stays locked until the transaction ends, so two saves at the same moment never get the same
/// number, and a save that fails gives its number back (no gaps from failed saves, spec §0).
/// </summary>
public interface INumberingService
{
    /// <summary>
    /// The next number for <paramref name="documentType"/>. <paramref name="branchId"/> is the document's branch:
    /// needed when the series counts per branch or its format has {BR}. Throws when no transaction is open.
    /// </summary>
    Task<string> NextAsync(DocumentType documentType, long? branchId, CancellationToken cancellationToken);
}

/// <summary>One document type's numbering, as shown on the Numbering screen.</summary>
/// <param name="Type">The document type key, for example "Quotation" (used in the URL).</param>
/// <param name="Counters">The shared counter, or one per active branch when <paramref name="PerBranch"/> is on.</param>
public sealed record NumberSeriesDto(string Type, string Name, string Format, bool PerBranch, IReadOnlyList<NumberCounterDto> Counters, int Version);

/// <param name="BranchId">Null for the counter shared by all branches.</param>
/// <param name="NextExample">The number the next document will get, for example "QT/0001".</param>
public sealed record NumberCounterDto(long? BranchId, string? BranchName, string? BranchCode, long NextNumber, long? LastUsed, string NextExample, int Version);

/// <param name="NextNumbers">Only counters whose next number changes; Owner only.</param>
public sealed record SaveNumberSeriesRequest(string Format, bool PerBranch, IReadOnlyList<SetNextNumberRequest>? NextNumbers, int? Version);

/// <param name="BranchId">Null for the shared counter.</param>
public sealed record SetNextNumberRequest(long? BranchId, long NextNumber, int Version);

public interface INumberingSettingsService
{
    /// <summary>All 12 document types in the spec's order (missing rows are created with the starting formats).</summary>
    Task<IReadOnlyList<NumberSeriesDto>> ListAsync(CancellationToken cancellationToken);

    /// <summary>Changes the format and the per-branch switch; next numbers only for a full-access (Owner) user (403 otherwise).</summary>
    Task<NumberSeriesDto> SaveAsync(DocumentType documentType, SaveNumberSeriesRequest request, CancellationToken cancellationToken);
}

public static class DocumentTypeNames
{
    public static string Of(DocumentType type) => type switch
    {
        DocumentType.Lead => "Lead",
        DocumentType.Customer => "Customer",
        DocumentType.ShopDesign => "Shop design",
        DocumentType.Quotation => "Quotation",
        DocumentType.SalesOrder => "Sales order",
        DocumentType.JobCard => "Job card",
        DocumentType.DeliveryChallan => "Delivery challan",
        DocumentType.Invoice => "Invoice",
        DocumentType.Receipt => "Receipt",
        DocumentType.CreditNote => "Credit note",
        DocumentType.PurchaseOrder => "Purchase order",
        DocumentType.GoodsReceipt => "Goods receipt",
        DocumentType.SupplierPayment => "Supplier payment",
        _ => type.ToString(),
    };
}

public sealed class SaveNumberSeriesRequestValidator : AbstractValidator<SaveNumberSeriesRequest>
{
    public SaveNumberSeriesRequestValidator()
    {
        RuleFor(x => x.Format).Custom((format, context) =>
        {
            var error = NumberFormat.Check(format, context.InstanceToValidate.PerBranch);
            if (error is not null)
            {
                context.AddFailure(error);
            }
        });
        RuleFor(x => x.Version).NotNull().WithMessage("The version of the record you edited is missing. Reload and try again.");
        RuleForEach(x => x.NextNumbers).ChildRules(next =>
            next.RuleFor(n => n.NextNumber)
                .InclusiveBetween(1, NumberFormat.MaxNumber).WithMessage("Enter a whole number from 1 to 999999999."));
    }
}
