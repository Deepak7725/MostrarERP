using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Mostrar.Migrations.PostgreSql.Migrations
{
    /// <inheritdoc />
    public partial class CounterDesigns : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "IsCounter",
                table: "ShopDesigns",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.CreateTable(
                name: "ShopShelfLooks",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    ShopUnitId = table.Column<long>(type: "bigint", nullable: false),
                    Shelf = table.Column<int>(type: "integer", nullable: false),
                    BackPanel = table.Column<int>(type: "integer", nullable: false),
                    BackColourId = table.Column<long>(type: "bigint", nullable: true),
                    BackdropId = table.Column<long>(type: "bigint", nullable: true),
                    Lit = table.Column<bool>(type: "boolean", nullable: true),
                    DepthMm = table.Column<int>(type: "integer", nullable: true),
                    CreatedAtUtc = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    CreatedById = table.Column<long>(type: "bigint", nullable: true),
                    UpdatedAtUtc = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    UpdatedById = table.Column<long>(type: "bigint", nullable: true),
                    IsDeleted = table.Column<bool>(type: "boolean", nullable: false),
                    DeletedAtUtc = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    DeletedById = table.Column<long>(type: "bigint", nullable: true),
                    Version = table.Column<int>(type: "integer", nullable: false),
                    CompanyId = table.Column<long>(type: "bigint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ShopShelfLooks", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ShopShelfLooks_Backdrops_BackdropId",
                        column: x => x.BackdropId,
                        principalTable: "Backdrops",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ShopShelfLooks_Companies_CompanyId",
                        column: x => x.CompanyId,
                        principalTable: "Companies",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ShopShelfLooks_PaletteColours_BackColourId",
                        column: x => x.BackColourId,
                        principalTable: "PaletteColours",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ShopShelfLooks_ShopUnits_ShopUnitId",
                        column: x => x.ShopUnitId,
                        principalTable: "ShopUnits",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ShopShelfLooks_BackColourId",
                table: "ShopShelfLooks",
                column: "BackColourId");

            migrationBuilder.CreateIndex(
                name: "IX_ShopShelfLooks_BackdropId",
                table: "ShopShelfLooks",
                column: "BackdropId");

            migrationBuilder.CreateIndex(
                name: "IX_ShopShelfLooks_CompanyId",
                table: "ShopShelfLooks",
                column: "CompanyId");

            migrationBuilder.CreateIndex(
                name: "IX_ShopShelfLooks_ShopUnitId_Shelf",
                table: "ShopShelfLooks",
                columns: new[] { "ShopUnitId", "Shelf" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ShopShelfLooks");

            migrationBuilder.DropColumn(
                name: "IsCounter",
                table: "ShopDesigns");
        }
    }
}
