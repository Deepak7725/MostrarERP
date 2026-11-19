using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Mostrar.Migrations.PostgreSql.Migrations
{
    /// <inheritdoc />
    public partial class AddTaxAndLists : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_TaxRates_CompanyId_RatePercent",
                table: "TaxRates");

            migrationBuilder.DropIndex(
                name: "IX_MasterItems_CompanyId_List_Name",
                table: "MasterItems");

            migrationBuilder.AddColumn<int>(
                name: "RoundOff",
                table: "Companies",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.CreateTable(
                name: "HsnCodes",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    Code = table.Column<string>(type: "character varying(8)", maxLength: 8, nullable: false),
                    Description = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    DefaultTaxRateId = table.Column<long>(type: "bigint", nullable: true),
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
                    table.PrimaryKey("PK_HsnCodes", x => x.Id);
                    table.ForeignKey(
                        name: "FK_HsnCodes_Companies_CompanyId",
                        column: x => x.CompanyId,
                        principalTable: "Companies",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_HsnCodes_TaxRates_DefaultTaxRateId",
                        column: x => x.DefaultTaxRateId,
                        principalTable: "TaxRates",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_TaxRates_CompanyId_RatePercent",
                table: "TaxRates",
                columns: new[] { "CompanyId", "RatePercent" });

            migrationBuilder.CreateIndex(
                name: "IX_MasterItems_CompanyId_List_SortOrder",
                table: "MasterItems",
                columns: new[] { "CompanyId", "List", "SortOrder" });

            migrationBuilder.CreateIndex(
                name: "IX_HsnCodes_CompanyId",
                table: "HsnCodes",
                column: "CompanyId");

            migrationBuilder.CreateIndex(
                name: "IX_HsnCodes_CompanyId_Code",
                table: "HsnCodes",
                columns: new[] { "CompanyId", "Code" });

            migrationBuilder.CreateIndex(
                name: "IX_HsnCodes_DefaultTaxRateId",
                table: "HsnCodes",
                column: "DefaultTaxRateId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "HsnCodes");

            migrationBuilder.DropIndex(
                name: "IX_TaxRates_CompanyId_RatePercent",
                table: "TaxRates");

            migrationBuilder.DropIndex(
                name: "IX_MasterItems_CompanyId_List_SortOrder",
                table: "MasterItems");

            migrationBuilder.DropColumn(
                name: "RoundOff",
                table: "Companies");

            migrationBuilder.CreateIndex(
                name: "IX_TaxRates_CompanyId_RatePercent",
                table: "TaxRates",
                columns: new[] { "CompanyId", "RatePercent" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_MasterItems_CompanyId_List_Name",
                table: "MasterItems",
                columns: new[] { "CompanyId", "List", "Name" },
                unique: true);
        }
    }
}
