"""
Turns the Markdown guides in docs/guides into Word files with their screenshots, in the Mostrar look.

    python docs/guides/tools/md2docx.py

Handles the Markdown these guides use: headings, paragraphs, **bold**, `code`, links, lists, tables
(including images in cells), images, code blocks, quotes and --- rules. Re-run after editing a guide.
"""

import re
import sys
from pathlib import Path

from docx import Document
from docx.enum.section import WD_ORIENT
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

GUIDES = Path(__file__).resolve().parents[1]
DOCS = [
    ("01-installation-guide.md", "Installation guide"),
    ("02-developer-setup.md", "Developer setup"),
    ("03-user-manual.md", "User manual"),
    ("04-go-live.md", "Go-live pack"),
    ("roles/owner.md", "Role handbook: Owner"),
    ("roles/salesperson.md", "Role handbook: Salesperson"),
    ("roles/accounts.md", "Role handbook: Accounts"),
    ("processes/01-setup-and-settings.md", "Process 1: Setup and settings"),
    ("processes/02-enquiry-to-customer.md", "Process 2: Enquiry to customer"),
    ("processes/03-site-design.md", "Process 3: Site design"),
    ("processes/04-quotation-and-approval.md", "Process 4: Quotation and approval"),
    ("processes/05-order-and-advance.md", "Process 5: Order and advance"),
    ("processes/06-production.md", "Process 6: Production"),
    ("processes/07-purchase-and-stock.md", "Process 7: Purchase and stock"),
    ("processes/08-dispatch-and-installation.md", "Process 8: Dispatch and installation"),
    ("processes/09-invoices-payments-credit-notes.md", "Process 9: Invoices, payments and credit notes"),
    ("processes/10-bills-expenses-reports-tally.md", "Process 10: Supplier bills, expenses, reports and Tally"),
    ("processes/11-first-shop-design.md", "Process 11: Your first shop design, step by step"),
    ("processes/12-design-one-counter.md", "Process 12: Design one counter"),
]
LINK_NAMES = {
    "01-installation-guide.md": "“Installation guide”",
    "02-developer-setup.md": "the guide “Developer setup”",
    "03-user-manual.md": "the “User manual”",
    "04-go-live.md": "the “Go-live pack”",
}

NAVY = RGBColor(0x1C, 0x26, 0x38)
INK2 = RGBColor(0x52, 0x5A, 0x68)
GOLD = RGBColor(0x85, 0x60, 0x0F)
SERIF = "Georgia"
SANS = "Calibri"
MONO = "Consolas"
TEXT_WIDTH_CM = 16.0

INLINE = re.compile(r"(\*\*.+?\*\*|`[^`]+`|!\[[^\]]*\]\([^)]+\)|\[[^\]]+\]\([^)]+\)|\*[^*\s][^*]*\*)")


def shade(element, hex_fill):
    pr = element.get_or_add_tcPr() if element.tag.endswith("}tc") else element.get_or_add_pPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), hex_fill)
    pr.append(shd)


def border(paragraph, side, color="C9A24A", size=8, space=4):
    p_pr = paragraph._p.get_or_add_pPr()
    borders = p_pr.find(qn("w:pBdr"))
    if borders is None:
        borders = OxmlElement("w:pBdr")
        p_pr.append(borders)
    b = OxmlElement(f"w:{side}")
    b.set(qn("w:val"), "single")
    b.set(qn("w:sz"), str(size))
    b.set(qn("w:space"), str(space))
    b.set(qn("w:color"), color)
    borders.append(b)


def add_field(run, instruction):
    for kind, text in (("begin", None), (None, instruction), ("separate", None), ("end", None)):
        if kind:
            el = OxmlElement("w:fldChar")
            el.set(qn("w:fldCharType"), kind)
        else:
            el = OxmlElement("w:instrText")
            el.set(qn("xml:space"), "preserve")
            el.text = text
        run._r.append(el)


def image_width(path: Path, max_cm: float) -> Cm:
    from PIL import Image

    with Image.open(path) as im:
        w, h = im.size
    # Tall phone screenshots are kept narrow so a page shows the whole screen.
    if h > w * 1.4:
        max_cm = min(max_cm, 4.6)
    return Cm(max_cm)


