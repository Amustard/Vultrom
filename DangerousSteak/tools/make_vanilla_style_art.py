#!/usr/bin/env python3
"""Vanilla-style art built on Mojang's own textures (needs Pillow and network access to
raw.githubusercontent.com). Writes:

  DangerousSteak_RP/textures/blocks/kennel_table_{top,front,side,back,bottom}.png
  DangerousSteak_RP/textures/items/battle_horn.png      goat horn → bone horn, gold rim, red band
  DangerousSteak_RP/textures/entity/dogfight/animal_keeper.png
      plains villager + leather apron (the butcher's apron cut, re-tanned) + a bone on the bib

Run: python3 DangerousSteak/tools/make_vanilla_style_art.py
"""
import io
import urllib.request
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
RP = ROOT / "DangerousSteak_RP"
VANILLA = "https://raw.githubusercontent.com/Mojang/bedrock-samples/main/resource_pack/textures/"


def fetch(path):
    with urllib.request.urlopen(VANILLA + path) as r:
        return Image.open(io.BytesIO(r.read())).convert("RGBA")


def rgb(c, a=255):
    return ((c >> 16) & 255, (c >> 8) & 255, c & 255, a)


def stamp(img, x0, y0, rows, palette):
    for j, row in enumerate(rows):
        for i, ch in enumerate(row):
            if ch in palette:
                img.putpixel((x0 + i, y0 + j), rgb(palette[ch]))


# ---------- Kennel Table ----------
DARK = 0x3B2814  # dark oak frame
DARKER = 0x2A1B0C

BOOK = [
    "BPPPPSPPPPB",
    "BPLLPSPLLPB",
    "BPPPPSPPPPB",
    "BPLLLSLLLPB",
    "BPPPPSPPPPB",
    "BPLLPSPLPPB",
    "BPPPPSPPPPB",
    ".BBBBBBBBB.",
]
BOOK_COLORS = {"B": 0x7A2A1C, "P": 0xEDE3C8, "L": 0x9C8C72, "S": 0xC8B996}
BONE = ["W....W", ".WWWW.", "w....w"]
BONE_COLORS = {"W": 0xEAE4D0, "w": 0xC4BCA2}
BRUSH = ["bb..", "bb..", "..h.", "...h"]
BRUSH_COLORS = {"b": 0xD9C59A, "h": 0x7A4E2A}


def frame(base):
    """Cartography-table-like side: dark top edge, corner legs, plank panel."""
    img = base.copy()
    for x in range(16):
        img.putpixel((x, 0), rgb(DARKER))
        img.putpixel((x, 1), rgb(DARK))
        img.putpixel((x, 2), rgb(DARK))
        img.putpixel((x, 15), rgb(DARKER))
    for y in range(16):
        for x in (0, 1, 14, 15):
            img.putpixel((x, y), rgb(DARK if x in (1, 14) else DARKER))
    return img


def kennel_table():
    spruce = fetch("blocks/planks_spruce.png")
    big_oak = fetch("blocks/planks_big_oak.png")

    top = spruce.copy()
    for i in range(16):
        for p in ((i, 0), (i, 15), (0, i), (15, i)):
            top.putpixel(p, rgb(DARK))
    stamp(top, 1, 2, BOOK, BOOK_COLORS)
    stamp(top, 2, 11, BONE, BONE_COLORS)
    stamp(top, 10, 10, BRUSH, BRUSH_COLORS)

    front = frame(spruce)
    # hook, a hanging lead loop and a red collar on a second hook
    rope = {"r": 0x8B5A33, "R": 0xB07A48, "k": 0x6B6B6B}
    stamp(front, 4, 4, ["k...", "R...", "rR..", "r.r.", "r..r", "rrr."], rope)
    stamp(front, 9, 4, [".kk.", "CCCC", "C..C", "C..C", "CCCC", ".gg."], {"k": 0x6B6B6B, "C": 0xB02E26, "g": 0xE7BE3A})

    side = frame(spruce)
    for x in range(2, 14):
        side.putpixel((x, 9), rgb(DARK))  # shelf
    stamp(side, 5, 7, BONE[:2], BONE_COLORS)
    stamp(side, 10, 7, [".k", "kk"], {"k": 0x5A4632})  # small bag

    back = frame(spruce)
    bottom = big_oak.copy()

    out = RP / "textures/blocks"
    out.mkdir(parents=True, exist_ok=True)
    for name, img in (("top", top), ("front", front), ("side", side), ("back", back), ("bottom", bottom)):
        img.save(out / f"kennel_table_{name}.png")


# ---------- Battle Horn ----------
HORN_RAMP = {
    (163, 163, 147): 0xF3ECD6,
    (129, 126, 118): 0xDDD2B2,
    (102, 100, 96): 0xBFB291,
    (89, 89, 89): 0xA59977,
    (73, 72, 69): 0x4E4334,
    (67, 62, 61): 0x8A2F24,
    (54, 50, 50): 0x5C1E18,
    (55, 47, 47): 0x4A1813,
    (41, 39, 36): 0x2A0D0A,
}


def battle_horn():
    horn = fetch("items/goat_horn.png")
    out = Image.new("RGBA", (16, 16))
    for y in range(16):
        for x in range(16):
            p = horn.getpixel((x, y))
            if p[3]:
                out.putpixel((x, y), rgb(HORN_RAMP.get(p[:3], 0x8A2F24)))
    for y in range(4, 9):
        out.putpixel((1, y), rgb(0xC9971F))  # gold mouthpiece
    for x in range(2, 7):
        out.putpixel((x, 3), rgb(0xE7BE3A))
    for y in range(4, 8):
        if out.getpixel((5, y))[3]:
            out.putpixel((5, y), rgb(0xD2402F if y == 4 else 0xB3271D))  # war band
    for x, y in ((7, 9), (7, 10), (8, 10), (8, 11)):
        if out.getpixel((x, y))[3]:
            out.putpixel((x, y), rgb(0xB3271D))
    out.save(RP / "textures/items/battle_horn.png")


# ---------- Animal Keeper skin ----------
LEATHER = {"#": 0xA8784A, "+": 0x7E5531, "o": 0x5C3A1F}
STRAP = 0x4A2E17


def animal_keeper():
    base = fetch("entity/villager2/villager.png")
    clothes = fetch("entity/villager2/biomes/biome_plains.png")
    apron = fetch("entity/villager2/professions/butcher.tga")
    tanned = Image.new("RGBA", (64, 64))
    for y in range(30, 64):  # skip the butcher's headband (rows 10-13)
        for x in range(64):
            r, g, b, a = apron.getpixel((x, y))
            if not a:
                continue
            key = "#" if r > 200 else "+" if r > 120 else "o"
            color = STRAP if y in (54, 55) else LEATHER[key]
            tanned.putpixel((x, y), rgb(color))
    # a bone stitched on the bib (robe front: x 6..13, y 44..61; bib x 7..12)
    stamp(tanned, 7, 49, ["##..##", ".####.", "##..##"], {"#": 0xEAE4D0})
    tanned.putpixel((8, 51), rgb(0xC4BCA2))
    tanned.putpixel((11, 51), rgb(0xC4BCA2))
    skin = Image.alpha_composite(base, Image.alpha_composite(clothes, tanned))
    out = RP / "textures/entity/dogfight"
    out.mkdir(parents=True, exist_ok=True)
    skin.save(out / "animal_keeper.png")


if __name__ == "__main__":
    kennel_table()
    battle_horn()
    animal_keeper()
    print("wrote kennel table, battle horn and animal keeper textures")
