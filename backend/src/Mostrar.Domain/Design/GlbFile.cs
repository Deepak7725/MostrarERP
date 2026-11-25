using System.Buffers.Binary;
using System.Text.Json;

namespace Mostrar.Domain.Design;

/// <summary>
/// Checks an uploaded 3D model (docs/06 §5.1): a binary glTF 2.0 (.glb) of at most 1.5 MB and 20,000 triangles.
/// Only the file's JSON part is read; compressed (Draco, meshopt) files still list their triangle counts there.
/// </summary>
public static class GlbFile
{
    public const long MaxBytes = 1_572_864; // 1.5 MB
    public const int MaxTriangles = 20_000;
    public const string ContentType = "model/gltf-binary";

    /// <summary>The triangle count, or the plain-English reason the file is refused.</summary>
    public static (int Triangles, string? Error) Inspect(ReadOnlySpan<byte> file)
    {
        if (SizeError(file.Length) is { } tooBig)
        {
            return (0, tooBig);
        }

        const string notGlb = "This is not a .glb 3D model. Export the model from Blender as glTF Binary (.glb).";
        if (file.Length < 20 || !file[..4].SequenceEqual("glTF"u8) || !file[16..20].SequenceEqual("JSON"u8))
        {
            return (0, notGlb);
        }

        if (BinaryPrimitives.ReadUInt32LittleEndian(file[4..8]) != 2)
        {
            return (0, "Only glTF version 2 models can be used. Export it again from Blender as glTF Binary (.glb).");
        }

        var jsonLength = BinaryPrimitives.ReadUInt32LittleEndian(file[12..16]);
        if (jsonLength == 0 || jsonLength > file.Length - 20)
        {
            return (0, notGlb);
        }

        int triangles;
        try
        {
            triangles = CountTriangles(file.Slice(20, (int)jsonLength));
        }
        catch (Exception e) when (e is JsonException or InvalidOperationException or KeyNotFoundException or IndexOutOfRangeException or FormatException)
        {
            return (0, notGlb);
        }

        if (triangles == 0)
        {
            return (0, "This model has no surfaces to show.");
        }

        return triangles > MaxTriangles
            ? (triangles, $"This model has {triangles:N0} triangles. The most allowed is {MaxTriangles:N0}: simplify it (Decimate in Blender).")
            : (triangles, null);
    }

    /// <summary>The refusal for a file over 1.5 MB, else null (checked before the file is read).</summary>
    public static string? SizeError(long bytes) => bytes > MaxBytes
        ? string.Create(System.Globalization.CultureInfo.InvariantCulture, $"This model is {bytes / 1024d / 1024d:0.0} MB. The largest allowed is 1.5 MB: compress it (meshopt or Draco) or simplify it.")
        : null;

    // shortcut: counts each mesh once, even if several nodes reuse it; count per node when props reuse meshes a lot.
    private static int CountTriangles(ReadOnlySpan<byte> json)
    {
        using var doc = JsonDocument.Parse(json.ToArray());
        var root = doc.RootElement;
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
}
