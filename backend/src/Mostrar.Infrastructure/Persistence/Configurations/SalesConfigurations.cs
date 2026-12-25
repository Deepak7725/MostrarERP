using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Mostrar.Domain.Catalogue;
using Mostrar.Domain.Crm;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Masters;
using Mostrar.Domain.Organisation;
using Mostrar.Domain.Sales;

namespace Mostrar.Infrastructure.Persistence.Configurations;

// Sales: quotations and their lines (task 1.8).

internal sealed class QuotationConfiguration : IEntityTypeConfiguration<Quotation>
{
    public void Configure(EntityTypeBuilder<Quotation> builder)
    {
        builder.Property(x => x.Number).HasMaxLength(Quotation.NumberMaxLength).IsRequired();
        builder.Property(x => x.PlaceOfSupply).HasMaxLength(2).IsRequired();
        builder.Property(x => x.SellerStateCode).HasMaxLength(2).IsRequired();
        builder.Property(x => x.Terms).HasMaxLength(Quotation.TermsMaxLength);
        builder.Property(x => x.Notes).HasMaxLength(Quotation.NotesMaxLength);
        builder.Property(x => x.TurnedDownReason).HasMaxLength(Quotation.ReasonMaxLength);
        builder.Property(x => x.RejectedReason).HasMaxLength(Quotation.ReasonMaxLength);
        builder.Property(x => x.ApprovedDiscountPercent).HasPrecision(9, 4);

        builder.HasOne<Customer>().WithMany().HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Lead>().WithMany().HasForeignKey(x => x.LeadId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<CustomerShowroom>().WithMany().HasForeignKey(x => x.ShowroomId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<User>().WithMany().HasForeignKey(x => x.AssignedToId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<User>().WithMany().HasForeignKey(x => x.DiscountApprovedById).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Branch>().WithMany().HasForeignKey(x => x.BranchId).OnDelete(DeleteBehavior.Restrict);

        // A number + version is never reused, even after a delete (last guard behind the numbering service).
        builder.HasIndex(x => new { x.CompanyId, x.Number, x.VersionNumber }).IsUnique();
        builder.HasIndex(x => new { x.CompanyId, x.Status, x.ValidTill });
        builder.HasIndex(x => x.CustomerId);
        builder.HasIndex(x => x.LeadId);
        builder.HasIndex(x => x.AssignedToId);

        // The customer's link finds the quotation by this key across companies (task 1.9).
        builder.Property(x => x.ShareToken).HasMaxLength(Quotation.ShareTokenLength).IsRequired();
        builder.HasIndex(x => x.ShareToken).IsUnique();

        // Made from a shop design revision (task D.7).
        builder.Property(x => x.DesignFingerprint).HasMaxLength(Quotation.FingerprintLength);
        builder.HasOne<Domain.Design.ShopDesign>().WithMany().HasForeignKey(x => x.ShopDesignId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.ShopDesignId);
    }
}

internal sealed class SalesOrderConfiguration : IEntityTypeConfiguration<SalesOrder>
{
    public void Configure(EntityTypeBuilder<SalesOrder> builder)
    {
        builder.Property(x => x.Number).HasMaxLength(SalesOrder.NumberMaxLength).IsRequired();
        builder.Property(x => x.PlaceOfSupply).HasMaxLength(2).IsRequired();
        builder.Property(x => x.SellerStateCode).HasMaxLength(2).IsRequired();
        builder.Property(x => x.Notes).HasMaxLength(SalesOrder.NotesMaxLength);
        builder.Property(x => x.CancelReason).HasMaxLength(SalesOrder.ReasonMaxLength);
        builder.Property(x => x.ShortCloseReason).HasMaxLength(SalesOrder.ReasonMaxLength);

        builder.HasOne<Customer>().WithMany().HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<CustomerShowroom>().WithMany().HasForeignKey(x => x.ShowroomId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Quotation>().WithMany().HasForeignKey(x => x.QuotationId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<User>().WithMany().HasForeignKey(x => x.AssignedToId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Branch>().WithMany().HasForeignKey(x => x.BranchId).OnDelete(DeleteBehavior.Restrict);

        builder.HasIndex(x => new { x.CompanyId, x.Number }).IsUnique();
        builder.HasIndex(x => new { x.CompanyId, x.Status, x.PromisedDate });
        builder.HasIndex(x => x.CustomerId);
        builder.HasIndex(x => x.QuotationId);
        builder.HasIndex(x => x.AssignedToId);
    }
}

internal sealed class SalesOrderLineConfiguration : IEntityTypeConfiguration<SalesOrderLine>
{
    public void Configure(EntityTypeBuilder<SalesOrderLine> builder)
    {
        builder.Property(x => x.Description).HasMaxLength(QuotationLine.DescriptionMaxLength).IsRequired();
        builder.Property(x => x.HsnCode).HasMaxLength(QuotationLine.HsnMaxLength);
        builder.Property(x => x.Quantity).HasPrecision(18, 3);
        builder.Property(x => x.DiscountPercent).HasPrecision(9, 4);
        builder.Property(x => x.GstPercent).HasPrecision(9, 4);

        builder.HasOne<SalesOrder>().WithMany().HasForeignKey(x => x.SalesOrderId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<ProductVariant>().WithMany().HasForeignKey(x => x.ProductVariantId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<MasterItem>().WithMany().HasForeignKey(x => x.FinishId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<MasterItem>().WithMany().HasForeignKey(x => x.ColourId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<MasterItem>().WithMany().HasForeignKey(x => x.UnitId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<TaxRate>().WithMany().HasForeignKey(x => x.TaxRateId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.SalesOrderId);
        builder.HasIndex(x => x.ProductVariantId);
    }
}

internal sealed class ReceiptConfiguration : IEntityTypeConfiguration<Receipt>
{
    public void Configure(EntityTypeBuilder<Receipt> builder)
    {
        builder.Property(x => x.Number).HasMaxLength(Receipt.NumberMaxLength).IsRequired();
        builder.Property(x => x.Reference).HasMaxLength(Receipt.ReferenceMaxLength);
        builder.Property(x => x.CancelReason).HasMaxLength(Receipt.ReasonMaxLength);
        builder.Property(x => x.Amount).HasPrecision(18, 2);
        builder.Property(x => x.RefundReference).HasMaxLength(Receipt.ReferenceMaxLength);
        builder.Ignore(x => x.CanMarkRefunded);

        builder.HasOne<Customer>().WithMany().HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<SalesOrder>().WithMany().HasForeignKey(x => x.SalesOrderId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<MasterItem>().WithMany().HasForeignKey(x => x.PaymentModeId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<MasterItem>().WithMany().HasForeignKey(x => x.RefundModeId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<BankAccount>().WithMany().HasForeignKey(x => x.BankAccountId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<User>().WithMany().HasForeignKey(x => x.AssignedToId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Branch>().WithMany().HasForeignKey(x => x.BranchId).OnDelete(DeleteBehavior.Restrict);

        builder.HasIndex(x => new { x.CompanyId, x.Number }).IsUnique();
        builder.HasIndex(x => x.SalesOrderId);
        builder.HasIndex(x => x.CustomerId);
        builder.HasIndex(x => x.ReceiptDate);
    }
}

// Invoices (task 4.1). Number is blank while Draft; the unique index skips blanks on both databases.
internal sealed class InvoiceConfiguration : IEntityTypeConfiguration<Invoice>
{
    public void Configure(EntityTypeBuilder<Invoice> builder)
    {
        builder.Property(x => x.Number).HasMaxLength(Invoice.NumberMaxLength);
        builder.Property(x => x.PlaceOfSupply).HasMaxLength(2).IsRequired();
        builder.Property(x => x.SellerStateCode).HasMaxLength(2).IsRequired();
        builder.Property(x => x.CancelReason).HasMaxLength(Invoice.ReasonMaxLength);
        builder.Property(x => x.SellerBlock).HasMaxLength(DocumentParties.BlockMaxLength);
        builder.Property(x => x.BuyerBlock).HasMaxLength(DocumentParties.BlockMaxLength);
        builder.Property(x => x.BuyerGstin).HasMaxLength(DocumentParties.GstinMaxLength);
        builder.Property(x => x.ShipToBlock).HasMaxLength(DocumentParties.BlockMaxLength);
        builder.Ignore(x => x.Balance);

        builder.HasOne<Customer>().WithMany().HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<CustomerShowroom>().WithMany().HasForeignKey(x => x.ShowroomId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<SalesOrder>().WithMany().HasForeignKey(x => x.SalesOrderId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<User>().WithMany().HasForeignKey(x => x.AssignedToId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Branch>().WithMany().HasForeignKey(x => x.BranchId).OnDelete(DeleteBehavior.Restrict);

        builder.HasIndex(x => new { x.CompanyId, x.Number }).IsUnique();
        builder.HasIndex(x => x.SalesOrderId);
        builder.HasIndex(x => x.CustomerId);
        builder.HasIndex(x => x.InvoiceDate);
    }
}

internal sealed class InvoiceLineConfiguration : IEntityTypeConfiguration<InvoiceLine>
{
    public void Configure(EntityTypeBuilder<InvoiceLine> builder)
    {
        builder.Property(x => x.HsnCode).HasMaxLength(InvoiceLine.HsnMaxLength);
        builder.Property(x => x.Quantity).HasPrecision(18, 3);
        builder.Property(x => x.GstPercent).HasPrecision(9, 4);

        builder.HasOne<Invoice>().WithMany().HasForeignKey(x => x.InvoiceId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<SalesOrderLine>().WithMany().HasForeignKey(x => x.SalesOrderLineId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.InvoiceId);
        builder.HasIndex(x => x.SalesOrderLineId);
    }
}

internal sealed class InvoiceAdvanceConfiguration : IEntityTypeConfiguration<InvoiceAdvance>
{
    public void Configure(EntityTypeBuilder<InvoiceAdvance> builder)
    {
        builder.Property(x => x.Amount).HasPrecision(18, 2);
        builder.HasOne<Invoice>().WithMany().HasForeignKey(x => x.InvoiceId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Receipt>().WithMany().HasForeignKey(x => x.ReceiptId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<OrderCredit>().WithMany().HasForeignKey(x => x.OrderCreditId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.InvoiceId);
        builder.HasIndex(x => x.ReceiptId);
        builder.HasIndex(x => x.OrderCreditId);
    }
}

// Customer credit on an order, and paid back (task H.3).
internal sealed class OrderCreditConfiguration : IEntityTypeConfiguration<OrderCredit>
{
    public void Configure(EntityTypeBuilder<OrderCredit> builder)
    {
        builder.HasOne<SalesOrder>().WithMany().HasForeignKey(x => x.SalesOrderId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Receipt>().WithMany().HasForeignKey(x => x.ReceiptId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<CreditNote>().WithMany().HasForeignKey(x => x.CreditNoteId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.SalesOrderId);
        builder.HasIndex(x => x.ReceiptId);
        builder.HasIndex(x => x.CreditNoteId);
    }
}

internal sealed class CreditRefundConfiguration : IEntityTypeConfiguration<CreditRefund>
{
    public void Configure(EntityTypeBuilder<CreditRefund> builder)
    {
        builder.Property(x => x.Reference).HasMaxLength(Receipt.ReferenceMaxLength);
        builder.Property(x => x.CancelReason).HasMaxLength(Receipt.ReasonMaxLength);

        builder.HasOne<Customer>().WithMany().HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<MasterItem>().WithMany().HasForeignKey(x => x.PaymentModeId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<BankAccount>().WithMany().HasForeignKey(x => x.BankAccountId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<User>().WithMany().HasForeignKey(x => x.AssignedToId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Branch>().WithMany().HasForeignKey(x => x.BranchId).OnDelete(DeleteBehavior.Restrict);

        builder.HasIndex(x => x.CustomerId);
        builder.HasIndex(x => x.RefundDate);
    }
}

internal sealed class CreditRefundPartConfiguration : IEntityTypeConfiguration<CreditRefundPart>
{
    public void Configure(EntityTypeBuilder<CreditRefundPart> builder)
    {
        builder.HasOne<CreditRefund>().WithMany().HasForeignKey(x => x.CreditRefundId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Receipt>().WithMany().HasForeignKey(x => x.ReceiptId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<CreditNote>().WithMany().HasForeignKey(x => x.CreditNoteId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.CreditRefundId);
        builder.HasIndex(x => x.ReceiptId);
        builder.HasIndex(x => x.CreditNoteId);
    }
}

// Collections (task 4.2).
internal sealed class InvoicePaymentConfiguration : IEntityTypeConfiguration<InvoicePayment>
{
    public void Configure(EntityTypeBuilder<InvoicePayment> builder)
    {
        builder.HasOne<Invoice>().WithMany().HasForeignKey(x => x.InvoiceId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Receipt>().WithMany().HasForeignKey(x => x.ReceiptId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<CreditNote>().WithMany().HasForeignKey(x => x.CreditNoteId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.InvoiceId);
        builder.HasIndex(x => x.ReceiptId);
        builder.HasIndex(x => x.CreditNoteId);
    }
}

internal sealed class CreditNoteConfiguration : IEntityTypeConfiguration<CreditNote>
{
    public void Configure(EntityTypeBuilder<CreditNote> builder)
    {
        builder.Property(x => x.Number).HasMaxLength(CreditNote.NumberMaxLength).IsRequired();
        builder.Property(x => x.Reason).HasMaxLength(CreditNote.ReasonMaxLength).IsRequired();
        builder.Property(x => x.CancelReason).HasMaxLength(CreditNote.ReasonMaxLength);
        builder.Property(x => x.SellerBlock).HasMaxLength(DocumentParties.BlockMaxLength);
        builder.Property(x => x.BuyerBlock).HasMaxLength(DocumentParties.BlockMaxLength);
        builder.Property(x => x.BuyerGstin).HasMaxLength(DocumentParties.GstinMaxLength);
        builder.Property(x => x.PlaceOfSupply).HasMaxLength(2).IsRequired();
        builder.Property(x => x.SellerStateCode).HasMaxLength(2).IsRequired();

        builder.HasOne<Invoice>().WithMany().HasForeignKey(x => x.InvoiceId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Customer>().WithMany().HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<User>().WithMany().HasForeignKey(x => x.AssignedToId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Branch>().WithMany().HasForeignKey(x => x.BranchId).OnDelete(DeleteBehavior.Restrict);

        builder.HasIndex(x => new { x.CompanyId, x.Number }).IsUnique();
        builder.HasIndex(x => x.InvoiceId);
        builder.HasIndex(x => x.CustomerId);
        builder.HasIndex(x => x.NoteDate);
    }
}

internal sealed class CreditNoteLineConfiguration : IEntityTypeConfiguration<CreditNoteLine>
{
    public void Configure(EntityTypeBuilder<CreditNoteLine> builder)
    {
        builder.Property(x => x.HsnCode).HasMaxLength(InvoiceLine.HsnMaxLength);
        builder.Property(x => x.Quantity).HasPrecision(18, 3);
        builder.Property(x => x.GstPercent).HasPrecision(9, 4);

        builder.HasOne<CreditNote>().WithMany().HasForeignKey(x => x.CreditNoteId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<InvoiceLine>().WithMany().HasForeignKey(x => x.InvoiceLineId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.CreditNoteId);
        builder.HasIndex(x => x.InvoiceLineId);
    }
}

internal sealed class QuotationDesignConfiguration:IEntityTypeConfiguration<QuotationDesign>
{
    public void Configure(EntityTypeBuilder<QuotationDesign> builder)
    {
        builder.Property(x => x.QuotationNumber).HasMaxLength(Quotation.NumberMaxLength).IsRequired();
        builder.Property(x => x.Revision).HasMaxLength(QuotationDesign.LetterMaxLength).IsRequired();
        builder.Property(x => x.Feedback).HasMaxLength(QuotationDesign.FeedbackMaxLength);
        builder.Property(x => x.ApprovedBy).HasMaxLength(QuotationDesign.ApprovedByMaxLength);

        // A revision letter is never reused for a quotation number, even after a delete.
        builder.HasIndex(x => new { x.CompanyId, x.QuotationNumber, x.Revision }).IsUnique();
    }
}

internal sealed class QuotationLineConfiguration: IEntityTypeConfiguration<QuotationLine>
{
    public void Configure(EntityTypeBuilder<QuotationLine> builder)
    {
        builder.Property(x => x.Description).HasMaxLength(QuotationLine.DescriptionMaxLength).IsRequired();
        builder.Property(x => x.HsnCode).HasMaxLength(QuotationLine.HsnMaxLength);
        builder.Property(x => x.Quantity).HasPrecision(18, 3);
        builder.Property(x => x.DiscountPercent).HasPrecision(9, 4);
        builder.Property(x => x.GstPercent).HasPrecision(9, 4);

        builder.HasOne<Quotation>().WithMany().HasForeignKey(x => x.QuotationId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<ProductVariant>().WithMany().HasForeignKey(x => x.ProductVariantId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<MasterItem>().WithMany().HasForeignKey(x => x.FinishId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<MasterItem>().WithMany().HasForeignKey(x => x.ColourId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<MasterItem>().WithMany().HasForeignKey(x => x.UnitId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<TaxRate>().WithMany().HasForeignKey(x => x.TaxRateId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.QuotationId);
        builder.HasIndex(x => x.ProductVariantId);
    }
}
