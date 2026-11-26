using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mostrar.Migrations.PostgreSql.Migrations
{
    /// <inheritdoc />
    public partial class AddPropModelSize : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "ModelHeightMm",
                table: "DesignProps",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "ModelLengthMm",
                table: "DesignProps",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "ModelWidthMm",
                table: "DesignProps",
                type: "integer",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "ModelHeightMm",
                table: "DesignProps");

            migrationBuilder.DropColumn(
                name: "ModelLengthMm",
                table: "DesignProps");

            migrationBuilder.DropColumn(
                name: "ModelWidthMm",
                table: "DesignProps");
        }
    }
}
