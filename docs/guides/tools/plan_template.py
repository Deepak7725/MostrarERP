"""Builds the downloadable shop plan template (task E.10 follow-up, 18 Dec 2026).

Page 1: a sample shop plan to send to the customer or architect (a plan like this traces in a minute).
Page 2: the measuring sheet our salesperson fills in at the shop visit when there is no plan.
Output: frontend/public/downloads/mostrar-shop-plan-template.pdf (downloaded from the Plan picture box).
Run: python docs/guides/tools/plan_template.py
"""
from pathlib import Path

from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfgen.canvas import Canvas

OUT = Path(__file__).resolve().parents[3] / 'frontend' / 'public' / 'downloads' / 'mostrar-shop-plan-template.pdf'
INK, GOLD, SOFT, LINE = HexColor('#1a2130'), HexColor('#85600f'), HexColor('#f5ecd6'), HexColor('#b9bdc6')
W, H = A4
M = 18 * mm


def header(c: Canvas, title: str, sub: str) -> float:
    c.setFillColor(GOLD)
    c.setFont('Helvetica-Bold', 10)
    c.drawString(M, H - M, 'MOSTRAR PACK')
    c.setFillColor(INK)
    c.setFont('Helvetica-Bold', 20)
    c.drawString(M, H - M - 11 * mm, title)
    c.setFont('Helvetica', 10.5)
    c.drawString(M, H - M - 18 * mm, sub)
    c.setStrokeColor(GOLD)
    c.setLineWidth(1.2)
    c.line(M, H - M - 22 * mm, W - M, H - M - 22 * mm)
    return H - M - 32 * mm


def para(c: Canvas, x: float, y: float, text: str, width: float, size: float = 10.5, bold: bool = False) -> float:
    font = 'Helvetica-Bold' if bold else 'Helvetica'
    c.setFont(font, size)
    line = ''
    for word in text.split():
        trial = f'{line} {word}'.strip()
        if c.stringWidth(trial, font, size) > width:
            c.drawString(x, y, line)
            y -= size * 1.45
            line = word
        else:
            line = trial
    if line:
        c.drawString(x, y, line)
        y -= size * 1.45
    return y


def ft_in(mm_: float) -> str:
    inches = round(mm_ / 25.4)
    return f"{inches // 12}'-{inches % 12}\""


def size(mm_: float) -> str:
    return f'{mm_:,.0f} mm ({ft_in(mm_)})'


def dim(c: Canvas, x1: float, y1: float, x2: float, y2: float, text: str, vertical: bool = False) -> None:
    """A dimension line with end ticks and the size written along it."""
    c.setStrokeColor(INK)
    c.setLineWidth(0.6)
    c.line(x1, y1, x2, y2)
    t = 1.6 * mm
    for x, y in ((x1, y1), (x2, y2)):
        c.line(x - t, y - t, x + t, y + t)
    c.setFillColor(INK)
    c.setFont('Helvetica-Bold', 10)
    c.saveState()
    c.translate((x1 + x2) / 2, (y1 + y2) / 2)
    if vertical:
        c.rotate(90)
    c.drawCentredString(0, 1.6 * mm, text)
    c.restoreState()


def callout(c: Canvas, x: float, y: float, n: int) -> None:
    c.setFillColor(GOLD)
    c.circle(x, y, 2.8 * mm, fill=1, stroke=0)
    c.setFillColor(HexColor('#ffffff'))
    c.setFont('Helvetica-Bold', 9)
    c.drawCentredString(x, y - 1.1 * mm, str(n))


