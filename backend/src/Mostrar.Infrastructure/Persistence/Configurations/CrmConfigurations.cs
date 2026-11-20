using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Mostrar.Domain.Crm;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Masters;
using Mostrar.Domain.Organisation;

namespace Mostrar.Infrastructure.Persistence.Configurations;

// CRM (task 1.2): leads.

internal sealed class LeadConfiguration : IEntityTypeConfiguration<Lead>
{
    public void Configure(EntityTypeBuilder<Lead> builder)
    {
        builder.Property(x => x.Number).HasMaxLength(Lead.NumberMaxLength).IsRequired();
        builder.Property(x => x.BusinessName).HasMaxLength(Lead.BusinessNameMaxLength).IsRequired();
        builder.Property(x => x.ContactName).HasMaxLength(Lead.ContactNameMaxLength).IsRequired();
        builder.Property(x => x.Mobile).HasMaxLength(10).IsRequired();
        builder.Property(x => x.Email).HasMaxLength(Lead.EmailMaxLength);
        builder.Property(x => x.City).HasMaxLength(Lead.CityMaxLength);
        builder.Property(x => x.StateCode).HasMaxLength(2).IsRequired();
        builder.Property(x => x.Notes).HasMaxLength(Lead.NotesMaxLength);

        builder.HasOne<MasterItem>().WithMany().HasForeignKey(x => x.SourceId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<MasterItem>().WithMany().HasForeignKey(x => x.LostReasonId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<User>().WithMany().HasForeignKey(x => x.AssignedToId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Branch>().WithMany().HasForeignKey(x => x.BranchId).OnDelete(DeleteBehavior.Restrict);

        // Document numbers are never reused, even after a delete (last guard behind the numbering service).
        builder.HasIndex(x => new { x.CompanyId, x.Number }).IsUnique();
        builder.HasIndex(x => new { x.CompanyId, x.Mobile });
        builder.HasIndex(x => new { x.CompanyId, x.Status });
        builder.HasIndex(x => x.AssignedToId);
    }
}