def inline(paragraph, text, base_dir: Path, size=None, color=None, max_image_cm=TEXT_WIDTH_CM):
    for part in INLINE.split(text):
        if not part:
            continue
        run = None
        if part.startswith("**") and part.endswith("**"):
            run = paragraph.add_run(part[2:-2].replace("`", ""))
            run.bold = True
        elif part.startswith("`") and part.endswith("`"):
            run = paragraph.add_run(part[1:-1])
            run.font.name = MONO
            run.font.size = Pt(9.5)
            run.font.color.rgb = NAVY
        elif part.startswith("!["):
            m = re.match(r"!\[([^\]]*)\]\(([^)]+)\)", part)
            path = base_dir / m.group(2)
            paragraph.add_run().add_picture(str(path), width=image_width(path, max_image_cm))
            continue
        elif part.startswith("["):
            m = re.match(r"\[([^\]]+)\]\(([^)]+)\)", part)
            label, target = m.group(1), m.group(2)
            if target.startswith("http"):
                run = paragraph.add_run(label if label == target else f"{label} ({target})")
            else:
                run = paragraph.add_run(LINK_NAMES.get(Path(target).name, label))
            run.font.color.rgb = NAVY
            run.underline = True
        elif part.startswith("*") and part.endswith("*") and len(part) > 2:
            run = paragraph.add_run(part[1:-1])
            run.italic = True
        else:
            run = paragraph.add_run(part)
        if size:
            run.font.size = size
        if color and not run.font.color.rgb:
            run.font.color.rgb = color


def setup_styles(doc: Document):
    normal = doc.styles["Normal"]
    normal.font.name = SANS
    normal.font.size = Pt(11)
    normal.paragraph_format.space_after = Pt(6)
    normal.paragraph_format.line_spacing = 1.15
    normal.element.rPr.rFonts.set(qn("w:eastAsia"), SANS)

    for name, size, before, after in (("Title", 26, 0, 6), ("Heading 1", 17, 18, 6), ("Heading 2", 13, 12, 4)):
        st = doc.styles[name]
        st.font.name = SERIF
        st.font.size = Pt(size)
        st.font.bold = False
        st.font.color.rgb = NAVY
        st.element.rPr.rFonts.set(qn("w:asciiTheme"), "")
        st.element.rPr.rFonts.set(qn("w:hAnsiTheme"), "")
        st.paragraph_format.space_before = Pt(before)
        st.paragraph_format.space_after = Pt(after)
        st.paragraph_format.keep_with_next = True


def new_document(title: str) -> Document:
    doc = Document()
    sec = doc.sections[0]
    sec.orientation = WD_ORIENT.PORTRAIT
    sec.page_width, sec.page_height = Cm(21), Cm(29.7)
    sec.left_margin = sec.right_margin = Cm(2.5)
    sec.top_margin, sec.bottom_margin = Cm(2.2), Cm(2.2)
    setup_styles(doc)

    footer = sec.footer.paragraphs[0]
    footer.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = footer.add_run(f"Mostrar ERP · {title} · Page ")
    run.font.size, run.font.color.rgb = Pt(8.5), INK2
    num = footer.add_run()
    num.font.size, num.font.color.rgb = Pt(8.5), INK2
    add_field(num, "PAGE")
    return doc


def add_table(doc, rows, base_dir):
    header, body = rows[0], rows[1:]
    cols = len(header)
    has_images = any("![" in c for r in rows for c in r)
    table = doc.add_table(rows=0, cols=cols)
    table.style = "Table Grid"
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    empty_header = all(not c.strip() for c in header)
    all_rows = body if empty_header else [header, *body]
    for r_index, cells in enumerate(all_rows):
        row = table.add_row()
        tr_pr = row._tr.get_or_add_trPr()
        cant_split = OxmlElement("w:cantSplit")
        tr_pr.append(cant_split)
        is_header = r_index == 0 and not empty_header
        for c_index in range(cols):
            text = cells[c_index] if c_index < len(cells) else ""
            cell = row.cells[c_index]
            p = cell.paragraphs[0]
            p.paragraph_format.space_after = Pt(2)
            max_cm = (TEXT_WIDTH_CM / cols) - 0.4
            inline(p, text.strip(), base_dir, size=Pt(10), max_image_cm=max_cm)
            if is_header:
                p.paragraph_format.keep_with_next = True
                for run in p.runs:
                    run.bold = True
                    run.font.color.rgb = NAVY
                shade(cell._tc, "F0ECE4")
            if has_images:
                p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    # Key–value tables at the top of a guide: shade the label column.
    if empty_header and cols == 2:
        for row in table.rows:
            shade(row.cells[0]._tc, "F7F4EE")
            for run in row.cells[0].paragraphs[0].runs:
                run.font.color.rgb = INK2
    doc.add_paragraph().paragraph_format.space_after = Pt(2)


