using System.Buffers.Binary;
using System.Numerics;
using System.Text.Json;

namespace Mostrar.Domain.Design;

/// <summary>
/// Checks an uploaded 3D model (docs/06 §5.1): a binary glTF 2.0 (.glb) of at most 1.5 MB and 20,000 triangles.
/// Only the file's JSON part is read; compressed (Draco, meshopt) files still list their triangle counts and
/// position bounds there. The size comes from those bounds through the node transforms (glTF: metres, Y up).
/// </summary>
public static class GlbFile
{
    public const long MaxBytes = 1_572_864; // 1.5 MB
    public const int MaxTriangles = 20_000;
    public const string ContentType = "model/gltf-binary";

    /// <summary>The triangle count and the model's own size, or the plain-English reason the file is refused.</summary>
    public static (int Triangles, GlbSize Size, string? Error) Inspect(ReadOnlySpan<byte> file)
    {
        if (SizeError(file.Length) is { } tooBig)
        {
            return (0, default, tooBig);
        }

        const string notGlb = "This is not a .glb 3D model. Export the model from Blender as glTF Binary (.glb).";
        if (file.Length < 20 || !file[..4].SequenceEqual("glTF"u8) || !file[16..20].SequenceEqual("JSON"u8))
        {
            return (0, default, notGlb);
        }

        if (BinaryPrimitives.ReadUInt32LittleEndian(file[4..8]) != 2)
        {
            return (0, default, "Only glTF version 2 models can be used. Export it again from Blender as glTF Binary (.glb).");
        }

        var jsonLength = BinaryPrimitives.ReadUInt32LittleEndian(file[12..16]);
        if (jsonLength == 0 || jsonLength > file.Length - 20)
        {
            return (0, default, notGlb);
        }

        int triangles;
        GlbSize size;
        try
        {
            using var doc = JsonDocument.Parse(file.Slice(20, (int)jsonLength).ToArray());
            triangles = CountTriangles(doc.RootElement);
            size = triangles == 0 ? default : Measure(doc.RootElement);
        }
        catch (Exception e) when (e is JsonException or InvalidOperationException or KeyNotFoundException or IndexOutOfRangeException or FormatException or ArgumentException)
        {
            return (0, default, notGlb);
        }

        if (triangles == 0)
        {
            return (0, default, "This model has no surfaces to show.");
        }

        if (triangles > MaxTriangles)
        {
            return (triangles, size, $"This model has {triangles:N0} triangles. The most allowed is {MaxTriangles:N0}: simplify it (Decimate in Blender).");
        }

        return size.HeightMm < 1 || size.LengthMm < 1 || size.WidthMm < 1
            ? (triangles, size, "Could not read this model's size. Export it again from Blender as glTF Binary (.glb).")
            : (triangles, size, null);
    }

    /// <summary>The refusal for a file over 1.5 MB, else null (checked before the file is read).</summary>
    public static string? SizeError(long bytes) => bytes > MaxBytes
        ? string.Create(System.Globalization.CultureInfo.InvariantCulture, $"This model is {bytes / 1024d / 1024d:0.0} MB. The largest allowed is 1.5 MB: compress it (meshopt or Draco) or simplify it.")
        : null;

    // shortcut: counts each mesh once, even if several nodes reuse it; count per node when props reuse meshes a lot.
    private static int CountTriangles(JsonElement root)
    {
        if (!root.TryGetProperty("meshes", out var meshes) || !root.TryGetProperty("accessors", out var accessors))
        {
            return 0;
        }

        long total = 0;
        foreach (var mesh in meshes.EnumerateArray())
        {
            foreach (var primitive in mesh.GetProperty("primitives").EnumerateArray())
            {
                var mode = primitive.TryGetProperty("mode", out var m) ? m.GetInt32() : 4;
                var accessor = primitive.TryGetProperty("indices", out var indices)
                    ? indices.GetInt32()
                    : primitive.GetProperty("attributes").GetProperty("POSITION").GetInt32();
                long count = accessors[accessor].GetProperty("count").GetInt64();
                total += mode switch
                {
                    4 => count / 3,                  // triangles
                    5 or 6 => Math.Max(0, count - 2), // strip or fan
                    _ => 0,                          // points and lines draw no surface
                };
            }
        }

        return (int)Math.Min(total, int.MaxValue);
    }

