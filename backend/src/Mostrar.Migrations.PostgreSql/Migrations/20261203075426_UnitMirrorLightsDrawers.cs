using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mostrar.Migrations.PostgreSql.Migrations
{
    /// <inheritdoc />
    public partial class UnitMirrorLightsDrawers : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "DrawerCount",
                table: "UnitTypes",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<bool>(
                name: "LitShelves",
                table: "UnitTypes",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<bool>(
                name: "MirrorBack",
                table: "UnitTypes",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<int>(
                name: "DrawerCount",
                table: "ShopUnits",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<bool>(
                name: "LitShelves",
                table: "ShopUnits",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<bool>(
                name: "MirrorBack",
                table: "ShopUnits",
                type: "boolean",
                nullable: false,
                defaultValue: false);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "DrawerCount",
                table: "UnitTypes");

            migrationBuilder.DropColumn(
                name: "LitShelves",
                table: "UnitTypes");

            migrationBuilder.DropColumn(
                name: "MirrorBack",
                table: "UnitTypes");

            migrationBuilder.DropColumn(
                name: "DrawerCount",
                table: "ShopUnits");

            migrationBuilder.DropColumn(
                name: "LitShelves",
                table: "ShopUnits");

            migrationBuilder.DropColumn(
                name: "MirrorBack",
                table: "ShopUnits");
        }
    }
}
