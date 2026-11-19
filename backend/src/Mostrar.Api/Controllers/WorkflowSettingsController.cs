using FluentValidation;
using Microsoft.AspNetCore.Mvc;
using Mostrar.Api.Auth;
using Mostrar.Application;
using Mostrar.Application.Errors;
using Mostrar.Application.Settings;
using Mostrar.Application.Validation;
using Mostrar.Domain.Identity;
using Mostrar.Domain.Workflow;

namespace Mostrar.Api.Controllers;

/// <summary>Settings → Workflow: rules, production stages, status names (task 0.11, spec §2.8).</summary>
[ApiController]
[Route("api/settings/workflow")]
public sealed class WorkflowSettingsController(IWorkflowSettingsService workflow) : ControllerBase
{
    [HttpGet("rules")]
    [HasPermission(Permissions.SettingsWorkflow, PermissionActions.View)]
    public Task<WorkflowRulesDto> Rules(CancellationToken cancellationToken) => workflow.GetRulesAsync(cancellationToken);

    [HttpPut("rules")]
    [HasPermission(Permissions.SettingsWorkflow, PermissionActions.Edit)]
    public async Task<WorkflowRulesDto> SaveRules(SaveWorkflowRulesRequest request, [FromServices] IValidator<SaveWorkflowRulesRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await workflow.SaveRulesAsync(request, cancellationToken);
    }

    [HttpGet("stages")]
    [HasPermission(Permissions.SettingsWorkflow, PermissionActions.View)]
    public Task<IReadOnlyList<ProductionStageDto>> Stages(CancellationToken cancellationToken) => workflow.StagesAsync(cancellationToken);

    [HttpPost("stages")]
    [HasPermission(Permissions.SettingsWorkflow, PermissionActions.Edit)]
    public async Task<ProductionStageDto> CreateStage(SaveProductionStageRequest request, [FromServices] IValidator<SaveProductionStageRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await workflow.CreateStageAsync(request, cancellationToken);
    }

    [HttpPut("stages/{id:long}")]
    [HasPermission(Permissions.SettingsWorkflow, PermissionActions.Edit)]
    public async Task<ProductionStageDto> UpdateStage(long id, SaveProductionStageRequest request, [FromServices] IValidator<SaveProductionStageRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await workflow.UpdateStageAsync(id, request, cancellationToken);
    }

    [HttpDelete("stages/{id:long}")]
    [HasPermission(Permissions.SettingsWorkflow, PermissionActions.Edit)]
    public async Task<IActionResult> DeleteStage(long id, CancellationToken cancellationToken)
    {
        await workflow.DeleteStageAsync(id, cancellationToken);
        return NoContent();
    }

    [HttpPost("stages/{id:long}/move")]
    [HasPermission(Permissions.SettingsWorkflow, PermissionActions.Edit)]
    public async Task<IReadOnlyList<ProductionStageDto>> MoveStage(long id, MoveProductionStageRequest request, [FromServices] IValidator<MoveProductionStageRequest> validator, CancellationToken cancellationToken)
    {
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await workflow.MoveStageAsync(id, request, cancellationToken);
    }

    [HttpGet("statuses")]
    [HasPermission(Permissions.SettingsWorkflow, PermissionActions.View)]
    public Task<IReadOnlyList<StatusRecordDto>> Statuses(CancellationToken cancellationToken) => workflow.StatusNamesAsync(cancellationToken);

    [HttpPut("statuses/{record}")]
    [HasPermission(Permissions.SettingsWorkflow, PermissionActions.Edit)]
    public async Task<StatusRecordDto> SaveStatuses(string record, SaveStatusNamesRequest request, [FromServices] IValidator<SaveStatusNamesRequest> validator, CancellationToken cancellationToken)
    {
        var key = EnumKey.TryParse<StatusRecord>(record, out var r) ? r : throw new NotFoundException("That record was not found.");
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await workflow.SaveStatusNamesAsync(key, request, cancellationToken);
    }
}

/// <summary>Settings → Templates: print options and message texts (task 0.11, spec §2.9).</summary>
[ApiController]
[Route("api/settings/templates")]
public sealed class TemplateSettingsController(ITemplateSettingsService templates) : ControllerBase
{
    [HttpGet("print")]
    [HasPermission(Permissions.SettingsWorkflow, PermissionActions.View)]
    public Task<IReadOnlyList<PrintLayoutDto>> PrintLayouts(CancellationToken cancellationToken) => templates.PrintLayoutsAsync(cancellationToken);

    [HttpPut("print/{document}")]
    [HasPermission(Permissions.SettingsWorkflow, PermissionActions.Edit)]
    public async Task<PrintLayoutDto> SavePrintLayout(string document, SavePrintLayoutRequest request, [FromServices] IValidator<SavePrintLayoutRequest> validator, CancellationToken cancellationToken)
    {
        var key = EnumKey.TryParse<PrintDocument>(document, out var d) ? d : throw new NotFoundException("That document was not found.");
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await templates.SavePrintLayoutAsync(key, request, cancellationToken);
    }

    [HttpGet("messages")]
    [HasPermission(Permissions.SettingsWorkflow, PermissionActions.View)]
    public Task<IReadOnlyList<MessageTemplateDto>> Messages(CancellationToken cancellationToken) => templates.MessagesAsync(cancellationToken);

    [HttpPut("messages/{kind}")]
    [HasPermission(Permissions.SettingsWorkflow, PermissionActions.Edit)]
    public async Task<MessageTemplateDto> SaveMessage(string kind, SaveMessageTemplateRequest request, [FromServices] IValidator<SaveMessageTemplateRequest> validator, CancellationToken cancellationToken)
    {
        var key = EnumKey.TryParse<MessageKind>(kind, out var k) ? k : throw new NotFoundException("That message was not found.");
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await templates.SaveMessageAsync(key, request, cancellationToken);
    }
}

/// <summary>Settings → Notifications: alert rules (task 0.11, spec §2.10). Sending alerts comes in task 1.11.</summary>
[ApiController]
[Route("api/settings/notifications")]
public sealed class NotificationSettingsController(INotificationSettingsService notifications) : ControllerBase
{
    [HttpGet]
    [HasPermission(Permissions.SettingsWorkflow, PermissionActions.View)]
    public Task<NotificationSettingsDto> Get(CancellationToken cancellationToken) => notifications.GetAsync(cancellationToken);

    [HttpPut("{kind}")]
    [HasPermission(Permissions.SettingsWorkflow, PermissionActions.Edit)]
    public async Task<AlertRuleDto> Save(string kind, SaveAlertRuleRequest request, [FromServices] IValidator<SaveAlertRuleRequest> validator, CancellationToken cancellationToken)
    {
        var key = EnumKey.TryParse<AlertKind>(kind, out var k) ? k : throw new NotFoundException("That alert was not found.");
        await validator.ValidateOrThrowAsync(request, cancellationToken);
        return await notifications.SaveAsync(key, request, cancellationToken);
    }
}
