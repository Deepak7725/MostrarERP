using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Abstractions;
using Mostrar.Application.Authorization;
using Mostrar.Application.Errors;
using Mostrar.Application.Files;
using Mostrar.Application.Records;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Records;
using Mostrar.Domain.Workflow;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Settings;

namespace Mostrar.Infrastructure.Records;

/// <summary>The one place that checks a person's right on a record before its files or activity are touched.</summary>
internal sealed class RecordAccess(IEnumerable<IRecordType> types, ICurrentPermissions permissions) : IRecordAccess
{
    public async Task<RecordTarget> RequireAsync(string type, long id, PermissionActions action, CancellationToken cancellationToken)
    {
        var recordType = types.FirstOrDefault(t => string.Equals(t.Key, type, StringComparison.OrdinalIgnoreCase))
            ?? throw new NotFoundException("This record was not found.");
        var me = await permissions.GetAsync(cancellationToken).ConfigureAwait(false);
        if (!me.Can(recordType.ScreenKey, action))
        {
            throw new ForbiddenException("You don't have access to this.");
        }

        if (id <= 0 || !await recordType.IsVisibleAsync(id, cancellationToken).ConfigureAwait(false))
        {
            throw new NotFoundException("This record was not found.");
        }

        return new RecordTarget(recordType.Key, id, recordType.ScreenKey, me.Can(recordType.ScreenKey, PermissionActions.Edit));
    }
}

internal static class RecordNames
{
    /// <summary>Names of the people who wrote rows (switched-off and removed users included).</summary>
    public static async Task<Dictionary<long, string>> UsersAsync(AppDbContext db, IEnumerable<long?> ids, CancellationToken cancellationToken)
    {
        var wanted = ids.OfType<long>().Distinct().ToList();
        return wanted.Count == 0
            ? []
            : await db.Users.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]).AsNoTracking()
                .Where(u => wanted.Contains(u.Id))
                .ToDictionaryAsync(u => u.Id, u => u.FullName, cancellationToken).ConfigureAwait(false);
    }
}

internal sealed class AttachmentService(
    AppDbContext db,
    IRecordAccess access,
    IFileStore files,
    ICurrentUser currentUser) : IAttachmentService
{
    public async Task<AttachmentListDto> ListAsync(string type, long id, CancellationToken cancellationToken)
    {
        var target = await access.RequireAsync(type, id, PermissionActions.View, cancellationToken).ConfigureAwait(false);
        var rows = await db.Attachments.AsNoTracking()
            .Where(a => a.RecordType == target.Type && a.RecordId == target.Id)
            .OrderByDescending(a => a.CreatedAtUtc).ThenByDescending(a => a.Id)
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var names = await RecordNames.UsersAsync(db, rows.Select(r => r.CreatedById), cancellationToken).ConfigureAwait(false);
        var maxMb = await MaxSizeMbAsync(cancellationToken).ConfigureAwait(false);
        return new AttachmentListDto(
            [.. rows.Select(r => ToDto(r, names, target))],
            target.CanEdit,
            maxMb,
            AttachmentTypes.Extensions);
    }

    public async Task<AttachmentDto> UploadAsync(string type, long id, string fileName, long length, Stream content, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(content);
        var target = await access.RequireAsync(type, id, PermissionActions.Edit, cancellationToken).ConfigureAwait(false);
        var maxMb = await MaxSizeMbAsync(cancellationToken).ConfigureAwait(false);
        if (length <= 0)
        {
            throw new InputValidationException("file", "The file is empty.");
        }

        if (length > maxMb * 1024L * 1024L)
        {
            throw new InputValidationException("file", $"This file is {length / 1024d / 1024d:0.#} MB. The largest allowed is {maxMb} MB.");
        }

        if (!content.CanSeek)
        {
            throw new ArgumentException("The upload stream must be seekable.", nameof(content));
        }

        var head = new byte[AttachmentTypes.SniffLength];
        var read = await content.ReadAtLeastAsync(head, head.Length, throwOnEndOfStream: false, cancellationToken).ConfigureAwait(false);
        var contentType = AttachmentTypes.Detect(head.AsSpan(0, read))
            ?? throw new InputValidationException("file", "Only photos (JPG, PNG, WebP) and PDF files can be attached.");
        content.Seek(0, SeekOrigin.Begin);

        var cleanName = AttachmentTypes.CleanName(fileName);
        var folder = await Files.FileFolders.ForRecordAsync(db, target.Type, target.Id, cancellationToken).ConfigureAwait(false);
        var key = await files.SaveAsync(content, folder, Path.GetFileNameWithoutExtension(cleanName), AttachmentTypes.ExtensionFor(contentType), cancellationToken)
            .ConfigureAwait(false);
        var attachment = new Attachment(target.Type, target.Id, cleanName, contentType, length, key);
        db.Attachments.Add(attachment);
        db.ActivityEntries.Add(new ActivityEntry(target.Type, target.Id, ActivityKind.FileAdded, attachment.FileName));
        try
        {
            await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        }
        catch
        {
            files.Delete(key); // the row was not saved, so nothing points at the file
            throw;
        }

        var names = await RecordNames.UsersAsync(db, [attachment.CreatedById], cancellationToken).ConfigureAwait(false);
        return ToDto(attachment, names, target);
    }

    public async Task<AttachmentContent> OpenAsync(long attachmentId, CancellationToken cancellationToken)
    {
        var attachment = await FindAsync(attachmentId, cancellationToken).ConfigureAwait(false);
        await access.RequireAsync(attachment.RecordType, attachment.RecordId, PermissionActions.View, cancellationToken).ConfigureAwait(false);
        return new AttachmentContent(attachment.FileName, attachment.ContentType, files.OpenRead(attachment.StorageKey));
    }

    public async Task DeleteAsync(long attachmentId, CancellationToken cancellationToken)
    {
        var attachment = await FindAsync(attachmentId, cancellationToken).ConfigureAwait(false);
        var target = await access.RequireAsync(attachment.RecordType, attachment.RecordId, PermissionActions.View, cancellationToken).ConfigureAwait(false);
        if (!CanDelete(attachment, target))
        {
            throw new ForbiddenException("Only the person who added this file, or someone who can edit this record, can remove it.");
        }

        db.Attachments.Remove(attachment); // soft delete: the row is hidden and the file stays on disk
        db.ActivityEntries.Add(new ActivityEntry(target.Type, target.Id, ActivityKind.FileRemoved, attachment.FileName));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
    }

    private async Task<Attachment> FindAsync(long id, CancellationToken cancellationToken) =>
        await db.Attachments.SingleOrDefaultAsync(a => a.Id == id, cancellationToken).ConfigureAwait(false)
        ?? throw new NotFoundException("This file was not found.");

    private async Task<int> MaxSizeMbAsync(CancellationToken cancellationToken)
    {
        var saved = await db.WorkflowSettings.AsNoTracking().Select(s => (int?)s.MaxAttachmentMb)
            .FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        return saved is > 0 ? saved.Value : WorkflowSettings.DefaultMaxAttachmentMb;
    }

    private bool CanDelete(Attachment attachment, RecordTarget target) =>
        target.CanEdit || (attachment.CreatedById is { } by && by == currentUser.UserId);

    private AttachmentDto ToDto(Attachment a, Dictionary<long, string> names, RecordTarget target) => new(
        a.Id,
        a.FileName,
        a.ContentType,
        a.SizeBytes,
        a.CreatedAtUtc,
        a.CreatedById is { } by ? names.GetValueOrDefault(by, "Someone") : "System",
        CanDelete(a, target));
}

