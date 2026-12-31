using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Mostrar.Domain.Catalogue;
using Mostrar.Domain.Crm;
using Mostrar.Domain.Design;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Masters;
using Mostrar.Domain.Organisation;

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
        builder.HasOne<MasterItem>().WithMany().HasForeignKey(x => x.FillPropTypeId).OnDelete(DeleteBehavior.Restrict);
    }
}

internal sealed class BackdropConfiguration : IEntityTypeConfiguration<Backdrop>
{
    public void Configure(EntityTypeBuilder<Backdrop> builder)
    {
        builder.Property(x => x.Name).HasMaxLength(Backdrop.NameMaxLength).IsRequired();
        builder.Property(x => x.Tags).HasMaxLength(Backdrop.TagsMaxLength);
        builder.Property(x => x.ImageKey).HasMaxLength(Domain.Records.Attachment.StorageKeyMaxLength).IsRequired();
        builder.Property(x => x.ImageType).HasMaxLength(30).IsRequired();
        builder.Property(x => x.Rate).HasPrecision(18, 2);
        builder.HasOne<HsnCode>().WithMany().HasForeignKey(x => x.HsnCodeId).OnDelete(DeleteBehavior.Restrict);
    }
}

internal sealed class DesignPropConfiguration : IEntityTypeConfiguration<DesignProp>
{
    public void Configure(EntityTypeBuilder<DesignProp> builder)
    {
        builder.Property(x => x.ModelKey).HasMaxLength(Domain.Records.Attachment.StorageKeyMaxLength);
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

// Shop designs (task D.2).

internal sealed class ShopDesignConfiguration : IEntityTypeConfiguration<ShopDesign>
{
    public void Configure(EntityTypeBuilder<ShopDesign> builder)
    {
        builder.Property(x => x.Number).HasMaxLength(ShopDesign.NumberMaxLength).IsRequired();
        builder.Property(x => x.Revision).HasMaxLength(ShopDesign.RevisionMaxLength).IsRequired();
        builder.Property(x => x.FloorName).HasMaxLength(ShopDesign.FloorNameMaxLength).IsRequired();
        builder.Property(x => x.Notes).HasMaxLength(ShopDesign.NotesMaxLength);
        builder.Property(x => x.PlanPictureKey).HasMaxLength(Domain.Records.Attachment.StorageKeyMaxLength); // task E.10
        builder.Property(x => x.PlanPictureType).HasMaxLength(30);
        builder.Property(x => x.PlanPictureMmPerPx).HasPrecision(12, 6);
        builder.Property(x => x.PlanPictureAngle).HasPrecision(9, 4);

        builder.HasOne<Customer>().WithMany().HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Lead>().WithMany().HasForeignKey(x => x.LeadId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<CustomerShowroom>().WithMany().HasForeignKey(x => x.ShowroomId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<User>().WithMany().HasForeignKey(x => x.AssignedToId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Branch>().WithMany().HasForeignKey(x => x.BranchId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<DesignTheme>().WithMany().HasForeignKey(x => x.ThemeId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<PaletteColour>().WithMany().HasForeignKey(x => x.FloorColourId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<PaletteColour>().WithMany().HasForeignKey(x => x.CeilingColourId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<PaletteColour>().WithMany().HasForeignKey(x => x.FloorAccentColourId).OnDelete(DeleteBehavior.Restrict); // task D.19
        builder.HasOne<PaletteColour>().WithMany().HasForeignKey(x => x.WallColourId).OnDelete(DeleteBehavior.Restrict);

        // A number + revision letter is never reused, even after a delete (last guard behind the numbering service).
        builder.HasIndex(x => new { x.CompanyId, x.Number, x.Revision }).IsUnique();
        builder.HasIndex(x => x.CustomerId);
        builder.HasIndex(x => x.LeadId);
        builder.HasIndex(x => x.AssignedToId);
    }
}

internal sealed class ShopWallConfiguration : IEntityTypeConfiguration<ShopWall>
{
    public void Configure(EntityTypeBuilder<ShopWall> builder)
    {
        builder.Property(x => x.Name).HasMaxLength(ShopWall.NameMaxLength).IsRequired();
        builder.HasOne<ShopDesign>().WithMany().HasForeignKey(x => x.ShopDesignId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<PaletteColour>().WithMany().HasForeignKey(x => x.ColourId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.ShopDesignId);
    }
}

internal sealed class ShopOpeningConfiguration : IEntityTypeConfiguration<ShopOpening>
{
    public void Configure(EntityTypeBuilder<ShopOpening> builder)
    {
        builder.Property(x => x.Name).HasMaxLength(ShopOpening.NameMaxLength);
        builder.HasOne<ShopWall>().WithMany().HasForeignKey(x => x.ShopWallId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.ShopWallId);
    }
}

internal sealed class ShopUnitConfiguration : IEntityTypeConfiguration<ShopUnit>
{
    public void Configure(EntityTypeBuilder<ShopUnit> builder)
    {
        builder.Property(x => x.Name).HasMaxLength(ShopUnit.NameMaxLength).IsRequired();
        builder.Property(x => x.Code).HasMaxLength(ShopUnit.CodeMaxLength);
        builder.Property(x => x.ShelfHeights).HasMaxLength(200).IsRequired();
        builder.HasOne<ShopDesign>().WithMany().HasForeignKey(x => x.ShopDesignId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<ShopWall>().WithMany().HasForeignKey(x => x.ShopWallId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<UnitType>().WithMany().HasForeignKey(x => x.UnitTypeId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Backdrop>().WithMany().HasForeignKey(x => x.BackdropId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<PaletteColour>().WithMany().HasForeignKey(x => x.CabinetColourId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<PaletteColour>().WithMany().HasForeignKey(x => x.ShelfColourId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<PaletteColour>().WithMany().HasForeignKey(x => x.PillarColourId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<PaletteColour>().WithMany().HasForeignKey(x => x.GlassColourId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<PaletteColour>().WithMany().HasForeignKey(x => x.BoardColourId).OnDelete(DeleteBehavior.Restrict);
        builder.Ignore(x => x.Finishes);
        builder.Ignore(x => x.MergeList);
        builder.Property(x => x.NicheMerges).HasMaxLength(ShopUnit.NicheMergesMaxLength); // task K.5
        builder.HasIndex(x => x.ShopDesignId);
        builder.HasIndex(x => x.ShopWallId);
        builder.HasIndex(x => x.UnitTypeId);
    }
}

internal sealed class ShopPlacementConfiguration : IEntityTypeConfiguration<ShopPlacement>
{
    public void Configure(EntityTypeBuilder<ShopPlacement> builder)
    {
        builder.HasOne<ShopUnit>().WithMany().HasForeignKey(x => x.ShopUnitId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<DesignProp>().WithMany().HasForeignKey(x => x.PropId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<PaletteColour>().WithMany().HasForeignKey(x => x.BodyColourId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<PaletteColour>().WithMany().HasForeignKey(x => x.MetalColourId).OnDelete(DeleteBehavior.Restrict);
        builder.Ignore(x => x.PositionList);
        builder.HasIndex(x => x.ShopUnitId);
        builder.HasIndex(x => x.PropId);
    }
}

internal sealed class ShopBaseConfiguration : IEntityTypeConfiguration<ShopBase>
{
    public void Configure(EntityTypeBuilder<ShopBase> builder)
    {
        builder.HasOne<ShopUnit>().WithMany().HasForeignKey(x => x.ShopUnitId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<PaletteColour>().WithMany().HasForeignKey(x => x.ColourId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Backdrop>().WithMany().HasForeignKey(x => x.PrintBackdropId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<BaseType>().WithMany().HasForeignKey(x => x.BaseTypeId).OnDelete(DeleteBehavior.Restrict);
        builder.Property(x => x.Rate).HasPrecision(18, 2);
        builder.HasIndex(x => x.ShopUnitId);
    }
}

internal sealed class ShopTrayConfiguration : IEntityTypeConfiguration<ShopTray>
{
    public void Configure(EntityTypeBuilder<ShopTray> builder)
    {
        builder.HasOne<ShopUnit>().WithMany().HasForeignKey(x => x.ShopUnitId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<PaletteColour>().WithMany().HasForeignKey(x => x.ColourId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<PaletteColour>().WithMany().HasForeignKey(x => x.PadColourId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<TrayType>().WithMany().HasForeignKey(x => x.TrayTypeId).OnDelete(DeleteBehavior.Restrict);
        builder.Ignore(x => x.PositionList);
        builder.Property(x => x.Rate).HasPrecision(18, 2);
        builder.HasIndex(x => x.ShopUnitId);
    }
}

internal sealed class ShopShelfLookConfiguration : IEntityTypeConfiguration<ShopShelfLook>
{
    public void Configure(EntityTypeBuilder<ShopShelfLook> builder)
    {
        builder.HasOne<ShopUnit>().WithMany().HasForeignKey(x => x.ShopUnitId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<PaletteColour>().WithMany().HasForeignKey(x => x.BackColourId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Backdrop>().WithMany().HasForeignKey(x => x.BackdropId).OnDelete(DeleteBehavior.Restrict);

        // Not unique: a removed look stays as a soft-deleted row, so the same shelf may come back. One per shelf is checked on save.
        builder.HasIndex(x => new { x.ShopUnitId, x.Shelf });
    }
}

internal sealed class TrayTypeConfiguration : IEntityTypeConfiguration<TrayType>
{
    public void Configure(EntityTypeBuilder<TrayType> builder)
    {
        builder.Property(x => x.Name).HasMaxLength(TrayType.NameMaxLength).IsRequired();
        builder.Property(x => x.Rate).HasPrecision(18, 2);
        builder.HasOne<HsnCode>().WithMany().HasForeignKey(x => x.HsnCodeId).OnDelete(DeleteBehavior.Restrict);
    }
}

internal sealed class BaseTypeConfiguration : IEntityTypeConfiguration<BaseType>
{
    public void Configure(EntityTypeBuilder<BaseType> builder)
    {
        builder.Property(x => x.Name).HasMaxLength(BaseType.NameMaxLength).IsRequired();
        builder.Property(x => x.Rate).HasPrecision(18, 2);
        builder.HasOne<HsnCode>().WithMany().HasForeignKey(x => x.HsnCodeId).OnDelete(DeleteBehavior.Restrict);
    }
}
