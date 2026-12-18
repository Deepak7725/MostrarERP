using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mostrar.Migrations.PostgreSql.Migrations
{
    /// <inheritdoc />
    public partial class PlanPicture : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<decimal>(
                name: "PlanPictureAngle",
                table: "ShopDesigns",
                type: "numeric(9,4)",
                precision: 9,
                scale: 4,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<string>(
                name: "PlanPictureKey",
                table: "ShopDesigns",
                type: "character varying(260)",
                maxLength: 260,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "PlanPictureMmPerPx",
                table: "ShopDesigns",
                type: "numeric(12,6)",
                precision: 12,
                scale: 6,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<bool>(
                name: "PlanPictureShown",
                table: "ShopDesigns",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<string>(
                name: "PlanPictureType",
                table: "ShopDesigns",
                type: "character varying(30)",
                maxLength: 30,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "PlanPictureXMm",
                table: "ShopDesigns",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "PlanPictureYMm",
                table: "ShopDesigns",
                type: "integer",
                nullable: false,
                defaultValue: 0);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "PlanPictureAngle",
                table: "ShopDesigns");

            migrationBuilder.DropColumn(
                name: "PlanPictureKey",
                table: "ShopDesigns");

            migrationBuilder.DropColumn(
                name: "PlanPictureMmPerPx",
                table: "ShopDesigns");

            migrationBuilder.DropColumn(
                name: "PlanPictureShown",
                table: "ShopDesigns");

            migrationBuilder.DropColumn(
                name: "PlanPictureType",
                table: "ShopDesigns");

            migrationBuilder.DropColumn(
                name: "PlanPictureXMm",
                table: "ShopDesigns");

            migrationBuilder.DropColumn(
                name: "PlanPictureYMm",
                table: "ShopDesigns");
        }
    }
}
