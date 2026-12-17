using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Mostrar.Migrations.PostgreSql.Migrations
{
    /// <inheritdoc />
    public partial class Bases : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "ShopBases",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    ShopUnitId = table.Column<long>(type: "bigint", nullable: false),
                    SortOrder = table.Column<int>(type: "integer", nullable: false),
                    OnBase = table.Column<int>(type: "integer", nullable: false),
                    Shape = table.Column<int>(type: "integer", nullable: false),
                    WidthMm = table.Column<int>(type: "integer", nullable: false),
                    DepthMm = table.Column<int>(type: "integer", nullable: false),
                    HeightMm = table.Column<int>(type: "integer", nullable: false),
                    Tiers = table.Column<int>(type: "integer", nullable: false),
                    StepMm = table.Column<int>(type: "integer", nullable: false),
                    ColourId = table.Column<long>(type: "bigint", nullable: true),
                    PrintBackdropId = table.Column<long>(type: "bigint", nullable: true),
                    PrintOn = table.Column<int>(type: "integer", nullable: false),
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
                    table.PrimaryKey("PK_ShopBases", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ShopBases_Backdrops_PrintBackdropId",
                        column: x => x.PrintBackdropId,
                        principalTable: "Backdrops",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ShopBases_Companies_CompanyId",
                        column: x => x.CompanyId,
                        principalTable: "Companies",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ShopBases_PaletteColours_ColourId",
                        column: x => x.ColourId,
                        principalTable: "PaletteColours",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ShopBases_ShopUnits_ShopUnitId",
                        column: x => x.ShopUnitId,
                        principalTable: "ShopUnits",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ShopBases_ColourId",
                table: "ShopBases",
                column: "ColourId");

            migrationBuilder.CreateIndex(
                name: "IX_ShopBases_CompanyId",
                table: "ShopBases",
                column: "CompanyId");

            migrationBuilder.CreateIndex(
                name: "IX_ShopBases_PrintBackdropId",
                table: "ShopBases",
                column: "PrintBackdropId");

            migrationBuilder.CreateIndex(
                name: "IX_ShopBases_ShopUnitId",
                table: "ShopBases",
                column: "ShopUnitId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ShopBases");
        }
    }
}
