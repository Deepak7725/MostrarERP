using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Errors;
using Mostrar.Application.Paging;
using Mostrar.Application.Search;
using Mostrar.Application.Settings;
using Mostrar.Domain.Organisation;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Infrastructure.Settings;

/// <summary>
/// Settings → Company (task 0.7): the signed-in user's own company profile, logo, signature and bank accounts.
/// The company filter keeps every query inside the user's company.
/// </summary>
internal sealed class CompanySettingsService(AppDbContext db, ICurrentUser currentUser) : ICompanySettingsService
{
    public async Task<CompanyProfileDto> GetProfileAsync(CancellationToken cancellationToken) =>
        await ToDtoAsync(await LoadCompanyAsync(cancellationToken).ConfigureAwait(false), cancellationToken).ConfigureAwait(false);

    public async Task<CompanyProfileDto> UpdateProfileAsync(UpdateCompanyProfileRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var company = await LoadCompanyAsync(cancellationToken).ConfigureAwait(false);
        Concurrency.Expect(db, company, request.Version);
        DomainRules.Apply(() => company.UpdateProfile(
            request.Name, request.LegalName, request.StateCode, request.Gstin, request.Pan,
            request.Address.ToDomain(), request.Phone, request.Email, request.Website));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await ToDtoAsync(company, cancellationToken).ConfigureAwait(false);
    }

