#!/usr/bin/env python3
"""Turn the full-size art in DangerousSteak/art/ into the 16x16 item textures (needs Pillow).

  art/collars-sheet.png    4x4 sheet, 1254x1254: rows white, light_gray, gray, black /
                           brown, red, orange, yellow / lime, green, cyan, light_blue /
                           blue, purple, magenta, pink
  art/dangerous-steak.png  one steak, 1254x1254

The art is upscaled pixel art with a slightly uneven grid, so each sprite's opaque area is
cut into a 16-wide grid and every cell takes the median color of its middle (which keeps
small details like the rot spots), then the sprite is centered on a 16x16 transparent canvas.
Also writes both 64x64 pack icons from the steak.

Run: python3 DangerousSteak/tools/import_art.py
"""
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ART = ROOT / "art"
ITEMS = ROOT / "DangerousSteak_RP/textures/items"
SHEET_ROWS = [
    ["white", "light_gray", "gray", "black"],
    ["brown", "red", "orange", "yellow"],
    ["lime", "green", "cyan", "light_blue"],
    ["blue", "purple", "magenta", "pink"],
]


def opaque_box(img):
    a = np.asarray(img.convert("RGBA"))[:, :, 3]
    ys, xs = np.where(a > 128)
    return xs.min(), ys.min(), xs.max() + 1, ys.max() + 1


def sample(img, w):
    """Opaque area of img → w-wide sprite (height keeps the aspect ratio)."""
    x0, y0, x1, y1 = opaque_box(img)
    a = np.asarray(img.convert("RGBA").crop((x0, y0, x1, y1))).astype(float)
    H, W = a.shape[:2]
    h = round(w * H / W)
    out = np.zeros((h, w, 4), np.uint8)
    for j in range(h):
        for i in range(w):
            cx0 = int((i + 0.3) * W / w)
            cy0 = int((j + 0.3) * H / h)
            cx1 = max(cx0 + 1, int((i + 0.7) * W / w))
            cy1 = max(cy0 + 1, int((j + 0.7) * H / h))
            px = np.median(a[cy0:cy1, cx0:cx1].reshape(-1, 4), axis=0)
            if px[3] > 128:
                out[j, i] = (*px[:3].round().astype(np.uint8), 255)
    return out


def on_canvas(sprite, size=16):
    h, w = sprite.shape[:2]
    canvas = np.zeros((size, size, 4), np.uint8)
    oy, ox = (size - h + 1) // 2, (size - w) // 2
    canvas[oy : oy + h, ox : ox + w] = sprite
    return Image.fromarray(canvas)


def main():
    sheet = Image.open(ART / "collars-sheet.png")
    cell = sheet.width / 4
    for r, row in enumerate(SHEET_ROWS):
        for c, color in enumerate(row):
            box = (round(c * cell), round(r * cell), round((c + 1) * cell), round((r + 1) * cell))
            on_canvas(sample(sheet.crop(box), 16)).save(ITEMS / f"{color}_collar.png")
            print(f"write  textures/items/{color}_collar.png")
    steak = on_canvas(sample(Image.open(ART / "dangerous-steak.png"), 16))
    steak.save(ITEMS / "dangerous_steak.png")
    print("write  textures/items/dangerous_steak.png")
    icon = steak.resize((64, 64), Image.NEAREST)
    for pack in ("DangerousSteak_RP", "DangerousSteak_BP"):
        icon.save(ROOT / pack / "pack_icon.png")
        print(f"write  {pack}/pack_icon.png")


if __name__ == "__main__":
    main()
