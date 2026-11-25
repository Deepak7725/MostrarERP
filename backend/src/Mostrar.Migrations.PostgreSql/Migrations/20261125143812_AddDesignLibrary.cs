using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Mostrar.Migrations.PostgreSql.Migrations
{
    /// <inheritdoc />
    public partial class AddDesignLibrary : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "Backdrops",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    Name = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    Tags = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: true),
                    ImageKey = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    ImageType = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    RepeatWidthMm = table.Column<int>(type: "integer", nullable: true),
                    RepeatHeightMm = table.Column<int>(type: "integer", nullable: true),
                    Source = table.Column<int>(type: "integer", nullable: false),
                    SourceLink = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    Pricing = table.Column<int>(type: "integer", nullable: false),
                    Rate = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    IsActive = table.Column<bool>(type: "boolean", nullable: false),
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
                    table.PrimaryKey("PK_Backdrops", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Backdrops_Companies_CompanyId",
                        column: x => x.CompanyId,
                        principalTable: "Companies",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "DesignProps",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    VariantId = table.Column<long>(type: "bigint", nullable: false),
                    PropTypeId = table.Column<long>(type: "bigint", nullable: false),
                    DefaultPerUnit = table.Column<int>(type: "integer", nullable: true),
                    Source = table.Column<int>(type: "integer", nullable: false),
                    ModelKey = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: true),
                    ModelBytes = table.Column<long>(type: "bigint", nullable: true),
                    Triangles = table.Column<int>(type: "integer", nullable: true),
                    IsActive = table.Column<bool>(type: "boolean", nullable: false),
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
                    table.PrimaryKey("PK_DesignProps", x => x.Id);
                    table.ForeignKey(
                        name: "FK_DesignProps_Companies_CompanyId",
                        column: x => x.CompanyId,
                        principalTable: "Companies",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_DesignProps_MasterItems_PropTypeId",
                        column: x => x.PropTypeId,
                        principalTable: "MasterItems",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_DesignProps_ProductVariants_VariantId",
                        column: x => x.VariantId,
                        principalTable: "ProductVariants",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "ExtraCharges",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    Name = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: false),
                    DefaultAmount = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: true),
                    DefaultPercent = table.Column<decimal>(type: "numeric(9,4)", precision: 9, scale: 4, nullable: true),
                    TaxRateId = table.Column<long>(type: "bigint", nullable: false),
                    HsnCodeId = table.Column<long>(type: "bigint", nullable: true),
                    IsActive = table.Column<bool>(type: "boolean", nullable: false),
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
                    table.PrimaryKey("PK_ExtraCharges", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ExtraCharges_Companies_CompanyId",
                        column: x => x.CompanyId,
                        principalTable: "Companies",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ExtraCharges_HsnCodes_HsnCodeId",
                        column: x => x.HsnCodeId,
                        principalTable: "HsnCodes",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ExtraCharges_TaxRates_TaxRateId",
                        column: x => x.TaxRateId,
                        principalTable: "TaxRates",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "PaletteColours",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    Name = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: false),
                    Code = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: true),
                    Material = table.Column<int>(type: "integer", nullable: false),
                    Hex = table.Column<string>(type: "character varying(7)", maxLength: 7, nullable: false),
                    UsedFor = table.Column<int>(type: "integer", nullable: false),
                    CatalogueOptionId = table.Column<long>(type: "bigint", nullable: true),
                    IsActive = table.Column<bool>(type: "boolean", nullable: false),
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
                    table.PrimaryKey("PK_PaletteColours", x => x.Id);
                    table.ForeignKey(
                        name: "FK_PaletteColours_Companies_CompanyId",
                        column: x => x.CompanyId,
                        principalTable: "Companies",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_PaletteColours_MasterItems_CatalogueOptionId",
                        column: x => x.CatalogueOptionId,
                        principalTable: "MasterItems",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "UnitTypes",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    Name = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: false),
                    WidthMm = table.Column<int>(type: "integer", nullable: false),
                    HeightMm = table.Column<int>(type: "integer", nullable: false),
                    DepthMm = table.Column<int>(type: "integer", nullable: false),
                    BaseHeightMm = table.Column<int>(type: "integer", nullable: false),
                    GlassHeightMm = table.Column<int>(type: "integer", nullable: false),
                    ShelfHeights = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    PlanColour = table.Column<string>(type: "character varying(7)", maxLength: 7, nullable: false),
                    IsActive = table.Column<bool>(type: "boolean", nullable: false),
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
                    table.PrimaryKey("PK_UnitTypes", x => x.Id);
                    table.ForeignKey(
                        name: "FK_UnitTypes_Companies_CompanyId",
                        column: x => x.CompanyId,
                        principalTable: "Companies",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "DesignThemes",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    Name = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: false),
                    PropBodyId = table.Column<long>(type: "bigint", nullable: true),
                    PropMetalId = table.Column<long>(type: "bigint", nullable: true),
                    BackPanelId = table.Column<long>(type: "bigint", nullable: true),
                    BoardId = table.Column<long>(type: "bigint", nullable: true),
                    CabinetId = table.Column<long>(type: "bigint", nullable: true),
                    ShelfId = table.Column<long>(type: "bigint", nullable: true),
                    PillarId = table.Column<long>(type: "bigint", nullable: true),
                    GlassTintId = table.Column<long>(type: "bigint", nullable: true),
                    WallId = table.Column<long>(type: "bigint", nullable: true),
                    FloorId = table.Column<long>(type: "bigint", nullable: true),
                    CeilingId = table.Column<long>(type: "bigint", nullable: true),
                    BackdropId = table.Column<long>(type: "bigint", nullable: true),
                    IsActive = table.Column<bool>(type: "boolean", nullable: false),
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
                    table.PrimaryKey("PK_DesignThemes", x => x.Id);
                    table.ForeignKey(
                        name: "FK_DesignThemes_Backdrops_BackdropId",
                        column: x => x.BackdropId,
                        principalTable: "Backdrops",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_DesignThemes_Companies_CompanyId",
                        column: x => x.CompanyId,
                        principalTable: "Companies",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_DesignThemes_PaletteColours_BackPanelId",
                        column: x => x.BackPanelId,
                        principalTable: "PaletteColours",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_DesignThemes_PaletteColours_BoardId",
                        column: x => x.BoardId,
                        principalTable: "PaletteColours",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_DesignThemes_PaletteColours_CabinetId",
                        column: x => x.CabinetId,
                        principalTable: "PaletteColours",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_DesignThemes_PaletteColours_CeilingId",
                        column: x => x.CeilingId,
                        principalTable: "PaletteColours",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_DesignThemes_PaletteColours_FloorId",
                        column: x => x.FloorId,
                        principalTable: "PaletteColours",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_DesignThemes_PaletteColours_GlassTintId",
                        column: x => x.GlassTintId,
                        principalTable: "PaletteColours",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_DesignThemes_PaletteColours_PillarId",
                        column: x => x.PillarId,
                        principalTable: "PaletteColours",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_DesignThemes_PaletteColours_PropBodyId",
                        column: x => x.PropBodyId,
                        principalTable: "PaletteColours",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_DesignThemes_PaletteColours_PropMetalId",
                        column: x => x.PropMetalId,
                        principalTable: "PaletteColours",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_DesignThemes_PaletteColours_ShelfId",
                        column: x => x.ShelfId,
                        principalTable: "PaletteColours",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_DesignThemes_PaletteColours_WallId",
                        column: x => x.WallId,
                        principalTable: "PaletteColours",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Backdrops_CompanyId",
                table: "Backdrops",
                column: "CompanyId");

            migrationBuilder.CreateIndex(
                name: "IX_DesignProps_CompanyId",
                table: "DesignProps",
                column: "CompanyId");

            migrationBuilder.CreateIndex(
                name: "IX_DesignProps_PropTypeId",
                table: "DesignProps",
                column: "PropTypeId");

            migrationBuilder.CreateIndex(
                name: "IX_DesignProps_VariantId",
                table: "DesignProps",
                column: "VariantId");

            migrationBuilder.CreateIndex(
                name: "IX_DesignThemes_BackdropId",
                table: "DesignThemes",
                column: "BackdropId");

            migrationBuilder.CreateIndex(
                name: "IX_DesignThemes_BackPanelId",
                table: "DesignThemes",
                column: "BackPanelId");

            migrationBuilder.CreateIndex(
                name: "IX_DesignThemes_BoardId",
                table: "DesignThemes",
                column: "BoardId");

            migrationBuilder.CreateIndex(
                name: "IX_DesignThemes_CabinetId",
                table: "DesignThemes",
                column: "CabinetId");

            migrationBuilder.CreateIndex(
                name: "IX_DesignThemes_CeilingId",
                table: "DesignThemes",
                column: "CeilingId");

            migrationBuilder.CreateIndex(
                name: "IX_DesignThemes_CompanyId",
                table: "DesignThemes",
                column: "CompanyId");

            migrationBuilder.CreateIndex(
                name: "IX_DesignThemes_FloorId",
                table: "DesignThemes",
                column: "FloorId");

            migrationBuilder.CreateIndex(
                name: "IX_DesignThemes_GlassTintId",
                table: "DesignThemes",
                column: "GlassTintId");

            migrationBuilder.CreateIndex(
                name: "IX_DesignThemes_PillarId",
                table: "DesignThemes",
                column: "PillarId");

            migrationBuilder.CreateIndex(
                name: "IX_DesignThemes_PropBodyId",
                table: "DesignThemes",
                column: "PropBodyId");

            migrationBuilder.CreateIndex(
                name: "IX_DesignThemes_PropMetalId",
                table: "DesignThemes",
                column: "PropMetalId");

            migrationBuilder.CreateIndex(
                name: "IX_DesignThemes_ShelfId",
                table: "DesignThemes",
                column: "ShelfId");

            migrationBuilder.CreateIndex(
                name: "IX_DesignThemes_WallId",
                table: "DesignThemes",
                column: "WallId");

            migrationBuilder.CreateIndex(
                name: "IX_ExtraCharges_CompanyId",
                table: "ExtraCharges",
                column: "CompanyId");

            migrationBuilder.CreateIndex(
                name: "IX_ExtraCharges_HsnCodeId",
                table: "ExtraCharges",
                column: "HsnCodeId");

            migrationBuilder.CreateIndex(
                name: "IX_ExtraCharges_TaxRateId",
                table: "ExtraCharges",
                column: "TaxRateId");

            migrationBuilder.CreateIndex(
                name: "IX_PaletteColours_CatalogueOptionId",
                table: "PaletteColours",
                column: "CatalogueOptionId");

            migrationBuilder.CreateIndex(
                name: "IX_PaletteColours_CompanyId",
                table: "PaletteColours",
                column: "CompanyId");

            migrationBuilder.CreateIndex(
                name: "IX_UnitTypes_CompanyId",
                table: "UnitTypes",
                column: "CompanyId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "DesignProps");

            migrationBuilder.DropTable(
                name: "DesignThemes");

            migrationBuilder.DropTable(
                name: "ExtraCharges");

            migrationBuilder.DropTable(
                name: "UnitTypes");

            migrationBuilder.DropTable(
                name: "Backdrops");

            migrationBuilder.DropTable(
                name: "PaletteColours");
        }
    }
}
