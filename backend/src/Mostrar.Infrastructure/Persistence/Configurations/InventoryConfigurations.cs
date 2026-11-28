using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Mostrar.Domain.Inventory;
using Mostrar.Domain.Masters;

namespace Mostrar.Infrastructure.Persistence.Configurations;

// Inventory: materials and their stock ledger (task 3.1).

internal sealed class MaterialConfiguration : IEntityTypeConfiguration<Material>
{
    public void Configure(EntityTypeBuilder<Material> builder)
    {
        builder.Property(x => x.Code).HasMaxLength(Material.CodeMaxLength).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(Material.NameMaxLength).IsRequired();
        builder.Property(x => x.MinimumStock).HasPrecision(18, 3);
        builder.Property(x => x.ReorderQuantity).HasPrecision(18, 3);
        builder.Property(x => x.StockOnHand).HasPrecision(18, 3);
        builder.Property(x => x.LastPurchaseRate).HasPrecision(18, 2);
        builder.Property(x => x.AverageCost).HasPrecision(18, 4);
        builder.Ignore(x => x.IsLow);

        builder.HasOne<MasterItem>().WithMany().HasForeignKey(x => x.CategoryId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<MasterItem>().WithMany().HasForeignKey(x => x.UnitId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<HsnCode>().WithMany().HasForeignKey(x => x.HsnCodeId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<TaxRate>().WithMany().HasForeignKey(x => x.TaxRateId).OnDelete(DeleteBehavior.Restrict);

        // Materials are switched off, never deleted, so a code is never freed (the service checks first for a friendly message).
        builder.HasIndex(x => new { x.CompanyId, x.Code }).IsUnique();
        builder.HasIndex(x => x.CategoryId);
    }
}

internal sealed class StockMovementConfiguration : IEntityTypeConfiguration<StockMovement>
{
    public void Configure(EntityTypeBuilder<StockMovement> builder)
    {
        builder.Property(x => x.QuantityIn).HasPrecision(18, 3);
        builder.Property(x => x.QuantityOut).HasPrecision(18, 3);
        builder.Property(x => x.Rate).HasPrecision(18, 4);
        builder.Property(x => x.Reference).HasMaxLength(StockMovement.ReferenceMaxLength);
        builder.Property(x => x.Note).HasMaxLength(StockMovement.NoteMaxLength);

        builder.HasOne<Material>().WithMany().HasForeignKey(x => x.MaterialId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Mostrar.Domain.Production.JobCard>().WithMany().HasForeignKey(x => x.JobCardId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => new { x.MaterialId, x.Date });
    }
}
