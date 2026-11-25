using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Mostrar.Domain.Catalogue;
using Mostrar.Domain.Design;
using Mostrar.Domain.Masters;

namespace Mostrar.Infrastructure.Persistence.Configurations;

// The Design library (task D.1). Names are checked unique among live rows by the service (soft delete, pitfall in HANDOFF).

internal sealed class PaletteColourConfiguration : IEntityTypeConfiguration<PaletteColour>
{
    public void Configure(EntityTypeBuilder<PaletteColour> builder)
    {
        builder.Property(x => x.Name).HasMaxLength(PaletteColour.NameMaxLength).IsRequired();
        builder.Property(x => x.Code).HasMaxLength(PaletteColour.CodeMaxLength);
        builder.Property(x => x.Hex).HasMaxLength(7).IsRequired();
        builder.HasOne<MasterItem>().WithMany().HasForeignKey(x => x.CatalogueOptionId).OnDelete(DeleteBehavior.Restrict);
    }
}

internal sealed class DesignThemeConfiguration : IEntityTypeConfiguration<DesignTheme>
{
    public void Configure(EntityTypeBuilder<DesignTheme> builder)
    {
        builder.Property(x => x.Name).HasMaxLength(DesignTheme.NameMaxLength).IsRequired();
        foreach (var slot in Enum.GetValues<ThemeSlot>())
        {
            builder.HasOne<PaletteColour>().WithMany().HasForeignKey($"{slot}Id").OnDelete(DeleteBehavior.Restrict);
        }

        builder.HasOne<Backdrop>().WithMany().HasForeignKey(x => x.BackdropId).OnDelete(DeleteBehavior.Restrict);
    }
}

internal sealed class UnitTypeConfiguration : IEntityTypeConfiguration<UnitType>
{
    public void Configure(EntityTypeBuilder<UnitType> builder)
    {
        builder.Property(x => x.Name).HasMaxLength(UnitType.NameMaxLength).IsRequired();
        builder.Property(x => x.ShelfHeights).HasMaxLength(200).IsRequired();
        builder.Property(x => x.PlanColour).HasMaxLength(7).IsRequired();
        builder.Ignore(x => x.Shelves);
    }
}

internal sealed class BackdropConfiguration : IEntityTypeConfiguration<Backdrop>
{
    public void Configure(EntityTypeBuilder<Backdrop> builder)
    {
        builder.Property(x => x.Name).HasMaxLength(Backdrop.NameMaxLength).IsRequired();
        builder.Property(x => x.Tags).HasMaxLength(Backdrop.TagsMaxLength);
        builder.Property(x => x.SourceLink).HasMaxLength(Backdrop.LinkMaxLength);
        builder.Property(x => x.ImageKey).HasMaxLength(80).IsRequired();
        builder.Property(x => x.ImageType).HasMaxLength(30).IsRequired();
        builder.Property(x => x.Rate).HasPrecision(18, 2);
    }
}

internal sealed class DesignPropConfiguration : IEntityTypeConfiguration<DesignProp>
{
    public void Configure(EntityTypeBuilder<DesignProp> builder)
    {
        builder.Property(x => x.ModelKey).HasMaxLength(80);
        builder.HasOne<ProductVariant>().WithMany().HasForeignKey(x => x.VariantId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<MasterItem>().WithMany().HasForeignKey(x => x.PropTypeId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.VariantId);
    }
}

internal sealed class ExtraChargeConfiguration : IEntityTypeConfiguration<ExtraCharge>
{
    public void Configure(EntityTypeBuilder<ExtraCharge> builder)
    {
        builder.Property(x => x.Name).HasMaxLength(ExtraCharge.NameMaxLength).IsRequired();
        builder.Property(x => x.DefaultAmount).HasPrecision(18, 2);
        builder.Property(x => x.DefaultPercent).HasPrecision(9, 4);
        builder.HasOne<TaxRate>().WithMany().HasForeignKey(x => x.TaxRateId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<HsnCode>().WithMany().HasForeignKey(x => x.HsnCodeId).OnDelete(DeleteBehavior.Restrict);
    }
}
