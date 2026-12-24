using System.Reflection;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Routing;
using Mostrar.Api.Auth;

namespace Mostrar.Tests.Integration.Auth;

/// <summary>
/// Task 5.4 "Done when": no endpoint is missing a permission check. Every controller action must carry
/// [HasPermission], or the Super Admin / website-key policy, or be on the reviewed lists below.
/// A new endpoint that is only "signed in" (or open to anyone) makes this test fail until someone decides.
/// </summary>
public class EndpointProtectionTests
{
    // Open to anyone, reviewed in task 5.4: each is rate limited or guarded by its own key/token.
    private static readonly HashSet<string> ReviewedAnonymous =
    [
        "AuthController.SignIn",          // rate limited, locks the account after wrong tries
        "AuthController.Refresh",         // needs the one-use refresh cookie
        "AuthController.SignOut",         // only clears the caller's own cookies
        "SetupController.Status",         // setup: rate limited, setup key, 404 for good once setup is done
        "SetupController.VerifyKey",
        "SetupController.TestConnection",
        "SetupController.Complete",
        "PublicQuotationsController.Get", // customer links: random key, expiry, rate limited
        "PublicDesignsController.View",
        "PublicDesignsController.Sheet",
        "PublicDesignsController.BackdropImage",
        "PublicDesignsController.Model",
    ];

    // Signed in is enough: the person's own session and alerts, or the record's own screen right is checked
    // inside the service (IRecordAccess for files and activity; each search provider checks its screen and scope).
    private static readonly HashSet<string> ReviewedSignedInOnly =
    [
        "AuthController.Me",
        "AuthController.MyPermissions",
        "AuthController.Doers", // role names only, the same for everyone in the company (task G.6)
        "AuthController.ChangePassword",
        "AlertsController.Mine",
        "AlertsController.Read",
        "AlertsController.ReadAll",
        "RecordsController.Attachments",
        "RecordsController.Upload",
        "RecordsController.Content",
        "RecordsController.DeleteAttachment",
        "RecordsController.Activity",
        "RecordsController.AddActivity",
        "RecordsController.Search",
    ];

    [Fact]
    public void Every_endpoint_has_a_permission_check()
    {
        var missing = new List<string>();

        foreach (var (name, attributes) in Actions())
        {
            if (attributes.OfType<IAllowAnonymous>().Any())
            {
                // [AllowAnonymous] anywhere switches every other check off, so it must be reviewed.
                if (!ReviewedAnonymous.Contains(name))
                {
                    missing.Add($"{name} (anonymous)");
                }

                continue;
            }

            var policies = attributes.OfType<AuthorizeAttribute>().Select(a => a.Policy).ToList();
            var checkedEndpoint = attributes.OfType<HasPermissionAttribute>().Any()
                || policies.Contains(AuthPolicies.SuperAdmin)
                || policies.Contains(AuthPolicies.WebsiteKey)
                || ReviewedSignedInOnly.Contains(name);

            if (!checkedEndpoint)
            {
                missing.Add($"{name} (signed in only)");
            }
        }

        Assert.True(missing.Count == 0, "No permission check:\n" + string.Join('\n', missing));
    }

    [Fact]
    public void Reviewed_lists_name_real_endpoints()
    {
        var names = Actions().Select(a => a.Name).ToHashSet();

        Assert.All(ReviewedAnonymous.Concat(ReviewedSignedInOnly), n => Assert.Contains(n, names));
    }

    private static IEnumerable<(string Name, object[] Attributes)> Actions() =>
        typeof(HasPermissionAttribute).Assembly.GetTypes()
            .Where(t => t is { IsAbstract: false, IsPublic: true } && typeof(ControllerBase).IsAssignableFrom(t))
            .SelectMany(t => t.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
                .Where(m => m.GetCustomAttributes<HttpMethodAttribute>().Any())
                .Select(m => ($"{t.Name}.{m.Name}",
                    t.GetCustomAttributes(true).Concat(m.GetCustomAttributes(true)).ToArray())));
}
