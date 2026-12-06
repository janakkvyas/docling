#!/usr/bin/env python3
"""Generates the launcher icon of the app from one geometry.

A gold lotus of seven petals on a deep maroon field. Writes into app/src/main/res/:

  drawable/ic_launcher_background.xml   maroon, with a soft radial glow
  drawable/ic_launcher_foreground.xml   the lotus (also the splash image)
  drawable/ic_launcher_monochrome.xml   the same lotus as a single-colour mask (Android 13 themed icons)
  mipmap-anydpi-v26/ic_launcher.xml, ic_launcher_round.xml
  mipmap-*dpi/ic_launcher.png, ic_launcher_round.png    rasterised for Android 7.x (no adaptive icons)

Petals that lie behind another petal are cut back by a hairline gap (nested clip-paths whose holes are the front
petals, grown by GAP), so the gaps show the real background in every layer and also in the monochrome mask.

Usage (from android/):  python3 -I tools/make_icon.py [--preview OUT.png]
"""

from __future__ import annotations

import argparse
import math
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

RES = Path(__file__).resolve().parent.parent / "app" / "src" / "main" / "res"

SIZE = 108.0  # adaptive icon canvas, dp
CENTER = (54.0, 54.0)
GAP = 1.5  # dp of background left visible around a petal that lies in front of another

MAROON_CENTER = "#7E1A26"
MAROON_EDGE = "#4A0710"
GOLD_LIGHT = "#F7D98A"
GOLD = "#E3B04B"
GOLD_DARK = "#C08A2A"
GOLD_DEEP = "#A8731D"

BASE = (54.0, 73.0)  # where all petals spring from


@dataclass(frozen=True)
class Petal:
    angle: float  # degrees from vertical, positive to the right
    length: float
    width: float  # half-width at the widest point
    color: str
    back: float = 0.0  # how far behind BASE the petal starts (to tuck its foot under the front petals)

    def axis(self) -> tuple[tuple[float, float], tuple[float, float]]:
        a = math.radians(self.angle)
        u = (math.sin(a), -math.cos(a))  # towards the tip
        n = (math.cos(a), math.sin(a))  # to the petal's right
        return u, n

    def curves(self, grow: float = 0.0) -> list[tuple[tuple[float, float], ...]]:
        """Two cubic Béziers (right side base→tip, left side tip→base); `grow` enlarges the outline evenly."""
        u, n = self.axis()
        start = self.back + grow
        length = self.length + start + grow
        width = self.width + grow
        bx, by = BASE[0] - start * u[0], BASE[1] - start * u[1]

        def p(along: float, side: float) -> tuple[float, float]:
            return (bx + along * length * u[0] + side * n[0], by + along * length * u[1] + side * n[1])

        base, tip = p(0, 0), p(1, 0)
        r1, r2 = p(0.18, width * 1.25), p(0.80, width * 0.95)
        l2, l1 = p(0.80, -width * 0.95), p(0.18, -width * 1.25)
        return [(base, r1, r2, tip), (tip, l2, l1, base)]


# Back to front. Every petal is cut by the gap around each petal drawn after it.
PETALS = [
    Petal(-74, 25, 7.6, GOLD_DEEP, back=1),
    Petal(74, 25, 7.6, GOLD_DEEP, back=1),
    Petal(-49, 31, 8.4, GOLD_DARK, back=1),
    Petal(49, 31, 8.4, GOLD_DARK, back=1),
    Petal(-23, 36, 9.0, GOLD, back=1),
    Petal(23, 36, 9.0, GOLD, back=1),
    Petal(0, 41, 9.8, GOLD_LIGHT),
]

# The stand: a shallow crescent under the flower.
STAND = [((35.0, 76.0), (54.0, 86.0), (73.0, 76.0)), ((73.0, 76.0), (54.0, 80.5), (35.0, 76.0))]
STAND_COLOR = GOLD
# A bindu above the central petal.
BINDU = ((54.0, 24.5), 2.3, GOLD_LIGHT)


def fmt(v: float) -> str:
    s = f"{v:.2f}".rstrip("0").rstrip(".")
    return s if s != "-0" else "0"


