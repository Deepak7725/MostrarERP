using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mostrar.Migrations.PostgreSql.Migrations
{
    /// <inheritdoc />
    public partial class AddProductionBoard : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "HeldFrom",
                table: "SalesOrders",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "IsQc",
                table: "ProductionStages",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<DateTime>(
                name: "DoneAtUtc",
                table: "JobCardStages",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "IsQc",
                table: "JobCardStages",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<string>(
                name: "Note",
                table: "JobCardStages",
                type: "character varying(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "StartedAtUtc",
                table: "JobCardStages",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "Status",
                table: "JobCardStages",
                type: "integer",
                nullable: false,
                defaultValue: 1); // Waiting: existing cards are all Open

            // The seeded QC stage becomes the QC check stage (task 2.4); the Owner can tick another in Settings.
            migrationBuilder.Sql(@"UPDATE ""ProductionStages"" SET ""IsQc"" = true WHERE ""Name"" = 'QC';");
            migrationBuilder.Sql(@"UPDATE ""JobCardStages"" SET ""IsQc"" = true WHERE ""Name"" = 'QC';");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "HeldFrom",
                table: "SalesOrders");

            migrationBuilder.DropColumn(
                name: "IsQc",
                table: "ProductionStages");

            migrationBuilder.DropColumn(
                name: "DoneAtUtc",
                table: "JobCardStages");

            migrationBuilder.DropColumn(
                name: "IsQc",
                table: "JobCardStages");

            migrationBuilder.DropColumn(
                name: "Note",
                table: "JobCardStages");

            migrationBuilder.DropColumn(
                name: "StartedAtUtc",
                table: "JobCardStages");

            migrationBuilder.DropColumn(
                name: "Status",
                table: "JobCardStages");
        }
    }
}
