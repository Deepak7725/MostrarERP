using FluentValidation;
using Microsoft.AspNetCore.Mvc;
using Mostrar.Api.Auth;
using Mostrar.Application;
using Mostrar.Application.Errors;
using Mostrar.Application.Numbering;
using Mostrar.Application.Validation;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Numbering;

namespace Mostrar.Api.Controllers;

/// <summary>Settings → Numbering (task 0.9, spec §2.5): one number series per document type.</summary>
[ApiController]
[Route("api/settings/numbering")]
public sealed class NumberingController(INumberingSettingsService numbering) : ControllerBase
{
    [HttpGet]
    [HasPermission(Permissions.SettingsNumbering, PermissionActions.View)]
    public Task<IReadOnlyList<NumberSeriesDto>> List(CancellationToken cancellationToken) => numbering.ListAsync(cancellationToken);

    /// <summary>Saves the format and the per-branch switch. Next numbers: Owner only, never at or below the last number used.</summary>
    [HttpPut("{type}")]
    [HasPermission(Permissions.SettingsNumbering, PermissionActions.Edit)]
    public async Task<NumberSeriesDto> Save(
        string type,
        SaveNumberSeriesRequest request,
        [FromServices] IValidator<SaveNumberSeriesRequest> validator,
        CancellationToken cancellationToken)
    {
        if (!Enum.TryParse<DocumentType>(type, ignoreCase: true, out var documentType) || !Enum.IsDefined(documentType)
            || int.TryParse(type, out _))
        {
            throw new NotFoundException("That document type was not found.");
        }

        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await numbering.SaveAsync(documentType, request, cancellationToken);
    }
}
