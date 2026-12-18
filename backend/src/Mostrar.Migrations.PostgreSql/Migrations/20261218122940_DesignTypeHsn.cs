using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mostrar.Migrations.PostgreSql.Migrations
{
    /// <inheritdoc />
    public partial class DesignTypeHsn : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<long>(
                name: "HsnCodeId",
                table: "TrayTypes",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "HsnCodeId",
                table: "BaseTypes",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "HsnCodeId",
                table: "Backdrops",
                type: "bigint",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_TrayTypes_HsnCodeId",
                table: "TrayTypes",
                column: "HsnCodeId");

            migrationBuilder.CreateIndex(
                name: "IX_BaseTypes_HsnCodeId",
                table: "BaseTypes",
                column: "HsnCodeId");

            migrationBuilder.CreateIndex(
                name: "IX_Backdrops_HsnCodeId",
                table: "Backdrops",
                column: "HsnCodeId");

            migrationBuilder.AddForeignKey(
                name: "FK_Backdrops_HsnCodes_HsnCodeId",
                table: "Backdrops",
                column: "HsnCodeId",
                principalTable: "HsnCodes",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_BaseTypes_HsnCodes_HsnCodeId",
                table: "BaseTypes",
                column: "HsnCodeId",
                principalTable: "HsnCodes",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_TrayTypes_HsnCodes_HsnCodeId",
                table: "TrayTypes",
                column: "HsnCodeId",
                principalTable: "HsnCodes",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Backdrops_HsnCodes_HsnCodeId",
                table: "Backdrops");

            migrationBuilder.DropForeignKey(
                name: "FK_BaseTypes_HsnCodes_HsnCodeId",
                table: "BaseTypes");

            migrationBuilder.DropForeignKey(
                name: "FK_TrayTypes_HsnCodes_HsnCodeId",
                table: "TrayTypes");

            migrationBuilder.DropIndex(
                name: "IX_TrayTypes_HsnCodeId",
                table: "TrayTypes");

            migrationBuilder.DropIndex(
                name: "IX_BaseTypes_HsnCodeId",
                table: "BaseTypes");

            migrationBuilder.DropIndex(
                name: "IX_Backdrops_HsnCodeId",
                table: "Backdrops");

            migrationBuilder.DropColumn(
                name: "HsnCodeId",
                table: "TrayTypes");

            migrationBuilder.DropColumn(
                name: "HsnCodeId",
                table: "BaseTypes");

            migrationBuilder.DropColumn(
                name: "HsnCodeId",
                table: "Backdrops");
        }
    }
}
