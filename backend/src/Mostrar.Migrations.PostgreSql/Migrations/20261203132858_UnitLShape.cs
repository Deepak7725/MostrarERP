using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mostrar.Migrations.PostgreSql.Migrations
{
    /// <inheritdoc />
    public partial class UnitLShape : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "Arm1DepthMm",
                table: "UnitTypes",
                type: "integer",
                nullable: false,
                defaultValue: 600);

            migrationBuilder.AddColumn<int>(
                name: "Arm2DepthMm",
                table: "UnitTypes",
                type: "integer",
                nullable: false,
                defaultValue: 600);

            migrationBuilder.AddColumn<int>(
                name: "CornerSide",
                table: "UnitTypes",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "Arm1DepthMm",
                table: "ShopUnits",
                type: "integer",
                nullable: false,
                defaultValue: 600);

            migrationBuilder.AddColumn<int>(
                name: "Arm2DepthMm",
                table: "ShopUnits",
                type: "integer",
                nullable: false,
                defaultValue: 600);

            migrationBuilder.AddColumn<int>(
                name: "CornerSide",
                table: "ShopUnits",
                type: "integer",
                nullable: false,
                defaultValue: 0);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "Arm1DepthMm",
                table: "UnitTypes");

            migrationBuilder.DropColumn(
                name: "Arm2DepthMm",
                table: "UnitTypes");

            migrationBuilder.DropColumn(
                name: "CornerSide",
                table: "UnitTypes");

            migrationBuilder.DropColumn(
                name: "Arm1DepthMm",
                table: "ShopUnits");

            migrationBuilder.DropColumn(
                name: "Arm2DepthMm",
                table: "ShopUnits");

            migrationBuilder.DropColumn(
                name: "CornerSide",
                table: "ShopUnits");
        }
    }
}
