using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mostrar.Migrations.SqlServer.Migrations
{
    /// <inheritdoc />
    public partial class CompanyUserLimit : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Two steps, so companies already there get 5 (task K.7) and the column can still be empty = no limit, without raw SQL.
            migrationBuilder.AddColumn<int>(
                name: "MaxActiveUsers",
                table: "Companies",
                type: "int",
                nullable: false,
                defaultValue: 5);

            migrationBuilder.AlterColumn<int>(
                name: "MaxActiveUsers",
                table: "Companies",
                type: "int",
                nullable: true,
                oldClrType: typeof(int),
                oldType: "int",
                oldDefaultValue: 5);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "MaxActiveUsers",
                table: "Companies");
        }
    }
}
