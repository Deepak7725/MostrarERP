using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Mostrar.Domain.Crm;
using Mostrar.Domain.Dispatch;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Organisation;
using Mostrar.Domain.Production;
using Mostrar.Domain.Sales;

namespace Mostrar.Infrastructure.Persistence.Configurations;

// Dispatch & installation (task 5.1).

internal sealed class DeliveryChallanConfiguration : IEntityTypeConfiguration<DeliveryChallan>
{
    public void Configure(EntityTypeBuilder<DeliveryChallan> builder)
    {
        builder.Property(x => x.Number).HasMaxLength(DeliveryChallan.NumberMaxLength).IsRequired();
        builder.Property(x => x.Transporter).HasMaxLength(DeliveryChallan.TransporterMaxLength);
        builder.Property(x => x.VehicleNumber).HasMaxLength(DeliveryChallan.VehicleMaxLength);
        builder.Property(x => x.LrNumber).HasMaxLength(DeliveryChallan.LrMaxLength);
        builder.Property(x => x.DriverPhone).HasMaxLength(10);
        builder.Property(x => x.ReceivedBy).HasMaxLength(DeliveryChallan.ReceivedByMaxLength);

        builder.HasOne<SalesOrder>().WithMany().HasForeignKey(x => x.SalesOrderId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Customer>().WithMany().HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<CustomerShowroom>().WithMany().HasForeignKey(x => x.ShowroomId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<User>().WithMany().HasForeignKey(x => x.AssignedToId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Branch>().WithMany().HasForeignKey(x => x.BranchId).OnDelete(DeleteBehavior.Restrict);

        builder.HasIndex(x => new { x.CompanyId, x.Number }).IsUnique();
        builder.HasIndex(x => x.SalesOrderId);
        builder.HasIndex(x => x.ChallanDate);
    }
}

internal sealed class DeliveryChallanJobConfiguration : IEntityTypeConfiguration<DeliveryChallanJob>
{
    public void Configure(EntityTypeBuilder<DeliveryChallanJob> builder)
    {
        builder.HasOne<DeliveryChallan>().WithMany().HasForeignKey(x => x.ChallanId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<JobCard>().WithMany().HasForeignKey(x => x.JobCardId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.ChallanId);
        builder.HasIndex(x => x.JobCardId);
    }
}

internal sealed class DeliveryChallanPackageConfiguration : IEntityTypeConfiguration<DeliveryChallanPackage>
{
    public void Configure(EntityTypeBuilder<DeliveryChallanPackage> builder)
    {
        builder.Property(x => x.Contents).HasMaxLength(DeliveryChallanPackage.ContentsMaxLength).IsRequired();
        builder.HasOne<DeliveryChallan>().WithMany().HasForeignKey(x => x.ChallanId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.ChallanId);
    }
}

internal sealed class InstallationConfiguration : IEntityTypeConfiguration<Installation>
{
    public void Configure(EntityTypeBuilder<Installation> builder)
    {
        builder.Property(x => x.DoneBy).HasMaxLength(Installation.DoneByMaxLength);
        builder.Property(x => x.SignOffName).HasMaxLength(Installation.SignOffMaxLength);
        builder.Property(x => x.Notes).HasMaxLength(Installation.NotesMaxLength);

        builder.HasOne<SalesOrder>().WithMany().HasForeignKey(x => x.SalesOrderId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Customer>().WithMany().HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<CustomerShowroom>().WithMany().HasForeignKey(x => x.ShowroomId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<User>().WithMany().HasForeignKey(x => x.AssignedToId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Branch>().WithMany().HasForeignKey(x => x.BranchId).OnDelete(DeleteBehavior.Restrict);

        builder.HasIndex(x => x.SalesOrderId);
        builder.HasIndex(x => new { x.CompanyId, x.Status, x.PlannedDate });
    }
}
