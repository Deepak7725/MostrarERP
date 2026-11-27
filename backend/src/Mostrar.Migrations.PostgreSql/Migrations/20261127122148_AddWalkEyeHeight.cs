using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mostrar.Migrations.PostgreSql.Migrations
{
    /// <inheritdoc />
    public partial class AddWalkEyeHeight : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "WalkEyeHeightMm",
                table: "WorkflowSettings",
                type: "integer",
                nullable: false,
                defaultValue: 1600); // existing companies start at the default eye height
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "WalkEyeHeightMm",
                table: "WorkflowSettings");
        }
    }
}