    /// <summary>The box around every mesh of the default scene, in whole mm (X = length, Y = height, Z = depth).</summary>
    private static GlbSize Measure(JsonElement root)
    {
        if (!root.TryGetProperty("nodes", out var nodes) || nodes.ValueKind != JsonValueKind.Array)
        {
            return default;
        }

        List<int> roots;
        if (root.TryGetProperty("scenes", out var scenes) && scenes.GetArrayLength() > 0)
        {
            var scene = scenes[root.TryGetProperty("scene", out var s) ? s.GetInt32() : 0];
            roots = scene.TryGetProperty("nodes", out var sn) ? [.. sn.EnumerateArray().Select(x => x.GetInt32())] : [];
        }
        else
        {
            var children = nodes.EnumerateArray()
                .SelectMany(x => x.TryGetProperty("children", out var c) ? c.EnumerateArray().Select(y => y.GetInt32()) : [])
                .ToHashSet();
            roots = [.. Enumerable.Range(0, nodes.GetArrayLength()).Where(i => !children.Contains(i))];
        }

        var min = new Vector3(float.MaxValue);
        var max = new Vector3(float.MinValue);
        var stack = new Stack<(int Node, Matrix4x4 Parent, int Depth)>(roots.Select(r => (r, Matrix4x4.Identity, 0)));
        var seen = new HashSet<int>();
        while (stack.Count > 0)
        {
            var (index, parent, depth) = stack.Pop();
            if (depth > 64 || !seen.Add(index))
            {
                // glTF nodes form a tree. A node reached twice could double at every level (2^64 steps from a tiny file).
                throw new InvalidOperationException("Not a tree of nodes, or too deep.");
            }

            var node = nodes[index];
            var world = LocalMatrix(node) * parent;
            if (node.TryGetProperty("mesh", out var meshIndex))
            {
                foreach (var primitive in root.GetProperty("meshes")[meshIndex.GetInt32()].GetProperty("primitives").EnumerateArray())
                {
                    var accessor = root.GetProperty("accessors")[primitive.GetProperty("attributes").GetProperty("POSITION").GetInt32()];
                    if (!accessor.TryGetProperty("min", out var lo) || !accessor.TryGetProperty("max", out var hi))
                    {
                        continue;
                    }

                    var a = ReadVector(lo);
                    var b = ReadVector(hi);
                    for (var corner = 0; corner < 8; corner++)
                    {
                        var p = Vector3.Transform(
                            new Vector3((corner & 1) == 0 ? a.X : b.X, (corner & 2) == 0 ? a.Y : b.Y, (corner & 4) == 0 ? a.Z : b.Z), world);
                        min = Vector3.Min(min, p);
                        max = Vector3.Max(max, p);
                    }
                }
            }

            if (node.TryGetProperty("children", out var kids))
            {
                foreach (var kid in kids.EnumerateArray())
                {
                    stack.Push((kid.GetInt32(), world, depth + 1));
                }
            }
        }

        if (min.X > max.X)
        {
            return default;
        }

        var mm = (max - min) * 1000f;
        return new GlbSize((int)MathF.Round(mm.X), (int)MathF.Round(mm.Z), (int)MathF.Round(mm.Y));
    }

    private static Matrix4x4 LocalMatrix(JsonElement node)
    {
        if (node.TryGetProperty("matrix", out var m))
        {
            var v = m.EnumerateArray().Select(x => x.GetSingle()).ToArray();

            // glTF lists the matrix column by column; System.Numerics uses row vectors, so the same order fits.
            return new Matrix4x4(v[0], v[1], v[2], v[3], v[4], v[5], v[6], v[7], v[8], v[9], v[10], v[11], v[12], v[13], v[14], v[15]);
        }

        var scale = node.TryGetProperty("scale", out var s) ? ReadVector(s) : Vector3.One;
        var rotation = node.TryGetProperty("rotation", out var r)
            ? new Quaternion(r[0].GetSingle(), r[1].GetSingle(), r[2].GetSingle(), r[3].GetSingle())
            : Quaternion.Identity;
        var translation = node.TryGetProperty("translation", out var t) ? ReadVector(t) : Vector3.Zero;
        return Matrix4x4.CreateScale(scale) * Matrix4x4.CreateFromQuaternion(rotation) * Matrix4x4.CreateTranslation(translation);
    }

    private static Vector3 ReadVector(JsonElement e) => new(e[0].GetSingle(), e[1].GetSingle(), e[2].GetSingle());
}

/// <summary>A model's own size in whole mm: length (X), width or depth (Z), height (Y).</summary>
public readonly record struct GlbSize(int LengthMm, int WidthMm, int HeightMm);
