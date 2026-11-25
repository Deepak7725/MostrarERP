using System.Text;
using Mostrar.Domain.Design;

namespace Mostrar.Tests.Unit;

/// <summary>Task D.1: uploaded 3D models must be .glb, at most 1.5 MB and 20,000 triangles (docs/06 §5.1).</summary>
public class GlbFileTests
{
    [Fact]
    public void A_small_glb_passes_with_its_triangle_count()
    {
        Assert.Equal((12, (string?)null), GlbFile.Inspect(Glb("""{"meshes":[{"primitives":[{"attributes":{"POSITION":0},"indices":1}]}],"accessors":[{"count":3},{"count":36}]}""")));

        // No index list: the positions make the triangles; a strip of 10 points draws 8; lines draw none.
        Assert.Equal(8, GlbFile.Inspect(Glb("""{"meshes":[{"primitives":[{"attributes":{"POSITION":0},"mode":5},{"attributes":{"POSITION":0},"mode":1}]}],"accessors":[{"count":10}]}""")).Triangles);
    }

    [Fact]
    public void Too_many_triangles_too_big_or_not_a_glb_is_refused_with_a_reason()
    {
        var heavy = GlbFile.Inspect(Glb("""{"meshes":[{"primitives":[{"attributes":{"POSITION":0},"indices":0}]}],"accessors":[{"count":60003}]}"""));
        Assert.Equal("This model has 20,001 triangles. The most allowed is 20,000: simplify it (Decimate in Blender).", heavy.Error);

        Assert.StartsWith("This model is 3.0 MB.", GlbFile.Inspect(new byte[3 * 1024 * 1024]).Error, StringComparison.Ordinal);
        Assert.StartsWith("This is not a .glb", GlbFile.Inspect("not a model at all, just some text"u8).Error, StringComparison.Ordinal);
        Assert.StartsWith("This is not a .glb", GlbFile.Inspect(Glb("{ broken")).Error, StringComparison.Ordinal);
        Assert.Equal("This model has no surfaces to show.", GlbFile.Inspect(Glb("""{"asset":{"version":"2.0"}}""")).Error);

        var version1 = Glb("{}");
        version1[4] = 1;
        Assert.StartsWith("Only glTF version 2", GlbFile.Inspect(version1).Error, StringComparison.Ordinal);
    }

    private static byte[] Glb(string json)
    {
        var body = Encoding.UTF8.GetBytes(json.PadRight((json.Length + 3) / 4 * 4));
        var file = new byte[20 + body.Length];
        "glTF"u8.CopyTo(file);
        BitConverter.GetBytes(2u).CopyTo(file, 4);
        BitConverter.GetBytes((uint)file.Length).CopyTo(file, 8);
        BitConverter.GetBytes((uint)body.Length).CopyTo(file, 12);
        "JSON"u8.CopyTo(file.AsSpan(16));
        body.CopyTo(file, 20);
        return file;
    }
}
