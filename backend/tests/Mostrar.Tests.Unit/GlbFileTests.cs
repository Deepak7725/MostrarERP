using System.Text;
using Mostrar.Domain.Design;

namespace Mostrar.Tests.Unit;

/// <summary>Tasks D.1/D.1b: uploaded 3D models must be .glb, at most 1.5 MB and 20,000 triangles; their size is read (docs/06 §5.1–5.2).</summary>
public class GlbFileTests
{
    [Fact]
    public void A_small_glb_passes_with_its_triangle_count()
    {
        var small = GlbFile.Inspect(Glb("""{"scene":0,"scenes":[{"nodes":[0]}],"nodes":[{"mesh":0}],"meshes":[{"primitives":[{"attributes":{"POSITION":0},"indices":1}]}],"accessors":[{"count":3,"min":[-0.1,0,-0.05],"max":[0.1,0.3,0.05]},{"count":36}]}"""));
        Assert.Equal((12, new GlbSize(200, 100, 300), (string?)null), small);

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

        // Task F.50: a part used twice (or inside itself) is not a tree; a few of these would keep the server busy for hours.
        const string mesh = """ "meshes":[{"primitives":[{"attributes":{"POSITION":0}}]}],"accessors":[{"count":36,"min":[0,0,0],"max":[1,1,1]}]""";
        Assert.StartsWith("This is not a .glb", GlbFile.Inspect(Glb($$"""{"scenes":[{"nodes":[0]}],"nodes":[{"children":[1,1]},{"mesh":0}],{{mesh}}}""")).Error, StringComparison.Ordinal);
        Assert.StartsWith("This is not a .glb", GlbFile.Inspect(Glb($$"""{"scenes":[{"nodes":[0]}],"nodes":[{"mesh":0,"children":[0]}],{{mesh}}}""")).Error, StringComparison.Ordinal);
        Assert.Equal("This model has no surfaces to show.", GlbFile.Inspect(Glb("""{"asset":{"version":"2.0"}}""")).Error);

        var version1 = Glb("{}");
        version1[4] = 1;
        Assert.StartsWith("Only glTF version 2", GlbFile.Inspect(version1).Error, StringComparison.Ordinal);
    }

    [Fact]
    public void The_size_follows_the_node_scale_rotation_and_matrix()
    {
        // A 0.4 × 0.6 × 0.2 m mesh, halved by a child node under a moved parent: 200 × 100 × 300 mm (L × D × H).
        const string mesh = """ "meshes":[{"primitives":[{"attributes":{"POSITION":0}}]}],"accessors":[{"count":36,"min":[-0.2,0,-0.1],"max":[0.2,0.6,0.1]}]""";
        Assert.Equal(new GlbSize(200, 100, 300), GlbFile.Inspect(Glb($$"""{"scenes":[{"nodes":[0]}],"nodes":[{"children":[1],"translation":[5,0,0]},{"mesh":0,"scale":[0.5,0.5,0.5]}],{{mesh}}}""")).Size);

        // Turned a quarter round the upright axis: length and depth swap.
        Assert.Equal(new GlbSize(200, 400, 600), GlbFile.Inspect(Glb($$"""{"nodes":[{"mesh":0,"rotation":[0,0.70710677,0,0.70710677]}],{{mesh}}}""")).Size);

        // A column-by-column matrix doubling the size and moving it.
        Assert.Equal(new GlbSize(800, 400, 1200), GlbFile.Inspect(Glb($$"""{"nodes":[{"mesh":0,"matrix":[2,0,0,0,0,2,0,0,0,0,2,0,1,2,3,1]}],{{mesh}}}""")).Size);

        // No bounds in the file: refused, as the size cannot be checked.
        Assert.StartsWith("Could not read this model's size", GlbFile.Inspect(Glb("""{"nodes":[{"mesh":0}],"meshes":[{"primitives":[{"attributes":{"POSITION":0}}]}],"accessors":[{"count":3}]}""")).Error, StringComparison.Ordinal);
    }

    [Fact]
    public void A_model_scaled_to_the_catalogue_height_warns_when_length_or_depth_is_over_10_percent_off()
    {
        Assert.Null(DesignProp.SizeWarning(250, 120, 300, 260, 125, 300));   // 4% off: fine
        Assert.Null(DesignProp.SizeWarning(250, 120, 300, 275, 120, 300));   // exactly 10%: fine
        Assert.Equal(
            "Size check: at 300 mm high the model is 310 × 120 mm (L × D), but the size is 250 × 120 mm.",
            DesignProp.SizeWarning(250, 120, 300, 310, 120, 300));
        Assert.NotNull(DesignProp.SizeWarning(250, 120, 300, 100, 60, 150));   // doubled to 200 × 120: 20% short
        Assert.Null(DesignProp.SizeWarning(250, 120, null, 100, 60, 150));     // a size missing: nothing to compare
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
