"""Makes fake receipt photos with the problems real ones have (blurry, dark, far, angled, cut off,
faded, glare, crumpled, torn, very long, not a receipt). Run the app's reader on them with ocr_cli to
get the OCR fixtures in ../fixtures/photos.json.

    python3 make_photos.py OUTDIR

All receipts are made up. Nothing here is a real customer's receipt.
"""
import math
import random
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

random.seed(7)
np.random.seed(7)

FONT = ImageFont.truetype("/System/Library/Fonts/Menlo.ttc", 30)
W, H = 3024, 4032  # a 12 MP phone photo, portrait


def row(name, price, width=34):
    price = f"{price:.2f}" if isinstance(price, float) else price
    return name + " " * max(1, width - len(name) - len(price)) + price


WOOLIES = [
    "      WOOLWORTHS",
    "  Woolworths Metro Carlton",
    "    ABN 88 000 014 675",
    "      TAX INVOICE",
    "",
    row("Full Cream Milk 2L", 3.10),
    row("Helga's Wholemeal Bread", 5.50),
    row("Free Range Eggs 12pk", 6.90),
    row("Bananas Cavendish", 3.83),
    "  0.958 kg @ $4.00/kg",
    row("Tim Tam Original 200g", 5.00),
    row("  Price Reduced", "-1.50"),
    row("Greek Yoghurt 1kg", 6.50),
    row("Baby Spinach 120g", 3.50),
    row("Coca-Cola 1.25L", 3.80),
    "  2 @ $1.90",
    row("Chicken Breast Fillets", 11.25),
    row("Basmati Rice 2kg", 7.00),
    "",
    row("TOTAL", 54.88),
    row("EFTPOS", 54.88),
    row("GST INCLUDED IN TOTAL", 1.31),
    "",
    "  Everyday Rewards Card 9343",
    "  Points earned this shop 55",
    "  15/12/2026 14:32",
    "  Thank you for shopping",
]

CAFE = [
    "    LITTLE BEAN CAFE",
    "  12 Smith St Fitzroy VIC",
    "    ABN 51 824 753 556",
    "",
    row("2 Flat White", 10.00),
    row("1 Banana Bread", 6.50),
    row("1 Smashed Avo", 19.00),
    row("Sunday Surcharge 10%", 3.55),
    "",
    row("TOTAL", 39.05),
    row("VISA", 39.05),
    "  14/12/2026 10:05",
]

LONG_ITEMS = [
    ("Coles Full Cream Milk 3L", 4.65), ("Wholemeal Bread 700g", 3.80), ("Free Range Eggs 12pk", 6.20),
    ("Tasty Cheese Block 500g", 7.50), ("Butter 250g", 4.20), ("Greek Yoghurt 1kg", 5.60),
    ("Bananas", 3.45), ("Royal Gala Apples 1kg", 4.90), ("Navel Oranges 1.5kg", 5.00),
    ("Carrots 1kg", 2.20), ("Brown Onions 1kg", 2.90), ("Washed Potatoes 2kg", 4.50),
    ("Broccoli", 2.10), ("Red Capsicum", 1.80), ("Lebanese Cucumber", 1.20),
    ("Iceberg Lettuce", 2.50), ("Baby Spinach 280g", 5.00), ("Cherry Tomatoes 250g", 3.50),
    ("Avocado", 1.90), ("Lemons 500g", 3.00), ("Chicken Thigh 1kg", 12.00),
    ("Beef Mince 500g", 7.00), ("Pork Sausages 600g", 6.50), ("Smoked Ham 250g", 5.20),
    ("Salmon Fillets 2pk", 12.50), ("Basmati Rice 5kg", 14.00), ("Spaghetti 500g", 1.65),
    ("Pasta Sauce 500g", 2.80), ("Plain Flour 2kg", 2.60), ("White Sugar 2kg", 3.20),
    ("Olive Oil 750ml", 9.50), ("Rolled Oats 750g", 2.40), ("Corn Flakes 725g", 5.50),
    ("Instant Coffee 150g", 9.00), ("Tea Bags 100pk", 4.00), ("Orange Juice 2L", 5.20),
    ("Sparkling Water 1.25L", 1.10), ("Tim Tams 200g", 5.00), ("Potato Chips 175g", 4.50),
    ("Dark Chocolate 180g", 5.00), ("Peanut Butter 375g", 4.30), ("Strawberry Jam 500g", 3.60),
    ("Canned Tuna 95g", 1.70), ("Baked Beans 420g", 1.40), ("Chickpeas 400g", 1.10),
    ("Frozen Peas 1kg", 3.00), ("Ice Cream 2L", 6.00), ("Frozen Pizza", 6.50),
    ("Dishwashing Liquid", 3.80), ("Laundry Powder 2kg", 11.00), ("Toilet Paper 12pk", 9.00),
    ("Paper Towel 4pk", 5.50), ("Bin Bags 50pk", 4.20), ("Shampoo 400ml", 6.00),
    ("Toothpaste 110g", 3.50), ("Body Wash 1L", 7.00), ("Sunscreen SPF50", 12.00),
    ("Tissues 200pk", 2.50), ("Aluminium Foil", 3.30), ("Sandwich Bags", 2.70),
]
LONG_TOTAL = round(sum(p for _, p in LONG_ITEMS), 2)
LONG = (
    ["        COLES", "   Coles Brunswick East", "   ABN 45 004 189 708", "     TAX INVOICE", ""]
    + [row(n, p) for n, p in LONG_ITEMS]
    + ["", row("TOTAL", LONG_TOTAL), row("MASTERCARD", LONG_TOTAL), row("GST INCLUDED IN TOTAL", 4.83), "", "  16/12/2026 18:20"]
)

