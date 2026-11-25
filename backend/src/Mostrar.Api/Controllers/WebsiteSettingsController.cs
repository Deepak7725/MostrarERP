using FluentValidation;
using Microsoft.AspNetCore.Mvc;
using Mostrar.Api.Auth;
using Mostrar.Application;
using Mostrar.Application.Validation;
using Mostrar.Application.Website;
using Mostrar.Domain.Identity;

namespace Mostrar.Api.Controllers;

/// <summary>
/// Settings → Website, task 1.5 part (who gets website leads, the enquiry key). On the "Company and branches" row, so it
/// keeps working when the optional Website showcase module is switched off (decided 25 Nov 2026).
/// </summary>
[ApiController]
[Route("api/settings/website")]
public sealed class WebsiteSettingsController(IWebsiteSettingsService website) : ControllerBase
{
    [HttpGet]
    [HasPermission(Permissions.SettingsCompany, PermissionActions.View)]
    public Task<WebsiteSettingsDto> Get(CancellationToken cancellationToken) => website.GetAsync(cancellationToken);

    [HttpPut]
    [HasPermission(Permissions.SettingsCompany, PermissionActions.Edit)]
    public async Task<WebsiteSettingsDto> Save(SaveWebsiteSettingsRequest request, [FromServices] IValidator<SaveWebsiteSettingsRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await website.SaveAsync(request, cancellationToken);
    }

    [HttpPost("enquiry-key")]
    [HasPermission(Permissions.SettingsCompany, PermissionActions.Edit)]
    public Task<WebsiteSettingsDto> NewEnquiryKey(CancellationToken cancellationToken) => website.NewEnquiryKeyAsync(cancellationToken);
}
