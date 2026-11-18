using FluentValidation;
using Microsoft.AspNetCore.Mvc;
using Mostrar.Api.Auth;
using Mostrar.Application;
using Mostrar.Application.Errors;
using Mostrar.Application.Paging;
using Mostrar.Application.Settings;
using Mostrar.Application.Validation;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Organisation;

namespace Mostrar.Api.Controllers;

/// <summary>Settings → Company: profile, logo, signature, bank accounts (task 0.7, spec §2.1).</summary>
[ApiController]
[Route("api/settings/company")]
public sealed class CompanySettingsController(ICompanySettingsService company) : ControllerBase
{
    [HttpGet]
    [HasPermission(Permissions.SettingsCompany, PermissionActions.View)]
    public Task<CompanyProfileDto> Get(CancellationToken cancellationToken) => company.GetProfileAsync(cancellationToken);

    [HttpPut]
    [HasPermission(Permissions.SettingsCompany, PermissionActions.Edit)]
    public async Task<CompanyProfileDto> Update(
        UpdateCompanyProfileRequest request,
        [FromServices] IValidator<UpdateCompanyProfileRequest> validator,
        CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await company.UpdateProfileAsync(request, cancellationToken);
    }

    /// <summary>The logo or signature as an image (404 when none). Kind: "logo" or "signature".</summary>
    [HttpGet("images/{kind}")]
    [HasPermission(Permissions.SettingsCompany, PermissionActions.View)]
    public async Task<IActionResult> GetImage(string kind, CancellationToken cancellationToken)
    {
        var image = await company.GetImageAsync(ParseKind(kind), cancellationToken) ?? throw new NotFoundException("No image is uploaded.");
        Response.Headers.CacheControl = "private, no-cache";
        return File(image.Data, image.ContentType);
    }

    /// <summary>Upload or replace: one PNG or JPG file (form field "file"), up to 1 MB.</summary>
    [HttpPut("images/{kind}")]
    [HasPermission(Permissions.SettingsCompany, PermissionActions.Edit)]
    [RequestSizeLimit(CompanyImage.MaxBytes + 64 * 1024)]
    public async Task<CompanyProfileDto> SaveImage(string kind, IFormFile? file, CancellationToken cancellationToken)
    {
        if (file is null || file.Length == 0)
        {
            throw new InputValidationException("file", "Choose a PNG or JPG image.");
        }

        if (file.Length > CompanyImage.MaxBytes)
        {
            throw new InputValidationException("file", "The image is larger than 1 MB. Choose a smaller one.");
        }

        using var buffer = new MemoryStream();
        await file.CopyToAsync(buffer, cancellationToken);
        return await company.SaveImageAsync(ParseKind(kind), file.FileName, buffer.ToArray(), cancellationToken);
    }

    [HttpDelete("images/{kind}")]
    [HasPermission(Permissions.SettingsCompany, PermissionActions.Edit)]
    public Task<CompanyProfileDto> RemoveImage(string kind, CancellationToken cancellationToken) =>
        company.RemoveImageAsync(ParseKind(kind), cancellationToken);

    [HttpGet("bank-accounts")]
    [HasPermission(Permissions.SettingsCompany, PermissionActions.View)]
    public Task<IReadOnlyList<BankAccountDto>> BankAccounts(CancellationToken cancellationToken) => company.ListBankAccountsAsync(cancellationToken);

    [HttpPost("bank-accounts")]
    [HasPermission(Permissions.SettingsCompany, PermissionActions.Edit)]
    public async Task<BankAccountDto> AddBankAccount(
        SaveBankAccountRequest request,
        [FromServices] IValidator<SaveBankAccountRequest> validator,
        CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await company.AddBankAccountAsync(request, cancellationToken);
    }

    [HttpPut("bank-accounts/{id:long}")]
    [HasPermission(Permissions.SettingsCompany, PermissionActions.Edit)]
    public async Task<BankAccountDto> UpdateBankAccount(
        long id,
        SaveBankAccountRequest request,
        [FromServices] IValidator<SaveBankAccountRequest> validator,
        CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await company.UpdateBankAccountAsync(id, request, cancellationToken);
    }

    [HttpDelete("bank-accounts/{id:long}")]
    [HasPermission(Permissions.SettingsCompany, PermissionActions.Edit)]
    public async Task<IActionResult> RemoveBankAccount(long id, CancellationToken cancellationToken)
    {
        await company.RemoveBankAccountAsync(id, cancellationToken);
        return NoContent();
    }

    /// <summary>Marks this account as the one printed on invoices and quotations.</summary>
    [HttpPost("bank-accounts/{id:long}/print-default")]
    [HasPermission(Permissions.SettingsCompany, PermissionActions.Edit)]
    public Task<IReadOnlyList<BankAccountDto>> SetPrintDefault(long id, CancellationToken cancellationToken) =>
        company.SetPrintDefaultAsync(id, cancellationToken);

    private static CompanyImageKind ParseKind(string kind) => kind.ToLowerInvariant() switch
    {
        "logo" => CompanyImageKind.Logo,
        "signature" => CompanyImageKind.Signature,
        _ => throw new NotFoundException("Unknown image."),
    };
}

/// <summary>Settings → Branches (task 0.7, spec §2.2). Adding and editing branches needs Edit on company settings.</summary>
[ApiController]
[Route("api/settings/branches")]
public sealed class BranchesController(IBranchService branches) : ControllerBase
{
    [HttpGet]
    [HasPermission(Permissions.SettingsCompany, PermissionActions.View)]
    public Task<PagedResult<BranchDto>> List([FromQuery] PageRequest request, CancellationToken cancellationToken) =>
        branches.ListAsync(request, cancellationToken);

    [HttpGet("{id:long}")]
    [HasPermission(Permissions.SettingsCompany, PermissionActions.View)]
    public Task<BranchDto> Get(long id, CancellationToken cancellationToken) => branches.GetAsync(id, cancellationToken);

    [HttpPost]
    [HasPermission(Permissions.SettingsCompany, PermissionActions.Edit)]
    public async Task<BranchDto> Create(SaveBranchRequest request, [FromServices] IValidator<SaveBranchRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await branches.CreateAsync(request, cancellationToken);
    }

    [HttpPut("{id:long}")]
    [HasPermission(Permissions.SettingsCompany, PermissionActions.Edit)]
    public async Task<BranchDto> Update(long id, SaveBranchRequest request, [FromServices] IValidator<SaveBranchRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await branches.UpdateAsync(id, request, cancellationToken);
    }
}
