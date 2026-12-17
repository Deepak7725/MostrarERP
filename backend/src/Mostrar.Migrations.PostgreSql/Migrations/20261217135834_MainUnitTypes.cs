using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mostrar.Migrations.PostgreSql.Migrations
{
    /// <inheritdoc />
    public partial class MainUnitTypes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "NichesAcross",
                table: "UnitTypes",
                type: "integer",
                nullable: false,
                defaultValue: 1);

            migrationBuilder.AddColumn<int>(
                name: "NichesDown",
                table: "UnitTypes",
                type: "integer",
                nullable: false,
                defaultValue: 1);

            migrationBuilder.AddColumn<int>(
                name: "RailGapMm",
                table: "UnitTypes",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "NichesAcross",
                table: "ShopUnits",
                type: "integer",
                nullable: false,
                defaultValue: 1);

            migrationBuilder.AddColumn<int>(
                name: "NichesDown",
                table: "ShopUnits",
                type: "integer",
                nullable: false,
                defaultValue: 1);

            migrationBuilder.AddColumn<int>(
                name: "RailGapMm",
                table: "ShopUnits",
                type: "integer",
                nullable: false,
                defaultValue: 0);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "NichesAcross",
                table: "UnitTypes");

            migrationBuilder.DropColumn(
                name: "NichesDown",
                table: "UnitTypes");

            migrationBuilder.DropColumn(
                name: "RailGapMm",
                table: "UnitTypes");

            migrationBuilder.DropColumn(
                name: "NichesAcross",
                table: "ShopUnits");

            migrationBuilder.DropColumn(
                name: "NichesDown",
                table: "ShopUnits");

            migrationBuilder.DropColumn(
                name: "RailGapMm",
                table: "ShopUnits");
        }
    }
}
