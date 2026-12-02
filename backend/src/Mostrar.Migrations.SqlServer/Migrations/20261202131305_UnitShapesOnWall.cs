using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mostrar.Migrations.SqlServer.Migrations
{
    /// <inheritdoc />
    public partial class UnitShapesOnWall : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "FromFloorMm",
                table: "UnitTypes",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "Shape",
                table: "UnitTypes",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "FromFloorMm",
                table: "ShopUnits",
                type: "int",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "FromFloorMm",
                table: "UnitTypes");

            migrationBuilder.DropColumn(
                name: "Shape",
                table: "UnitTypes");

            migrationBuilder.DropColumn(
                name: "FromFloorMm",
                table: "ShopUnits");
        }
    }
}
