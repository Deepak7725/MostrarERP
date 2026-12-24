using Mostrar.Domain.Sales;

namespace Mostrar.Tests.Unit;

/// <summary>Task 5.1: the order follows its challans, installation and money (Ready → Dispatched → Installed → Closed, and back from Closed).</summary>
public class OrderDeliveryTests
{
    [Theory]
    [InlineData(SalesOrderStatus.Ready, false, false, false, false, SalesOrderStatus.Ready)] // part dispatched
    [InlineData(SalesOrderStatus.Ready, false, true, false, false, SalesOrderStatus.Dispatched)]
    [InlineData(SalesOrderStatus.Ready, false, true, false, true, SalesOrderStatus.Closed)] // paid before dispatch, no installation
    [InlineData(SalesOrderStatus.Ready, true, true, false, true, SalesOrderStatus.Dispatched)] // waits for the installation
    [InlineData(SalesOrderStatus.Dispatched, true, true, true, false, SalesOrderStatus.Installed)]
    [InlineData(SalesOrderStatus.Dispatched, true, true, true, true, SalesOrderStatus.Closed)]
    [InlineData(SalesOrderStatus.Closed, true, true, true, false, SalesOrderStatus.Installed)] // a receipt cancelled
    [InlineData(SalesOrderStatus.Closed, false, true, false, false, SalesOrderStatus.Dispatched)]
    [InlineData(SalesOrderStatus.InProduction, false, false, false, true, SalesOrderStatus.InProduction)]
    [InlineData(SalesOrderStatus.OnHold, false, true, false, true, SalesOrderStatus.OnHold)]
    public void The_order_follows_delivery_and_money(SalesOrderStatus from, bool installationRequired, bool allDispatched, bool installed, bool settled, SalesOrderStatus expected)
    {
        var order = (SalesOrder)Activator.CreateInstance(typeof(SalesOrder), nonPublic: true)!;
        typeof(SalesOrder).GetProperty(nameof(SalesOrder.Status))!.SetValue(order, from);
        typeof(SalesOrder).GetProperty(nameof(SalesOrder.InstallationRequired))!.SetValue(order, installationRequired);
        Assert.Equal(from != expected, order.FollowDelivery(allDispatched, installed, settled));
        Assert.Equal(expected, order.Status);
    }

    /// <summary>Task F.47: also after production started, never once everything has gone out.</summary>
    [Theory]
    [InlineData(SalesOrderStatus.Confirmed, true)]
    [InlineData(SalesOrderStatus.InProduction, true)]
    [InlineData(SalesOrderStatus.Ready, true)]
    [InlineData(SalesOrderStatus.OnHold, true)]
    [InlineData(SalesOrderStatus.Dispatched, false)]
    [InlineData(SalesOrderStatus.Installed, false)]
    [InlineData(SalesOrderStatus.Closed, false)]
    [InlineData(SalesOrderStatus.Cancelled, false)]
    public void An_order_can_be_cancelled_until_it_has_gone_out(SalesOrderStatus from, bool allowed)
    {
        var order = (SalesOrder)Activator.CreateInstance(typeof(SalesOrder), nonPublic: true)!;
        typeof(SalesOrder).GetProperty(nameof(SalesOrder.Status))!.SetValue(order, from);
        if (allowed)
        {
            order.Cancel("Customer walked away");
            Assert.Equal(SalesOrderStatus.Cancelled, order.Status);
        }
        else
        {
            Assert.Throws<ArgumentException>(() => order.Cancel("Customer walked away"));
        }
    }
}
