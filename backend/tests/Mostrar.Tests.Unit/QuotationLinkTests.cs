using Mostrar.Domain.Sales;

namespace Mostrar.Tests.Unit;

/// <summary>Task 1.9: when the customer's PDF link works, and the shape of its key.</summary>
public class QuotationLinkTests
{
    private static readonly DateOnly Day = new(2026, 11, 25);

    [Fact]
    public void Link_works_from_sending_until_the_end_of_valid_till()
    {
        var q = new Quotation(1, null, Day);
        Assert.Equal(QuotationLinkState.NotSent, q.LinkState(Day));

        q.Send(false, Day, DateTime.UtcNow); // Valid till = the quote date here
        Assert.Equal(QuotationLinkState.Open, q.LinkState(Day));
        Assert.Equal(QuotationLinkState.Expired, q.LinkState(Day.AddDays(1)));
    }

    [Fact]
    public void A_revised_quotation_points_to_the_newer_version_which_has_its_own_key()
    {
        var q = new Quotation(1, null, Day);
        q.Send(false, Day, DateTime.UtcNow);
        var next = q.Revise(Day, 15);

        Assert.Equal(QuotationLinkState.Replaced, q.LinkState(Day));
        Assert.Equal(QuotationLinkState.NotSent, next.LinkState(Day));
        Assert.NotEqual(q.ShareToken, next.ShareToken);
    }

    [Fact]
    public void A_lead_that_became_a_customer_can_still_get_a_new_version()
    {
        var q = new Quotation(null, 4, Day);
        q.LinkCustomer(8);
        q.Send(false, Day, DateTime.UtcNow);
        var next = q.Revise(Day, 15);
        Assert.Equal(((long?)8, (long?)4), (next.CustomerId, next.LeadId));
    }

    [Fact]
    public void Keys_are_43_url_safe_characters()
    {
        var keys = Enumerable.Range(0, 200).Select(_ => Quotation.NewShareToken()).ToList();
        Assert.All(keys, k => Assert.Matches("^[A-Za-z0-9_-]{43}$", k));
        Assert.Equal(keys.Count, keys.Distinct().Count());
    }
}
