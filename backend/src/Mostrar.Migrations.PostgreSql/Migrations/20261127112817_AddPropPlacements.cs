using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Mostrar.Migrations.PostgreSql.Migrations
{
    /// <inheritdoc />
    public partial class AddPropPlacements : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "ShopPlacements",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    ShopUnitId = table.Column<long>(type: "bigint", nullable: false),
                    PropId = table.Column<long>(type: "bigint", nullable: false),
                    SortOrder = table.Column<int>(type: "integer", nullable: false),
                    Shelf = table.Column<int>(type: "integer", nullable: false),
                    Board = table.Column<int>(type: "integer", nullable: false),
                    Quantity = table.Column<int>(type: "integer", nullable: false),
                    Positions = table.Column<string>(type: "text", nullable: true),
                    BodyColourId = table.Column<long>(type: "bigint", nullable: true),
                    MetalColourId = table.Column<long>(type: "bigint", nullable: true),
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
                    table.PrimaryKey("PK_ShopPlacements", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ShopPlacements_Companies_CompanyId",
                        column: x => x.CompanyId,
                        principalTable: "Companies",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ShopPlacements_DesignProps_PropId",
                        column: x => x.PropId,
                        principalTable: "DesignProps",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ShopPlacements_PaletteColours_BodyColourId",
                        column: x => x.BodyColourId,
                        principalTable: "PaletteColours",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ShopPlacements_PaletteColours_MetalColourId",
                        column: x => x.MetalColourId,
                        principalTable: "PaletteColours",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ShopPlacements_ShopUnits_ShopUnitId",
                        column: x => x.ShopUnitId,
                        principalTable: "ShopUnits",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ShopPlacements_BodyColourId",
                table: "ShopPlacements",
                column: "BodyColourId");

            migrationBuilder.CreateIndex(
                name: "IX_ShopPlacements_CompanyId",
                table: "ShopPlacements",
                column: "CompanyId");

            migrationBuilder.CreateIndex(
                name: "IX_ShopPlacements_MetalColourId",
                table: "ShopPlacements",
                column: "MetalColourId");

            migrationBuilder.CreateIndex(
                name: "IX_ShopPlacements_PropId",
                table: "ShopPlacements",
                column: "PropId");

            migrationBuilder.CreateIndex(
                name: "IX_ShopPlacements_ShopUnitId",
                table: "ShopPlacements",
                column: "ShopUnitId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ShopPlacements");
        }
    }
}