internal sealed class ActivityService(AppDbContext db, IRecordAccess access) : IActivityService
{
    private const int MaxTake = 200;

    public async Task<ActivityPageDto> ListAsync(string type, long id, int take, CancellationToken cancellationToken)
    {
        var target = await access.RequireAsync(type, id, PermissionActions.View, cancellationToken).ConfigureAwait(false);
        var query = db.ActivityEntries.AsNoTracking().Where(a => a.RecordType == target.Type && a.RecordId == target.Id);
        var total = await query.CountAsync(cancellationToken).ConfigureAwait(false);
        var rows = await query.OrderByDescending(a => a.CreatedAtUtc).ThenByDescending(a => a.Id)
            .Take(Math.Clamp(take, 1, MaxTake))
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var names = await RecordNames.UsersAsync(db, rows.Select(r => r.CreatedById), cancellationToken).ConfigureAwait(false);
        return new ActivityPageDto([.. rows.Select(r => ToDto(r, names))], total, target.CanEdit);
    }

    public async Task<ActivityEntryDto> AddAsync(string type, long id, AddActivityRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var target = await access.RequireAsync(type, id, PermissionActions.Edit, cancellationToken).ConfigureAwait(false);
        var kind = Enum.Parse<ActivityKind>(request.Kind, ignoreCase: true);
        var entry = DomainRules.Apply(() => new ActivityEntry(target.Type, target.Id, kind, request.Text));
        db.ActivityEntries.Add(entry);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        var names = await RecordNames.UsersAsync(db, [entry.CreatedById], cancellationToken).ConfigureAwait(false);
        return ToDto(entry, names);
    }

    private static ActivityEntryDto ToDto(ActivityEntry a, Dictionary<long, string> names) => new(
        a.Id,
        a.Kind.ToString(),
        a.Text,
        a.CreatedAtUtc,
        a.CreatedById is { } by ? names.GetValueOrDefault(by, "Someone") : "System");
}

internal sealed class ActivityRecorder(AppDbContext db) : IActivityRecorder
{
    public void Add(string type, long id, ActivityKind kind, string text) =>
        db.ActivityEntries.Add(new ActivityEntry(type, id, kind, text));
}
