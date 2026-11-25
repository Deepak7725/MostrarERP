using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Website;

namespace Mostrar.Infrastructure.Persistence.Configurations;

// Settings → Website (task 1.5; task 1.12 adds more). The one-per-company row is never deleted, so its unique indexes are safe.

internal sealed class WebsiteSettingsConfiguration : IEntityTypeConfiguration<WebsiteSettings>
{
    public void Configure(EntityTypeBuilder<WebsiteSettings> builder)
    {
        builder.Property(x => x.EnquiryKey).HasMaxLength(WebsiteSettings.EnquiryKeyMaxLength);
        builder.HasIndex(x => x.CompanyId).IsUnique();
        builder.HasIndex(x => x.EnquiryKey).IsUnique(); // the key finds the company
        builder.HasOne<User>().WithMany().HasForeignKey(x => x.LeadsUserId).OnDelete(DeleteBehavior.Restrict);
    }
}
