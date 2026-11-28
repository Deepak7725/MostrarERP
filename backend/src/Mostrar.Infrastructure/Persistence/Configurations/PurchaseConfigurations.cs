using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Mostrar.Domain.Inventory;
using Mostrar.Domain.Masters;
using Mostrar.Domain.Purchase;

namespace Mostrar.Infrastructure.Persistence.Configurations;

// Purchase: suppliers, purchase orders (task 3.2) and goods receipts (task 3.3).

internal sealed class SupplierConfiguration : IEntityTypeConfiguration<Supplier>
{
    public void Configure(EntityTypeBuilder<Supplier> builder)
    {
        builder.Property(x => x.Name).HasMaxLength(Supplier.NameMaxLength).IsRequired();
        builder.Property(x => x.Gstin).HasMaxLength(15);
        builder.Property(x => x.ContactPerson).HasMaxLength(Supplier.TextMaxLength);
        builder.Property(x => x.Mobile).HasMaxLength(10);
        builder.Property(x => x.Email).HasMaxLength(Supplier.TextMaxLength);
        builder.Property(x => x.AddressLine1).HasMaxLength(Supplier.TextMaxLength);
        builder.Property(x => x.AddressLine2).HasMaxLength(Supplier.TextMaxLength);
        builder.Property(x => x.City).HasMaxLength(100);
        builder.Property(x => x.PinCode).HasMaxLength(6);
        builder.Property(x => x.StateCode).HasMaxLength(2).IsRequired();
        builder.Property(x => x.MaterialsSupplied).HasMaxLength(Supplier.NotesMaxLength);
        builder.HasIndex(x => new { x.CompanyId, x.Name });
    }
}

internal sealed class PurchaseOrderConfiguration : IEntityTypeConfiguration<PurchaseOrder>
{
    public void Configure(EntityTypeBuilder<PurchaseOrder> builder)
    {
        builder.Property(x => x.Number).HasMaxLength(PurchaseOrder.NumberMaxLength).IsRequired();
        builder.Property(x => x.SupplierStateCode).HasMaxLength(2).IsRequired();
        builder.Property(x => x.OurStateCode).HasMaxLength(2).IsRequired();
        builder.Property(x => x.Terms).HasMaxLength(PurchaseOrder.TermsMaxLength);
        builder.Property(x => x.Notes).HasMaxLength(PurchaseOrder.NotesMaxLength);
        builder.Property(x => x.ReturnedReason).HasMaxLength(PurchaseOrder.ReasonMaxLength);
        builder.Property(x => x.CancelledReason).HasMaxLength(PurchaseOrder.ReasonMaxLength);
        builder.Property(x => x.Gross).HasPrecision(18, 2);
        builder.Property(x => x.Taxable).HasPrecision(18, 2);
        builder.Property(x => x.Cgst).HasPrecision(18, 2);
        builder.Property(x => x.Sgst).HasPrecision(18, 2);
        builder.Property(x => x.Igst).HasPrecision(18, 2);
        builder.Property(x => x.RoundOff).HasPrecision(18, 2);
        builder.Property(x => x.GrandTotal).HasPrecision(18, 2);
        builder.HasOne<Supplier>().WithMany().HasForeignKey(x => x.SupplierId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => new { x.CompanyId, x.Number }).IsUnique();
        builder.HasIndex(x => x.SupplierId);
    }
}

internal sealed class PurchaseOrderLineConfiguration : IEntityTypeConfiguration<PurchaseOrderLine>
{
    public void Configure(EntityTypeBuilder<PurchaseOrderLine> builder)
    {
        builder.Property(x => x.HsnCode).HasMaxLength(PurchaseOrderLine.HsnMaxLength);
        builder.Property(x => x.Quantity).HasPrecision(18, 3);
        builder.Property(x => x.Rate).HasPrecision(18, 2);
        builder.Property(x => x.GstPercent).HasPrecision(9, 4);
        builder.Property(x => x.Taxable).HasPrecision(18, 2);
        builder.Property(x => x.Cgst).HasPrecision(18, 2);
        builder.Property(x => x.Sgst).HasPrecision(18, 2);
        builder.Property(x => x.Igst).HasPrecision(18, 2);
        builder.HasOne<PurchaseOrder>().WithMany().HasForeignKey(x => x.PurchaseOrderId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Material>().WithMany().HasForeignKey(x => x.MaterialId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<MasterItem>().WithMany().HasForeignKey(x => x.UnitId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<TaxRate>().WithMany().HasForeignKey(x => x.TaxRateId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.PurchaseOrderId);
        builder.HasIndex(x => x.MaterialId);
    }
}

internal sealed class GoodsReceiptConfiguration : IEntityTypeConfiguration<GoodsReceipt>
{
    public void Configure(EntityTypeBuilder<GoodsReceipt> builder)
    {
        builder.Property(x => x.Number).HasMaxLength(GoodsReceipt.NumberMaxLength).IsRequired();
        builder.Property(x => x.SupplierInvoiceNo).HasMaxLength(GoodsReceipt.InvoiceNoMaxLength);
        builder.Property(x => x.Notes).HasMaxLength(GoodsReceipt.NotesMaxLength);
        builder.HasOne<Supplier>().WithMany().HasForeignKey(x => x.SupplierId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<PurchaseOrder>().WithMany().HasForeignKey(x => x.PurchaseOrderId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => new { x.CompanyId, x.Number }).IsUnique();
        builder.HasIndex(x => x.SupplierId);
        builder.HasIndex(x => x.PurchaseOrderId);
    }
}

internal sealed class GoodsReceiptLineConfiguration : IEntityTypeConfiguration<GoodsReceiptLine>
{
    public void Configure(EntityTypeBuilder<GoodsReceiptLine> builder)
    {
        builder.Property(x => x.ReceivedQuantity).HasPrecision(18, 3);
        builder.Property(x => x.AcceptedQuantity).HasPrecision(18, 3);
        builder.Property(x => x.Rate).HasPrecision(18, 2);
        builder.Property(x => x.Note).HasMaxLength(GoodsReceiptLine.NoteMaxLength);
        builder.Ignore(x => x.RejectedQuantity);
        builder.HasOne<GoodsReceipt>().WithMany().HasForeignKey(x => x.GoodsReceiptId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Material>().WithMany().HasForeignKey(x => x.MaterialId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<PurchaseOrderLine>().WithMany().HasForeignKey(x => x.PurchaseOrderLineId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.GoodsReceiptId);
        builder.HasIndex(x => x.PurchaseOrderLineId);
    }
}
