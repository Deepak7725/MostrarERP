using FluentValidation;
using Microsoft.AspNetCore.Mvc;
using Mostrar.Api.Auth;
using Mostrar.Application;
using Mostrar.Application.Errors;
using Mostrar.Application.Paging;
using Mostrar.Application.Settings;
using Mostrar.Application.Validation;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Masters;

namespace Mostrar.Api.Controllers;

/// <summary>Settings → Tax: GST rates, HSN/SAC codes and rounding (task 0.10, spec §2.6).</summary>
[ApiController]
[Route("api/settings/tax")]
public sealed class TaxSettingsController(ITaxSettingsService tax) : ControllerBase
{
    [HttpGet("rates")]
    [HasPermission(Permissions.SettingsMasters, PermissionActions.View)]
    public Task<IReadOnlyList<TaxRateDto>> Rates(CancellationToken cancellationToken) => tax.ListRatesAsync(cancellationToken);

    [HttpPost("rates")]
    [HasPermission(Permissions.SettingsMasters, PermissionActions.Create)]
    public async Task<TaxRateDto> CreateRate(SaveTaxRateRequest request, [FromServices] IValidator<SaveTaxRateRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await tax.CreateRateAsync(request, cancellationToken);
    }

    [HttpPut("rates/{id:long}")]
    [HasPermission(Permissions.SettingsMasters, PermissionActions.Edit)]
    public async Task<TaxRateDto> UpdateRate(long id, SaveTaxRateRequest request, [FromServices] IValidator<SaveTaxRateRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await tax.UpdateRateAsync(id, request, cancellationToken);
    }

    [HttpDelete("rates/{id:long}")]
    [HasPermission(Permissions.SettingsMasters, PermissionActions.Delete)]
    public async Task<IActionResult> DeleteRate(long id, CancellationToken cancellationToken)
    {
        await tax.DeleteRateAsync(id, cancellationToken);
        return NoContent();
    }

    [HttpGet("hsn")]
    [HasPermission(Permissions.SettingsMasters, PermissionActions.View)]
    public Task<PagedResult<HsnCodeDto>> Hsn([FromQuery] PageRequest request, [FromQuery] bool includeInactive, CancellationToken cancellationToken) =>
        tax.ListHsnAsync(request, new HsnListFilter(includeInactive), cancellationToken);

    [HttpPost("hsn")]
    [HasPermission(Permissions.SettingsMasters, PermissionActions.Create)]
    public async Task<HsnCodeDto> CreateHsn(SaveHsnCodeRequest request, [FromServices] IValidator<SaveHsnCodeRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await tax.CreateHsnAsync(request, cancellationToken);
    }

    [HttpPut("hsn/{id:long}")]
    [HasPermission(Permissions.SettingsMasters, PermissionActions.Edit)]
    public async Task<HsnCodeDto> UpdateHsn(long id, SaveHsnCodeRequest request, [FromServices] IValidator<SaveHsnCodeRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await tax.UpdateHsnAsync(id, request, cancellationToken);
    }

    [HttpDelete("hsn/{id:long}")]
    [HasPermission(Permissions.SettingsMasters, PermissionActions.Delete)]
    public async Task<IActionResult> DeleteHsn(long id, CancellationToken cancellationToken)
    {
        await tax.DeleteHsnAsync(id, cancellationToken);
        return NoContent();
    }

    [HttpGet("rounding")]
    [HasPermission(Permissions.SettingsMasters, PermissionActions.View)]
    public Task<RoundingDto> Rounding(CancellationToken cancellationToken) => tax.GetRoundingAsync(cancellationToken);

    [HttpPut("rounding")]
    [HasPermission(Permissions.SettingsMasters, PermissionActions.Edit)]
    public async Task<RoundingDto> SaveRounding(SaveRoundingRequest request, [FromServices] IValidator<SaveRoundingRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await tax.SaveRoundingAsync(request, cancellationToken);
    }
}

/// <summary>Settings → Lists: units, finishes, lead sources… (task 0.10, spec §2.7). {list} is a list key such as "LeadSource".</summary>
[ApiController]
[Route("api/settings/lists")]
public sealed class MasterListsController(IMasterListService lists) : ControllerBase
{
    [HttpGet]
    [HasPermission(Permissions.SettingsMasters, PermissionActions.View)]
    public Task<IReadOnlyList<MasterListDto>> Lists(CancellationToken cancellationToken) => lists.ListsAsync(cancellationToken);

    [HttpGet("{list}/items")]
    [HasPermission(Permissions.SettingsMasters, PermissionActions.View)]
    public Task<IReadOnlyList<MasterItemDto>> Items(string list, [FromQuery] string? search, [FromQuery] bool includeInactive, CancellationToken cancellationToken) =>
        lists.ItemsAsync(Parse(list), search, includeInactive, cancellationToken);

    [HttpPost("{list}/items")]
    [HasPermission(Permissions.SettingsMasters, PermissionActions.Create)]
    public async Task<MasterItemDto> Create(string list, SaveMasterItemRequest request, [FromServices] IValidator<SaveMasterItemRequest> validator, CancellationToken cancellationToken)
    {
        var key = Parse(list);
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await lists.CreateAsync(key, request, cancellationToken);
    }

    [HttpPut("{list}/items/{id:long}")]
    [HasPermission(Permissions.SettingsMasters, PermissionActions.Edit)]
    public async Task<MasterItemDto> Update(string list, long id, SaveMasterItemRequest request, [FromServices] IValidator<SaveMasterItemRequest> validator, CancellationToken cancellationToken)
    {
        var key = Parse(list);
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await lists.UpdateAsync(key, id, request, cancellationToken);
    }

    [HttpDelete("{list}/items/{id:long}")]
    [HasPermission(Permissions.SettingsMasters, PermissionActions.Delete)]
    public async Task<IActionResult> Delete(string list, long id, CancellationToken cancellationToken)
    {
        await lists.DeleteAsync(Parse(list), id, cancellationToken);
        return NoContent();
    }

    [HttpPost("{list}/items/{id:long}/move")]
    [HasPermission(Permissions.SettingsMasters, PermissionActions.Edit)]
    public async Task<IReadOnlyList<MasterItemDto>> Move(string list, long id, MoveMasterItemRequest request, [FromServices] IValidator<MoveMasterItemRequest> validator, CancellationToken cancellationToken)
    {
        var key = Parse(list);
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await lists.MoveAsync(key, id, request, cancellationToken);
    }

    private static MasterList Parse(string list) =>
        MasterLists.TryParse(list, out var key) ? key : throw new NotFoundException("That list was not found.");
}
