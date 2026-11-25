using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mostrar.Migrations.PostgreSql.Migrations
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
                type: "character varying(43)",
                maxLength: 43,
                nullable: false,
                defaultValue: "");

            // Quotations made before task 1.9 get a random link key of their own before the unique index is added.
            migrationBuilder.Sql(@"UPDATE ""Quotations"" SET ""ShareToken"" = left(replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''), 43);");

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
