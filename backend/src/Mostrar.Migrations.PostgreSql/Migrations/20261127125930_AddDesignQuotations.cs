using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mostrar.Migrations.PostgreSql.Migrations
{
    /// <inheritdoc />
    public partial class AddDesignQuotations : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "DesignFingerprint",
                table: "Quotations",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "ShopDesignId",
                table: "Quotations",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "FromDesign",
                table: "QuotationLines",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.CreateIndex(
                name: "IX_Quotations_ShopDesignId",
                table: "Quotations",
                column: "ShopDesignId");

            migrationBuilder.AddForeignKey(
                name: "FK_Quotations_ShopDesigns_ShopDesignId",
                table: "Quotations",
                column: "ShopDesignId",
                principalTable: "ShopDesigns",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Quotations_ShopDesigns_ShopDesignId",
                table: "Quotations");

            migrationBuilder.DropIndex(
                name: "IX_Quotations_ShopDesignId",
                table: "Quotations");

            migrationBuilder.DropColumn(
                name: "DesignFingerprint",
                table: "Quotations");

            migrationBuilder.DropColumn(
                name: "ShopDesignId",
                table: "Quotations");

            migrationBuilder.DropColumn(
                name: "FromDesign",
                table: "QuotationLines");
        }
    }
}
