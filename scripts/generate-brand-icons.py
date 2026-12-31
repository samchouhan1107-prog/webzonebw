#!/usr/bin/env python3
"""Create platform app icons from the supplied WebZoneBW logo (stdlib only)."""

from __future__ import annotations

import json
import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "assets" / "image-MAHe2K62c6k.png"
WINDOWS_ICON = ROOT / "pc-cleaner-desktop" / "resources" / "icon.ico"
ANDROID_FOREGROUND = ROOT / "android-agent" / "app" / "src" / "main" / "res" / "drawable-nodpi" / "ic_launcher_foreground.png"
IOS_ICON_DIR = ROOT / "ios-agent" / "Assets.xcassets" / "AppIcon.appiconset"


def read_png(path: Path) -> tuple[int, int, list[bytes]]:
    data = path.read_bytes()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError(f"Not a PNG: {path}")
    offset = 8
    compressed = bytearray()
    width = height = bit_depth = color_type = interlace = None
    while offset < len(data):
        length = struct.unpack(">I", data[offset : offset + 4])[0]
        kind = data[offset + 4 : offset + 8]
        payload = data[offset + 8 : offset + 8 + length]
        offset += length + 12
        if kind == b"IHDR":
            width, height, bit_depth, color_type, _, _, interlace = struct.unpack(">IIBBBBB", payload)
        elif kind == b"IDAT":
            compressed.extend(payload)
        elif kind == b"IEND":
            break
    if bit_depth != 8 or color_type not in (2, 6) or interlace != 0:
        raise ValueError("Brand logo must be a non-interlaced 8-bit RGB or RGBA PNG")
    bpp = 3 if color_type == 2 else 4
    packed = zlib.decompress(compressed)
    stride = width * bpp
    rows: list[bytes] = []
    previous = bytearray(stride)
    pos = 0
    for _ in range(height):
        mode = packed[pos]
        pos += 1
        scan = bytearray(packed[pos : pos + stride])
        pos += stride
        for i in range(stride):
            a = scan[i - bpp] if i >= bpp else 0
            b = previous[i]
            c = previous[i - bpp] if i >= bpp else 0
            if mode == 1:
                scan[i] = (scan[i] + a) & 255
            elif mode == 2:
                scan[i] = (scan[i] + b) & 255
            elif mode == 3:
                scan[i] = (scan[i] + ((a + b) // 2)) & 255
            elif mode == 4:
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                predictor = a if pa <= pb and pa <= pc else b if pb <= pc else c
                scan[i] = (scan[i] + predictor) & 255
            elif mode != 0:
                raise ValueError(f"Unsupported PNG filter: {mode}")
        rows.append(bytes(scan))
        previous = scan
    return width, height, rows


def find_logo_bounds(width: int, height: int, rows: list[bytes]) -> tuple[int, int, int, int]:
    xs: list[int] = []
    ys: list[int] = []
    for y, row in enumerate(rows):
        for x in range(width):
            i = x * 3
            if min(row[i], row[i + 1], row[i + 2]) < 242:
                xs.append(x)
                ys.append(y)
    if not xs:
        raise ValueError("No logo content found in the supplied image")
    pad = max(2, round(max(max(xs) - min(xs), max(ys) - min(ys)) * 0.012))
    return max(0, min(xs) - pad), max(0, min(ys) - pad), min(width, max(xs) + pad + 1), min(height, max(ys) + pad + 1)


def png_bytes(size: int, source: tuple[int, int, list[bytes]], bounds: tuple[int, int, int, int]) -> bytes:
    src_w, _, rows = source
    left, top, right, bottom = bounds
    crop_w, crop_h = right - left, bottom - top
    target_w = max(1, round(size * 0.88))
    target_h = max(1, round(target_w * crop_h / crop_w))
    target_h = min(target_h, round(size * 0.88))
    target_w = max(1, round(target_h * crop_w / crop_h))
    x0, y0 = (size - target_w) // 2, (size - target_h) // 2
    raw = bytearray()
    for y in range(size):
        raw.append(0)
        for x in range(size):
            if x0 <= x < x0 + target_w and y0 <= y < y0 + target_h:
                sx = left + (x - x0 + 0.5) * crop_w / target_w - 0.5
                sy = top + (y - y0 + 0.5) * crop_h / target_h - 0.5
                sx0, sy0 = max(left, int(sx)), max(top, int(sy))
                sx1, sy1 = min(right - 1, sx0 + 1), min(bottom - 1, sy0 + 1)
                fx, fy = max(0, sx - sx0), max(0, sy - sy0)
                a, b = rows[sy0], rows[sy1]
                for channel in range(3):
                    c00, c10 = a[sx0 * 3 + channel], a[sx1 * 3 + channel]
                    c01, c11 = b[sx0 * 3 + channel], b[sx1 * 3 + channel]
                    top_value = c00 * (1 - fx) + c10 * fx
                    bottom_value = c01 * (1 - fx) + c11 * fx
                    raw.append(round(top_value * (1 - fy) + bottom_value * fy))
            else:
                raw.extend((255, 255, 255))

    def chunk(tag: bytes, payload: bytes) -> bytes:
        return struct.pack(">I", len(payload)) + tag + payload + struct.pack(">I", zlib.crc32(tag + payload) & 0xFFFFFFFF)

    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + chunk(b"IEND", b"")


def main() -> None:
    source = read_png(SOURCE)
    bounds = find_logo_bounds(*source)

    icon_sizes = [16, 24, 32, 48, 64, 128, 256]
    icon_pngs = [png_bytes(size, source, bounds) for size in icon_sizes]
    offset = 6 + 16 * len(icon_pngs)
    directory = bytearray(struct.pack("<HHH", 0, 1, len(icon_pngs)))
    for size, image in zip(icon_sizes, icon_pngs):
        edge = 0 if size == 256 else size
        directory.extend(struct.pack("<BBBBHHII", edge, edge, 0, 0, 1, 24, len(image), offset))
        offset += len(image)
    WINDOWS_ICON.parent.mkdir(parents=True, exist_ok=True)
    WINDOWS_ICON.write_bytes(bytes(directory) + b"".join(icon_pngs))

    ANDROID_FOREGROUND.parent.mkdir(parents=True, exist_ok=True)
    ANDROID_FOREGROUND.write_bytes(png_bytes(432, source, bounds))

    IOS_ICON_DIR.mkdir(parents=True, exist_ok=True)
    for stale in IOS_ICON_DIR.glob("AppIcon-[0-9]*.png"):
        stale.unlink()
    slots = [(20, 2), (20, 3), (29, 2), (29, 3), (40, 2), (40, 3), (60, 2), (60, 3), (20, 1), (29, 1), (40, 1), (76, 1), (76, 2), (83.5, 2)]
    images = []
    for points, scale in slots:
        px = round(points * scale)
        filename = f"AppIcon-{str(points).replace('.', '_')}pt-{scale}x.png"
        (IOS_ICON_DIR / filename).write_bytes(png_bytes(px, source, bounds))
        images.append({"filename": filename, "idiom": "universal", "scale": f"{scale}x", "size": f"{points}x{points}"})
    (IOS_ICON_DIR / "AppIcon-1024.png").write_bytes(png_bytes(1024, source, bounds))
    images.append({"filename": "AppIcon-1024.png", "idiom": "ios-marketing", "scale": "1x", "size": "1024x1024"})
    (IOS_ICON_DIR / "Contents.json").write_text(json.dumps({"images": images, "info": {"author": "xcode", "version": 1}}, indent=2) + "\n", encoding="utf-8")
    print(f"Used supplied brand logo: {SOURCE.relative_to(ROOT)}")
    print(f"Generated Windows icon: {WINDOWS_ICON.relative_to(ROOT)}")
    print(f"Generated Android launcher image: {ANDROID_FOREGROUND.relative_to(ROOT)}")
    print(f"Generated iOS AppIcon set: {IOS_ICON_DIR.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
