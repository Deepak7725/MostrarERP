using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mostrar.Migrations.PostgreSql.Migrations
{
    /// <inheritdoc />
    public partial class UnitDeckStyle : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "DeckRiseMm",
                table: "UnitTypes",
                type: "integer",
                nullable: false,
                defaultValue: 60);

            migrationBuilder.AddColumn<int>(
                name: "DeckSteps",
                table: "UnitTypes",
                type: "integer",
                nullable: false,
                defaultValue: 3);

            migrationBuilder.AddColumn<int>(
                name: "DeckStyle",
                table: "UnitTypes",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "DeckRiseMm",
                table: "ShopUnits",
                type: "integer",
                nullable: false,
                defaultValue: 60);

            migrationBuilder.AddColumn<int>(
                name: "DeckSteps",
                table: "ShopUnits",
                type: "integer",
                nullable: false,
                defaultValue: 3);

            migrationBuilder.AddColumn<int>(
                name: "DeckStyle",
                table: "ShopUnits",
                type: "integer",
                nullable: false,
                defaultValue: 0);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "DeckRiseMm",
                table: "UnitTypes");

            migrationBuilder.DropColumn(
                name: "DeckSteps",
                table: "UnitTypes");

            migrationBuilder.DropColumn(
                name: "DeckStyle",
                table: "UnitTypes");

            migrationBuilder.DropColumn(
                name: "DeckRiseMm",
                table: "ShopUnits");

            migrationBuilder.DropColumn(
                name: "DeckSteps",
                table: "ShopUnits");

            migrationBuilder.DropColumn(
                name: "DeckStyle",
                table: "ShopUnits");
        }
    }
}
