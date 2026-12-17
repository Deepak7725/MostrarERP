using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mostrar.Migrations.SqlServer.Migrations
{
    /// <inheritdoc />
    public partial class PropSpacing : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "GapMm",
                table: "ShopPlacements",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "MarginLeftMm",
                table: "ShopPlacements",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "MarginRightMm",
                table: "ShopPlacements",
                type: "int",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "GapMm",
                table: "ShopPlacements");

            migrationBuilder.DropColumn(
                name: "MarginLeftMm",
                table: "ShopPlacements");

            migrationBuilder.DropColumn(
                name: "MarginRightMm",
                table: "ShopPlacements");
        }
    }
}
