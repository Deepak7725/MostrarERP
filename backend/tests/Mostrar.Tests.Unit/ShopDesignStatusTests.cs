using Mostrar.Domain.Design;

namespace Mostrar.Tests.Unit;

/// <summary>Decided 3 Dec 2026: a Quoted revision whose only quotation is deleted goes back to Draft and can change again.</summary>
public class ShopDesignStatusTests
{
    [Fact]
    public void A_quoted_revision_goes_back_to_an_editable_draft()
    {
        var design = new ShopDesign(null, 1);
        design.MarkQuoted();
        Assert.False(design.IsEditable);

        design.BackToDraft();
        Assert.Equal((ShopDesignStatus.Draft, true), (design.Status, design.IsEditable));
    }

    [Fact]
    public void A_lead_that_became_a_customer_can_still_get_a_new_revision()
    {
        var design = new ShopDesign(null, 4);
        design.LinkCustomer(8);
        var next = design.NewRevision("B");
        Assert.Equal(((long?)8, (long?)4), (next.CustomerId, next.LeadId));
    }

    [Fact]
    public void Only_a_quoted_revision_goes_back_to_draft()
    {
        Assert.Throws<ArgumentException>(() => new ShopDesign(null, 1).BackToDraft());
    }
}
