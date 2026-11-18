namespace Mostrar.Application.Authorization;

/// <summary>
/// Marks a DTO property as a cost field (cost price, margin, supplier rate; spec §0 "Cost fields").
/// The API leaves it out of the JSON for users whose roles lack See cost. Put it on every such property.
/// </summary>
[AttributeUsage(AttributeTargets.Property)]
public sealed class CostFieldAttribute : Attribute;
