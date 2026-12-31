using Microsoft.EntityFrameworkCore;
using Mostrar.Application.Catalogue;
using Mostrar.Application.Design;
using Mostrar.Application.Errors;
using Mostrar.Application.Files;
using Mostrar.Application.Records;
using Mostrar.Application.Settings;
using Mostrar.Domain.Catalogue;
using Mostrar.Domain.Design;
using Mostrar.Domain.Masters;
using Mostrar.Domain.Workflow;
using Mostrar.Infrastructure.Persistence;
using Mostrar.Infrastructure.Records;
using Mostrar.Infrastructure.Settings;

namespace Mostrar.Infrastructure.Design;

/// <summary>The Design library (task D.1, docs/06 §5): palette, themes, unit types, backdrops, props and extra charges.</summary>
internal sealed class DesignLibraryService(AppDbContext db, IFileStore files) : IDesignLibraryService
{
    public async Task<DesignLibraryDto> GetAsync(CancellationToken cancellationToken)
    {
        await DesignLibraryDefaults.EnsureAsync(db, cancellationToken).ConfigureAwait(false);

        var colours = await db.PaletteColours.AsNoTracking().OrderBy(c => c.Material).ThenBy(c => c.Name).ToListAsync(cancellationToken).ConfigureAwait(false);
        var themes = await db.DesignThemes.AsNoTracking().OrderBy(t => t.Name).ToListAsync(cancellationToken).ConfigureAwait(false);
        var unitTypes = await db.UnitTypes.AsNoTracking().OrderBy(u => u.Id).ToListAsync(cancellationToken).ConfigureAwait(false);
        var backdrops = await db.Backdrops.AsNoTracking().OrderByDescending(b => b.Id).ToListAsync(cancellationToken).ConfigureAwait(false);
        var charges = await db.ExtraCharges.AsNoTracking().OrderBy(c => c.Name).ToListAsync(cancellationToken).ConfigureAwait(false);
        var baseTypes = await db.BaseTypes.AsNoTracking().OrderBy(b => b.IsSubBase).ThenBy(b => b.Id).ToListAsync(cancellationToken).ConfigureAwait(false);
        var trayTypes = await db.TrayTypes.AsNoTracking().OrderBy(t => t.Id).ToListAsync(cancellationToken).ConfigureAwait(false);
        var props = await PropRows(db.DesignProps.AsNoTracking()).ToListAsync(cancellationToken).ConfigureAwait(false);

        var usedColours = ThemeColourIds(themes);
        usedColours.UnionWith(await DesignColourIdsAsync(cancellationToken).ConfigureAwait(false));
        var usedBackdrops = themes.Where(t => t.BackdropId is not null).Select(t => t.BackdropId!.Value).ToHashSet();
        usedBackdrops.UnionWith(await db.ShopUnits.Where(u => u.BackdropId != null).Select(u => u.BackdropId!.Value).Distinct()
            .ToListAsync(cancellationToken).ConfigureAwait(false));
        usedBackdrops.UnionWith(await db.ShopBases.Where(b => b.PrintBackdropId != null).Select(b => b.PrintBackdropId!.Value).Distinct()
            .ToListAsync(cancellationToken).ConfigureAwait(false)); // task E.8a: printed bases
        usedBackdrops.UnionWith(await db.ShopShelfLooks.Where(l => l.BackdropId != null).Select(l => l.BackdropId!.Value).Distinct()
            .ToListAsync(cancellationToken).ConfigureAwait(false)); // task K.2: one shelf's own picture
        var names = await RecordNames.UsersAsync(db, backdrops.Select(b => b.CreatedById), cancellationToken).ConfigureAwait(false);

        var items = await db.MasterItems.AsNoTracking()
            .Where(i => i.List == MasterList.PropType || i.List == MasterList.Finish || i.List == MasterList.Colour)
            .OrderBy(i => i.List).ThenBy(i => i.SortOrder).ThenBy(i => i.Name)
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var rates = await db.TaxRates.AsNoTracking().OrderBy(r => r.RatePercent)
            .Select(r => new TaxOptionDto(r.Id, r.Name, r.IsActive)).ToListAsync(cancellationToken).ConfigureAwait(false);
        var hsn = await db.HsnCodes.AsNoTracking().OrderBy(h => h.Code)
            .Select(h => new HsnOptionDto(h.Id, h.Code, h.Description, h.DefaultTaxRateId, h.IsActive)).ToListAsync(cancellationToken).ConfigureAwait(false);

        return new DesignLibraryDto(
            [.. colours.Select(c => ToDto(c, usedColours.Contains(c.Id)))],
            [.. themes.Select(ToDto)],
            [.. unitTypes.Select(ToDto)],
            [.. backdrops.Select(b => ToDto(b, usedBackdrops.Contains(b.Id), names))],
            props,
            [.. charges.Select(ToDto)],
            new DesignLibraryOptionsDto(
                [.. items.Where(i => i.List == MasterList.PropType).Select(i => new ListOptionDto(i.Id, i.Name, i.IsActive))],
                [.. items.Where(i => i.List != MasterList.PropType).Select(i => new ListOptionDto(i.Id, $"{(i.List == MasterList.Finish ? "Finish" : "Colour")}: {i.Name}", i.IsActive))],
                rates,
                hsn),
            new WalkSettingsDto(await db.WorkflowSettings.AsNoTracking().Select(s => (int?)s.WalkEyeHeightMm).FirstOrDefaultAsync(cancellationToken).ConfigureAwait(false)
                ?? WorkflowSettings.DefaultWalkEyeHeightMm),
            [.. baseTypes.Select(ToDto)],
            [.. trayTypes.Select(ToDto)]);
    }

