using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Mostrar.Domain.Records;

namespace Mostrar.Infrastructure.Persistence.Configurations;

// Attachments and Activity (task 1.1): read per record, so both are indexed by company + record.

internal sealed class AttachmentConfiguration : IEntityTypeConfiguration<Attachment>
{
    public void Configure(EntityTypeBuilder<Attachment> builder)
    {
        builder.Property(x => x.RecordType).HasMaxLength(RecordKeys.TypeMaxLength).IsRequired();
        builder.Property(x => x.FileName).HasMaxLength(Attachment.FileNameMaxLength).IsRequired();
        builder.Property(x => x.ContentType).HasMaxLength(Attachment.ContentTypeMaxLength).IsRequired();
        builder.Property(x => x.StorageKey).HasMaxLength(Attachment.StorageKeyMaxLength).IsRequired();
        builder.HasIndex(x => new { x.CompanyId, x.RecordType, x.RecordId });
    }
}

internal sealed class ActivityEntryConfiguration : IEntityTypeConfiguration<ActivityEntry>
{
    public void Configure(EntityTypeBuilder<ActivityEntry> builder)
    {
        builder.Property(x => x.RecordType).HasMaxLength(RecordKeys.TypeMaxLength).IsRequired();
        builder.Property(x => x.Text).HasMaxLength(ActivityEntry.TextMaxLength).IsRequired();
        builder.HasIndex(x => new { x.CompanyId, x.RecordType, x.RecordId });
    }
}
