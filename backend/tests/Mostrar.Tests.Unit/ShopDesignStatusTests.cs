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
    public void Only_a_quoted_revision_goes_back_to_draft()
    {
        Assert.Throws<ArgumentException>(() => new ShopDesign(null, 1).BackToDraft());
    }
}