    public async Task<WalkSettingsDto> SaveWalkAsync(WalkSettingsDto request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        await WorkflowDefaults.EnsureAsync(db, cancellationToken).ConfigureAwait(false);
        var settings = await db.WorkflowSettings.SingleAsync(cancellationToken).ConfigureAwait(false);
        DomainRules.Apply(() => settings.SetWalkEyeHeight(request.EyeHeightMm));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return new WalkSettingsDto(settings.WalkEyeHeightMm);
    }

    // ----- Palette colours -----

    public async Task<PaletteColourDto> SaveColourAsync(long? id, SavePaletteColourRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var colour = id is { } existingId
            ? await db.PaletteColours.SingleOrDefaultAsync(c => c.Id == existingId, cancellationToken).ConfigureAwait(false) ?? throw NotFound("colour")
            : null;
        if (colour is not null)
        {
            Concurrency.Expect(db, colour, request.Version);
        }

        var name = request.Name?.Trim() ?? string.Empty;
        if (await db.PaletteColours.AnyAsync(c => c.Name == name && c.Id != id, cancellationToken).ConfigureAwait(false))
        {
            throw new InputValidationException("name", $"\"{name}\" is already in the palette.");
        }

        if (request.CatalogueOptionId is { } optionId && optionId != colour?.CatalogueOptionId
            && !await db.MasterItems.AnyAsync(i => i.Id == optionId && i.IsActive && (i.List == MasterList.Finish || i.List == MasterList.Colour), cancellationToken).ConfigureAwait(false))
        {
            throw new InputValidationException("catalogueOptionId", "Choose an active finish or colour.");
        }

        var material = Enum.Parse<MaterialType>(request.Material!);
        var surfaces = request.UsedFor!.Aggregate(DesignSurface.None, (all, s) => all | Enum.Parse<DesignSurface>(s));
        if (colour is null)
        {
            colour = DomainRules.Apply(() => new PaletteColour(0, name, request.Code, material, request.Hex!, surfaces, request.CatalogueOptionId));
            db.PaletteColours.Add(colour);
        }
        else
        {
            var target = colour;
            DomainRules.Apply(() => target.Update(name, request.Code, material, request.Hex!, surfaces, request.CatalogueOptionId));
        }

        colour.SetActive(request.IsActive);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        var themes = await db.DesignThemes.AsNoTracking().ToListAsync(cancellationToken).ConfigureAwait(false);
        return ToDto(colour, ThemeColourIds(themes).Contains(colour.Id));
    }

    public async Task DeleteColourAsync(long id, CancellationToken cancellationToken)
    {
        var colour = await db.PaletteColours.SingleOrDefaultAsync(c => c.Id == id, cancellationToken).ConfigureAwait(false) ?? throw NotFound("colour");
        var themes = await db.DesignThemes.AsNoTracking().ToListAsync(cancellationToken).ConfigureAwait(false);
        if (ThemeColourIds(themes).Contains(id))
        {
            throw new BusinessRuleException("A theme uses this colour, so it cannot be deleted. Switch it off instead.");
        }

        if ((await DesignColourIdsAsync(cancellationToken).ConfigureAwait(false)).Contains(id))
        {
            throw new BusinessRuleException("A shop design uses this colour, so it cannot be deleted. Switch it off instead.");
        }

        db.PaletteColours.Remove(colour);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
    }

    // ----- Themes -----

    public async Task<DesignThemeDto> SaveThemeAsync(long? id, SaveDesignThemeRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var theme = id is { } existingId
            ? await db.DesignThemes.SingleOrDefaultAsync(t => t.Id == existingId, cancellationToken).ConfigureAwait(false) ?? throw NotFound("theme")
            : null;
        if (theme is not null)
        {
            Concurrency.Expect(db, theme, request.Version);
        }

        var name = request.Name?.Trim() ?? string.Empty;
        if (await db.DesignThemes.AnyAsync(t => t.Name == name && t.Id != id, cancellationToken).ConfigureAwait(false))
        {
            throw new InputValidationException("name", $"There is already a theme called \"{name}\".");
        }

        theme ??= DomainRules.Apply(() => new DesignTheme(0, name));
        if (theme.Id == 0)
        {
            db.DesignThemes.Add(theme);
        }

        var target = theme;
        DomainRules.Apply(() => target.Rename(name));
        var colours = await db.PaletteColours.AsNoTracking().ToDictionaryAsync(c => c.Id, cancellationToken).ConfigureAwait(false);
        var picks = request.Picks ?? new Dictionary<string, long?>();
        foreach (var slot in Enum.GetValues<ThemeSlot>())
        {
            var wanted = picks.FirstOrDefault(p => string.Equals(p.Key, slot.ToString(), StringComparison.OrdinalIgnoreCase)).Value;
            if (wanted is { } colourId && colourId != theme.Get(slot))
            {
                // A new pick must be an active colour allowed on that surface; a kept pick stays even if switched off since.
                if (!colours.TryGetValue(colourId, out var c) || !c.IsActive || !c.UsedFor.HasFlag(DesignTheme.SurfaceOf(slot)))
                {
                    throw new InputValidationException($"picks.{char.ToLowerInvariant(slot.ToString()[0])}{slot.ToString()[1..]}", "Choose an active colour allowed for this part.");
                }
            }

            theme.Set(slot, wanted);
        }

        if (request.BackdropId is { } backdropId && backdropId != theme.BackdropId
            && !await db.Backdrops.AnyAsync(b => b.Id == backdropId && b.IsActive, cancellationToken).ConfigureAwait(false))
        {
            throw new InputValidationException("backdropId", "Choose an active backdrop.");
        }

        theme.SetBackdrop(request.BackdropId);
        theme.SetActive(request.IsActive);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return ToDto(theme);
    }

