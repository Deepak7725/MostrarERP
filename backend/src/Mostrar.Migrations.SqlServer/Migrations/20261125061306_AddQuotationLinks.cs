using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mostrar.Migrations.SqlServer.Migrations
{
    /// <inheritdoc />
    public partial class AddQuotationLinks : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ShareToken",
                table: "Quotations",
                type: "nvarchar(43)",
                maxLength: 43,
                nullable: false,
                defaultValue: "");

            // Quotations made before task 1.9 get a random link key of their own before the unique index is added.
            migrationBuilder.Sql(@"UPDATE [Quotations] SET [ShareToken] = LEFT(REPLACE(CONVERT(varchar(36), NEWID()), '-', '') + REPLACE(CONVERT(varchar(36), NEWID()), '-', ''), 43);");

            migrationBuilder.CreateIndex(
                name: "IX_Quotations_ShareToken",
                table: "Quotations",
                column: "ShareToken",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Quotations_ShareToken",
                table: "Quotations");

            migrationBuilder.DropColumn(
                name: "ShareToken",
                table: "Quotations");
        }
    }
}
