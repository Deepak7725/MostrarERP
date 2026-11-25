using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Workflow;

namespace Mostrar.Infrastructure.Persistence.Configurations;

// Settings → Workflow, Templates and Notifications (task 0.11). The one-per-company rows are never deleted, so their
// unique indexes are safe with soft delete.

internal sealed class WorkflowSettingsConfiguration : IEntityTypeConfiguration<WorkflowSettings>
{
    public void Configure(EntityTypeBuilder<WorkflowSettings> builder)
    {
        builder.Property(x => x.AdvancePercent).HasPrecision(9, 4); // CLAUDE.md rule 5: rates are (9,4)
        builder.HasIndex(x => x.CompanyId).IsUnique();
    }
}

internal sealed class StatusLabelConfiguration : IEntityTypeConfiguration<StatusLabel>
{
    public void Configure(EntityTypeBuilder<StatusLabel> builder)
    {
        builder.Property(x => x.StatusKey).HasMaxLength(StatusLabel.KeyMaxLength).IsRequired();
        builder.Property(x => x.DisplayName).HasMaxLength(StatusLabel.NameMaxLength).IsRequired();
        builder.HasIndex(x => new { x.CompanyId, x.Record }); // one live row per status, kept by the service
    }
}

internal sealed class PrintLayoutConfiguration : IEntityTypeConfiguration<PrintLayout>
{
    public void Configure(EntityTypeBuilder<PrintLayout> builder)
    {
        builder.Property(x => x.Terms).HasMaxLength(PrintLayout.TermsMaxLength);
        builder.Property(x => x.Footer).HasMaxLength(PrintLayout.FooterMaxLength);
        builder.HasIndex(x => new { x.CompanyId, x.Document }).IsUnique();
    }
}

internal sealed class MessageTemplateConfiguration : IEntityTypeConfiguration<MessageTemplate>
{
    public void Configure(EntityTypeBuilder<MessageTemplate> builder)
    {
        builder.Property(x => x.WhatsAppText).HasMaxLength(MessageTemplate.WhatsAppMaxLength).IsRequired();
        builder.Property(x => x.EmailSubject).HasMaxLength(MessageTemplate.SubjectMaxLength).IsRequired();
        builder.Property(x => x.EmailBody).HasMaxLength(MessageTemplate.BodyMaxLength).IsRequired();
        builder.HasIndex(x => new { x.CompanyId, x.Kind }).IsUnique();
    }
}

internal sealed class AlertRuleConfiguration : IEntityTypeConfiguration<AlertRule>
{
    public void Configure(EntityTypeBuilder<AlertRule> builder)
    {
        builder.HasMany(x => x.Recipients).WithOne().HasForeignKey(x => x.AlertRuleId).OnDelete(DeleteBehavior.Cascade);
        builder.HasIndex(x => new { x.CompanyId, x.Kind }).IsUnique();
    }
}

internal sealed class AlertConfiguration : IEntityTypeConfiguration<Alert>
{
    public void Configure(EntityTypeBuilder<Alert> builder)
    {
        builder.Property(x => x.RecordType).HasMaxLength(Alert.RecordTypeMaxLength).IsRequired();
        builder.Property(x => x.Text).HasMaxLength(Alert.TextMaxLength).IsRequired();
        builder.Property(x => x.Path).HasMaxLength(Alert.PathMaxLength).IsRequired();
        builder.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);

        // One alert per person and record; the bell reads a person's alerts.
        builder.HasIndex(x => new { x.UserId, x.Kind, x.RecordType, x.RecordId }).IsUnique();
    }
}

internal sealed class AlertRecipientConfiguration: IEntityTypeConfiguration<AlertRecipient>
{
    public void Configure(EntityTypeBuilder<AlertRecipient> builder)
    {
        builder.HasOne<Role>().WithMany().HasForeignKey(x => x.RoleId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
    }
}
