using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Mostrar.Domain.Platform;

namespace Mostrar.Infrastructure.Persistence.Configurations;

internal sealed class SystemSettingConfiguration : IEntityTypeConfiguration<SystemSetting>
{
    public void Configure(EntityTypeBuilder<SystemSetting> builder)
    {
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedOnAdd();

        builder.Property(x => x.Key).HasMaxLength(SystemSetting.KeyMaxLength).IsRequired();
        builder.HasIndex(x => x.Key).IsUnique();

        builder.Property(x => x.Value).HasMaxLength(SystemSetting.ValueMaxLength);
        builder.Property(x => x.UpdatedAtUtc).IsRequired();
    }
}