    public async Task<ImageFile?> GetImageAsync(CompanyImageKind kind, CancellationToken cancellationToken) =>
        await db.CompanyImages.AsNoTracking().Where(i => i.Kind == kind)
            .OrderByDescending(i => i.Id)
            .Select(i => new ImageFile(i.Data, i.ContentType, i.FileName))
            .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);

    public async Task<CompanyProfileDto> SaveImageAsync(CompanyImageKind kind, string fileName, byte[] data, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(data);
        var contentType = ImageType.Detect(data)
            ?? throw new InputValidationException("file", "Choose a PNG or JPG image.");
        if (data.Length > CompanyImage.MaxBytes)
        {
            throw new InputValidationException("file", "The image is larger than 1 MB. Choose a smaller one.");
        }

        var existing = await db.CompanyImages.Where(i => i.Kind == kind).OrderByDescending(i => i.Id).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        if (existing is null)
        {
            db.CompanyImages.Add(new CompanyImage(kind, contentType, fileName, data));
        }
        else
        {
            existing.Replace(contentType, fileName, data);
        }

        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetProfileAsync(cancellationToken).ConfigureAwait(false);
    }

    public async Task<CompanyProfileDto> RemoveImageAsync(CompanyImageKind kind, CancellationToken cancellationToken)
    {
        db.CompanyImages.RemoveRange(await db.CompanyImages.Where(i => i.Kind == kind).ToListAsync(cancellationToken).ConfigureAwait(false));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetProfileAsync(cancellationToken).ConfigureAwait(false);
    }

    public async Task<IReadOnlyList<BankAccountDto>> ListBankAccountsAsync(CancellationToken cancellationToken) =>
        await db.BankAccounts.AsNoTracking().OrderByDescending(b => b.IsPrintDefault).ThenBy(b => b.Id)
            .Select(ToBankDto).ToListAsync(cancellationToken).ConfigureAwait(false);

    public async Task<BankAccountDto> AddBankAccountAsync(SaveBankAccountRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var account = DomainRules.Apply(() => new BankAccount(request.BankName, request.AccountNumber, request.Ifsc, request.BranchName, request.UpiId));
        account.SetPrintDefault(!await db.BankAccounts.AnyAsync(cancellationToken).ConfigureAwait(false));
        db.BankAccounts.Add(account);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return ToBankDto.Compile()(account);
    }

    public async Task<BankAccountDto> UpdateBankAccountAsync(long id, SaveBankAccountRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var account = await FindBankAccountAsync(id, cancellationToken).ConfigureAwait(false);
        Concurrency.Expect(db, account, request.Version);
        DomainRules.Apply(() => account.Update(request.BankName, request.AccountNumber, request.Ifsc, request.BranchName, request.UpiId));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return ToBankDto.Compile()(account);
    }

    public async Task RemoveBankAccountAsync(long id, CancellationToken cancellationToken)
    {
        var account = await FindBankAccountAsync(id, cancellationToken).ConfigureAwait(false);
        db.BankAccounts.Remove(account);
        if (account.IsPrintDefault)
        {
            account.SetPrintDefault(false);
            var next = await db.BankAccounts.Where(b => b.Id != id).OrderBy(b => b.Id).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
            next?.SetPrintDefault(true);
        }

        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
    }

    public async Task<IReadOnlyList<BankAccountDto>> SetPrintDefaultAsync(long id, CancellationToken cancellationToken)
    {
        await FindBankAccountAsync(id, cancellationToken).ConfigureAwait(false);
        foreach (var account in await db.BankAccounts.ToListAsync(cancellationToken).ConfigureAwait(false))
        {
            account.SetPrintDefault(account.Id == id);
        }

        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await ListBankAccountsAsync(cancellationToken).ConfigureAwait(false);
    }

    private static readonly Expression<Func<BankAccount, BankAccountDto>> ToBankDto = b =>
        new BankAccountDto(b.Id, b.BankName, b.AccountNumber, b.Ifsc, b.BranchName, b.UpiId, b.IsPrintDefault, b.Version);

    private async Task<Company> LoadCompanyAsync(CancellationToken cancellationToken) =>
        await db.Companies.SingleOrDefaultAsync(c => c.Id == currentUser.CompanyId, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("Your company was not found.");

    private async Task<BankAccount> FindBankAccountAsync(long id, CancellationToken cancellationToken) =>
        await db.BankAccounts.SingleOrDefaultAsync(b => b.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That bank account was not found.");

    private async Task<CompanyProfileDto> ToDtoAsync(Company c, CancellationToken cancellationToken)
    {
        var images = await db.CompanyImages.AsNoTracking()
            .Select(i => new { i.Kind, Info = new CompanyImageInfo(i.FileName, i.SizeBytes, i.ContentType, i.UpdatedAtUtc) })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        return new CompanyProfileDto(
            c.Name, c.LegalName, c.StateCode, c.Gstin, c.Pan,
            new AddressDto(c.AddressLine1, c.AddressLine2, c.City, c.PinCode),
            c.Phone, c.Email, c.Website,
            images.FirstOrDefault(i => i.Kind == CompanyImageKind.Logo)?.Info,
            images.FirstOrDefault(i => i.Kind == CompanyImageKind.Signature)?.Info,
            c.Version);
    }
}

/// <summary>Settings → Branches (task 0.7).</summary>
internal sealed class BranchService(AppDbContext db, ITextSearch search) : IBranchService
{
    private static readonly Dictionary<string, Expression<Func<Branch, object?>>> Sortable = new(StringComparer.OrdinalIgnoreCase)
    {
        ["name"] = b => b.Name,
        ["code"] = b => b.Code,
        ["city"] = b => b.City,
        ["isActive"] = b => b.IsActive,
    };

    private static readonly Expression<Func<Branch, BranchDto>> ToDto = b => new BranchDto(
        b.Id, b.Name, b.Code, new AddressDto(b.AddressLine1, b.AddressLine2, b.City, b.PinCode),
        b.StateCode, b.Gstin, b.Phone, b.IsActive, b.Version);

    public async Task<PagedResult<BranchDto>> ListAsync(PageRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var query = search.Apply(db.Branches.AsNoTracking(), request.Search, b => b.Name, b => b.Code, b => b.City)
            .ApplySort(request.Sort, Sortable, "name");
        return await query.Select(ToDto).ToPagedResultAsync(request, cancellationToken).ConfigureAwait(false);
    }

    public async Task<BranchDto> GetAsync(long id, CancellationToken cancellationToken) =>
        await db.Branches.AsNoTracking().Where(b => b.Id == id).Select(ToDto).SingleOrDefaultAsync(cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That branch was not found.");

    public async Task<BranchDto> CreateAsync(SaveBranchRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        await EnsureCodeFreeAsync(request.Code, null, cancellationToken).ConfigureAwait(false);
        var branch = DomainRules.Apply(() =>
        {
            var b = new Branch(0, request.Name, request.Code);
            b.Update(request.Name, request.Code, request.Address.ToDomain(), Blank(request.StateCode), request.Gstin, request.Phone);
            b.SetActive(request.IsActive);
            return b;
        });
        db.Branches.Add(branch);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(branch.Id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<BranchDto> UpdateAsync(long id, SaveBranchRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var branch = await db.Branches.SingleOrDefaultAsync(b => b.Id == id, cancellationToken).ConfigureAwait(false)
            ?? throw new NotFoundException("That branch was not found.");
        Concurrency.Expect(db, branch, request.Version);
        await EnsureCodeFreeAsync(request.Code, id, cancellationToken).ConfigureAwait(false);

        if (branch.IsActive && !request.IsActive
            && !await db.Branches.AnyAsync(b => b.Id != id && b.IsActive, cancellationToken).ConfigureAwait(false))
        {
            throw new BusinessRuleException("This is the only active branch. Add or switch on another branch first.");
        }

        DomainRules.Apply(() => branch.Update(request.Name, request.Code, request.Address.ToDomain(), Blank(request.StateCode), request.Gstin, request.Phone));
        branch.SetActive(request.IsActive);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await GetAsync(id, cancellationToken).ConfigureAwait(false);
    }

    private async Task EnsureCodeFreeAsync(string code, long? exceptId, CancellationToken cancellationToken)
    {
        var normalized = code.Trim().ToUpperInvariant();

        // Deleted branches keep their code too (the unique index includes them).
        if (await db.Branches.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter])
                .AnyAsync(b => b.Code == normalized && b.Id != exceptId, cancellationToken).ConfigureAwait(false))
        {
            throw new InputValidationException("code", $"Another branch already uses the code {normalized}.");
        }
    }

    private static string? Blank(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}

/// <summary>Shared helpers for settings services.</summary>
internal static class Concurrency
{
    /// <summary>Saves only if nobody saved the record since the user opened it (stale → 409 via the error handler).</summary>
    public static void Expect<T>(AppDbContext db, T entity, int? version)
        where T : class, Domain.Common.IVersioned
    {
        if (version is null)
        {
            throw new InputValidationException("version", "The version of the record you edited is missing. Reload and try again.");
        }

        db.Entry(entity).Property(nameof(Domain.Common.IVersioned.Version)).OriginalValue = version.Value;
    }
}

internal static class DomainRules
{
    /// <summary>Turns a domain rule refusal (ArgumentException) into a 422 with its message.</summary>
    public static void Apply(Action action)
    {
        try
        {
            action();
        }
        catch (ArgumentException e)
        {
            throw new BusinessRuleException(Message(e));
        }
    }

    public static T Apply<T>(Func<T> action)
    {
        try
        {
            return action();
        }
        catch (ArgumentException e)
        {
            throw new BusinessRuleException(Message(e));
        }
    }

    private static string Message(ArgumentException e) =>
        e.ParamName is null ? e.Message : e.Message.Replace($" (Parameter '{e.ParamName}')", string.Empty, StringComparison.Ordinal);
}

/// <summary>Works out the picture type from its first bytes, so a renamed file cannot sneak in.</summary>
internal static class ImageType
{
    public static string? Detect(byte[] data) => data switch
    {
        [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, ..] => "image/png",
        [0xFF, 0xD8, 0xFF, ..] => "image/jpeg",
        _ => null,
    };
}