def convert(md_name: str, title: str):
    src = GUIDES / md_name
    lines = src.read_text(encoding="utf-8").splitlines()
    doc = new_document(title)
    i = 0
    while i < len(lines):
        line = lines[i]
        stripped = line.strip()

        if stripped.startswith("```"):
            code = []
            i += 1
            while i < len(lines) and not lines[i].strip().startswith("```"):
                code.append(lines[i])
                i += 1
            p = doc.add_paragraph()
            run = p.add_run("\n".join(code))
            run.font.name, run.font.size, run.font.color.rgb = MONO, Pt(9.5), NAVY
            p.paragraph_format.left_indent = Cm(0.3)
            shade(p._p, "F0ECE4")
            i += 1
            continue

        if stripped.startswith("|"):
            block = []
            while i < len(lines) and lines[i].strip().startswith("|"):
                block.append(lines[i].strip())
                i += 1
            rows = [[c for c in re.split(r"(?<!\\)\|", r)[1:-1]] for r in block if not re.fullmatch(r"\|(\s*:?-+:?\s*\|)+", r)]
            add_table(doc, rows, src.parent)
            continue

        if not stripped:
            pass
        elif stripped == "---":
            p = doc.add_paragraph()
            border(p, "bottom", color="E3DDD2", size=6)
        elif line.startswith("# "):
            doc.add_paragraph(line[2:].replace("Mostrar ERP: ", ""), style="Title")
            sub = doc.add_paragraph()
            r = sub.add_run("MOSTRAR ERP + CRM")
            r.font.size, r.font.color.rgb, r.font.name = Pt(9), GOLD, MONO
            border(sub, "bottom")
        elif line.startswith("## "):
            doc.add_paragraph(line[3:], style="Heading 1")
        elif line.startswith("### "):
            doc.add_paragraph(line[4:], style="Heading 2")
        elif stripped.startswith(">"):
            p = doc.add_paragraph()
            inline(p, stripped.lstrip("> ").strip(), src.parent)
            shade(p._p, "F5ECD6")
            border(p, "left", size=18, space=8)
            p.paragraph_format.left_indent = Cm(0.4)
        elif re.match(r"^!\[[^\]]*\]\([^)]+\)$", stripped):
            m = re.match(r"!\[([^\]]*)\]\(([^)]+)\)", stripped)
            p = doc.add_paragraph()
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            p.paragraph_format.keep_with_next = True
            path = src.parent / m.group(2)
            p.add_run().add_picture(str(path), width=image_width(path, 12.5))
            cap = doc.add_paragraph()
            cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
            r = cap.add_run(m.group(1))
            r.italic, r.font.size, r.font.color.rgb = True, Pt(9), INK2
        elif re.match(r"^\s*[-*]\s", line):
            indent = len(line) - len(line.lstrip())
            style = "List Bullet 2" if indent >= 2 else "List Bullet"
            p = doc.add_paragraph(style=style)
            inline(p, re.sub(r"^\s*[-*]\s", "", line), src.parent)
        elif re.match(r"^\d+\.\s", stripped):
            p = doc.add_paragraph()
            p.paragraph_format.left_indent = Cm(0.9)
            p.paragraph_format.first_line_indent = Cm(-0.6)
            r = p.add_run(stripped.split(".")[0] + ".\t")  # the number written: a picture or code block may stand between steps
            r.bold, r.font.color.rgb = True, GOLD
            p.paragraph_format.tab_stops.add_tab_stop(Cm(0.9))
            inline(p, re.sub(r"^\d+\.\s", "", stripped), src.parent)
        elif re.match(r"^\s{2,}\S", line) and i > 0:
            # Continuation text under a list item.
            p = doc.add_paragraph()
            p.paragraph_format.left_indent = Cm(0.9)
            inline(p, stripped, src.parent)
        else:
            p = doc.add_paragraph()
            inline(p, stripped, src.parent)
        i += 1

    out = GUIDES / md_name.replace(".md", ".docx")
    doc.save(out)
    print("wrote", out)


if __name__ == "__main__":
    names = sys.argv[1:] or [d[0] for d in DOCS]
    for name, title in DOCS:
        if name in names:
            convert(name, title)
