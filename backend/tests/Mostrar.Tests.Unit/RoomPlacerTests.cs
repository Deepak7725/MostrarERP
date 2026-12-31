using Mostrar.Domain.Design;

namespace Mostrar.Tests.Unit;

/// <summary>Task K.6: joined counters stand on the room side of the walls, also while the walls do not make a room yet.</summary>
public class RoomPlacerTests
{
    [Fact]
    public void Beside_one_wall_counters_stand_inside_the_shop()
    {
        var placer = new RoomPlacer([(5000, 90)]);
        placer.TakeOnWall(0, 0, 1500, 450);
        for (var i = 0; i < 4; i++)
        {
            Assert.True(placer.OnFloor(1200, 600)!.Value.YMm > 300);
        }
    }

    [Fact]
    public void Between_two_walls_counters_stand_inside_the_shop()
    {
        var placer = new RoomPlacer([(5000, 90), (4000, 90)]);
        for (var i = 0; i < 8; i++)
        {
            var (x, y) = placer.OnFloor(1200, 600)!.Value;
            Assert.True(x < 5000 && y > 0, $"{x}, {y}");
        }
    }
}