def page_sample(c: Canvas) -> None:
    """A sample shop plan drawn the way we can trace it in a minute: sizes written large, openings and pillars marked."""
    top = header(c, 'Sample shop plan', 'A plan like this lets us draw your shop exactly and design your counters and showcases.')
    room_w, room_d, wall = 9000, 6000, 230
    k = mm / 64  # about 1:64 on A4
    x0 = M + 16 * mm
    y0 = top - 16 * mm  # inside face of the back wall

    def P(x: float, y: float) -> tuple[float, float]:
        return x0 + x * k, y0 - y * k

    # Walls: a solid band round the room, with the entrance gap in the front wall.
    entrance_from, entrance_w = 3300, 2400
    c.setFillColor(INK)
    c.setStrokeColor(INK)
    for x, y, w, d in [(-wall, -wall, room_w + 2 * wall, wall), (-wall, 0, wall, room_d), (room_w, 0, wall, room_d),
                       (-wall, room_d, entrance_from + wall, wall),
                       (entrance_from + entrance_w, room_d, room_w - entrance_from - entrance_w + wall, wall)]:
        px, py = P(x, y + d)
        c.rect(px, py, w * k, d * k, fill=1, stroke=0)

    # Window on the right wall (white gap with two thin lines).
    win_from, win_w = 1500, 1800
    px, py = P(room_w, win_from + win_w)
    c.setFillColor(HexColor('#ffffff'))
    c.rect(px, py, wall * k, win_w * k, fill=1, stroke=0)
    c.setLineWidth(0.6)
    c.line(px + wall * k * 0.35, py, px + wall * k * 0.35, py + win_w * k)
    c.line(px + wall * k * 0.65, py, px + wall * k * 0.65, py + win_w * k)

    # Back door with its swing.
    door_from, door_w = 700, 900
    px, py = P(door_from, 0)
    c.rect(px, py, door_w * k, wall * k, fill=1, stroke=0)
    c.setStrokeColor(INK)
    c.line(px, py, px, py - door_w * k)
    c.arc(px - door_w * k, py - door_w * k, px + door_w * k, py + door_w * k, 270, 90)

    # Pillar.
    pil = 450
    pil_x, pil_y = 6000, 2800
    px, py = P(pil_x, pil_y + pil)
    c.setFillColor(HexColor('#6b7280'))
    c.rect(px, py, pil * k, pil * k, fill=1, stroke=0)

    # Labels inside the room.
    c.setFillColor(INK)
    c.setFont('Helvetica-Bold', 10)
    cx, cy = P(room_w / 2 - 1400, room_d * 0.72)
    c.drawCentredString(cx, cy, 'SHOWROOM')
    c.setFont('Helvetica', 8.5)
    c.drawCentredString(cx, cy - 4.5 * mm, 'Ceiling height 3,000 mm (9\'-10")')
    c.drawCentredString(cx, cy - 8.5 * mm, 'False ceiling 2,750 mm (9\'-0")')
    lx, ly = P(pil_x + pil + 150, pil_y + pil / 2)
    c.drawString(lx, ly - 1 * mm, 'Pillar 450 x 450 mm')
    lx, ly = P(door_from, 0)
    c.drawString(lx + 2 * mm, ly - 12 * mm, 'Door 900 mm')
    lx, ly = P(room_w, win_from + win_w / 2)
    c.saveState()
    c.translate(lx - 3 * mm, ly)
    c.rotate(90)
    c.drawCentredString(0, 0, 'Window 1,800 mm')
    c.restoreState()

    # Sizes: overall width (top), overall depth (left), entrance (front), pillar position.
    ax, ay = P(0, 0)
    bx, _ = P(room_w, 0)
    _, by = P(0, room_d)
    wy = ay + wall * k + 8 * mm
    wx = ax - wall * k - 8 * mm
    c.setStrokeColor(LINE)
    c.setLineWidth(0.4)
    c.line(ax, ay, ax, wy + 2 * mm)
    c.line(bx, ay, bx, wy + 2 * mm)
    c.line(ax, ay, wx - 2 * mm, ay)
    c.line(ax, by, wx - 2 * mm, by)
    dim(c, ax, wy, bx, wy, f'FULL WIDTH {size(room_w)}, wall to wall')
    dim(c, wx, by, wx, ay, f'FULL DEPTH {size(room_d)}, wall to wall', vertical=True)
    ex1, ey = P(entrance_from, room_d + wall)
    ex2, _ = P(entrance_from + entrance_w, room_d + wall)
    dim(c, ex1, ey - 7 * mm, ex2, ey - 7 * mm, f'ENTRANCE {size(entrance_w)}')
    c.setFont('Helvetica', 8.5)
    c.drawCentredString((ex1 + ex2) / 2, ey - 13 * mm, 'Road side (shop front)')
    sx, sy = P(0, pil_y + pil / 2)
    fx, _ = P(pil_x, 0)
    c.setDash(2, 2)
    dim(c, sx, sy, fx, sy, f'{pil_x:,} mm from the left wall')
    c.setDash()

    # North arrow and scale bar.
    nx, ny = P(room_w, room_d + wall)
    nx -= 4 * mm
    ny -= 6 * mm
    c.setFillColor(INK)
    path = c.beginPath()
    path.moveTo(nx, ny)
    path.lineTo(nx - 2.5 * mm, ny - 8 * mm)
    path.lineTo(nx + 2.5 * mm, ny - 8 * mm)
    path.close()
    c.drawPath(path, fill=1, stroke=0)
    c.setFont('Helvetica-Bold', 9)
    c.drawCentredString(nx, ny - 12 * mm, 'N')

    # Callouts beside what each note in the list describes.
    callout(c, (ax + bx) / 2 - 48 * mm, wy + 1.7 * mm, 1)
    callout(c, wx, (ay + by) / 2 + 44 * mm, 2)
    callout(c, ex1 - 8 * mm, ey - 7 * mm, 3)
    callout(c, *P(pil_x - 300, pil_y - 300), 4)
    callout(c, *P(door_from + door_w + 350, 500), 5)
    callout(c, cx - 31 * mm, cy - 6.5 * mm, 6)

    # What makes it easy to trace, numbered like the callouts.
    y = by - 34 * mm
    c.setFillColor(INK)
    c.setFont('Helvetica-Bold', 12)
    c.drawString(M, y, 'What makes a plan easy for us')
    y -= 7 * mm
    notes = [
        'The full width of the shop written large, with the unit (mm, or feet and inches).',
        'The full depth of the shop, the same way.',
        'The entrance, with its width.',
        'Pillars and columns, with their size and where they are.',
        'Doors and windows, with their widths.',
        'The ceiling height, and the false ceiling if there is one.',
    ]
    for i, note in enumerate(notes, 1):
        callout(c, M + 3 * mm, y + 1.2 * mm, i)
        c.setFillColor(INK)
        c.setFont('Helvetica', 10)
        c.drawString(M + 9 * mm, y, note)
        y -= 6.5 * mm
    c.setFillColor(SOFT)
    c.roundRect(M, M, W - 2 * M, 14 * mm, 3 * mm, fill=1, stroke=0)
    c.setFillColor(INK)
    c.setFont('Helvetica', 9.5)
    c.drawString(M + 5 * mm, M + 8.5 * mm, 'The architect\'s PDF file is best. A photo also works: taken straight from above, the whole sheet in view.')
    c.drawString(M + 5 * mm, M + 3.5 * mm, 'Sample only, not to scale on screen. Your plan is used only to design your shop.')


