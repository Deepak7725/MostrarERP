using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mostrar.Migrations.PostgreSql.Migrations
{
    /// <inheritdoc />
    public partial class AddStockIssues : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<long>(
                name: "JobCardId",
                table: "StockMovements",
                type: "bigint",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_StockMovements_JobCardId",
                table: "StockMovements",
                column: "JobCardId");

            migrationBuilder.AddForeignKey(
                name: "FK_StockMovements_JobCards_JobCardId",
                table: "StockMovements",
                column: "JobCardId",
                principalTable: "JobCards",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_StockMovements_JobCards_JobCardId",
                table: "StockMovements");

            migrationBuilder.DropIndex(
                name: "IX_StockMovements_JobCardId",
                table: "StockMovements");

            migrationBuilder.DropColumn(
                name: "JobCardId",
                table: "StockMovements");
        }
    }
}
