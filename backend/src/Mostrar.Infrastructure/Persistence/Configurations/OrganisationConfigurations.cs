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
    }
}

internal sealed class BranchConfiguration : IEntityTypeConfiguration<Branch>
{
    public void Configure(EntityTypeBuilder<Branch> builder)
    {
        builder.Property(x => x.Name).HasMaxLength(Branch.NameMaxLength).IsRequired();
        builder.Property(x => x.Code).HasMaxLength(Branch.CodeMaxLength).IsRequired();

        // Unique per company, including deleted branches (a deleted branch's code is not reused).
        builder.HasIndex(x => new { x.CompanyId, x.Code }).IsUnique();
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
