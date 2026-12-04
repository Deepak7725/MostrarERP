using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mostrar.Migrations.PostgreSql.Migrations
{
    /// <inheritdoc />
    public partial class FloorPatterns : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<long>(
                name: "FloorAccentColourId",
                table: "ShopDesigns",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "FloorBorderMm",
                table: "ShopDesigns",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "FloorInlayMm",
                table: "ShopDesigns",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "FloorTileMm",
                table: "ShopDesigns",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.CreateIndex(
                name: "IX_ShopDesigns_FloorAccentColourId",
                table: "ShopDesigns",
                column: "FloorAccentColourId");

            migrationBuilder.AddForeignKey(
                name: "FK_ShopDesigns_PaletteColours_FloorAccentColourId",
                table: "ShopDesigns",
                column: "FloorAccentColourId",
                principalTable: "PaletteColours",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_ShopDesigns_PaletteColours_FloorAccentColourId",
                table: "ShopDesigns");

            migrationBuilder.DropIndex(
                name: "IX_ShopDesigns_FloorAccentColourId",
                table: "ShopDesigns");

            migrationBuilder.DropColumn(
                name: "FloorAccentColourId",
                table: "ShopDesigns");

            migrationBuilder.DropColumn(
                name: "FloorBorderMm",
                table: "ShopDesigns");

            migrationBuilder.DropColumn(
                name: "FloorInlayMm",
                table: "ShopDesigns");

            migrationBuilder.DropColumn(
                name: "FloorTileMm",
                table: "ShopDesigns");
        }
    }
}
