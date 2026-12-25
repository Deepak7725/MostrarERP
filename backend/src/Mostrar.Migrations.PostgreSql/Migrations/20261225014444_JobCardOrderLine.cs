using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mostrar.Migrations.PostgreSql.Migrations
{
    /// <inheritdoc />
    public partial class JobCardOrderLine : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<long>(
                name: "SalesOrderLineId",
                table: "JobCardComponents",
                type: "bigint",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_JobCardComponents_SalesOrderLineId",
                table: "JobCardComponents",
                column: "SalesOrderLineId");

            migrationBuilder.AddForeignKey(
                name: "FK_JobCardComponents_SalesOrderLines_SalesOrderLineId",
                table: "JobCardComponents",
                column: "SalesOrderLineId",
                principalTable: "SalesOrderLines",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_JobCardComponents_SalesOrderLines_SalesOrderLineId",
                table: "JobCardComponents");

            migrationBuilder.DropIndex(
                name: "IX_JobCardComponents_SalesOrderLineId",
                table: "JobCardComponents");

            migrationBuilder.DropColumn(
                name: "SalesOrderLineId",
                table: "JobCardComponents");
        }
    }
}
