using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mostrar.Migrations.PostgreSql.Migrations
{
    /// <inheritdoc />
    public partial class AddDesignLook : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "Glass",
                table: "UnitTypes",
                type: "integer",
                nullable: false,
                defaultValue: 1); // existing unit types: Front (the Owner sets counters, islands and towers in the Design library)

            migrationBuilder.AddColumn<long>(
                name: "ColourId",
                table: "ShopWalls",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "BackdropId",
                table: "ShopUnits",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "BoardColourId",
                table: "ShopUnits",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "CabinetColourId",
                table: "ShopUnits",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "GlassColourId",
                table: "ShopUnits",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "PillarColourId",
                table: "ShopUnits",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "ShelfColourId",
                table: "ShopUnits",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "CeilingColourId",
                table: "ShopDesigns",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "FloorColourId",
                table: "ShopDesigns",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "ThemeId",
                table: "ShopDesigns",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "WallColourId",
                table: "ShopDesigns",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "WallThicknessMm",
                table: "ShopDesigns",
                type: "integer",
                nullable: false,
                defaultValue: 230); // existing designs: a 9-inch brick wall

            migrationBuilder.CreateIndex(
                name: "IX_ShopWalls_ColourId",
                table: "ShopWalls",
                column: "ColourId");

            migrationBuilder.CreateIndex(
                name: "IX_ShopUnits_BackdropId",
                table: "ShopUnits",
                column: "BackdropId");

            migrationBuilder.CreateIndex(
                name: "IX_ShopUnits_BoardColourId",
                table: "ShopUnits",
                column: "BoardColourId");

            migrationBuilder.CreateIndex(
                name: "IX_ShopUnits_CabinetColourId",
                table: "ShopUnits",
                column: "CabinetColourId");

            migrationBuilder.CreateIndex(
                name: "IX_ShopUnits_GlassColourId",
                table: "ShopUnits",
                column: "GlassColourId");

            migrationBuilder.CreateIndex(
                name: "IX_ShopUnits_PillarColourId",
                table: "ShopUnits",
                column: "PillarColourId");

            migrationBuilder.CreateIndex(
                name: "IX_ShopUnits_ShelfColourId",
                table: "ShopUnits",
                column: "ShelfColourId");

            migrationBuilder.CreateIndex(
                name: "IX_ShopDesigns_CeilingColourId",
                table: "ShopDesigns",
                column: "CeilingColourId");

            migrationBuilder.CreateIndex(
                name: "IX_ShopDesigns_FloorColourId",
                table: "ShopDesigns",
                column: "FloorColourId");

            migrationBuilder.CreateIndex(
                name: "IX_ShopDesigns_ThemeId",
                table: "ShopDesigns",
                column: "ThemeId");

            migrationBuilder.CreateIndex(
                name: "IX_ShopDesigns_WallColourId",
                table: "ShopDesigns",
                column: "WallColourId");

            migrationBuilder.AddForeignKey(
                name: "FK_ShopDesigns_DesignThemes_ThemeId",
                table: "ShopDesigns",
                column: "ThemeId",
                principalTable: "DesignThemes",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_ShopDesigns_PaletteColours_CeilingColourId",
                table: "ShopDesigns",
                column: "CeilingColourId",
                principalTable: "PaletteColours",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_ShopDesigns_PaletteColours_FloorColourId",
                table: "ShopDesigns",
                column: "FloorColourId",
                principalTable: "PaletteColours",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_ShopDesigns_PaletteColours_WallColourId",
                table: "ShopDesigns",
                column: "WallColourId",
                principalTable: "PaletteColours",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_ShopUnits_Backdrops_BackdropId",
                table: "ShopUnits",
                column: "BackdropId",
                principalTable: "Backdrops",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_ShopUnits_PaletteColours_BoardColourId",
                table: "ShopUnits",
                column: "BoardColourId",
                principalTable: "PaletteColours",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_ShopUnits_PaletteColours_CabinetColourId",
                table: "ShopUnits",
                column: "CabinetColourId",
                principalTable: "PaletteColours",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_ShopUnits_PaletteColours_GlassColourId",
                table: "ShopUnits",
                column: "GlassColourId",
                principalTable: "PaletteColours",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_ShopUnits_PaletteColours_PillarColourId",
                table: "ShopUnits",
                column: "PillarColourId",
                principalTable: "PaletteColours",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_ShopUnits_PaletteColours_ShelfColourId",
                table: "ShopUnits",
                column: "ShelfColourId",
                principalTable: "PaletteColours",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_ShopWalls_PaletteColours_ColourId",
                table: "ShopWalls",
                column: "ColourId",
                principalTable: "PaletteColours",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_ShopDesigns_DesignThemes_ThemeId",
                table: "ShopDesigns");

            migrationBuilder.DropForeignKey(
                name: "FK_ShopDesigns_PaletteColours_CeilingColourId",
                table: "ShopDesigns");

            migrationBuilder.DropForeignKey(
                name: "FK_ShopDesigns_PaletteColours_FloorColourId",
                table: "ShopDesigns");

            migrationBuilder.DropForeignKey(
                name: "FK_ShopDesigns_PaletteColours_WallColourId",
                table: "ShopDesigns");

            migrationBuilder.DropForeignKey(
                name: "FK_ShopUnits_Backdrops_BackdropId",
                table: "ShopUnits");

            migrationBuilder.DropForeignKey(
                name: "FK_ShopUnits_PaletteColours_BoardColourId",
                table: "ShopUnits");

            migrationBuilder.DropForeignKey(
                name: "FK_ShopUnits_PaletteColours_CabinetColourId",
                table: "ShopUnits");

            migrationBuilder.DropForeignKey(
                name: "FK_ShopUnits_PaletteColours_GlassColourId",
                table: "ShopUnits");

            migrationBuilder.DropForeignKey(
                name: "FK_ShopUnits_PaletteColours_PillarColourId",
                table: "ShopUnits");

            migrationBuilder.DropForeignKey(
                name: "FK_ShopUnits_PaletteColours_ShelfColourId",
                table: "ShopUnits");

            migrationBuilder.DropForeignKey(
                name: "FK_ShopWalls_PaletteColours_ColourId",
                table: "ShopWalls");

            migrationBuilder.DropIndex(
                name: "IX_ShopWalls_ColourId",
                table: "ShopWalls");

            migrationBuilder.DropIndex(
                name: "IX_ShopUnits_BackdropId",
                table: "ShopUnits");

            migrationBuilder.DropIndex(
                name: "IX_ShopUnits_BoardColourId",
                table: "ShopUnits");

            migrationBuilder.DropIndex(
                name: "IX_ShopUnits_CabinetColourId",
                table: "ShopUnits");

            migrationBuilder.DropIndex(
                name: "IX_ShopUnits_GlassColourId",
                table: "ShopUnits");

            migrationBuilder.DropIndex(
                name: "IX_ShopUnits_PillarColourId",
                table: "ShopUnits");

            migrationBuilder.DropIndex(
                name: "IX_ShopUnits_ShelfColourId",
                table: "ShopUnits");

            migrationBuilder.DropIndex(
                name: "IX_ShopDesigns_CeilingColourId",
                table: "ShopDesigns");

            migrationBuilder.DropIndex(
                name: "IX_ShopDesigns_FloorColourId",
                table: "ShopDesigns");

            migrationBuilder.DropIndex(
                name: "IX_ShopDesigns_ThemeId",
                table: "ShopDesigns");

            migrationBuilder.DropIndex(
                name: "IX_ShopDesigns_WallColourId",
                table: "ShopDesigns");

            migrationBuilder.DropColumn(
                name: "Glass",
                table: "UnitTypes");

            migrationBuilder.DropColumn(
                name: "ColourId",
                table: "ShopWalls");

            migrationBuilder.DropColumn(
                name: "BackdropId",
                table: "ShopUnits");

            migrationBuilder.DropColumn(
                name: "BoardColourId",
                table: "ShopUnits");

            migrationBuilder.DropColumn(
                name: "CabinetColourId",
                table: "ShopUnits");

            migrationBuilder.DropColumn(
                name: "GlassColourId",
                table: "ShopUnits");

            migrationBuilder.DropColumn(
                name: "PillarColourId",
                table: "ShopUnits");

            migrationBuilder.DropColumn(
                name: "ShelfColourId",
                table: "ShopUnits");

            migrationBuilder.DropColumn(
                name: "CeilingColourId",
                table: "ShopDesigns");

            migrationBuilder.DropColumn(
                name: "FloorColourId",
                table: "ShopDesigns");

            migrationBuilder.DropColumn(
                name: "ThemeId",
                table: "ShopDesigns");

            migrationBuilder.DropColumn(
                name: "WallColourId",
                table: "ShopDesigns");

            migrationBuilder.DropColumn(
                name: "WallThicknessMm",
                table: "ShopDesigns");
        }
    }
}
