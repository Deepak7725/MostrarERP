using System.Text.Json.Serialization.Metadata;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Mostrar.Application.Authorization;
using Mostrar.Domain.Identity;

namespace Mostrar.Api.Auth;

/// <summary>
/// Protects an endpoint with one permission (CLAUDE.md "Permissions"):
/// <c>[HasPermission(Permissions.Leads, PermissionActions.Create)]</c>. Not signed in → 401; signed in without
/// the permission → 403. It also requires the first-login password change to be done (the default policy).
/// Data scope is applied separately, in the query (<see cref="DataScopeQuery"/>).
/// </summary>
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method, AllowMultiple = true)]
public sealed class HasPermissionAttribute(string screenKey, PermissionActions action)
    : AuthorizeAttribute, IAuthorizationRequirement, IAuthorizationRequirementData
{
    public string ScreenKey { get; } = screenKey;

    public PermissionActions Action { get; } = action;

    public IEnumerable<IAuthorizationRequirement> GetRequirements()
    {
        yield return this;
    }

    public override string ToString() => Mostrar.Application.Permissions.Key(ScreenKey, Action);
}

internal sealed class HasPermissionHandler(ICurrentPermissions permissions) : AuthorizationHandler<HasPermissionAttribute>
{
    protected override async Task HandleRequirementAsync(AuthorizationHandlerContext context, HasPermissionAttribute requirement)
    {
        if (context.User.Identity?.IsAuthenticated != true)
        {
            return;
        }

        if ((await permissions.GetAsync().ConfigureAwait(false)).Can(requirement.ScreenKey, requirement.Action))
        {
            context.Succeed(requirement);
        }
    }
}

/// <summary>
/// Leaves <see cref="CostFieldAttribute"/> properties out of every JSON response for users whose roles lack
/// See cost (spec §0). Users who are not signed in never see them.
/// </summary>
public static class CostFields
{
    internal const string ItemKey = "mostrar.canSeeCost";
    private static readonly HttpContextAccessor Accessor = new();

    /// <summary>System.Text.Json modifier: hides cost properties unless this request's user may see them.</summary>
    public static void Hide(JsonTypeInfo typeInfo)
    {
        ArgumentNullException.ThrowIfNull(typeInfo);
        if (typeInfo.Kind != JsonTypeInfoKind.Object)
        {
            return;
        }

        foreach (var property in typeInfo.Properties)
        {
            if (property.AttributeProvider?.IsDefined(typeof(CostFieldAttribute), inherit: true) != true)
            {
                continue;
            }

            var before = property.ShouldSerialize;
            property.ShouldSerialize = (owner, value) =>
                Accessor.HttpContext?.Items[ItemKey] is true && (before?.Invoke(owner, value) ?? true);
        }
    }
}

/// <summary>Before a JSON body is written, notes whether this request's user may see cost fields.</summary>
internal sealed class CostVisibilityFilter(ICurrentPermissions permissions) : IAsyncResultFilter
{
    public async Task OnResultExecutionAsync(ResultExecutingContext context, ResultExecutionDelegate next)
    {
        if (context.Result is ObjectResult && context.HttpContext.User.Identity?.IsAuthenticated == true)
        {
            context.HttpContext.Items[CostFields.ItemKey] =
                (await permissions.GetAsync(context.HttpContext.RequestAborted).ConfigureAwait(false)).CanSeeCost;
        }

        await next().ConfigureAwait(false);
    }
}