    public async Task DeleteThemeAsync(long id, CancellationToken cancellationToken)
    {
        var theme = await db.DesignThemes.SingleOrDefaultAsync(t => t.Id == id, cancellationToken).ConfigureAwait(false) ?? throw NotFound("theme");
        if (await db.ShopDesigns.AnyAsync(d => d.ThemeId == id, cancellationToken).ConfigureAwait(false))
        {
            throw new BusinessRuleException("Shop designs use this theme, so it cannot be deleted. Switch it off instead.");
        }

        db.DesignThemes.Remove(theme);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
    }

    // ----- Unit types -----

    public async Task<UnitTypeDto> SaveUnitTypeAsync(long? id, SaveUnitTypeRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var unit = id is { } existingId
            ? await db.UnitTypes.SingleOrDefaultAsync(u => u.Id == existingId, cancellationToken).ConfigureAwait(false) ?? throw NotFound("unit type")
            : null;
        if (unit is not null)
        {
            Concurrency.Expect(db, unit, request.Version);
        }

        var name = request.Name?.Trim() ?? string.Empty;
        if (await db.UnitTypes.AnyAsync(u => u.Name == name && u.Id != id, cancellationToken).ConfigureAwait(false))
        {
            throw new InputValidationException("name", $"There is already a unit type called \"{name}\".");
        }

        IReadOnlyList<int> shelves = request.ShelfHeights ?? [];
        if (unit is null)
        {
            unit = DomainRules.Apply(() => new UnitType(0, name, request.WidthMm, request.HeightMm, request.DepthMm, request.BaseHeightMm, request.GlassHeightMm, shelves, request.PlanColour!));
            db.UnitTypes.Add(unit);
        }
        else
        {
            var target = unit;
            DomainRules.Apply(() => target.Update(name, request.WidthMm, request.HeightMm, request.DepthMm, request.BaseHeightMm, request.GlassHeightMm, shelves, request.PlanColour!));
        }

        if (request.Glass is { } glass)
        {
            unit.SetGlass(Enum.Parse<GlassStyle>(glass));
        }

        // Task D.16: a counter type may start round, oval or hexagon (task D.17: or an L) (used when the unit is free-standing): flat deck, no drawers.
        var shape = DesignLayout.SavedShape(request.Shape is { } s ? Enum.Parse<UnitTopShape>(s) : unit.Shape, unit.Glass, freeStanding: true);
        var outline = !DesignLayout.IsWallType(unit.Glass) && shape != UnitTopShape.Flat;
        var typed = unit;
        DomainRules.Apply(() => typed.SetStart(shape, request.FromFloorMm));
        DomainRules.Apply(() => typed.SetFittings(DesignLayout.IsWallType(typed.Glass) && request.MirrorBack, request.LitShelves, outline ? 0 : request.DrawerCount, DesignLayout.IsWallType(typed.Glass) && request.TopSpotlight));
        DomainRules.Apply(() => typed.SetDeck(typed.Shape == UnitTopShape.Hexagon || outline ? DeckStyle.Flat : Enum.Parse<DeckStyle>(request.DeckStyle), request.DeckSteps, request.DeckRiseMm));
        DomainRules.Apply(() => typed.SetArms(request.Arm1DepthMm, request.Arm2DepthMm, Enum.Parse<CornerSide>(request.CornerSide))); // task D.17
        var wallType = DesignLayout.IsWallType(typed.Glass); // task E.6: rails and niches on wall units only
        DomainRules.Apply(() => typed.SetRailsAndNiches(wallType ? request.RailGapMm : 0, wallType ? request.NichesAcross : 1, wallType ? request.NichesDown : 1));

        // Task F.19: blank = Automatic; a chosen prop type must be on the Prop types list (an inactive one already saved may stay).
        if (request.FillPropTypeId is { } fill && fill != unit.FillPropTypeId
            && !await db.MasterItems.AnyAsync(i => i.Id == fill && i.List == MasterList.PropType && i.IsActive, cancellationToken).ConfigureAwait(false))
        {
            throw new InputValidationException("fillPropTypeId", "Choose an active prop type.");
        }

        unit.SetFillPropType(request.FillPropTypeId);
        unit.SetActive(request.IsActive);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return ToDto(unit);
    }

    public async Task DeleteUnitTypeAsync(long id, CancellationToken cancellationToken)
    {
        var unit = await db.UnitTypes.SingleOrDefaultAsync(u => u.Id == id, cancellationToken).ConfigureAwait(false) ?? throw NotFound("unit type");
        if (await db.ShopUnits.AnyAsync(u => u.UnitTypeId == id, cancellationToken).ConfigureAwait(false))
        {
            throw new BusinessRuleException("Shop designs use this unit type, so it cannot be deleted. Switch it off instead.");
        }

        db.UnitTypes.Remove(unit);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
    }

