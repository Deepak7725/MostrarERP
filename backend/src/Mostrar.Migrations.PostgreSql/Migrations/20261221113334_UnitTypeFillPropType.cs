using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mostrar.Migrations.PostgreSql.Migrations
{
    /// <inheritdoc />
    public partial class UnitTypeFillPropType : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<long>(
                name: "FillPropTypeId",
                table: "UnitTypes",
                type: "bigint",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_UnitTypes_FillPropTypeId",
                table: "UnitTypes",
                column: "FillPropTypeId");

            migrationBuilder.AddForeignKey(
                name: "FK_UnitTypes_MasterItems_FillPropTypeId",
                table: "UnitTypes",
                column: "FillPropTypeId",
                principalTable: "MasterItems",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_UnitTypes_MasterItems_FillPropTypeId",
                table: "UnitTypes");

            migrationBuilder.DropIndex(
                name: "IX_UnitTypes_FillPropTypeId",
                table: "UnitTypes");

            migrationBuilder.DropColumn(
                name: "FillPropTypeId",
                table: "UnitTypes");
        }
    }
}
