using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mostrar.Migrations.PostgreSql.Migrations
{
    /// <inheritdoc />
    public partial class CeilingAndPanels : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "PanelFromLeftMm",
                table: "ShopWalls",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "PanelSizeMm",
                table: "ShopWalls",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "PanelStyle",
                table: "ShopWalls",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "PanelWidthMm",
                table: "ShopWalls",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "CeilingBandMm",
                table: "ShopDesigns",
                type: "integer",
                nullable: false,
                defaultValue: 600);

            migrationBuilder.AddColumn<int>(
                name: "CeilingDropMm",
                table: "ShopDesigns",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<bool>(
                name: "CoveLight",
                table: "ShopDesigns",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<int>(
                name: "PendantDropMm",
                table: "ShopDesigns",
                type: "integer",
                nullable: false,
                defaultValue: 800);

            migrationBuilder.AddColumn<string>(
                name: "Pendants",
                table: "ShopDesigns",
                type: "character varying(700)",
                maxLength: 700,
                nullable: false,
                defaultValue: "");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "PanelFromLeftMm",
                table: "ShopWalls");

            migrationBuilder.DropColumn(
                name: "PanelSizeMm",
                table: "ShopWalls");

            migrationBuilder.DropColumn(
                name: "PanelStyle",
                table: "ShopWalls");

            migrationBuilder.DropColumn(
                name: "PanelWidthMm",
                table: "ShopWalls");

            migrationBuilder.DropColumn(
                name: "CeilingBandMm",
                table: "ShopDesigns");

            migrationBuilder.DropColumn(
                name: "CeilingDropMm",
                table: "ShopDesigns");

            migrationBuilder.DropColumn(
                name: "CoveLight",
                table: "ShopDesigns");

            migrationBuilder.DropColumn(
                name: "PendantDropMm",
                table: "ShopDesigns");

            migrationBuilder.DropColumn(
                name: "Pendants",
                table: "ShopDesigns");
        }
    }
}