    // ----- Backdrops -----

    public async Task<BackdropDto> AddBackdropAsync(SaveBackdropRequest request, string fileName, long length, Stream image, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var backdrop = DomainRules.Apply(() => new Backdrop(
            request.Name!, request.Tags, request.RepeatWidthMm, request.RepeatHeightMm,
            Enum.Parse<BackdropPricing>(request.Pricing!), request.Rate));
        backdrop.SetActive(request.IsActive);
        backdrop.SetHsn(await CheckHsnAsync(request.HsnCodeId, null, cancellationToken).ConfigureAwait(false));
        var key = await SaveImageAsync(backdrop, length, image, cancellationToken).ConfigureAwait(false);
        db.Backdrops.Add(backdrop);
        await SaveOrForgetAsync(key, cancellationToken).ConfigureAwait(false);
        return await BackdropDtoAsync(backdrop, cancellationToken).ConfigureAwait(false);
    }

    public async Task<BackdropDto> UpdateBackdropAsync(long id, SaveBackdropRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var backdrop = await FindBackdropAsync(id, cancellationToken).ConfigureAwait(false);
        Concurrency.Expect(db, backdrop, request.Version);
        DomainRules.Apply(() => backdrop.Update(
            request.Name!, request.Tags, request.RepeatWidthMm, request.RepeatHeightMm,
            Enum.Parse<BackdropPricing>(request.Pricing!), request.Rate));
        backdrop.SetActive(request.IsActive);
        backdrop.SetHsn(await CheckHsnAsync(request.HsnCodeId, backdrop.HsnCodeId, cancellationToken).ConfigureAwait(false));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await BackdropDtoAsync(backdrop, cancellationToken).ConfigureAwait(false);
    }

    public async Task<BackdropDto> ReplaceBackdropImageAsync(long id, long length, Stream image, CancellationToken cancellationToken)
    {
        var backdrop = await FindBackdropAsync(id, cancellationToken).ConfigureAwait(false);
        var key = await SaveImageAsync(backdrop, length, image, cancellationToken).ConfigureAwait(false);
        await SaveOrForgetAsync(key, cancellationToken).ConfigureAwait(false); // the old picture stays on disk
        return await BackdropDtoAsync(backdrop, cancellationToken).ConfigureAwait(false);
    }

    public async Task DeleteBackdropAsync(long id, CancellationToken cancellationToken)
    {
        var backdrop = await FindBackdropAsync(id, cancellationToken).ConfigureAwait(false);
        if (await db.DesignThemes.AnyAsync(t => t.BackdropId == id, cancellationToken).ConfigureAwait(false))
        {
            throw new BusinessRuleException("A theme uses this backdrop, so it cannot be deleted. Switch it off instead.");
        }

        if (await db.ShopUnits.AnyAsync(u => u.BackdropId == id, cancellationToken).ConfigureAwait(false)
            || await db.ShopBases.AnyAsync(b => b.PrintBackdropId == id, cancellationToken).ConfigureAwait(false)
            || await db.ShopShelfLooks.AnyAsync(l => l.BackdropId == id, cancellationToken).ConfigureAwait(false))
        {
            throw new BusinessRuleException("A shop design uses this backdrop, so it cannot be deleted. Switch it off instead.");
        }

        db.Backdrops.Remove(backdrop);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
    }

    public async Task<DesignFileContent> OpenBackdropImageAsync(long id, CancellationToken cancellationToken)
    {
        var backdrop = await db.Backdrops.AsNoTracking().SingleOrDefaultAsync(b => b.Id == id, cancellationToken).ConfigureAwait(false) ?? throw NotFound("backdrop");
        return new DesignFileContent(backdrop.ImageType, $"backdrop-{id}{AttachmentTypes.ExtensionFor(backdrop.ImageType)}", files.OpenRead(backdrop.ImageKey), backdrop.ImageKey);
    }

    // ----- Props -----

    public async Task<DesignPropDto> SavePropAsync(long? id, SaveDesignPropRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var prop = id is { } existingId ? await FindPropAsync(existingId, cancellationToken).ConfigureAwait(false) : null;
        if (prop is not null)
        {
            Concurrency.Expect(db, prop, request.Version);
        }

        if (request.PropTypeId != prop?.PropTypeId
            && !await db.MasterItems.AnyAsync(i => i.Id == request.PropTypeId && i.List == MasterList.PropType && i.IsActive, cancellationToken).ConfigureAwait(false))
        {
            throw new InputValidationException("propTypeId", "Choose an active prop type.");
        }

        if (prop is null)
        {
            var variant = await db.ProductVariants.AsNoTracking().SingleOrDefaultAsync(v => v.Id == request.VariantId, cancellationToken).ConfigureAwait(false)
                ?? throw new InputValidationException("variantId", "Choose the product and size.");
            if (variant.LengthMm is null || variant.WidthMm is null || variant.HeightMm is null)
            {
                throw new InputValidationException("variantId", "This size has no length, width and height. Add them in Products first: a prop is drawn at its real size.");
            }

            if (await db.DesignProps.AnyAsync(p => p.VariantId == variant.Id, cancellationToken).ConfigureAwait(false))
            {
                throw new InputValidationException("variantId", "This size is already a prop.");
            }

            prop = DomainRules.Apply(() => new DesignProp(variant.Id, request.PropTypeId, request.DefaultPerUnit));
            db.DesignProps.Add(prop);
        }
        else
        {
            var target = prop;
            DomainRules.Apply(() => target.Update(request.PropTypeId, request.DefaultPerUnit));
        }

        prop.SetActive(request.IsActive);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await PropDtoAsync(prop.Id, cancellationToken).ConfigureAwait(false);
    }