def blank(c: Canvas, x: float, y: float, label: str, width: float) -> None:
    c.setFont('Helvetica', 9.5)
    c.setFillColor(INK)
    c.drawString(x, y, label)
    c.setStrokeColor(LINE)
    c.setLineWidth(0.7)
    c.line(x + c.stringWidth(label, 'Helvetica', 9.5) + 2 * mm, y - 1 * mm, x + width, y - 1 * mm)


def page_sheet(c: Canvas) -> None:
    y = header(c, 'Shop visit measuring sheet', 'For a shop with no plan. Measure along the floor, wall to wall.')
    half = (W - 2 * M) / 2
    blank(c, M, y, 'Shop name:', half - 6 * mm)
    blank(c, M + half, y, 'Floor:', half)
    y -= 8 * mm
    blank(c, M, y, 'Measured by:', half - 6 * mm)
    blank(c, M + half, y, 'Date:', half)
    y -= 8 * mm
    c.setFont('Helvetica', 9.5)
    c.drawString(M, y, 'Unit (tick one):      [   ] mm        [   ] cm        [   ] feet and inches')
    y -= 9 * mm

    # Sketch grid: 5 mm squares.
    c.setFont('Helvetica-Bold', 11)
    c.drawString(M, y, 'Sketch the room from above')
    c.setFont('Helvetica', 9)
    c.drawString(M + 58 * mm, y, 'Mark entrance, doors, windows, pillars. Number the corners 1, 2, 3...')
    y -= 3 * mm
    grid_h = 92 * mm
    c.setStrokeColor(HexColor('#e2e4e8'))
    c.setLineWidth(0.4)
    gx = M
    while gx <= W - M + 0.1:
        c.line(gx, y - grid_h, gx, y)
        gx += 5 * mm
    gy = y
    while gy >= y - grid_h - 0.1:
        c.line(M, gy, W - M, gy)
        gy -= 5 * mm
    c.setStrokeColor(LINE)
    c.setLineWidth(0.8)
    c.rect(M, y - grid_h, W - 2 * M, grid_h)
    y -= grid_h + 8 * mm

    # Wall table.
    c.setFont('Helvetica-Bold', 11)
    c.drawString(M, y, 'Walls, in order round the room')
    c.setFont('Helvetica', 9)
    c.drawString(M + 58 * mm, y, 'Start at the left end of the front wall and go round. Include the shop front.')
    y -= 4 * mm
    cols = [('Wall', 14), ('From corner', 24), ('Length', 28), ('Height', 24), ('Doors, windows, pillars on it (from left, width)', 0)]
    fixed = sum(w for _, w in cols) * mm
    widths = [w * mm if w else (W - 2 * M - fixed) for _, w in cols]
    row_h = 7.2 * mm
    c.setFillColor(SOFT)
    c.rect(M, y - row_h, W - 2 * M, row_h, fill=1, stroke=0)
    c.setFillColor(INK)
    c.setFont('Helvetica-Bold', 8.5)
    x = M
    for (label, _), w in zip(cols, widths):
        c.drawString(x + 1.5 * mm, y - row_h + 2.4 * mm, label)
        x += w
    c.setFont('Helvetica', 9.5)
    rows = 'ABCDEFGH'
    c.setStrokeColor(LINE)
    c.setLineWidth(0.6)
    for i in range(len(rows) + 1):
        c.line(M, y - row_h * (i + 1), W - M, y - row_h * (i + 1))
    for i, name in enumerate(rows):
        ry = y - row_h * (i + 2)
        c.drawString(M + 1.5 * mm, ry + 2.4 * mm, name)
        c.drawString(M + widths[0] + 1.5 * mm, ry + 2.4 * mm, f'{i + 1}  to  ')
    x = M
    for w in widths[:-1]:
        x += w
        c.line(x, y - row_h * (len(rows) + 1), x, y)
    c.rect(M, y - row_h * (len(rows) + 1), W - 2 * M, row_h * (len(rows) + 1))
    y -= row_h * (len(rows) + 1) + 7 * mm

    blank(c, M, y, 'Ceiling height:', half - 6 * mm)
    blank(c, M + half, y, 'False ceiling height:', half)
    y -= 8 * mm
    blank(c, M, y, 'Diagonal, corner 1 to corner 3:', half - 6 * mm)
    blank(c, M + half, y, 'Corners not square:', half)
    c.setFont('Helvetica', 8.5)
    c.setFillColor(GOLD)
    c.drawString(M, M, 'Tip: measure each wall twice. A diagonal from corner 1 to corner 3 helps us check the room is square.')


def main() -> None:
    OUT.parent.mkdir(parents=True, exist_ok=True)
    c = Canvas(str(OUT), pagesize=A4)
    c.setTitle('Mostrar Pack - Sample shop plan and measuring sheet')
    c.setAuthor('Mostrar Pack')
    page_sample(c)
    c.showPage()
    page_sheet(c)
    c.showPage()
    c.save()
    print('wrote', OUT)


if __name__ == '__main__':
    main()
