using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Mostrar.Domain.Numbering;

namespace Mostrar.Infrastructure.Persistence.Configurations;

internal sealed class NumberSeriesConfiguration : IEntityTypeConfiguration<NumberSeries>
{
    public void Configure(EntityTypeBuilder<NumberSeries> builder)
    {
        builder.Property(x => x.Format).HasMaxLength(NumberFormat.MaxLength).IsRequired();
        builder.HasIndex(x => new { x.CompanyId, x.DocumentType }).IsUnique();
    }
}

internal sealed class NumberCounterConfiguration : IEntityTypeConfiguration<NumberCounter>
{
    public void Configure(EntityTypeBuilder<NumberCounter> builder)
    {
        // One counter per document type and branch (0 = shared by all branches). The unique index also lets
        // INumberingService lock exactly one row when it raises a counter.
        builder.HasIndex(x => new { x.CompanyId, x.DocumentType, x.BranchId }).IsUnique();
    }
}