    public async Task DeletePropAsync(long id, CancellationToken cancellationToken)
    {
        var prop = await FindPropAsync(id, cancellationToken).ConfigureAwait(false);
        if (await db.ShopPlacements.AnyAsync(p => p.PropId == id, cancellationToken).ConfigureAwait(false))
        {
            throw new BusinessRuleException("Shop designs use this prop, so it cannot be deleted. Switch it off instead.");
        }

        db.DesignProps.Remove(prop);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
    }

    public async Task<DesignPropDto> UploadModelAsync(long id, long length, Stream model, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(model);
        var prop = await FindPropAsync(id, cancellationToken).ConfigureAwait(false);
        if (GlbFile.SizeError(length) is { } tooBig)
        {
            throw new InputValidationException("file", tooBig);
        }

        using var buffer = new MemoryStream();
        await model.CopyToAsync(buffer, cancellationToken).ConfigureAwait(false);
        var (triangles, size, error) = GlbFile.Inspect(buffer.GetBuffer().AsSpan(0, (int)buffer.Length));
        if (error is not null)
        {
            throw new InputValidationException("file", error);
        }

        buffer.Position = 0;
        var folder = await Files.FileFolders.ForPropAsync(db, prop, cancellationToken).ConfigureAwait(false);
        // Stored as .bin: the Plesk hosting refuses files named .glb. It is still served as a .glb (OpenModelAsync).
        var key = await files.SaveAsync(buffer, folder, "model", ".bin", cancellationToken).ConfigureAwait(false);
        prop.SetModel(key, buffer.Length, triangles, size);
        await SaveOrForgetAsync(key, cancellationToken).ConfigureAwait(false); // an older model file stays on disk
        return await PropDtoAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<DesignPropDto> RemoveModelAsync(long id, CancellationToken cancellationToken)
    {
        var prop = await FindPropAsync(id, cancellationToken).ConfigureAwait(false);
        prop.ClearModel();
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return await PropDtoAsync(id, cancellationToken).ConfigureAwait(false);
    }

    public async Task<DesignFileContent> OpenModelAsync(long id, CancellationToken cancellationToken)
    {
        var prop = await db.DesignProps.AsNoTracking().SingleOrDefaultAsync(p => p.Id == id, cancellationToken).ConfigureAwait(false) ?? throw NotFound("prop");
        return prop.ModelKey is null
            ? throw new NotFoundException("This prop has no 3D model yet.")
            : new DesignFileContent(GlbFile.ContentType, $"prop-{id}.glb", files.OpenRead(prop.ModelKey), prop.ModelKey);
    }

    // ----- Extra charges -----

    public async Task<ExtraChargeDto> SaveChargeAsync(long? id, SaveExtraChargeRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var charge = id is { } existingId
            ? await db.ExtraCharges.SingleOrDefaultAsync(c => c.Id == existingId, cancellationToken).ConfigureAwait(false) ?? throw NotFound("charge")
            : null;
        if (charge is not null)
        {
            Concurrency.Expect(db, charge, request.Version);
        }

        var name = request.Name?.Trim() ?? string.Empty;
        if (await db.ExtraCharges.AnyAsync(c => c.Name == name && c.Id != id, cancellationToken).ConfigureAwait(false))
        {
            throw new InputValidationException("name", $"There is already a charge called \"{name}\".");
        }

        if (request.TaxRateId != charge?.TaxRateId
            && !await db.TaxRates.AnyAsync(r => r.Id == request.TaxRateId && r.IsActive, cancellationToken).ConfigureAwait(false))
        {
            throw new InputValidationException("taxRateId", "Choose an active GST rate.");
        }

        if (request.HsnCodeId is { } hsnId && hsnId != charge?.HsnCodeId
            && !await db.HsnCodes.AnyAsync(h => h.Id == hsnId && h.IsActive, cancellationToken).ConfigureAwait(false))
        {
            throw new InputValidationException("hsnCodeId", "Choose an active HSN/SAC code.");
        }

        if (charge is null)
        {
            charge = DomainRules.Apply(() => new ExtraCharge(0, name, request.DefaultAmount, request.DefaultPercent, request.TaxRateId, request.HsnCodeId));
            db.ExtraCharges.Add(charge);
        }
        else
        {
            var target = charge;
            DomainRules.Apply(() => target.Update(name, request.DefaultAmount, request.DefaultPercent, request.TaxRateId, request.HsnCodeId));
        }

        charge.SetActive(request.IsActive);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return ToDto(charge);
    }

    public async Task DeleteChargeAsync(long id, CancellationToken cancellationToken)
    {
        // Quotation charges copy the name, amount and GST, so a charge in the list is never "in use".
        var charge = await db.ExtraCharges.SingleOrDefaultAsync(c => c.Id == id, cancellationToken).ConfigureAwait(false) ?? throw NotFound("charge");
        db.ExtraCharges.Remove(charge);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
    }

    // ----- Base types (task E.8b) -----

    public async Task<BaseTypeDto> SaveBaseTypeAsync(long? id, SaveBaseTypeRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var type = id is { } existingId
            ? await db.BaseTypes.SingleOrDefaultAsync(b => b.Id == existingId, cancellationToken).ConfigureAwait(false) ?? throw NotFound("base type")
            : null;
        if (type is not null)
        {
            Concurrency.Expect(db, type, request.Version);
        }

        var name = request.Name?.Trim() ?? string.Empty;
        if (await db.BaseTypes.AnyAsync(b => b.Name == name && b.Id != id, cancellationToken).ConfigureAwait(false))
        {
            throw new InputValidationException("name", $"There is already a base type called \"{name}\".");
        }

        var hsnBefore = type?.HsnCodeId;
        var shape = Enum.Parse<BaseShape>(request.Shape);
        if (type is null)
        {
            type = DomainRules.Apply(() => new BaseType(0, name, request.IsSubBase, shape, request.WidthMm, request.DepthMm, request.HeightMm, request.Tiers, request.StepMm, request.Rate));
            db.BaseTypes.Add(type);
        }
        else
        {
            var target = type;
            DomainRules.Apply(() => target.Update(name, request.IsSubBase, shape, request.WidthMm, request.DepthMm, request.HeightMm, request.Tiers, request.StepMm, request.Rate));
        }

        type.SetActive(request.IsActive);
        type.SetHsn(await CheckHsnAsync(request.HsnCodeId, hsnBefore, cancellationToken).ConfigureAwait(false));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return ToDto(type);
    }

    public async Task DeleteBaseTypeAsync(long id, CancellationToken cancellationToken)
    {
        // Designs copy the size and price; a deleted type still names the bases picked from it (soft delete).
        var type = await db.BaseTypes.SingleOrDefaultAsync(b => b.Id == id, cancellationToken).ConfigureAwait(false) ?? throw NotFound("base type");
        db.BaseTypes.Remove(type);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
    }

    // ----- Tray types (task E.9) -----

    public async Task<TrayTypeDto> SaveTrayTypeAsync(long? id, SaveTrayTypeRequest request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var type = id is { } existingId
            ? await db.TrayTypes.SingleOrDefaultAsync(t => t.Id == existingId, cancellationToken).ConfigureAwait(false) ?? throw NotFound("tray type")
            : null;
        if (type is not null)
        {
            Concurrency.Expect(db, type, request.Version);
        }

        var name = request.Name?.Trim() ?? string.Empty;
        if (await db.TrayTypes.AnyAsync(t => t.Name == name && t.Id != id, cancellationToken).ConfigureAwait(false))
        {
            throw new InputValidationException("name", $"There is already a tray type called \"{name}\".");
        }

        var hsnBefore = type?.HsnCodeId;
        var pad = Enum.Parse<PadType>(request.PadType);
        if (type is null)
        {
            type = DomainRules.Apply(() => new TrayType(0, name, pad, request.WidthMm, request.DepthMm, request.HeightMm, request.Rows, request.Columns, request.Rate));
            db.TrayTypes.Add(type);
        }
        else
        {
            var target = type;
            DomainRules.Apply(() => target.Update(name, pad, request.WidthMm, request.DepthMm, request.HeightMm, request.Rows, request.Columns, request.Rate));
        }

        type.SetActive(request.IsActive);
        type.SetHsn(await CheckHsnAsync(request.HsnCodeId, hsnBefore, cancellationToken).ConfigureAwait(false));
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        return ToDto(type);
    }

    public async Task DeleteTrayTypeAsync(long id, CancellationToken cancellationToken)
    {
        // Like base types: designs copy the size and price; a deleted type still names the trays picked from it (soft delete).
        var type = await db.TrayTypes.SingleOrDefaultAsync(t => t.Id == id, cancellationToken).ConfigureAwait(false) ?? throw NotFound("tray type");
        db.TrayTypes.Remove(type);
        await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
    }

    // ----- Helpers -----

    private static NotFoundException NotFound(string what) => new($"That {what} was not found.");

    /// <summary>An active HSN/SAC code, or the one the record already has (it may have been switched off since).</summary>
    private async Task<long?> CheckHsnAsync(long? hsnCodeId, long? current, CancellationToken cancellationToken) =>
        hsnCodeId is not { } id || id == current || await db.HsnCodes.AnyAsync(h => h.Id == id && h.IsActive, cancellationToken).ConfigureAwait(false)
            ? hsnCodeId
            : throw new InputValidationException("hsnCodeId", "Choose an active HSN/SAC code.");

    private async Task<Backdrop> FindBackdropAsync(long id, CancellationToken cancellationToken) =>
        await db.Backdrops.SingleOrDefaultAsync(b => b.Id == id, cancellationToken).ConfigureAwait(false) ?? throw NotFound("backdrop");

    private async Task<DesignProp> FindPropAsync(long id, CancellationToken cancellationToken) =>
        await db.DesignProps.SingleOrDefaultAsync(p => p.Id == id, cancellationToken).ConfigureAwait(false) ?? throw NotFound("prop");

    /// <summary>Checks and stores the picture (<see cref="DesignImages"/>) and points the backdrop at it.</summary>
    private async Task<string> SaveImageAsync(Backdrop backdrop, long length, Stream image, CancellationToken cancellationToken)
    {
        var (key, type) = await DesignImages.SaveAsync(db, files, length, image, Files.FileFolders.Backdrops, backdrop.Name, cancellationToken).ConfigureAwait(false);
        backdrop.SetImage(key, type);
        return key;
    }

    /// <summary>Saves; if the save fails, the file just written is removed (nothing points at it).</summary>
    private async Task SaveOrForgetAsync(string key, CancellationToken cancellationToken)
    {
        try
        {
            await db.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
        }
        catch
        {
            files.Delete(key);
            throw;
        }
    }

    private async Task<BackdropDto> BackdropDtoAsync(Backdrop backdrop, CancellationToken cancellationToken)
    {
        var inUse = await db.DesignThemes.AnyAsync(t => t.BackdropId == backdrop.Id, cancellationToken).ConfigureAwait(false);
        var names = await RecordNames.UsersAsync(db, [backdrop.CreatedById], cancellationToken).ConfigureAwait(false);
        return ToDto(backdrop, inUse, names);
    }

    private async Task<DesignPropDto> PropDtoAsync(long id, CancellationToken cancellationToken) =>
        await PropRows(db.DesignProps.AsNoTracking().Where(p => p.Id == id)).SingleAsync(cancellationToken).ConfigureAwait(false);

    /// <summary>Props with their catalogue product, size and main photo (the chosen one, else the oldest).</summary>
    private IQueryable<DesignPropDto> PropRows(IQueryable<DesignProp> props) =>
        from p in props
        join v in db.ProductVariants.IgnoreQueryFilters([AppDbContext.SoftDeleteFilter]) on p.VariantId equals v.Id
        join pr in db.Products on v.ProductId equals pr.Id
        orderby pr.Name, v.Label
        select new DesignPropDto(
            p.Id, v.Id, pr.Id, pr.Code, pr.Name, v.Label, v.LengthMm, v.WidthMm, v.HeightMm,
            db.Attachments.Where(a => a.RecordType == Product.RecordKey && a.RecordId == pr.Id && a.ContentType.StartsWith("image/"))
                .OrderBy(a => a.Id == pr.MainPhotoId ? 0 : 1).ThenBy(a => a.Id).Select(a => (long?)a.Id).FirstOrDefault(),
            p.PropTypeId, p.DefaultPerUnit, p.Source.ToString(), p.ModelBytes, p.Triangles,
            p.ModelLengthMm, p.ModelWidthMm, p.ModelHeightMm,
            DesignProp.SizeWarning(v.LengthMm, v.WidthMm, v.HeightMm, p.ModelLengthMm, p.ModelWidthMm, p.ModelHeightMm),
            p.IsActive, pr.IsActive && v.IsActive && !v.IsDeleted, p.Version);

    private static HashSet<long> ThemeColourIds(IEnumerable<DesignTheme> themes) =>
        [.. themes.SelectMany(t => Enum.GetValues<ThemeSlot>().Select(t.Get)).OfType<long>()];

    private static PaletteColourDto ToDto(PaletteColour c, bool inUse) => new(
        c.Id, c.Name, c.Code, c.Material.ToString(), c.Hex, DesignNames.Surfaces(c.UsedFor), c.CatalogueOptionId, c.IsActive, inUse, c.Version);

    private static DesignThemeDto ToDto(DesignTheme t) => new(
        t.Id,
        t.Name,
        Enum.GetValues<ThemeSlot>().Where(s => t.Get(s) is not null).ToDictionary(s => s.ToString(), s => t.Get(s)!.Value),
        t.BackdropId,
        t.IsActive,
        t.Version);

    private static UnitTypeDto ToDto(UnitType u) => new(
        u.Id, u.Name, u.WidthMm, u.HeightMm, u.DepthMm, u.BaseHeightMm, u.GlassHeightMm, u.Shelves, u.PlanColour, u.IsActive, u.Version, u.Glass.ToString(), u.Shape.ToString(), u.FromFloorMm,
        u.MirrorBack, u.LitShelves, u.DrawerCount, u.DeckStyle.ToString(), u.DeckSteps, u.DeckRiseMm,
        u.Arm1DepthMm, u.Arm2DepthMm, u.CornerSide.ToString(), u.TopSpotlight, u.RailGapMm, u.NichesAcross, u.NichesDown, u.FillPropTypeId);

    /// <summary>Palette colours picked anywhere in a shop design: shop surfaces, wall finishes and unit finishes (task D.4).</summary>
    private async Task<HashSet<long>> DesignColourIdsAsync(CancellationToken cancellationToken)
    {
        var designs = await db.ShopDesigns.Select(d => new[] { d.FloorColourId, d.CeilingColourId, d.WallColourId, d.FloorAccentColourId })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var walls = await db.ShopWalls.Where(w => w.ColourId != null).Select(w => w.ColourId).Distinct()
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var units = await db.ShopUnits
            .Select(u => new[] { u.CabinetColourId, u.ShelfColourId, u.PillarColourId, u.GlassColourId, u.BoardColourId })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var props = await db.ShopPlacements.Select(p => new[] { p.BodyColourId, p.MetalColourId })
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        var bases = await db.ShopBases.Where(b => b.ColourId != null).Select(b => b.ColourId).Distinct()
            .ToListAsync(cancellationToken).ConfigureAwait(false); // task E.8a
        var trays = await db.ShopTrays.Select(t => new[] { t.ColourId, t.PadColourId })
            .ToListAsync(cancellationToken).ConfigureAwait(false); // task E.9
        var looks = await db.ShopShelfLooks.Where(l => l.BackColourId != null).Select(l => l.BackColourId).Distinct()
            .ToListAsync(cancellationToken).ConfigureAwait(false); // task K.2
        return [.. designs.SelectMany(x => x).Concat(walls).Concat(units.SelectMany(x => x)).Concat(props.SelectMany(x => x)).Concat(bases).Concat(trays.SelectMany(x => x)).Concat(looks).OfType<long>()];
    }

    private static BackdropDto ToDto(Backdrop b, bool inUse, Dictionary<long, string> names) => new(
        b.Id, b.Name, b.Tags, b.RepeatWidthMm, b.RepeatHeightMm, b.Pricing.ToString(), b.Rate,
        b.IsActive, inUse, b.CreatedById is { } by ? names.GetValueOrDefault(by, "Someone") : "System", b.CreatedAtUtc, b.Version, b.HsnCodeId);

    private static BaseTypeDto ToDto(BaseType b) => new(
        b.Id, b.Name, b.IsSubBase, b.Shape.ToString(), b.WidthMm, b.DepthMm, b.HeightMm, b.Tiers, b.StepMm, b.Rate, b.IsActive, b.Version, b.HsnCodeId);

    private static TrayTypeDto ToDto(TrayType t) => new(
        t.Id, t.Name, t.PadType.ToString(), t.WidthMm, t.DepthMm, t.HeightMm, t.Rows, t.Columns, t.Rate, t.IsActive, t.Version, t.HsnCodeId);

    private static ExtraChargeDto ToDto(ExtraCharge c) => new(
        c.Id, c.Name, c.DefaultAmount, c.DefaultPercent, c.TaxRateId, c.HsnCodeId, c.IsActive, c.Version);
}

/// <summary>A catalogue size that is a prop cannot be removed from the product, only switched off.</summary>
internal sealed class PropsUseVariants(AppDbContext db) : IUsageCheck<ProductVariant>
{
    public async Task<IReadOnlySet<long>> FindUsedAsync(IReadOnlyCollection<long> ids, CancellationToken cancellationToken) =>
        (await db.DesignProps.AsNoTracking().Where(p => ids.Contains(p.VariantId)).Select(p => p.VariantId).Distinct()
            .ToListAsync(cancellationToken).ConfigureAwait(false)).ToHashSet();
}

/// <summary>Prop types used by props, and finishes / colours linked from the palette, cannot be deleted from Settings → Lists.</summary>
internal sealed class DesignLibraryUsesListItems(AppDbContext db) : IUsageCheck<MasterItem>
{
    public async Task<IReadOnlySet<long>> FindUsedAsync(IReadOnlyCollection<long> ids, CancellationToken cancellationToken)
    {
        var used = (await db.DesignProps.AsNoTracking().Where(p => ids.Contains(p.PropTypeId)).Select(p => p.PropTypeId)
            .ToListAsync(cancellationToken).ConfigureAwait(false)).ToHashSet();
        long?[] wanted = [.. ids.Select(id => (long?)id)];
        used.UnionWith(await db.PaletteColours.AsNoTracking().Where(c => wanted.Contains(c.CatalogueOptionId)).Select(c => c.CatalogueOptionId!.Value)
            .ToListAsync(cancellationToken).ConfigureAwait(false));
        return used;
    }
}

/// <summary>GST rates and HSN/SAC codes of extra charges (and HSN/SAC codes of base, tray and backdrop types) cannot be deleted from Settings → Tax.</summary>
internal sealed class ExtraChargesUseTax(AppDbContext db) : IUsageCheck<TaxRate>, IUsageCheck<HsnCode>
{
    async Task<IReadOnlySet<long>> IUsageCheck<TaxRate>.FindUsedAsync(IReadOnlyCollection<long> ids, CancellationToken cancellationToken) =>
        (await db.ExtraCharges.AsNoTracking().Where(c => ids.Contains(c.TaxRateId)).Select(c => c.TaxRateId)
            .ToListAsync(cancellationToken).ConfigureAwait(false)).ToHashSet();

    async Task<IReadOnlySet<long>> IUsageCheck<HsnCode>.FindUsedAsync(IReadOnlyCollection<long> ids, CancellationToken cancellationToken)
    {
        long?[] wanted = [.. ids.Select(id => (long?)id)];
        var used = await db.ExtraCharges.AsNoTracking().Where(c => wanted.Contains(c.HsnCodeId)).Select(c => c.HsnCodeId!.Value)
            .Concat(db.BaseTypes.AsNoTracking().Where(t => wanted.Contains(t.HsnCodeId)).Select(t => t.HsnCodeId!.Value))
            .Concat(db.TrayTypes.AsNoTracking().Where(t => wanted.Contains(t.HsnCodeId)).Select(t => t.HsnCodeId!.Value))
            .Concat(db.Backdrops.AsNoTracking().Where(b => wanted.Contains(b.HsnCodeId)).Select(b => b.HsnCodeId!.Value))
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        return used.ToHashSet();
    }
}