def pt(p: tuple[float, float]) -> str:
    return f"{fmt(p[0])},{fmt(p[1])}"


def cubic_path(curves) -> str:
    out = [f"M{pt(curves[0][0])}"]
    for c in curves:
        out.append(f"C{pt(c[1])} {pt(c[2])} {pt(c[3])}")
    return "".join(out) + "Z"


def quad_path(curves) -> str:
    out = [f"M{pt(curves[0][0])}"]
    for c in curves:
        out.append(f"Q{pt(c[1])} {pt(c[2])}")
    return "".join(out) + "Z"


def circle_path(c: tuple[float, float], r: float) -> str:
    x, y = c
    return f"M{fmt(x - r)},{fmt(y)}A{fmt(r)},{fmt(r)} 0 1,1 {fmt(x + r)},{fmt(y)}A{fmt(r)},{fmt(r)} 0 1,1 {fmt(x - r)},{fmt(y)}Z"


def flatten_cubic(c, steps: int = 48) -> list[tuple[float, float]]:
    (x0, y0), (x1, y1), (x2, y2), (x3, y3) = c
    pts = []
    for i in range(steps + 1):
        t = i / steps
        mt = 1 - t
        pts.append((
            mt**3 * x0 + 3 * mt * mt * t * x1 + 3 * mt * t * t * x2 + t**3 * x3,
            mt**3 * y0 + 3 * mt * mt * t * y1 + 3 * mt * t * t * y2 + t**3 * y3,
        ))
    return pts


def flatten_quad(c, steps: int = 48) -> list[tuple[float, float]]:
    (x0, y0), (x1, y1), (x2, y2) = c
    return [((1 - t) ** 2 * x0 + 2 * (1 - t) * t * x1 + t * t * x2, (1 - t) ** 2 * y0 + 2 * (1 - t) * t * y1 + t * t * y2)
            for t in (i / steps for i in range(steps + 1))]


def polygon(curves) -> list[tuple[float, float]]:
    pts: list[tuple[float, float]] = []
    for c in curves:
        pts.extend((flatten_cubic if len(c) == 4 else flatten_quad)(c))
    return pts


def signed_area(pts) -> float:
    return 0.5 * sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(pts, pts[1:] + pts[:1]))


def reversed_curves(curves):
    return [tuple(reversed(c)) for c in reversed(curves)]


RECT = "M0,0H108V108H0Z"  # clockwise on screen: positive area in y-down coordinates


def hole_clip(petal: Petal) -> str:
    """Clip path = whole canvas minus `petal` grown by GAP (non-zero winding: the hole runs the other way)."""
    curves = petal.curves(grow=GAP)
    if signed_area(polygon(curves)) > 0:  # same orientation as RECT: reverse it to cut a hole
        curves = reversed_curves(curves)
    return RECT + cubic_path(curves)


# --------------------------------------------------------------------------------------------------------------
# Vector drawables
# --------------------------------------------------------------------------------------------------------------

HEADER = '<?xml version="1.0" encoding="utf-8"?>\n<!-- Generated by android/tools/make_icon.py; edit the script, not this file. -->\n'


def flower_xml(mono: bool) -> str:
    lines = []
    for i, petal in enumerate(PETALS):
        color = "#FFFFFFFF" if mono else petal.color
        fronts = PETALS[i + 1:]
        indent = "    "
        opened = 0
        for front in fronts:
            lines.append(f'{indent}<group>\n{indent}    <clip-path android:pathData="{hole_clip(front)}" />')
            indent += "    "
            opened += 1
        lines.append(f'{indent}<path android:fillColor="{color}" android:pathData="{cubic_path(petal.curves())}" />')
        for _ in range(opened):
            indent = indent[:-4]
            lines.append(f"{indent}</group>")
    stand_color = "#FFFFFFFF" if mono else STAND_COLOR
    lines.append(f'    <path android:fillColor="{stand_color}" android:pathData="{quad_path(STAND)}" />')
    (c, r, color) = BINDU
    lines.append(f'    <path android:fillColor="{"#FFFFFFFF" if mono else color}" android:pathData="{circle_path(c, r)}" />')
    return (HEADER + '<vector xmlns:android="http://schemas.android.com/apk/res/android"\n'
            '    android:width="108dp"\n    android:height="108dp"\n'
            '    android:viewportWidth="108"\n    android:viewportHeight="108">\n'
            + "\n".join(lines) + "\n</vector>\n")


