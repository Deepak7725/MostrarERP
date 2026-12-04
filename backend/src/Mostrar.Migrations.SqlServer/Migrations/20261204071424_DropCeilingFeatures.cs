using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mostrar.Migrations.SqlServer.Migrations
{
    /// <inheritdoc />
    public partial class DropCeilingFeatures : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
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

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "CeilingBandMm",
                table: "ShopDesigns",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "CeilingDropMm",
                table: "ShopDesigns",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<bool>(
                name: "CoveLight",
                table: "ShopDesigns",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<int>(
                name: "PendantDropMm",
                table: "ShopDesigns",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<string>(
                name: "Pendants",
                table: "ShopDesigns",
                type: "nvarchar(700)",
                maxLength: 700,
                nullable: false,
                defaultValue: "");
        }
    }
}
