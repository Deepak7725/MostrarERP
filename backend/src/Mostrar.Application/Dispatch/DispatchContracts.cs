using System.Text.Json.Serialization;
using FluentValidation;
using Mostrar.Application.Crm;
using Mostrar.Application.Exporting;
using Mostrar.Application.Paging;
using Mostrar.Domain.Dispatch;

namespace Mostrar.Application.Dispatch;

// Dispatch & installation (task 5.1, spec §9). Decided 29 Nov 2026 with the owner: see Domain/Dispatch. Everything sits on the
// "Dispatch" permission row; status values travel as their keys ("Ready", "Dispatched", "Delivered"; "Planned", "Done").

public sealed record ChallanListItemDto(
    long Id,
    string Number,
    DateOnly ChallanDate,
    string CustomerName,
    long OrderId,
    string OrderNumber,
    int Boxes,
    string? Transporter,
    string? VehicleNumber,
    string Status);

public sealed record ChallanListFilter(string? Status, long? OrderId);

public static class ChallanExport
{
    public static IReadOnlyList<ExportColumn<ChallanListItemDto>> Columns(Func<string, string> statusName) =>
    [
        new("number", "Challan no.", c => c.Number),
        new("challanDate", "Date", c => c.ChallanDate, ExportFormat.Date),
        new("customerName", "Customer", c => c.CustomerName),
        new("orderNumber", "Order", c => c.OrderNumber),
        new("boxes", "Boxes", c => c.Boxes, ExportFormat.Number),
        new("transporter", "Transporter", c => c.Transporter),
        new("vehicleNumber", "Vehicle no.", c => c.VehicleNumber),
        new("status", "Status", c => statusName(c.Status)),
    ];
}

/// <summary>What is on a job card, so the challan says what was sent (task H.2). No prices. <see cref="Unit"/> is the order line's; null when the row was typed. <see cref="OrderLineId"/> is for the PDF's photo only, not sent to the screen.</summary>
public sealed record ChallanComponentDto(string Name, string? Size, string? Finish, int Quantity, string? Unit, [property: JsonIgnore] long? OrderLineId = null);

public sealed record ChallanJobDto(long JobCardId, string Number, string Title, string Status, IReadOnlyList<ChallanComponentDto> Components);

public sealed record ChallanPackageDto(int BoxNumber, string Contents);

/// <summary><c>UnpackedJob</c>: on a Ready challan, a job card on it that was moved back and is no longer packed, so it cannot go (task G.6).</summary>
public sealed record ChallanDto(
    long Id,
    string Number,
    DateOnly ChallanDate,
    long OrderId,
    string OrderNumber,
    long CustomerId,
    string CustomerName,
    long? ShowroomId,
    string DeliverTo,
    string? DeliveryAddress,
    IReadOnlyList<ChallanJobDto> Jobs,
    IReadOnlyList<ChallanPackageDto> Packages,
    string? Transporter,
    string? VehicleNumber,
    string? LrNumber,
    string? DriverPhone,
    string Status,
    DateOnly? DispatchedOn,
    DateOnly? DeliveredOn,
    string? ReceivedBy,
    bool CanEdit,
    bool CanEditTransport,
    bool CanDispatch,
    string? UnpackedJob,
    bool CanDeliver,
    bool CanDelete,
    bool CanPrint,
    int Version);

public sealed record ShowroomOptionDto(long Id, string Name);

/// <summary>
/// What the order's Dispatch tab and the challan form need: the Packed job cards not yet on another challan (plus the ones on
/// <c>challanId</c> when editing), the customer's showrooms, whether a new challan or an installation can be made, and who to meet at the site.
/// </summary>
public sealed record DispatchOptionsDto(
    long OrderId,
    string OrderNumber,
    string CustomerName,
    string OrderStatus,
    bool InstallationRequired,
    long? DefaultShowroomId,
    IReadOnlyList<ShowroomOptionDto> Showrooms,
    IReadOnlyList<ChallanJobDto> PackedJobs,
    int JobsLeft,
    bool CanNewChallan,
    bool CanPlanInstallation,
    string? SiteContactName);

public sealed record SaveChallanRequest(
    long OrderId,
    DateOnly ChallanDate,
    long? ShowroomId,
    IReadOnlyList<long> JobCardIds,
    IReadOnlyList<string> Packages,
    string? Transporter,
    string? VehicleNumber,
    string? LrNumber,
    string? DriverPhone,
    int? Version);

