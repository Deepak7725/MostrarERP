using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mostrar.Migrations.PostgreSql.Migrations
{
    /// <inheritdoc />
    public partial class MoneyOnceInvoicesFrozen : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "ClientKey",
                table: "SupplierPayments",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ClientKey",
                table: "Receipts",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "BuyerBlock",
                table: "Invoices",
                type: "character varying(2000)",
                maxLength: 2000,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "BuyerGstin",
                table: "Invoices",
                type: "character varying(15)",
                maxLength: 15,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "SellerBlock",
                table: "Invoices",
                type: "character varying(2000)",
                maxLength: 2000,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ShipToBlock",
                table: "Invoices",
                type: "character varying(2000)",
                maxLength: 2000,
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ClientKey",
                table: "Expenses",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "BuyerBlock",
                table: "CreditNotes",
                type: "character varying(2000)",
                maxLength: 2000,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "BuyerGstin",
                table: "CreditNotes",
                type: "character varying(15)",
                maxLength: 15,
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ClientKey",
                table: "CreditNotes",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "SellerBlock",
                table: "CreditNotes",
                type: "character varying(2000)",
                maxLength: 2000,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "ClientKey",
                table: "SupplierPayments");

            migrationBuilder.DropColumn(
                name: "ClientKey",
                table: "Receipts");

            migrationBuilder.DropColumn(
                name: "BuyerBlock",
                table: "Invoices");

            migrationBuilder.DropColumn(
                name: "BuyerGstin",
                table: "Invoices");

            migrationBuilder.DropColumn(
                name: "SellerBlock",
                table: "Invoices");

            migrationBuilder.DropColumn(
                name: "ShipToBlock",
                table: "Invoices");

            migrationBuilder.DropColumn(
                name: "ClientKey",
                table: "Expenses");

            migrationBuilder.DropColumn(
                name: "BuyerBlock",
                table: "CreditNotes");

            migrationBuilder.DropColumn(
                name: "BuyerGstin",
                table: "CreditNotes");

            migrationBuilder.DropColumn(
                name: "ClientKey",
                table: "CreditNotes");

            migrationBuilder.DropColumn(
                name: "SellerBlock",
                table: "CreditNotes");
        }
    }
}