def background_xml() -> str:
    return (HEADER + '<vector xmlns:android="http://schemas.android.com/apk/res/android"\n'
            '    xmlns:aapt="http://schemas.android.com/aapt"\n'
            '    android:width="108dp"\n    android:height="108dp"\n'
            '    android:viewportWidth="108"\n    android:viewportHeight="108">\n'
            '    <path android:pathData="M0,0H108V108H0Z">\n'
            '        <aapt:attr name="android:fillColor">\n'
            '            <gradient\n'
            '                android:type="radial"\n'
            '                android:centerX="54"\n                android:centerY="50"\n'
            '                android:gradientRadius="76"\n'
            f'                android:startColor="{MAROON_CENTER}"\n'
            f'                android:endColor="{MAROON_EDGE}" />\n'
            '        </aapt:attr>\n'
            '    </path>\n'
            '</vector>\n')


ADAPTIVE = (HEADER + '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
            '    <background android:drawable="@drawable/ic_launcher_background" />\n'
            '    <foreground android:drawable="@drawable/ic_launcher_foreground" />\n'
            '    <monochrome android:drawable="@drawable/ic_launcher_monochrome" />\n'
            '</adaptive-icon>\n')


# --------------------------------------------------------------------------------------------------------------
# Raster rendering (legacy icons and preview), supersampled
# --------------------------------------------------------------------------------------------------------------

def hex_rgba(color: str) -> tuple[int, int, int, int]:
    c = color.lstrip("#")
    if len(c) == 8:
        return int(c[2:4], 16), int(c[4:6], 16), int(c[6:8], 16), int(c[0:2], 16)
    return int(c[0:2], 16), int(c[2:4], 16), int(c[4:6], 16), 255


def mask_of(pts, scale: float, px: int) -> Image.Image:
    m = Image.new("L", (px, px), 0)
    ImageDraw.Draw(m).polygon([(x * scale, y * scale) for x, y in pts], fill=255)
    return m


def render_background(px: int) -> Image.Image:
    scale = px / SIZE
    yy, xx = np.mgrid[0:px, 0:px].astype(np.float64) / scale
    t = np.clip(np.hypot(xx - 54.0, yy - 50.0) / 76.0, 0, 1)[..., None]
    a = np.array(hex_rgba(MAROON_CENTER)[:3], dtype=np.float64)
    b = np.array(hex_rgba(MAROON_EDGE)[:3], dtype=np.float64)
    rgb = (a * (1 - t) + b * t).round().astype(np.uint8)
    alpha = np.full((px, px, 1), 255, dtype=np.uint8)
    return Image.fromarray(np.concatenate([rgb, alpha], axis=2), "RGBA")


def render_flower(px: int, mono: bool = False) -> Image.Image:
    scale = px / SIZE
    img = Image.new("RGBA", (px, px), (0, 0, 0, 0))
    for i, petal in enumerate(PETALS):
        m = mask_of(polygon(petal.curves()), scale, px)
        for front in PETALS[i + 1:]:
            hole = mask_of(polygon(front.curves(grow=GAP)), scale, px)
            m = Image.composite(Image.new("L", (px, px), 0), m, hole)
        color = (255, 255, 255, 255) if mono else hex_rgba(petal.color)
        img.paste(Image.new("RGBA", (px, px), color), (0, 0), m)
    stand = mask_of(polygon(STAND), scale, px)
    img.paste(Image.new("RGBA", (px, px), (255, 255, 255, 255) if mono else hex_rgba(STAND_COLOR)), (0, 0), stand)
    (cx, cy), r, color = BINDU
    dot = Image.new("L", (px, px), 0)
    ImageDraw.Draw(dot).ellipse([(cx - r) * scale, (cy - r) * scale, (cx + r) * scale, (cy + r) * scale], fill=255)
    img.paste(Image.new("RGBA", (px, px), (255, 255, 255, 255) if mono else hex_rgba(color)), (0, 0), dot)
    return img


