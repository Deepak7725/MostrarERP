using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mostrar.Migrations.PostgreSql.Migrations
{
    /// <inheritdoc />
    public partial class TraysStandAndMix : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "FromLeftMm",
                table: "ShopTrays",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "Standing",
                table: "ShopTrays",
                type: "boolean",
                nullable: false,
                defaultValue: false);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "FromLeftMm",
                table: "ShopTrays");

            migrationBuilder.DropColumn(
                name: "Standing",
                table: "ShopTrays");
        }
    }
}
