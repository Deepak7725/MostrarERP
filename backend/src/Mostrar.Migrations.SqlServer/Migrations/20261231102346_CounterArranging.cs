using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mostrar.Migrations.SqlServer.Migrations
{
    /// <inheritdoc />
    public partial class CounterArranging : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "NicheMerges",
                table: "ShopUnits",
                type: "nvarchar(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Positions",
                table: "ShopTrays",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "FromFrontMm",
                table: "ShopBases",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "RaiseMm",
                table: "ShopBases",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "TurnDegrees",
                table: "ShopBases",
                type: "int",
                nullable: false,
                defaultValue: 0);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "NicheMerges",
                table: "ShopUnits");

            migrationBuilder.DropColumn(
                name: "Positions",
                table: "ShopTrays");

            migrationBuilder.DropColumn(
                name: "FromFrontMm",
                table: "ShopBases");

            migrationBuilder.DropColumn(
                name: "RaiseMm",
                table: "ShopBases");

            migrationBuilder.DropColumn(
                name: "TurnDegrees",
                table: "ShopBases");
        }
    }
}