def render_adaptive(px: int, shape: str) -> Image.Image:
    """The icon as a launcher shows it: background + foreground, cut to `shape` over the central 72 dp."""
    ss = 8
    big = px * ss
    full = int(round(big * SIZE / 72.0))  # the 108 dp canvas, so that its central 72 dp fill `big`
    layer = render_background(full)
    layer.alpha_composite(render_flower(full))
    off = (full - big) // 2
    visible = layer.crop((off, off, off + big, off + big))
    m = Image.new("L", (big, big), 0)
    d = ImageDraw.Draw(m)
    if shape == "circle":
        d.ellipse([0, 0, big - 1, big - 1], fill=255)
    elif shape == "rounded":
        d.rounded_rectangle([0, 0, big - 1, big - 1], radius=big * 0.18, fill=255)
    else:
        d.rectangle([0, 0, big - 1, big - 1], fill=255)
    out = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    out.paste(visible, (0, 0), m)
    return out.resize((px, px), Image.LANCZOS)


def legacy_icon(px: int, shape: str) -> Image.Image:
    """Pre-Android-8 launcher icon: the shape at 44/48 of the canvas, centred, transparent margin."""
    inner = int(round(px * 44 / 48))
    icon = render_adaptive(inner, shape)
    out = Image.new("RGBA", (px, px), (0, 0, 0, 0))
    off = (px - inner) // 2
    out.alpha_composite(icon, (off, off))
    return out


DENSITIES = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--preview", type=Path, help="also write a preview sheet to this PNG")
    args = parser.parse_args()

    (RES / "drawable").mkdir(parents=True, exist_ok=True)
    (RES / "mipmap-anydpi-v26").mkdir(parents=True, exist_ok=True)
    (RES / "drawable" / "ic_launcher_background.xml").write_text(background_xml(), encoding="utf-8")
    (RES / "drawable" / "ic_launcher_foreground.xml").write_text(flower_xml(mono=False), encoding="utf-8")
    (RES / "drawable" / "ic_launcher_monochrome.xml").write_text(flower_xml(mono=True), encoding="utf-8")
    for name in ("ic_launcher.xml", "ic_launcher_round.xml"):
        (RES / "mipmap-anydpi-v26" / name).write_text(ADAPTIVE, encoding="utf-8")
    for density, px in DENSITIES.items():
        folder = RES / f"mipmap-{density}"
        folder.mkdir(parents=True, exist_ok=True)
        legacy_icon(px, "rounded").save(folder / "ic_launcher.png", optimize=True)
        legacy_icon(px, "circle").save(folder / "ic_launcher_round.png", optimize=True)

    if args.preview:
        tile = 256
        sheet = Image.new("RGBA", (tile * 5 + 60, tile + 20), (235, 235, 235, 255))
        sheet.alpha_composite(render_adaptive(tile, "circle"), (10, 10))
        sheet.alpha_composite(render_adaptive(tile, "rounded"), (tile + 20, 10))
        sheet.alpha_composite(render_adaptive(tile, "square"), (2 * tile + 30, 10))
        mono = Image.new("RGBA", (tile, tile), (60, 70, 90, 255))
        ss = render_flower(tile * 4 * 108 // 72, mono=True)
        off = (ss.width - tile * 4) // 2
        mono.alpha_composite(ss.crop((off, off, off + tile * 4, off + tile * 4)).resize((tile, tile), Image.LANCZOS))
        sheet.alpha_composite(mono, (3 * tile + 40, 10))
        sheet.alpha_composite(legacy_icon(48, "rounded").resize((tile, tile), Image.NEAREST), (4 * tile + 50, 10))
        args.preview.parent.mkdir(parents=True, exist_ok=True)
        sheet.save(args.preview)


if __name__ == "__main__":
    main()
