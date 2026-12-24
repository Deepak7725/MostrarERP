using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Errors;
using Mostrar.Application.SystemAdmin;

namespace Mostrar.Api.Errors;

/// <summary>
/// Turns the app's exceptions into RFC 7807 ProblemDetails responses (CLAUDE.md back-end conventions).
/// Anything not listed falls through to the default 500 response, which never shows exception details.
/// </summary>
public sealed class AppExceptionHandler(IProblemDetailsService problemDetails, IErrorRecorder errorRecorder) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext httpContext, Exception exception, CancellationToken cancellationToken)
    {
        ProblemDetails? problem = exception switch
        {
            InputValidationException v => new ValidationProblemDetails(v.Errors.ToDictionary(e => e.Key, e => e.Value))
            {
                Status = StatusCodes.Status400BadRequest,
                Title = "Some fields need attention.",
            },
            UnauthorizedException e => new ProblemDetails
            {
                Status = StatusCodes.Status401Unauthorized,
                Title = "Not signed in",
                Detail = e.Message,
                Extensions = { ["code"] = e.Code },
            },
            NotFoundException e => Problem(StatusCodes.Status404NotFound, "Not found", e.Message),
            ForbiddenException e => Problem(StatusCodes.Status403Forbidden, "Not allowed", e.Message),
            ConflictException e => Problem(StatusCodes.Status409Conflict, "Conflict", e.Message, e.Code),
            DbUpdateConcurrencyException => Problem(
                StatusCodes.Status409Conflict,
                "Changed by someone else",
                "This record was changed by someone else after you opened it.",
                ConflictException.Stale),
            BusinessRuleException e => Problem(StatusCodes.Status422UnprocessableEntity, "Not allowed", e.Message),
            _ => null,
        };

        if (problem is null)
        {
            // An unexpected error (500): save it for System → Errors (task 0.12), then let the default handler answer
            // without internal details. A request the browser gave up on is not an error.
            if (!httpContext.RequestAborted.IsCancellationRequested)
            {
                var user = httpContext.RequestServices.GetRequiredService<ICurrentUser>();
                await errorRecorder.RecordAsync(
                    new ErrorReport(
                        user.UserId,
                        user.CompanyId,
                        httpContext.Request.Method,
                        httpContext.Request.Path + httpContext.Request.QueryString,
                        StatusCodes.Status500InternalServerError,
                        exception,
                        httpContext.TraceIdentifier),
                    CancellationToken.None).ConfigureAwait(false);
            }

            return false;
        }

        httpContext.Response.StatusCode = problem.Status!.Value;
        return await problemDetails.TryWriteAsync(new ProblemDetailsContext
        {
            HttpContext = httpContext,
            ProblemDetails = problem,
            Exception = exception,
        }).ConfigureAwait(false);
    }

    private static ProblemDetails Problem(int status, string title, string detail, string? code = null)
    {
        var problem = new ProblemDetails { Status = status, Title = title, Detail = detail };
        if (code is not null)
        {
            problem.Extensions["code"] = code;
        }

        return problem;
    }
}
