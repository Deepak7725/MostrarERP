using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mostrar.Migrations.SqlServer.Migrations
{
    /// <inheritdoc />
    public partial class AddTypedLineSize : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "HeightMm",
                table: "SalesOrderLines",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "LengthMm",
                table: "SalesOrderLines",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "WidthMm",
                table: "SalesOrderLines",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "HeightMm",
                table: "QuotationLines",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "LengthMm",
                table: "QuotationLines",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "WidthMm",
                table: "QuotationLines",
                type: "int",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "HeightMm",
                table: "SalesOrderLines");

            migrationBuilder.DropColumn(
                name: "LengthMm",
                table: "SalesOrderLines");

            migrationBuilder.DropColumn(
                name: "WidthMm",
                table: "SalesOrderLines");

            migrationBuilder.DropColumn(
                name: "HeightMm",
                table: "QuotationLines");

            migrationBuilder.DropColumn(
                name: "LengthMm",
                table: "QuotationLines");

            migrationBuilder.DropColumn(
                name: "WidthMm",
                table: "QuotationLines");
        }
    }
}
