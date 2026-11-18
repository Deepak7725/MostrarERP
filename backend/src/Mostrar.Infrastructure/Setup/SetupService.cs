using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Errors;
using Mostrar.Application.Setup;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Masters;
using Mostrar.Domain.Organisation;
using Mostrar.Infrastructure.Persistence;

namespace Mostrar.Infrastructure.Setup;

/// <summary>First-time setup (brief §7.4, process map §6). Runs once; afterwards it refuses everything.</summary>
public sealed partial class SetupService(
    SetupConfigStore store,
    SetupKey setupKey,
    IPasswordHasher passwordHasher,
    ILogger<SetupService> logger) : ISetupService
{
    private static readonly SemaphoreSlim OneAtATime = new(1, 1);

    public bool IsLocked => store.IsLocked;

    public void VerifyKey(string setupKey) => EnsureOpenAndKeyMatches(setupKey);

    public async Task<TestConnectionResult> TestConnectionAsync(TestConnectionRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        EnsureOpenAndKeyMatches(request.SetupKey);

        var (connected, exists, message) = await DatabaseServerProbe.CheckServerAsync(request.Database, cancellationToken).ConfigureAwait(false);
        if (!connected || !exists)
        {
            return new TestConnectionResult(connected, exists, false, message);
        }

        var hasUsers = await HasUsersAsync(DatabaseServerProbe.ToSettings(request.Database), cancellationToken).ConfigureAwait(false);
        return new TestConnectionResult(true, true, hasUsers, hasUsers
            ? "Connected, but this database already has users. Choose an empty or new database."
            : "Connected. The database exists and is empty; setup will add the tables.");
    }

    public async Task CompleteAsync(CompleteSetupRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        await OneAtATime.WaitAsync(cancellationToken).ConfigureAwait(false);
        try
        {
            EnsureOpenAndKeyMatches(request.SetupKey);

            var (connected, _, message) = await DatabaseServerProbe.CheckServerAsync(request.Database, cancellationToken).ConfigureAwait(false);
            if (!connected)
            {
                throw new InputValidationException("database.server", message);
            }

            var settings = DatabaseServerProbe.ToSettings(request.Database);
            await using (var db = new AppDbContext(DbContextOptionsConfigurator.Build(settings)))
            {
                db.Database.SetCommandTimeout(TimeSpan.FromMinutes(5));
                LogCreatingTables(logger, settings.Provider);
                await db.Database.MigrateAsync(cancellationToken).ConfigureAwait(false);

                if (await db.Users.IgnoreQueryFilters().AnyAsync(cancellationToken).ConfigureAwait(false))
                {
                    throw new ConflictException("This database already has users. Choose an empty or new database.");
                }

                await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken).ConfigureAwait(false);
                await SeedAsync(db, request, cancellationToken).ConfigureAwait(false);
                await transaction.CommitAsync(cancellationToken).ConfigureAwait(false);
            }

            store.Save(settings);
            setupKey.DeleteKeyFile();
            LogSetupComplete(logger, settings.Provider, request.Company.Name);
        }
        finally
        {
            OneAtATime.Release();
        }
    }

    private void EnsureOpenAndKeyMatches(string key)
    {
        if (store.IsLocked)
        {
            throw new NotFoundException("Setup is already complete.");
        }

        if (!setupKey.Matches(key))
        {
            LogWrongKey(logger);
            throw new ForbiddenException("That setup key is not right. Copy it again from the server log.");
        }
    }

    private async Task SeedAsync(AppDbContext db, CompleteSetupRequest request, CancellationToken cancellationToken)
    {
        // Company and its first branch (renamed or added to in Settings → Branches, task 0.7).
        var company = new Company(request.Company.Name, request.Company.StateCode);
        company.SetGstin(request.Company.Gstin);
        db.Companies.Add(company);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);

        var headOffice = new Branch(company.Id, "Head office", "HO");
        db.Branches.Add(headOffice);

        // The three roles at go-live (brief §4.2). Permissions are filled in by task 0.6.
        var owner = new Role(company.Id, Role.Owner, "Full access to the company's data and settings.", isSystem: true);
        db.Roles.AddRange(
            owner,
            new Role(company.Id, Role.Salesperson, "Leads, follow-ups, customers, quotations and orders; own records by default.", isSystem: true),
            new Role(company.Id, Role.Accounts, "Invoices, receipts, outstanding, supplier bills and expenses.", isSystem: true));

        // GST 2.0 rates active; 12% and 28% kept but switched off for old documents (decided 18 Nov 2026).
        db.TaxRates.AddRange(
            new TaxRate(company.Id, 0m, 1, isActive: true),
            new TaxRate(company.Id, 5m, 2, isActive: true),
            new TaxRate(company.Id, 18m, 3, isActive: true),
            new TaxRate(company.Id, 40m, 4, isActive: true),
            new TaxRate(company.Id, 12m, 5, isActive: false),
            new TaxRate(company.Id, 28m, 6, isActive: false));

        // Units (spec §2.7).
        string[] units = ["Nos", "Set", "Pcs", "Sqft", "Mtr", "Kg"];
        db.MasterItems.AddRange(units.Select((u, i) => new MasterItem(company.Id, MasterList.Unit, u, u.ToUpperInvariant(), i + 1)));

        // Production stages and standard days (process map §3).
        (string Name, decimal Days)[] stages =
        [
            ("Material issue", 0.5m), ("Cutting / CNC / laser", 2m), ("Assembly", 2m), ("Wrapping", 4m),
            ("Finishing", 2m), ("QC", 0.5m), ("Packing", 1m),
        ];
        db.ProductionStages.AddRange(stages.Select((s, i) => new ProductionStage(company.Id, s.Name, i + 1, s.Days)));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);

        // Logins: our Super Admin, and the client's Owner (must change the password at first sign-in).
        db.Users.Add(User.SuperAdmin(request.SuperAdmin.FullName, request.SuperAdmin.Email, passwordHasher.Hash(request.SuperAdmin.Password)));
        var ownerUser = User.ForCompany(
            company.Id,
            headOffice.Id,
            request.Owner.FullName,
            request.Owner.Email,
            request.Owner.Mobile,
            passwordHasher.Hash(request.Owner.Password),
            mustChangePassword: true);
        ownerUser.AddRole(owner.Id);
        db.Users.Add(ownerUser);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
    }

    private static async Task<bool> HasUsersAsync(Persistence.DatabaseSettings settings, CancellationToken cancellationToken)
    {
        await using var db = new AppDbContext(DbContextOptionsConfigurator.Build(settings));
        try
        {
            return await db.Users.IgnoreQueryFilters().AnyAsync(cancellationToken).ConfigureAwait(false);
        }
        catch (Exception ex) when (ex is System.Data.Common.DbException or InvalidOperationException)
        {
            return false; // no Users table yet: an empty or older database
        }
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Setup: creating tables on {Provider}.")]
    private static partial void LogCreatingTables(ILogger logger, Persistence.DatabaseProvider provider);

    [LoggerMessage(Level = LogLevel.Information, Message = "Setup complete on {Provider} for company {Company}. Setup is now locked.")]
    private static partial void LogSetupComplete(ILogger logger, Persistence.DatabaseProvider provider, string company);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Setup: a wrong setup key was entered.")]
    private static partial void LogWrongKey(ILogger logger);
}
