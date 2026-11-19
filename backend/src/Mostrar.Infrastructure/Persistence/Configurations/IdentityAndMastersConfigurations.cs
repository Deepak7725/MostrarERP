using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Masters;
using Mostrar.Domain.Organisation;

namespace Mostrar.Infrastructure.Persistence.Configurations;

internal sealed class UserConfiguration : IEntityTypeConfiguration<User>
{
    public void Configure(EntityTypeBuilder<User> builder)
    {
        builder.Property(x => x.FullName).HasMaxLength(User.FullNameMaxLength).IsRequired();
        builder.Property(x => x.Email).HasMaxLength(User.EmailMaxLength).IsRequired();
        builder.Property(x => x.Mobile).HasMaxLength(User.MobileMaxLength);
        builder.Property(x => x.PasswordHash).HasMaxLength(500).IsRequired();

        // One login per email across the whole install (including deleted users).
        builder.HasIndex(x => x.Email).IsUnique();

        // Mobile numbers are also a login, so they are unique too. Users without one (Super Admins) may share "none":
        // SQL Server gets an automatic "IS NOT NULL" filter for a nullable unique column; PostgreSQL treats NULLs as distinct.
        builder.HasIndex(x => x.Mobile).IsUnique();

        builder.HasOne<Company>().WithMany().HasForeignKey(x => x.CompanyId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Branch>().WithMany().HasForeignKey(x => x.DefaultBranchId).OnDelete(DeleteBehavior.Restrict);

        builder.HasMany(x => x.Roles).WithOne().HasForeignKey(r => r.UserId).OnDelete(DeleteBehavior.Cascade);
        builder.HasMany(x => x.AllowedBranches).WithOne().HasForeignKey(b => b.UserId).OnDelete(DeleteBehavior.Cascade);
    }
}

internal sealed class UserBranchConfiguration : IEntityTypeConfiguration<UserBranch>
{
    public void Configure(EntityTypeBuilder<UserBranch> builder)
    {
        builder.HasKey(x => new { x.UserId, x.BranchId });
        builder.HasOne<Branch>().WithMany().HasForeignKey(x => x.BranchId).OnDelete(DeleteBehavior.Restrict);
    }
}

internal sealed class RolePermissionConfiguration : IEntityTypeConfiguration<RolePermission>
{
    public void Configure(EntityTypeBuilder<RolePermission> builder)
    {
        builder.Property(x => x.ScreenKey).HasMaxLength(RolePermission.ScreenKeyMaxLength).IsRequired();
        builder.HasIndex(x => new { x.RoleId, x.ScreenKey }).IsUnique();
        builder.HasOne<Role>().WithMany().HasForeignKey(x => x.RoleId).OnDelete(DeleteBehavior.Restrict);
    }
}

internal sealed class RefreshTokenConfiguration : IEntityTypeConfiguration<RefreshToken>
{
    public void Configure(EntityTypeBuilder<RefreshToken> builder)
    {
        builder.Property(x => x.TokenHash).HasMaxLength(RefreshToken.TokenHashLength).IsRequired();
        builder.Property(x => x.Device).HasMaxLength(RefreshToken.DeviceMaxLength);
        builder.HasIndex(x => x.TokenHash).IsUnique();
        builder.HasIndex(x => x.SessionId);
        builder.HasIndex(x => new { x.UserId, x.ExpiresAtUtc });
        builder.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
    }
}

internal sealed class UserRoleConfiguration : IEntityTypeConfiguration<UserRole>
{
    public void Configure(EntityTypeBuilder<UserRole> builder)
    {
        builder.HasKey(x => new { x.UserId, x.RoleId });
        builder.HasOne<Role>().WithMany().HasForeignKey(x => x.RoleId).OnDelete(DeleteBehavior.Restrict);
    }
}

internal sealed class RoleConfiguration : IEntityTypeConfiguration<Role>
{
    public void Configure(EntityTypeBuilder<Role> builder)
    {
        builder.Property(x => x.Name).HasMaxLength(Role.NameMaxLength).IsRequired();
        builder.Property(x => x.Description).HasMaxLength(Role.DescriptionMaxLength);
        builder.Property(x => x.MaxDiscountPercent).HasPrecision(9, 4); // CLAUDE.md rule 5: rates are (9,4)
        builder.HasIndex(x => new { x.CompanyId, x.Name }).IsUnique();
    }
}

internal sealed class TaxRateConfiguration : IEntityTypeConfiguration<TaxRate>
{
    public void Configure(EntityTypeBuilder<TaxRate> builder)
    {
        builder.Property(x => x.Name).HasMaxLength(TaxRate.NameMaxLength).IsRequired();
        builder.Property(x => x.RatePercent).HasPrecision(9, 4); // CLAUDE.md rule 5: rates are (9,4)
        // Not unique in the database: a deleted rate keeps its row (soft delete), so the service checks live rows.
        builder.HasIndex(x => new { x.CompanyId, x.RatePercent });
    }
}

internal sealed class HsnCodeConfiguration : IEntityTypeConfiguration<HsnCode>
{
    public void Configure(EntityTypeBuilder<HsnCode> builder)
    {
        builder.Property(x => x.Code).HasMaxLength(HsnCode.CodeMaxLength).IsRequired();
        builder.Property(x => x.Description).HasMaxLength(HsnCode.DescriptionMaxLength).IsRequired();
        builder.HasOne<TaxRate>().WithMany().HasForeignKey(x => x.DefaultTaxRateId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => new { x.CompanyId, x.Code }); // unique among live rows, checked by the service
    }
}

internal sealed class MasterItemConfiguration : IEntityTypeConfiguration<MasterItem>
{
    public void Configure(EntityTypeBuilder<MasterItem> builder)
    {
        builder.Property(x => x.Name).HasMaxLength(MasterItem.NameMaxLength).IsRequired();
        builder.Property(x => x.Code).HasMaxLength(MasterItem.CodeMaxLength);
        builder.HasIndex(x => new { x.CompanyId, x.List, x.SortOrder }); // unique names among live rows, checked by the service
    }
}

internal sealed class ProductionStageConfiguration : IEntityTypeConfiguration<ProductionStage>
{
    public void Configure(EntityTypeBuilder<ProductionStage> builder)
    {
        builder.Property(x => x.Name).HasMaxLength(ProductionStage.NameMaxLength).IsRequired();
        builder.Property(x => x.StandardDays).HasPrecision(9, 2);
        builder.HasIndex(x => new { x.CompanyId, x.SortOrder }); // unique names among live rows, checked by the service
    }
}