NOTE = [
    "Shopping list",
    "",
    "- milk",
    "- bread",
    "- call mum about sunday",
    "- pick up parcel",
    "- book dentist",
]


def paper(lines, line_h=46, margin=40, ink=28, paper_tone=238):
    w = max(FONT.getbbox(l)[2] for l in lines if l) + 2 * margin
    h = len(lines) * line_h + 2 * margin
    img = Image.new("L", (w, h), paper_tone)
    noise = np.random.normal(0, 3, (h, w))
    img = Image.fromarray(np.clip(np.asarray(img, dtype=np.float32) + noise, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(img)
    for i, l in enumerate(lines):
        d.text((margin, margin + i * line_h), l, font=FONT, fill=ink)
    return img


def table(tone=110):
    base = np.full((H, W), tone, np.float32)
    grain = np.cumsum(np.random.normal(0, 0.6, (H, W)), axis=1) % 20 - 10  # wood-ish streaks
    return Image.fromarray(np.clip(base + grain + np.random.normal(0, 4, (H, W)), 0, 255).astype(np.uint8))


def place(receipt, height_share, bg=None, centre=(0.5, 0.5)):
    bg = bg or table()
    scale = height_share * H / receipt.height
    r = receipt.resize((max(1, int(receipt.width * scale)), max(1, int(receipt.height * scale))), Image.LANCZOS)
    x = int(centre[0] * W - r.width / 2)
    y = int(centre[1] * H - r.height / 2)
    out = bg.copy()
    out.paste(r, (x, y))
    return out


def perspective(img, shrink_top=0.25, rotate=12):
    w, h = img.size
    # Keystone: the top edge narrower, as when the phone is held at an angle
    s = shrink_top * w / 2
    coeffs = find_coeffs([(s, 0), (w - s, 0), (w, h), (0, h)], [(0, 0), (w, 0), (w, h), (0, h)])
    out = img.transform((w, h), Image.PERSPECTIVE, coeffs, Image.BICUBIC, fillcolor=110)
    return out.rotate(rotate, resample=Image.BICUBIC, fillcolor=110)


def find_coeffs(pa, pb):
    m = []
    for p1, p2 in zip(pa, pb):
        m.append([p1[0], p1[1], 1, 0, 0, 0, -p2[0] * p1[0], -p2[0] * p1[1]])
        m.append([0, 0, 0, p1[0], p1[1], 1, -p2[1] * p1[0], -p2[1] * p1[1]])
    a = np.array(m, dtype=np.float64)
    b = np.array(pb, dtype=np.float64).reshape(8)
    return np.linalg.solve(a, b).tolist()


def dark(img, factor=0.12):
    a = np.asarray(img, np.float32) * factor + np.random.normal(0, 3, (img.height, img.width))
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


def glare(img, cx=0.5, cy=0.45, rx=0.22, ry=0.12):
    a = np.asarray(img, np.float32)
    yy, xx = np.mgrid[0:img.height, 0:img.width]
    d = ((xx - cx * img.width) / (rx * img.width)) ** 2 + ((yy - cy * img.height) / (ry * img.height)) ** 2
    a = np.where(d < 1, 255, a + np.clip(1.4 - d, 0, 1) * 160)
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


def crumple(img, amp=38, period=420):
    a = np.asarray(img)
    h, w = a.shape
    yy, xx = np.mgrid[0:h, 0:w]
    dy = (amp * np.sin(xx / period * 2 * math.pi) * np.cos(yy / (period * 1.7) * 2 * math.pi)).astype(int)
    dx = (amp * 0.6 * np.sin(yy / (period * 0.8) * 2 * math.pi)).astype(int)
    out = a[np.clip(yy + dy, 0, h - 1), np.clip(xx + dx, 0, w - 1)].astype(np.float32)
    shade = 1 - 0.22 * (np.sin(xx / period * 2 * math.pi + yy / period) > 0.6)
    return Image.fromarray(np.clip(out * shade, 0, 255).astype(np.uint8))


def tear(receipt):
    """Bottom-right corner torn off through the middle of the items."""
    r = receipt.copy()
    d = ImageDraw.Draw(r)
    w, h = r.size
    jag = [(w * 0.35, h), (w * 0.42, h * 0.62)]
    for i in range(12):
        jag.append((w * (0.42 + i * 0.05), h * (0.62 + (0.03 if i % 2 else -0.03))))
    jag += [(w, h * 0.6), (w, h)]
    d.polygon(jag, fill=110)
    return r


def save(img, out, name, exif_turn=False):
    path = out / f"{name}.jpg"
    if exif_turn:
        # Stored on its side with an "orientation: turn 90° clockwise" tag, like an iPhone photo
        exif = Image.Exif()
        exif[0x0112] = 6
        img.transpose(Image.ROTATE_90).convert("RGB").save(path, quality=88, exif=exif)
    else:
        img.convert("RGB").save(path, quality=88)
    print(path)


def main(out):
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    woolies = paper(WOOLIES)
    save(place(woolies, 0.8), out, "good_woolies")
    save(place(woolies, 0.8), out, "good_woolies_sideways_exif", exif_turn=True)
    save(place(paper(CAFE), 0.55), out, "good_cafe")
    save(place(woolies, 0.22, centre=(0.35, 0.6)), out, "far_woolies")
    save(place(woolies, 0.8).filter(ImageFilter.GaussianBlur(9)), out, "blurry_woolies")
    save(place(woolies, 0.8).filter(ImageFilter.GaussianBlur(4)), out, "slightly_blurry_woolies")
    save(dark(place(woolies, 0.8)), out, "dark_woolies")
    save(perspective(place(woolies, 0.75), 0.35, 14), out, "angled_woolies")
    save(place(woolies, 1.25, centre=(0.5, 0.78)), out, "cutoff_bottom_woolies")
    save(place(paper(WOOLIES, ink=200, paper_tone=236), 0.8), out, "faded_woolies")
    save(glare(place(woolies, 0.8)), out, "glare_woolies")
    save(crumple(place(woolies, 0.8)), out, "crumpled_woolies")
    save(crumple(place(woolies, 0.8), amp=45, period=340), out, "crumpled_hard_woolies")
    save(place(tear(woolies), 0.8), out, "torn_woolies")
    long = paper(LONG)
    save(place(long, 0.97), out, "long_coles_whole")
    half = len(LONG) // 2
    save(place(paper(LONG[: half + 3]), 0.92), out, "long_coles_top_half")
    save(place(paper(LONG[half - 2 :]), 0.92), out, "long_coles_bottom_half")
    save(place(paper(NOTE), 0.5), out, "not_receipt_note")
    blank = Image.fromarray(np.clip(np.random.normal(120, 25, (H, W)), 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(30))
    save(blank, out, "not_receipt_no_text")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "photos")
