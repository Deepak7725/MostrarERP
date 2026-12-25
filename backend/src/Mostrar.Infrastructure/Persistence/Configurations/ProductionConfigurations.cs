using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Organisation;
using Mostrar.Domain.Production;
using Mostrar.Domain.Sales;

namespace Mostrar.Infrastructure.Persistence.Configurations;

// Production: job cards, their components and their stages (task 2.3).

internal sealed class JobCardConfiguration : IEntityTypeConfiguration<JobCard>
{
    public void Configure(EntityTypeBuilder<JobCard> builder)
    {
        builder.Property(x => x.Number).HasMaxLength(JobCard.NumberMaxLength).IsRequired();
        builder.Property(x => x.Title).HasMaxLength(JobCard.TitleMaxLength).IsRequired();
        builder.Property(x => x.Notes).HasMaxLength(JobCard.NotesMaxLength);

        builder.HasOne<SalesOrder>().WithMany().HasForeignKey(x => x.SalesOrderId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<User>().WithMany().HasForeignKey(x => x.AssignedToId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Branch>().WithMany().HasForeignKey(x => x.BranchId).OnDelete(DeleteBehavior.Restrict);

        builder.HasIndex(x => new { x.CompanyId, x.Number }).IsUnique();
        builder.HasIndex(x => new { x.CompanyId, x.Status, x.TargetDate });
        builder.HasIndex(x => x.SalesOrderId);
        builder.HasIndex(x => x.AssignedToId);
    }
}

internal sealed class JobCardComponentConfiguration : IEntityTypeConfiguration<JobCardComponent>
{
    public void Configure(EntityTypeBuilder<JobCardComponent> builder)
    {
        builder.Property(x => x.Name).HasMaxLength(JobCardComponent.NameMaxLength).IsRequired();
        builder.Property(x => x.Size).HasMaxLength(JobCardComponent.SizeMaxLength);
        builder.Property(x => x.Material).HasMaxLength(JobCardComponent.TextMaxLength);
        builder.Property(x => x.Finish).HasMaxLength(JobCardComponent.TextMaxLength);
        builder.Property(x => x.Notes).HasMaxLength(JobCardComponent.NotesMaxLength);

        builder.HasOne<JobCard>().WithMany().HasForeignKey(x => x.JobCardId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<SalesOrderLine>().WithMany().HasForeignKey(x => x.SalesOrderLineId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.JobCardId);
    }
}

internal sealed class JobCardStageConfiguration : IEntityTypeConfiguration<JobCardStage>
{
    public void Configure(EntityTypeBuilder<JobCardStage> builder)
    {
        builder.Property(x => x.Name).HasMaxLength(Domain.Masters.ProductionStage.NameMaxLength).IsRequired();
        builder.Property(x => x.PlannedDays).HasPrecision(9, 2);
        builder.Property(x => x.Note).HasMaxLength(JobCardStage.NoteMaxLength);

        builder.HasOne<JobCard>().WithMany().HasForeignKey(x => x.JobCardId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.JobCardId);
    }
}
