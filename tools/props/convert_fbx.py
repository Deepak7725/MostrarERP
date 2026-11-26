"""
Converts Mostrar's FBX prop models into one .glb per size for the Design library (task D.1b, docs/06 §5.2).

Run with Blender (no window opens):
    blender -b -P tools/props/convert_fbx.py -- <folder with .fbx files> <output folder>

For each FBX file it:
  1. splits it into sizes: objects whose plan outlines overlap are one prop; side-by-side groups are separate sizes,
     numbered from the shortest up (a file named "J1 NECK NEW 23,27,34" should give 3 sizes);
  2. names the parts: materials that look like metal (name or Metallic) become "metal", the material with the most
     surface among the rest becomes "body" (tools/props/parts.json can say otherwise per file);
  3. stands each size on the floor, centred, and exports it as glTF Binary; it simplifies a model over 20,000
     triangles and uses Draco compression if the file would be over 1.5 MB;
  4. writes convert-report.md in the output folder: sizes in mm, triangles, file size and the part names, to check.
"""
import json
import os
import re
import sys

import bpy
from mathutils import Vector

MAX_TRIANGLES = 19_500  # the app allows 20,000
MAX_BYTES = 1_572_864   # 1.5 MB
METAL_WORDS = re.compile(r"gold|metal|chrome|silver|brass|steel|copper|golden", re.I)


def args():
    rest = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if len(rest) != 2:
        raise SystemExit("Usage: blender -b -P convert_fbx.py -- <fbx folder> <output folder>")
    return rest[0], rest[1]


def world_box(objects):
    points = [o.matrix_world @ Vector(c) for o in objects for c in o.bound_box]
    lo = Vector((min(p.x for p in points), min(p.y for p in points), min(p.z for p in points)))
    hi = Vector((max(p.x for p in points), max(p.y for p in points), max(p.z for p in points)))
    return lo, hi


def sizes_of(meshes):
    """Groups meshes whose plan (X/Y) outlines overlap; each group is one size, shortest first."""
    boxes = {o.name: world_box([o]) for o in meshes}
    parent = {o.name: o.name for o in meshes}

    def find(n):
        while parent[n] != n:
            parent[n] = parent[parent[n]]
            n = parent[n]
        return n

    names = list(boxes)
    for i, a in enumerate(names):
        for b in names[i + 1:]:
            (alo, ahi), (blo, bhi) = boxes[a], boxes[b]
            gap = 0.002  # 2 mm: touching parts belong together
            if alo.x <= bhi.x + gap and blo.x <= ahi.x + gap and alo.y <= bhi.y + gap and blo.y <= ahi.y + gap:
                parent[find(a)] = find(b)

    groups = {}
    for o in meshes:
        groups.setdefault(find(o.name), []).append(o)
    found = list(groups.values())
    found.sort(key=lambda g: (world_box(g)[1].z - world_box(g)[0].z, world_box(g)[0].x))
    return found


def triangles(objects):
    deps = bpy.context.evaluated_depsgraph_get()
    total = 0
    for o in objects:
        mesh = o.evaluated_get(deps).to_mesh()
        mesh.calc_loop_triangles()
        total += len(mesh.loop_triangles)
        o.evaluated_get(deps).to_mesh_clear()
    return total


def is_metal(material):
    if METAL_WORDS.search(material.name):
        return True
    if material.use_nodes:
        for node in material.node_tree.nodes:
            if node.type == "BSDF_PRINCIPLED" and node.inputs["Metallic"].default_value > 0.5:
                return True
    return False


def name_parts(meshes, overrides):
    """Renames materials to "body" / "metal"; returns {old name: new name} for the report."""
    area = {}
    for o in meshes:
        for poly in o.data.polygons:
            if poly.material_index < len(o.material_slots) and o.material_slots[poly.material_index].material:
                m = o.material_slots[poly.material_index].material
                area[m] = area.get(m, 0.0) + poly.area * o.matrix_world.median_scale ** 2

    roles = {}
    for m in area:
        if m.name in overrides:
            roles[m] = overrides[m.name]
        elif is_metal(m):
            roles[m] = "metal"
    rest = [m for m in area if m not in roles]
    if rest and "body" not in roles.values():
        roles[max(rest, key=area.get)] = "body"

    renamed = {}
    for m, role in roles.items():
        if role in ("body", "metal"):
            old = m.name
            m.name = role  # Blender adds .001 for a second one; the app matches the word, so that is fine
            renamed[old] = m.name
    return renamed


def export(objects, path, draco):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_draco_mesh_compression_enable=draco,
    )
    return os.path.getsize(path)


def convert(fbx, out_dir, overrides, report):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=fbx)
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    stem = os.path.splitext(os.path.basename(fbx))[0].strip()
    if not meshes:
        report.append(f"| {stem} | – | – | – | – | – | **No mesh found** |")
        return

    # Keep the world position of every part, then drop the FBX parent empties.
    for o in meshes:
        world = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = world

    renamed = name_parts(meshes, overrides.get(stem, {}))
    parts = ", ".join(f"{old} → {new}" for old, new in renamed.items()) or "none found"
    groups = sizes_of(meshes)
    listed = [s for s in re.findall(r"\d+(?:\.\d+)?", stem.split(" ")[-1])] if "," in stem else []
    note = "" if not listed or len(listed) == len(groups) else f"name lists {len(listed)} sizes, found {len(groups)}"

    for n, group in enumerate(groups, start=1):
        lo, hi = world_box(group)
        offset = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))
        for o in group:
            o.location -= offset  # stand on the floor, centred (Blender is Z up)

        tris = triangles(group)
        simplified = ""
        if tris > MAX_TRIANGLES:
            for o in group:
                mod = o.modifiers.new("Simplify", "DECIMATE")
                mod.ratio = MAX_TRIANGLES / tris
            simplified = f" (simplified from {tris:,})"
            tris = triangles(group)

        size = hi - lo
        height = round(size.z * 1000)
        name = f"{stem} - {n} - H{height}mm.glb" if len(groups) > 1 else f"{stem} - H{height}mm.glb"
        path = os.path.join(out_dir, name)
        nbytes = export(group, path, draco=False)
        packed = ""
        if nbytes > MAX_BYTES:
            nbytes = export(group, path, draco=True)
            packed = ", Draco"
        status = "OK" if nbytes <= MAX_BYTES else "**Too big**"
        hld = f"{height} × {round(size.x * 1000)} × {round(size.y * 1000)}"
        report.append(f"| {name} | {hld} | {tris:,}{simplified} | {nbytes / 1024:,.0f} KB{packed} | {parts} | {status} | {note} |")


def main():
    src, out_dir = args()
    os.makedirs(out_dir, exist_ok=True)
    overrides_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "parts.json")
    overrides = json.load(open(overrides_path, encoding="utf-8")) if os.path.exists(overrides_path) else {}
    report = [
        "# Converted props",
        "",
        "Sizes are H × L × D in mm as modelled (the app scales each model to its catalogue height).",
        "",
        "| File | H × L × D mm | Triangles | Size | Parts (material → name) | Check | Note |",
        "|---|---|---|---|---|---|---|",
    ]
    for f in sorted(os.listdir(src)):
        if f.lower().endswith(".fbx"):
            try:
                convert(os.path.join(src, f), out_dir, overrides, report)
            except Exception as e:  # one broken file must not stop the rest
                report.append(f"| {f} | – | – | – | – | **Failed** | {str(e)[:120]} |")
    with open(os.path.join(out_dir, "convert-report.md"), "w", encoding="utf-8") as r:
        r.write("\n".join(report) + "\n\n")
    print("\n".join(report))


main()
