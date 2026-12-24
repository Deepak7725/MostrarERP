using System.Net.Mime;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Net.Http.Headers;
using Mostrar.Application.Records;
using Mostrar.Application.Search;
using Mostrar.Application.Validation;
using Mostrar.Domain.Workflow;

namespace Mostrar.Api.Controllers;

/// <summary>
/// Attachments and the Activity timeline of any main record (spec §0 "Detail pages", task 1.1).
/// Rights come from the record's own screen (View to see, Edit to add), checked in <see cref="IRecordAccess"/>,
/// so these endpoints only need a signed-in user.
/// </summary>
[ApiController]
[Route("api")]
public sealed class RecordsController(IAttachmentService attachments, IActivityService activity) : ControllerBase
{
    /// <summary>Largest upload request the server reads (the company's own limit, at most 50 MB, is checked after).</summary>
    private const long MaxRequestBytes = (WorkflowSettings.MaxAttachmentMbLimit + 1) * 1024L * 1024L;

    [HttpGet("records/{type}/{id:long}/attachments")]
    public Task<AttachmentListDto> Attachments(string type, long id, CancellationToken cancellationToken) =>
        attachments.ListAsync(type, id, cancellationToken);

    [HttpPost("records/{type}/{id:long}/attachments")]
    [RequestSizeLimit(MaxRequestBytes)]
    [RequestFormLimits(MultipartBodyLengthLimit = MaxRequestBytes)]
    [Consumes("multipart/form-data")]
    public async Task<AttachmentDto> Upload(string type, long id, IFormFile file, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(file);
        var stream = file.OpenReadStream();
        await using (stream.ConfigureAwait(false))
        {
            return await attachments.UploadAsync(type, id, file.FileName, file.Length, stream, cancellationToken);
        }
    }

    /// <summary>Streams a file. <c>download=true</c> saves it; otherwise images and PDFs open in the browser.</summary>
    [HttpGet("attachments/{id:long}/content")]
    public async Task<IActionResult> Content(long id, [FromQuery] bool download, CancellationToken cancellationToken)
    {
        var file = await attachments.OpenAsync(id, cancellationToken);
        Response.Headers.XContentTypeOptions = "nosniff";
        if (download)
        {
            return File(file.Content, file.ContentType, file.FileName, enableRangeProcessing: true);
        }

        Response.Headers.ContentDisposition = new ContentDisposition { Inline = true, FileName = file.FileName }.ToString();
        // Task F.50: an attachment's bytes never change, so the browser keeps them; no-cache = it asks first (304), so the
        // rights are checked every time, also for the next person on the same computer.
        Response.Headers.CacheControl = "private, no-cache";
        return File(file.Content, file.ContentType, lastModified: null, new EntityTagHeaderValue($"\"{id}\""), enableRangeProcessing: true);
    }

    [HttpDelete("attachments/{id:long}")]
    public async Task<IActionResult> DeleteAttachment(long id, CancellationToken cancellationToken)
    {
        await attachments.DeleteAsync(id, cancellationToken);
        return NoContent();
    }

    [HttpGet("records/{type}/{id:long}/activity")]
    public Task<ActivityPageDto> Activity(string type, long id, [FromQuery] int take, CancellationToken cancellationToken) =>
        activity.ListAsync(type, id, take <= 0 ? 20 : take, cancellationToken);

    [HttpPost("records/{type}/{id:long}/activity")]
    public async Task<ActivityEntryDto> AddActivity(string type, long id, AddActivityRequest request, [FromServices] IValidator<AddActivityRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await activity.AddAsync(type, id, request, cancellationToken);
    }

    /// <summary>The top-bar search (spec §0 "Global"). Fewer than 2 characters finds nothing.</summary>
    [HttpGet("search")]
    public Task<IReadOnlyList<SearchGroupDto>> Search([FromQuery] string? q, [FromServices] IGlobalSearchService search, CancellationToken cancellationToken) =>
        search.SearchAsync(q, cancellationToken);
}
