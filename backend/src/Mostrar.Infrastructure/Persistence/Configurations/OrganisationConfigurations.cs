using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Mostrar.Domain.Organisation;
using Mostrar.Domain.Platform;

namespace Mostrar.Infrastructure.Persistence.Configurations;

internal sealed class CompanyConfiguration : IEntityTypeConfiguration<Company>
{
    public void Configure(EntityTypeBuilder<Company> builder)
    {
        builder.Property(x => x.Name).HasMaxLength(Company.NameMaxLength).IsRequired();
        builder.Property(x => x.StateCode).HasMaxLength(2).IsRequired();
        builder.Property(x => x.LegalName).HasMaxLength(Company.NameMaxLength);
        builder.Property(x => x.Gstin).HasMaxLength(15);
        builder.Property(x => x.Pan).HasMaxLength(10);
        builder.Property(x => x.Phone).HasMaxLength(ContactRules.PhoneMaxLength);
        builder.Property(x => x.Email).HasMaxLength(ContactRules.EmailMaxLength);
        builder.Property(x => x.Website).HasMaxLength(ContactRules.WebsiteMaxLength);
        builder.Property(x => x.AddressLine1).HasMaxLength(PostalAddress.LineMaxLength);
        builder.Property(x => x.AddressLine2).HasMaxLength(PostalAddress.LineMaxLength);
        builder.Property(x => x.City).HasMaxLength(PostalAddress.CityMaxLength);
        builder.Property(x => x.PinCode).HasMaxLength(6);
    }
}

internal sealed class BranchConfiguration : IEntityTypeConfiguration<Branch>
{
    public void Configure(EntityTypeBuilder<Branch> builder)
    {
        builder.Property(x => x.Name).HasMaxLength(Branch.NameMaxLength).IsRequired();
        builder.Property(x => x.Code).HasMaxLength(Branch.CodeMaxLength).IsRequired();
        builder.Property(x => x.StateCode).HasMaxLength(2);
        builder.Property(x => x.Gstin).HasMaxLength(15);
        builder.Property(x => x.Phone).HasMaxLength(ContactRules.PhoneMaxLength);
        builder.Property(x => x.AddressLine1).HasMaxLength(PostalAddress.LineMaxLength);
        builder.Property(x => x.AddressLine2).HasMaxLength(PostalAddress.LineMaxLength);
        builder.Property(x => x.City).HasMaxLength(PostalAddress.CityMaxLength);
        builder.Property(x => x.PinCode).HasMaxLength(6);

        // Unique per company, including deleted branches (a deleted branch's code is not reused).
        builder.HasIndex(x => new { x.CompanyId, x.Code }).IsUnique();
    }
}

internal sealed class BankAccountConfiguration : IEntityTypeConfiguration<BankAccount>
{
    public void Configure(EntityTypeBuilder<BankAccount> builder)
    {
        builder.Property(x => x.BankName).HasMaxLength(BankAccount.BankNameMaxLength).IsRequired();
        builder.Property(x => x.AccountNumber).HasMaxLength(18).IsRequired();
        builder.Property(x => x.Ifsc).HasMaxLength(11).IsRequired();
        builder.Property(x => x.BranchName).HasMaxLength(BankAccount.BranchNameMaxLength);
        builder.Property(x => x.UpiId).HasMaxLength(BankAccount.UpiIdMaxLength);
    }
}

internal sealed class CompanyImageConfiguration : IEntityTypeConfiguration<CompanyImage>
{
    public void Configure(EntityTypeBuilder<CompanyImage> builder)
    {
        builder.Property(x => x.ContentType).HasMaxLength(20).IsRequired();
        builder.Property(x => x.FileName).HasMaxLength(CompanyImage.FileNameMaxLength).IsRequired();
        builder.Property(x => x.Data).IsRequired();
        builder.HasIndex(x => new { x.CompanyId, x.Kind });
    }
}

internal sealed class AuditLogConfiguration : IEntityTypeConfiguration<AuditLog>
{
    public void Configure(EntityTypeBuilder<AuditLog> builder)
    {
        builder.Property(x => x.EntityType).HasMaxLength(AuditLog.EntityTypeMaxLength).IsRequired();
        builder.Property(x => x.EntityId).HasMaxLength(AuditLog.EntityIdMaxLength).IsRequired();
        builder.Property(x => x.Changes).IsRequired();

        // The audit viewer (task 0.12) filters by record, by company and date, and by user.
        builder.HasIndex(x => new { x.EntityType, x.EntityId });
        builder.HasIndex(x => new { x.CompanyId, x.OccurredAtUtc });
        builder.HasIndex(x => x.UserId);
    }
}
