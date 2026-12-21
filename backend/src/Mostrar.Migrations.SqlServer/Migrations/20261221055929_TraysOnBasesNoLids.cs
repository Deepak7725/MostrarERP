using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mostrar.Migrations.SqlServer.Migrations
{
    /// <inheritdoc />
    public partial class TraysOnBasesNoLids : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "HasLid",
                table: "TrayTypes");

            migrationBuilder.DropColumn(
                name: "HasLid",
                table: "ShopTrays");

            migrationBuilder.AddColumn<int>(
                name: "OnBase",
                table: "ShopTrays",
                type: "int",
                nullable: false,
                defaultValue: 0);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "OnBase",
                table: "ShopTrays");

            migrationBuilder.AddColumn<bool>(
                name: "HasLid",
                table: "TrayTypes",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<bool>(
                name: "HasLid",
                table: "ShopTrays",
                type: "bit",
                nullable: false,
                defaultValue: false);
        }
    }
}
