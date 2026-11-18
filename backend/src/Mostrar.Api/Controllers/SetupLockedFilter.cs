using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Mostrar.Application.Setup;

namespace Mostrar.Api.Controllers;

/// <summary>
/// Once setup is complete, every setup endpoint answers 404 before anything else runs
/// (before the request body is read or checked), so the setup API is simply gone.
/// </summary>
public sealed class SetupLockedFilter(ISetupService setup) : IResourceFilter
{
    public void OnResourceExecuting(ResourceExecutingContext context)
    {
        ArgumentNullException.ThrowIfNull(context);
        if (setup.IsLocked)
        {
            context.Result = new NotFoundResult();
        }
    }

    public void OnResourceExecuted(ResourceExecutedContext context)
    {
    }
}
