using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Mostrar.Domain.Crm;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Masters;
using Mostrar.Domain.Organisation;

namespace Mostrar.Infrastructure.Persistence.Configurations;

// CRM: leads (task 1.2), customers with their contacts and showrooms (task 1.4).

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
        builder.HasOne<Customer>().WithMany().HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);

        // Document numbers are never reused, even after a delete (last guard behind the numbering service).
        builder.HasIndex(x => new { x.CompanyId, x.Number }).IsUnique();
        builder.HasIndex(x => x.CustomerId);
        builder.HasIndex(x => new { x.CompanyId, x.Mobile });
        builder.HasIndex(x => new { x.CompanyId, x.Status });
        builder.HasIndex(x => new { x.CompanyId, x.NextFollowUpDate }); // My follow-ups (task 5.4)
        builder.HasIndex(x => x.AssignedToId);
    }
}

internal sealed class CustomerConfiguration : IEntityTypeConfiguration<Customer>
{
    public void Configure(EntityTypeBuilder<Customer> builder)
    {
        builder.Property(x => x.Code).HasMaxLength(Customer.CodeMaxLength).IsRequired();
        builder.Property(x => x.BusinessName).HasMaxLength(Customer.BusinessNameMaxLength).IsRequired();
        builder.Property(x => x.Gstin).HasMaxLength(15);
        builder.Property(x => x.Pan).HasMaxLength(10);
        builder.Property(x => x.AddressLine1).HasMaxLength(PostalAddress.LineMaxLength).IsRequired();
        builder.Property(x => x.AddressLine2).HasMaxLength(PostalAddress.LineMaxLength);
        builder.Property(x => x.City).HasMaxLength(PostalAddress.CityMaxLength).IsRequired();
        builder.Property(x => x.PinCode).HasMaxLength(6);
        builder.Property(x => x.StateCode).HasMaxLength(2).IsRequired();
        builder.Property(x => x.Notes).HasMaxLength(Customer.NotesMaxLength);

        builder.HasOne<User>().WithMany().HasForeignKey(x => x.AssignedToId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Branch>().WithMany().HasForeignKey(x => x.BranchId).OnDelete(DeleteBehavior.Restrict);

        // Codes are never reused (last guard behind the numbering service). GSTIN is not unique: a match is only a warning.
        builder.HasIndex(x => new { x.CompanyId, x.Code }).IsUnique();
        builder.HasIndex(x => new { x.CompanyId, x.Gstin });
        builder.HasIndex(x => x.AssignedToId);
    }
}

internal sealed class CustomerContactConfiguration : IEntityTypeConfiguration<CustomerContact>
{
    public void Configure(EntityTypeBuilder<CustomerContact> builder)
    {
        builder.Property(x => x.Name).HasMaxLength(CustomerContact.NameMaxLength).IsRequired();
        builder.Property(x => x.Role).HasMaxLength(CustomerContact.RoleMaxLength);
        builder.Property(x => x.Mobile).HasMaxLength(10).IsRequired();
        builder.Property(x => x.Email).HasMaxLength(ContactRules.EmailMaxLength);

        builder.HasOne<Customer>().WithMany().HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.CustomerId);
        builder.HasIndex(x => new { x.CompanyId, x.Mobile });
    }
}

internal sealed class CustomerShowroomConfiguration : IEntityTypeConfiguration<CustomerShowroom>
{
    public void Configure(EntityTypeBuilder<CustomerShowroom> builder)
    {
        builder.Property(x => x.Name).HasMaxLength(CustomerShowroom.NameMaxLength).IsRequired();
        builder.Property(x => x.AddressLine1).HasMaxLength(PostalAddress.LineMaxLength).IsRequired();
        builder.Property(x => x.AddressLine2).HasMaxLength(PostalAddress.LineMaxLength);
        builder.Property(x => x.City).HasMaxLength(PostalAddress.CityMaxLength).IsRequired();
        builder.Property(x => x.PinCode).HasMaxLength(6);
        builder.Property(x => x.StateCode).HasMaxLength(2).IsRequired();
        builder.Property(x => x.ContactName).HasMaxLength(CustomerShowroom.ContactNameMaxLength);
        builder.Property(x => x.ContactMobile).HasMaxLength(10);

        builder.HasOne<Customer>().WithMany().HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.CustomerId);
    }
}
