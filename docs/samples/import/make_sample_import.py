"""
Makes made-up sample data for the free test site, in the Data import template layout (sheet "Data", headings in row 1).

    python docs/samples/import/make_sample_import.py

Upload in this order on Data import: 1 Customers, 2 Products, 3 Materials, 4 Opening stock (materials must exist first).
All names, phone numbers and prices are invented. No GSTINs, so no real business is named.
"""

from pathlib import Path

from openpyxl import Workbook

HERE = Path(__file__).resolve().parent

CUSTOMER_HEAD = ["Business name *", "GSTIN", "PAN", "Address line 1 *", "Address line 2", "City *", "PIN code", "State",
                 "Salesperson", "Payment terms (days)", "Contact name *", "Contact role", "Mobile *", "Email", "Notes"]
CUSTOMERS = [
    ["Sri Lakshmi Jewellers (sample)", "", "", "12 Big Bazaar Street", "", "Coimbatore", "641001", "Tamil Nadu", "", "15", "Ravi Kumar", "Owner", "9000010001", "", "Sample data"],
    ["Golden Palace Jewels (sample)", "", "", "45 Cross Cut Road", "Gandhipuram", "Coimbatore", "641012", "Tamil Nadu", "", "30", "Meena S", "Manager", "9000010002", "", "Sample data"],
    ["Thrissur Gold House (sample)", "", "", "7 Round South", "", "Thrissur", "680001", "Kerala", "", "30", "Joseph P", "Owner", "9000010003", "", "Sample data, other state (IGST)"],
    ["Madurai Silver Mart (sample)", "", "", "88 East Masi Street", "", "Madurai", "625001", "Tamil Nadu", "", "0", "Karthik R", "Purchase", "9000010004", "", "Sample data"],
    ["Bengaluru Diamond Studio (sample)", "", "", "3 Commercial Street", "", "Bengaluru", "560001", "Karnataka", "", "45", "Anita Rao", "Owner", "9000010005", "", "Sample data, other state (IGST)"],
]

PRODUCT_HEAD = ["Product code *", "Product name *", "Category *", "Model", "Unit *", "HSN code *", "GST % *", "Description",
                "Size label", "Length (cm)", "Width (cm)", "Height (cm)", "Sale price *", "Cost price"]
PRODUCTS = [
    ["SMP-NB-01", "Velvet necklace bust", "Necklace bust", "Classic", "Nos", "4202", "18", "Sample product", "Small", "20", "12", "30", "650", "420"],
    ["SMP-NB-01", "Velvet necklace bust", "Necklace bust", "Classic", "Nos", "4202", "18", "Sample product", "Large", "28", "16", "40", "890", "560"],
    ["SMP-RT-01", "Ring tray 24 slots", "Ring/bangle tray", "Classic", "Nos", "4202", "18", "Sample product", "", "35", "24", "4", "480", "300"],
    ["SMP-BT-01", "Bangle tray 6 rods", "Ring/bangle tray", "Premium", "Nos", "4202", "18", "Sample product", "", "35", "24", "8", "720", "450"],
    ["SMP-CS-01", "Counter set top panel", "Counter set part", "Premium", "Set", "9403", "18", "Sample product", "", "120", "60", "10", "4500", "2900"],
]

MATERIAL_HEAD = ["Material code *", "Material name *", "Category *", "Unit *", "Minimum stock", "Reorder quantity", "HSN code", "GST %"]
MATERIALS = [
    ["SMP-M-PLY", "Plywood 12 mm (sample)", "Boards", "Nos", "10", "25", "4412", "18"],
    ["SMP-M-MDF", "MDF board 6 mm (sample)", "Boards", "Nos", "10", "25", "4411", "18"],
    ["SMP-M-VEL", "Velvet cloth maroon (sample)", "Fabric", "Mtr", "20", "50", "5801", "5"],
    ["SMP-M-GLU", "Fevicol adhesive (sample)", "Consumables", "Kg", "5", "10", "3506", "18"],
]

STOCK_HEAD = ["Material code *", "Date *", "Quantity *", "Rate *"]
STOCK = [
    ["SMP-M-PLY", "28-Nov-2026", "40", "1450"],
    ["SMP-M-MDF", "28-Nov-2026", "30", "620"],
    ["SMP-M-VEL", "28-Nov-2026", "80", "210"],
    ["SMP-M-GLU", "28-Nov-2026", "12", "260"],
]


def save(name: str, head: list[str], rows: list[list[str]]) -> None:
    book = Workbook()
    sheet = book.active
    sheet.title = "Data"
    sheet.append(head)
    for row in rows:
        sheet.append(row)  # every value is text, like the template (keeps PIN, HSN and mobile digits)
    book.save(HERE / name)
    print("wrote", HERE / name)


save("1-customers.xlsx", CUSTOMER_HEAD, CUSTOMERS)
save("2-products.xlsx", PRODUCT_HEAD, PRODUCTS)
save("3-materials.xlsx", MATERIAL_HEAD, MATERIALS)
save("4-opening-stock.xlsx", STOCK_HEAD, STOCK)
