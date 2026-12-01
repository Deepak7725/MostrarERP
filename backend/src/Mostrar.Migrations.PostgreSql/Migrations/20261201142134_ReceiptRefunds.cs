using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mostrar.Migrations.PostgreSql.Migrations
{
    /// <inheritdoc />
    public partial class ReceiptRefunds : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<long>(
                name: "RefundModeId",
                table: "Receipts",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "RefundReference",
                table: "Receipts",
                type: "character varying(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.AddColumn<DateOnly>(
                name: "RefundedOn",
                table: "Receipts",
                type: "date",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Receipts_RefundModeId",
                table: "Receipts",
                column: "RefundModeId");

            migrationBuilder.AddForeignKey(
                name: "FK_Receipts_MasterItems_RefundModeId",
                table: "Receipts",
                column: "RefundModeId",
                principalTable: "MasterItems",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Receipts_MasterItems_RefundModeId",
                table: "Receipts");

            migrationBuilder.DropIndex(
                name: "IX_Receipts_RefundModeId",
                table: "Receipts");

            migrationBuilder.DropColumn(
                name: "RefundModeId",
                table: "Receipts");

            migrationBuilder.DropColumn(
                name: "RefundReference",
                table: "Receipts");

            migrationBuilder.DropColumn(
                name: "RefundedOn",
                table: "Receipts");
        }
    }
}