public sealed record ChallanActionRequest(int? Version);

public sealed record DeliverChallanRequest(DateOnly DeliveredOn, string? ReceivedBy, int? Version);

/// <summary>The customer's first mobile and the Dispatch message from Settings → Templates, filled in.</summary>
public sealed record DispatchMessageDto(string? Mobile, string Text);

public sealed record ChallanFile(byte[] Content, string FileName)
{
    public const string ContentType = "application/pdf";
}

public sealed record InstallationListItemDto(
    long Id,
    long OrderId,
    string OrderNumber,
    string CustomerName,
    string? Site,
    DateOnly PlannedDate,
    DateOnly? DoneOn,
    string? DoneBy,
    string Status);

public sealed record InstallationListFilter(string? Status, long? OrderId);

public static class InstallationExport
{
    public static IReadOnlyList<ExportColumn<InstallationListItemDto>> Columns(Func<string, string> statusName) =>
    [
        new("plannedDate", "Planned", i => i.PlannedDate, ExportFormat.Date),
        new("orderNumber", "Order", i => i.OrderNumber),
        new("customerName", "Customer", i => i.CustomerName),
        new("site", "Site", i => i.Site),
        new("doneOn", "Done on", i => i.DoneOn, ExportFormat.Date),
        new("doneBy", "Done by", i => i.DoneBy),
        new("status", "Status", i => statusName(i.Status)),
    ];
}

/// <summary><c>WaitingFor</c>: who can finish a planned visit when this person cannot, for "Waiting for the Owner" (task G.5).</summary>
public sealed record InstallationDto(
    long Id,
    long OrderId,
    string OrderNumber,
    long CustomerId,
    string CustomerName,
    string? Site,
    string? SiteAddress,
    string? SiteContact,
    DateOnly PlannedDate,
    DateOnly? DoneOn,
    string? DoneBy,
    string? Notes,
    string? SignOffName,
    string Status,
    bool CanEdit,
    bool CanMarkDone,
    bool CanDelete,
    string? WaitingFor,
    int Version);

/// <summary><c>OrderId</c> is read only when the installation is planned.</summary>
public sealed record SaveInstallationRequest(long OrderId, DateOnly PlannedDate, string? DoneBy, string? Notes, int? Version);

public sealed record InstallationDoneRequest(DateOnly DoneOn, string? DoneBy, string? SignOffName, string? Notes, int? Version);

public interface IChallanService
{
    Task<PagedResult<ChallanListItemDto>> ListAsync(PageRequest request, ChallanListFilter filter, CancellationToken cancellationToken);

    Task<ExportFile> ExportAsync(PageRequest request, ChallanListFilter filter, string? columns, CancellationToken cancellationToken);

    Task<IReadOnlyList<StatusOptionDto>> StatusesAsync(CancellationToken cancellationToken);

    Task<DispatchOptionsDto> OptionsAsync(long orderId, long? challanId, CancellationToken cancellationToken);

    Task<ChallanDto> GetAsync(long id, CancellationToken cancellationToken);

    Task<ChallanDto> CreateAsync(SaveChallanRequest request, CancellationToken cancellationToken);

    Task<ChallanDto> UpdateAsync(long id, SaveChallanRequest request, CancellationToken cancellationToken);

    Task<ChallanDto> DispatchAsync(long id, ChallanActionRequest request, CancellationToken cancellationToken);

    Task<ChallanDto> DeliverAsync(long id, DeliverChallanRequest request, CancellationToken cancellationToken);

    Task<DispatchMessageDto> MessageAsync(long id, CancellationToken cancellationToken);

    Task DeleteAsync(long id, CancellationToken cancellationToken);

    Task<ChallanFile> PdfAsync(long id, CancellationToken cancellationToken);
}

public interface IInstallationService
{
    Task<PagedResult<InstallationListItemDto>> ListAsync(PageRequest request, InstallationListFilter filter, CancellationToken cancellationToken);

    Task<ExportFile> ExportAsync(PageRequest request, InstallationListFilter filter, string? columns, CancellationToken cancellationToken);

    Task<IReadOnlyList<StatusOptionDto>> StatusesAsync(CancellationToken cancellationToken);

    Task<InstallationDto> GetAsync(long id, CancellationToken cancellationToken);

    Task<InstallationDto> CreateAsync(SaveInstallationRequest request, CancellationToken cancellationToken);

