using System.Reflection;
using Mostrar.Api.Auth;
using Mostrar.Application;
using Mostrar.Domain.Identity;

namespace Mostrar.Tests.Integration.Auth;

/// <summary>Task F.51: a box in the role grid must do something. Needs no database.</summary>
public class PermissionBoxesTests
{
    /// <summary>Boxes that work without an endpoint of their own.</summary>
    private static readonly (string Screen, PermissionActions Action)[] CheckedElsewhere =
    [
        (Permissions.Outstanding, PermissionActions.Print), // the browser's print button
        (Permissions.Payables, PermissionActions.Print),
        (Permissions.Reports, PermissionActions.Print),
        (Permissions.CreditNotes, PermissionActions.Edit), // notes and attachments (RecordAccess)
        (Permissions.SupplierPayments, PermissionActions.Edit),
        (Permissions.DataImport, PermissionActions.View), // opens the page
    ];

    [Fact]
    public void Every_box_of_the_grid_is_checked_somewhere()
    {
        var used = typeof(HasPermissionAttribute).Assembly.GetTypes()
            .SelectMany(t => t.GetMethods().Cast<MemberInfo>().Append(t))
            .SelectMany(m => m.GetCustomAttributes<HasPermissionAttribute>())
            .Select(a => (a.ScreenKey, a.Action))
            .Concat(CheckedElsewhere)
            .ToHashSet();

        var idle = Permissions.Screens.SelectMany(s => Enum.GetValues<PermissionActions>()
            .Where(a => a != PermissionActions.None && s.Actions.HasFlag(a) && !used.Contains((s.Key, a)))
            .Select(a => Permissions.Key(s.Key, a)));
        Assert.Empty(idle);
    }

    [Fact]
    public void The_starting_roles_only_get_boxes_that_exist() =>
        Assert.All(Permissions.DefaultRoles.SelectMany(r => r.Grants), g =>
            Assert.Equal(g.Actions, g.Actions & Permissions.Find(g.ScreenKey)!.Actions));
}
