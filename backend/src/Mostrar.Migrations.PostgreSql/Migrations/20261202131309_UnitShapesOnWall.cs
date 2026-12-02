using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mostrar.Migrations.PostgreSql.Migrations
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
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "Shape",
                table: "UnitTypes",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "FromFloorMm",
                table: "ShopUnits",
                type: "integer",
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