    Task<InstallationDto> UpdateAsync(long id, SaveInstallationRequest request, CancellationToken cancellationToken);

    Task<InstallationDto> MarkDoneAsync(long id, InstallationDoneRequest request, CancellationToken cancellationToken);

    Task DeleteAsync(long id, CancellationToken cancellationToken);
}

public sealed class SaveChallanRequestValidator : AbstractValidator<SaveChallanRequest>
{
    public SaveChallanRequestValidator()
    {
        RuleFor(x => x.ChallanDate).NotEqual(default(DateOnly)).WithMessage("Enter the challan date.");
        RuleFor(x => x.JobCardIds).NotEmpty().WithMessage("Tick at least one packed job card.")
            .Must(j => j is null || j.Count <= DeliveryChallan.MaxJobs).WithMessage($"A challan has at most {DeliveryChallan.MaxJobs} job cards.");
        RuleFor(x => x.Packages).NotNull().Must(p => p is null || p.Count <= DeliveryChallan.MaxPackages)
            .WithMessage($"A challan has at most {DeliveryChallan.MaxPackages} boxes.");
        RuleForEach(x => x.Packages).NotEmpty().WithMessage("Say what is in the box.")
            .MaximumLength(DeliveryChallanPackage.ContentsMaxLength).WithMessage($"Keep it under {DeliveryChallanPackage.ContentsMaxLength} characters.");
        RuleFor(x => x.Transporter).MaximumLength(DeliveryChallan.TransporterMaxLength).WithMessage($"Keep it under {DeliveryChallan.TransporterMaxLength} characters.");
        RuleFor(x => x.VehicleNumber).MaximumLength(DeliveryChallan.VehicleMaxLength).WithMessage($"Keep it under {DeliveryChallan.VehicleMaxLength} characters.");
        RuleFor(x => x.LrNumber).MaximumLength(DeliveryChallan.LrMaxLength).WithMessage($"Keep it under {DeliveryChallan.LrMaxLength} characters.");
    }
}

public sealed class DeliverChallanRequestValidator : AbstractValidator<DeliverChallanRequest>
{
    public DeliverChallanRequestValidator()
    {
        RuleFor(x => x.DeliveredOn).NotEqual(default(DateOnly)).WithMessage("Enter the delivery date.");
        RuleFor(x => x.ReceivedBy).NotEmpty().WithMessage("Enter who received the goods.")
            .MaximumLength(DeliveryChallan.ReceivedByMaxLength).WithMessage($"Keep it under {DeliveryChallan.ReceivedByMaxLength} characters.");
        RuleFor(x => x.Version).NotNull().WithMessage("The version of the record you edited is missing. Reload and try again.");
    }
}

public sealed class SaveInstallationRequestValidator : AbstractValidator<SaveInstallationRequest>
{
    public SaveInstallationRequestValidator()
    {
        RuleFor(x => x.PlannedDate).NotEqual(default(DateOnly)).WithMessage("Enter the planned date.");
        RuleFor(x => x.DoneBy).MaximumLength(Installation.DoneByMaxLength).WithMessage($"Keep it under {Installation.DoneByMaxLength} characters.");
        RuleFor(x => x.Notes).MaximumLength(Installation.NotesMaxLength).WithMessage($"Keep it under {Installation.NotesMaxLength} characters.");
    }
}

public sealed class InstallationDoneRequestValidator : AbstractValidator<InstallationDoneRequest>
{
    public InstallationDoneRequestValidator()
    {
        RuleFor(x => x.DoneOn).NotEqual(default(DateOnly)).WithMessage("Enter the date it was done.");
        RuleFor(x => x.DoneBy).NotEmpty().WithMessage("Enter who fitted it.")
            .MaximumLength(Installation.DoneByMaxLength).WithMessage($"Keep it under {Installation.DoneByMaxLength} characters.");
        RuleFor(x => x.SignOffName).NotEmpty().WithMessage("Enter the name of the person who signed off.")
            .MaximumLength(Installation.SignOffMaxLength).WithMessage($"Keep it under {Installation.SignOffMaxLength} characters.");
        RuleFor(x => x.Notes).MaximumLength(Installation.NotesMaxLength).WithMessage($"Keep it under {Installation.NotesMaxLength} characters.");
        RuleFor(x => x.Version).NotNull().WithMessage("The version of the record you edited is missing. Reload and try again.");
    }
}
