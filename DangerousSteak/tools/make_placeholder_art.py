#!/usr/bin/env python3
"""Placeholder textures for the Dangerous Steak addon (no dependencies).

Writes only files that don't exist yet, so real art dropped into
DangerousSteak_RP/textures/items/ is never overwritten. Pass --force to redraw everything.

  textures/items/dangerous_steak.png        16x16
  textures/items/<color>_collar.png         16x16, one per dye color
  textures/particle/dogfight_skull.png      8x8 skull bubble over enraged dogs
  pack_icon.png (both packs)                64x64, the steak at 4x

Run: python3 DangerousSteak/tools/make_placeholder_art.py [--force]
"""
import struct
import sys
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RP = ROOT / "DangerousSteak_RP"
BP = ROOT / "DangerousSteak_BP"
FORCE = "--force" in sys.argv

DYES = {
    "white": 0xF9FFFE,
    "orange": 0xF9801D,
    "magenta": 0xC74EBD,
    "light_blue": 0x3AB3DA,
    "yellow": 0xFED83D,
    "lime": 0x80C71F,
    "pink": 0xF38BAA,
    "gray": 0x474F52,
    "light_gray": 0x9D9D97,
    "cyan": 0x169C9C,
    "purple": 0x8932B8,
    "blue": 0x3C44AA,
    "brown": 0x835432,
    "green": 0x5E7C16,
    "red": 0xB02E26,
    "black": 0x1D1D21,
}


def png(width, height, pixels):
    """pixels: list of rows of (r, g, b, a)."""
    raw = b"".join(b"\x00" + b"".join(struct.pack("4B", *p) for p in row) for row in pixels)

    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)

    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(raw, 9))
        + chunk(b"IEND", b"")
    )


def rgba(color, alpha=255):
    return ((color >> 16) & 255, (color >> 8) & 255, color & 255, alpha)


def shade(color, factor):
    r, g, b, _ = rgba(color)
    return (min(255, int(r * factor)) << 16) | (min(255, int(g * factor)) << 8) | min(255, int(b * factor))


def from_map(rows, palette):
    return [[rgba(palette[c]) if c in palette else (0, 0, 0, 0) for c in row] for row in rows]


def save(path, width, height, pixels):
    if path.exists() and not FORCE:
        print(f"keep   {path.relative_to(ROOT)}")
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(png(width, height, pixels))
    print(f"write  {path.relative_to(ROOT)}")


STEAK = [
    "................",
    "................",
    ".....OOOOO......",
    "...OOLMMMMOO....",
    "..OLLMMFMMMMO...",
    "..OLMMMMMMGMMO..",
    ".OLMGGMMMMMMMMO.",
    ".OLMMGMMMFMMMMO.",
    ".OMMMMMMMMMGGMO.",
    "..OMMFMMMMMMGMMO",
    "..OMMMMMGMMMMMDO",
    "...OMMMMGGMMMDO.",
    "....OODMMMMDDO..",
    "......OOOOOOO...",
    "................",
    "................",
]
STEAK_PALETTE = {
    "O": 0x3E1F0E,  # outline
    "L": 0xB0683E,  # lit edge
    "M": 0x8E4A28,  # meat
    "D": 0x6A3419,  # shadow
    "F": 0xE6D2AE,  # fat
    "G": 0x5F8A2E,  # rot
}

SKULL = [
    "..XXXX..",
    ".XWWWWX.",
    "XWWWWWWX",
    "XKKWWKKX",
    "XKKWWKKX",
    ".XWWWWX.",
    "..WXWX..",
    "..XXXX..",
]
SKULL_PALETTE = {"X": 0x2B2B2B, "W": 0xEDE8DA, "K": 0x111111}


def collar(color):
    """A ring of the dye color with a shaded bottom, a dark rim, a buckle and a gold tag."""
    img = [[(0, 0, 0, 0)] * 16 for _ in range(16)]
    cx, cy = 7.5, 7.0
    rim = shade(color, 0.45) if color != DYES["black"] else 0x050507
    for y in range(16):
        for x in range(16):
            dx, dy = (x - cx) / 6.6, (y - cy) / 5.6
            ix, iy = (x - cx) / 4.4, (y - cy) / 3.4
            outer = dx * dx + dy * dy
            inner = ix * ix + iy * iy
            if outer <= 1.0 and inner >= 1.0:
                edge = outer > 0.78 or inner < 1.25
                c = rim if edge else (shade(color, 1.12) if y < cy - 1 else shade(color, 0.85) if y > cy + 1 else color)
                img[y][x] = rgba(c)
    for y, row in ((5, "BBB"), (6, "BKB"), (7, "BKB"), (8, "BBB")):  # buckle on the right side
        for i, ch in enumerate(row):
            img[y][12 + i] = rgba(0x8A8A8A if ch == "B" else 0x3A3A3A)
    for y, row in ((12, ".gg."), (13, "gGGg"), (14, "gGGg"), (15, ".gg.")):  # name tag
        for i, ch in enumerate(row):
            if ch != ".":
                img[y][6 + i] = rgba(0xFCE36C if ch == "G" else 0xB8860B)
    return img


def scaled(pixels, factor):
    return [[p for p in row for _ in range(factor)] for row in pixels for _ in range(factor)]


def main():
    steak = from_map(STEAK, STEAK_PALETTE)
    save(RP / "textures/items/dangerous_steak.png", 16, 16, steak)
    for name, color in DYES.items():
        save(RP / f"textures/items/{name}_collar.png", 16, 16, collar(color))
    save(RP / "textures/particle/dogfight_skull.png", 8, 8, from_map(SKULL, SKULL_PALETTE))
    icon = scaled(steak, 4)
    save(RP / "pack_icon.png", 64, 64, icon)
    save(BP / "pack_icon.png", 64, 64, icon)


if __name__ == "__main__":
    main()
