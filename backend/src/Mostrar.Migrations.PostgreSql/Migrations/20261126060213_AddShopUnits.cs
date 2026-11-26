using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Mostrar.Migrations.PostgreSql.Migrations
{
    /// <inheritdoc />
    public partial class AddShopUnits : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "ShopUnits",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    ShopDesignId = table.Column<long>(type: "bigint", nullable: false),
                    ShopWallId = table.Column<long>(type: "bigint", nullable: true),
                    UnitTypeId = table.Column<long>(type: "bigint", nullable: false),
                    SortOrder = table.Column<int>(type: "integer", nullable: false),
                    Name = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: false),
                    Code = table.Column<string>(type: "character varying(10)", maxLength: 10, nullable: true),
                    WidthMm = table.Column<int>(type: "integer", nullable: false),
                    HeightMm = table.Column<int>(type: "integer", nullable: false),
                    DepthMm = table.Column<int>(type: "integer", nullable: false),
                    BaseHeightMm = table.Column<int>(type: "integer", nullable: false),
                    GlassHeightMm = table.Column<int>(type: "integer", nullable: false),
                    ShelfHeights = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    PillarAfterMm = table.Column<int>(type: "integer", nullable: false),
                    FromLeftMm = table.Column<int>(type: "integer", nullable: false),
                    XMm = table.Column<int>(type: "integer", nullable: false),
                    YMm = table.Column<int>(type: "integer", nullable: false),
                    RotationDegrees = table.Column<int>(type: "integer", nullable: false),
                    BoardCount = table.Column<int>(type: "integer", nullable: false),
                    BoardLengthMm = table.Column<int>(type: "integer", nullable: true),
                    BoardWidthMm = table.Column<int>(type: "integer", nullable: true),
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
                    table.PrimaryKey("PK_ShopUnits", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ShopUnits_Companies_CompanyId",
                        column: x => x.CompanyId,
                        principalTable: "Companies",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ShopUnits_ShopDesigns_ShopDesignId",
                        column: x => x.ShopDesignId,
                        principalTable: "ShopDesigns",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ShopUnits_ShopWalls_ShopWallId",
                        column: x => x.ShopWallId,
                        principalTable: "ShopWalls",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ShopUnits_UnitTypes_UnitTypeId",
                        column: x => x.UnitTypeId,
                        principalTable: "UnitTypes",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ShopUnits_CompanyId",
                table: "ShopUnits",
                column: "CompanyId");

            migrationBuilder.CreateIndex(
                name: "IX_ShopUnits_ShopDesignId",
                table: "ShopUnits",
                column: "ShopDesignId");

            migrationBuilder.CreateIndex(
                name: "IX_ShopUnits_ShopWallId",
                table: "ShopUnits",
                column: "ShopWallId");

            migrationBuilder.CreateIndex(
                name: "IX_ShopUnits_UnitTypeId",
                table: "ShopUnits",
                column: "UnitTypeId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ShopUnits");
        }
    }
}
