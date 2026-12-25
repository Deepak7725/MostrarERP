using FluentValidation;
using Microsoft.AspNetCore.Mvc;
using Mostrar.Api.Auth;
using Mostrar.Application;
using Mostrar.Application.Sales;
using Mostrar.Application.Validation;
using Mostrar.Domain.Identity;

namespace Mostrar.Api.Controllers;

/// <summary>Customer credit paid back (task H.3), on the Receipts rights. Data scope and the rules are applied by the service.</summary>
[ApiController]
[Route("api/credit-refunds")]
public sealed class CreditRefundsController(ICreditRefundService refunds) : ControllerBase
{
    [HttpGet]
    [HasPermission(Permissions.Receipts, PermissionActions.View)]
    public Task<IReadOnlyList<CreditRefundDto>> List([FromQuery] long customerId, CancellationToken cancellationToken) => refunds.ListAsync(customerId, cancellationToken);

    [HttpPost]
    [HasPermission(Permissions.Receipts, PermissionActions.Create)]
    public async Task<CreditRefundDto> Create(CreateCreditRefundRequest request, [FromServices] IValidator<CreateCreditRefundRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await refunds.CreateAsync(request, cancellationToken);
    }

    /// <summary>Cancels a wrong entry (the Delete right on the Receipts row).</summary>
    [HttpPost("{id:long}/cancel")]
    [HasPermission(Permissions.Receipts, PermissionActions.Delete)]
    public async Task<CreditRefundDto> Cancel(long id, CancelCreditRefundRequest request, [FromServices] IValidator<CancelCreditRefundRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await refunds.CancelAsync(id, request, cancellationToken);
    }
}
