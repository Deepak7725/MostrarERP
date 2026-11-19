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

internal sealed class ErrorLogEntryConfiguration : IEntityTypeConfiguration<ErrorLogEntry>
{
    public void Configure(EntityTypeBuilder<ErrorLogEntry> builder)
    {
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Method).HasMaxLength(ErrorLogEntry.MethodMaxLength).IsRequired();
        builder.Property(x => x.Path).HasMaxLength(ErrorLogEntry.PathMaxLength).IsRequired();
        builder.Property(x => x.ErrorType).HasMaxLength(ErrorLogEntry.ErrorTypeMaxLength).IsRequired();
        builder.Property(x => x.Message).HasMaxLength(ErrorLogEntry.MessageMaxLength).IsRequired();
        builder.Property(x => x.Details).HasMaxLength(ErrorLogEntry.DetailsMaxLength).IsRequired();
        builder.Property(x => x.TraceId).HasMaxLength(ErrorLogEntry.TraceIdMaxLength).IsRequired();

        // Newest first, and the 30-day clean-up.
        builder.HasIndex(x => x.OccurredAtUtc);
    }
}

internal sealed class ModuleSwitchConfiguration : IEntityTypeConfiguration<ModuleSwitch>
{
    public void Configure(EntityTypeBuilder<ModuleSwitch> builder)
    {
        builder.Property(x => x.ModuleKey).HasMaxLength(ModuleSwitch.ModuleKeyMaxLength).IsRequired();

        // One row per module and company; rows are switched, never deleted, so the unique index is safe.
        builder.HasIndex(x => new { x.CompanyId, x.ModuleKey }).IsUnique();
    }
}
