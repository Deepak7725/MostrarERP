using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Mostrar.Migrations.PostgreSql.Migrations
{
    /// <inheritdoc />
    public partial class MoneyFollowsCustomer : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ShortCloseReason",
                table: "SalesOrders",
                type: "character varying(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "Released",
                table: "Receipts",
                type: "numeric(18,2)",
                precision: 18,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AlterColumn<long>(
                name: "ReceiptId",
                table: "InvoiceAdvances",
                type: "bigint",
                nullable: true,
                oldClrType: typeof(long),
                oldType: "bigint");

            migrationBuilder.AddColumn<long>(
                name: "OrderCreditId",
                table: "InvoiceAdvances",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "BillAgain",
                table: "CreditNotes",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.CreateTable(
                name: "CreditRefunds",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    CustomerId = table.Column<long>(type: "bigint", nullable: false),
                    AssignedToId = table.Column<long>(type: "bigint", nullable: true),
                    RefundDate = table.Column<DateOnly>(type: "date", nullable: false),
                    PaymentModeId = table.Column<long>(type: "bigint", nullable: false),
                    Reference = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: true),
                    BankAccountId = table.Column<long>(type: "bigint", nullable: true),
                    Amount = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
                    Status = table.Column<int>(type: "integer", nullable: false),
                    CancelReason = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    ClientKey = table.Column<Guid>(type: "uuid", nullable: true),
                    CreatedAtUtc = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    CreatedById = table.Column<long>(type: "bigint", nullable: true),
                    UpdatedAtUtc = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    UpdatedById = table.Column<long>(type: "bigint", nullable: true),
                    IsDeleted = table.Column<bool>(type: "boolean", nullable: false),
                    DeletedAtUtc = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    DeletedById = table.Column<long>(type: "bigint", nullable: true),
                    Version = table.Column<int>(type: "integer", nullable: false),
                    CompanyId = table.Column<long>(type: "bigint", nullable: false),
                    BranchId = table.Column<long>(type: "bigint", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CreditRefunds", x => x.Id);
                    table.ForeignKey(
                        name: "FK_CreditRefunds_BankAccounts_BankAccountId",
                        column: x => x.BankAccountId,
                        principalTable: "BankAccounts",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_CreditRefunds_Branches_BranchId",
                        column: x => x.BranchId,
                        principalTable: "Branches",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_CreditRefunds_Companies_CompanyId",
                        column: x => x.CompanyId,
                        principalTable: "Companies",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_CreditRefunds_Customers_CustomerId",
                        column: x => x.CustomerId,
                        principalTable: "Customers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_CreditRefunds_MasterItems_PaymentModeId",
                        column: x => x.PaymentModeId,
                        principalTable: "MasterItems",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_CreditRefunds_Users_AssignedToId",
                        column: x => x.AssignedToId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "OrderCredits",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    SalesOrderId = table.Column<long>(type: "bigint", nullable: false),
                    ReceiptId = table.Column<long>(type: "bigint", nullable: true),
                    CreditNoteId = table.Column<long>(type: "bigint", nullable: true),
                    Amount = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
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
                    table.PrimaryKey("PK_OrderCredits", x => x.Id);
                    table.ForeignKey(
                        name: "FK_OrderCredits_Companies_CompanyId",
                        column: x => x.CompanyId,
                        principalTable: "Companies",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_OrderCredits_CreditNotes_CreditNoteId",
                        column: x => x.CreditNoteId,
                        principalTable: "CreditNotes",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_OrderCredits_Receipts_ReceiptId",
                        column: x => x.ReceiptId,
                        principalTable: "Receipts",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_OrderCredits_SalesOrders_SalesOrderId",
                        column: x => x.SalesOrderId,
                        principalTable: "SalesOrders",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "CreditRefundParts",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    CreditRefundId = table.Column<long>(type: "bigint", nullable: false),
                    ReceiptId = table.Column<long>(type: "bigint", nullable: true),
                    CreditNoteId = table.Column<long>(type: "bigint", nullable: true),
                    Amount = table.Column<decimal>(type: "numeric(18,2)", precision: 18, scale: 2, nullable: false),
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
                    table.PrimaryKey("PK_CreditRefundParts", x => x.Id);
                    table.ForeignKey(
                        name: "FK_CreditRefundParts_Companies_CompanyId",
                        column: x => x.CompanyId,
                        principalTable: "Companies",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_CreditRefundParts_CreditNotes_CreditNoteId",
                        column: x => x.CreditNoteId,
                        principalTable: "CreditNotes",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_CreditRefundParts_CreditRefunds_CreditRefundId",
                        column: x => x.CreditRefundId,
                        principalTable: "CreditRefunds",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_CreditRefundParts_Receipts_ReceiptId",
                        column: x => x.ReceiptId,
                        principalTable: "Receipts",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_InvoiceAdvances_OrderCreditId",
                table: "InvoiceAdvances",
                column: "OrderCreditId");

            migrationBuilder.CreateIndex(
                name: "IX_CreditRefundParts_CompanyId",
                table: "CreditRefundParts",
                column: "CompanyId");

            migrationBuilder.CreateIndex(
                name: "IX_CreditRefundParts_CreditNoteId",
                table: "CreditRefundParts",
                column: "CreditNoteId");

            migrationBuilder.CreateIndex(
                name: "IX_CreditRefundParts_CreditRefundId",
                table: "CreditRefundParts",
                column: "CreditRefundId");

            migrationBuilder.CreateIndex(
                name: "IX_CreditRefundParts_ReceiptId",
                table: "CreditRefundParts",
                column: "ReceiptId");

            migrationBuilder.CreateIndex(
                name: "IX_CreditRefunds_AssignedToId",
                table: "CreditRefunds",
                column: "AssignedToId");

            migrationBuilder.CreateIndex(
                name: "IX_CreditRefunds_BankAccountId",
                table: "CreditRefunds",
                column: "BankAccountId");

            migrationBuilder.CreateIndex(
                name: "IX_CreditRefunds_BranchId",
                table: "CreditRefunds",
                column: "BranchId");

            migrationBuilder.CreateIndex(
                name: "IX_CreditRefunds_CompanyId",
                table: "CreditRefunds",
                column: "CompanyId");

            migrationBuilder.CreateIndex(
                name: "IX_CreditRefunds_CustomerId",
                table: "CreditRefunds",
                column: "CustomerId");

            migrationBuilder.CreateIndex(
                name: "IX_CreditRefunds_PaymentModeId",
                table: "CreditRefunds",
                column: "PaymentModeId");

            migrationBuilder.CreateIndex(
                name: "IX_CreditRefunds_RefundDate",
                table: "CreditRefunds",
                column: "RefundDate");

            migrationBuilder.CreateIndex(
                name: "IX_OrderCredits_CompanyId",
                table: "OrderCredits",
                column: "CompanyId");

            migrationBuilder.CreateIndex(
                name: "IX_OrderCredits_CreditNoteId",
                table: "OrderCredits",
                column: "CreditNoteId");

            migrationBuilder.CreateIndex(
                name: "IX_OrderCredits_ReceiptId",
                table: "OrderCredits",
                column: "ReceiptId");

            migrationBuilder.CreateIndex(
                name: "IX_OrderCredits_SalesOrderId",
                table: "OrderCredits",
                column: "SalesOrderId");

            migrationBuilder.AddForeignKey(
                name: "FK_InvoiceAdvances_OrderCredits_OrderCreditId",
                table: "InvoiceAdvances",
                column: "OrderCreditId",
                principalTable: "OrderCredits",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_InvoiceAdvances_OrderCredits_OrderCreditId",
                table: "InvoiceAdvances");

            migrationBuilder.DropTable(
                name: "CreditRefundParts");

            migrationBuilder.DropTable(
                name: "OrderCredits");

            migrationBuilder.DropTable(
                name: "CreditRefunds");

            migrationBuilder.DropIndex(
                name: "IX_InvoiceAdvances_OrderCreditId",
                table: "InvoiceAdvances");

            migrationBuilder.DropColumn(
                name: "ShortCloseReason",
                table: "SalesOrders");

            migrationBuilder.DropColumn(
                name: "Released",
                table: "Receipts");

            migrationBuilder.DropColumn(
                name: "OrderCreditId",
                table: "InvoiceAdvances");

            migrationBuilder.DropColumn(
                name: "BillAgain",
                table: "CreditNotes");

            migrationBuilder.AlterColumn<long>(
                name: "ReceiptId",
                table: "InvoiceAdvances",
                type: "bigint",
                nullable: false,
                defaultValue: 0L,
                oldClrType: typeof(long),
                oldType: "bigint",
                oldNullable: true);
        }
    }
}
