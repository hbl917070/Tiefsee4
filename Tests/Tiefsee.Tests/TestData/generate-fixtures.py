"""以 Python 標準函式庫、ImageMagick 與 ExifTool 產生可散布的測試素材。"""
import argparse
import binascii
import struct
import subprocess
import tempfile
import zlib
from pathlib import Path

HERE = Path(__file__).resolve().parent
COLORS = ((240, 30, 20), (20, 220, 40), (30, 50, 230),
          (230, 210, 30), (20, 200, 210), (210, 30, 180))


def png_chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", binascii.crc32(kind + data) & 0xffffffff)


def make_png(path, alpha=False, layer=False, composite=False):
    rows = []
    for y in range(64):
        row = bytearray([0])
        for x in range(96):
            color = COLORS[(y // 32) * 3 + x // 32]
            if composite and x < 32 and y < 32:
                color = tuple((a * 127 + b * 128 + 127) // 255 for a, b in zip(color, (30, 50, 230)))
            if layer:
                row.extend((30, 50, 230) if x < 32 and y < 32 else (0, 0, 0))
                row.append(128 if x < 32 and y < 32 else 0)
            else:
                row.extend(color)
                if alpha:
                    row.append((255, 128, 0)[x // 32])
        rows.append(row)
    header = struct.pack(">IIBBBBB", 96, 64, 8, 6 if alpha or layer else 2, 0, 0, 0)
    path.write_bytes(b"\x89PNG\r\n\x1a\n" + png_chunk(b"IHDR", header) +
                     png_chunk(b"IDAT", zlib.compress(b"".join(rows), 9)) + png_chunk(b"IEND", b""))


def run(*args):
    subprocess.run([str(arg) for arg in args], check=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--magick", required=True, type=Path)
    parser.add_argument("--exiftool", required=True, type=Path)
    args = parser.parse_args()
    make_png(HERE / "colors.png")
    make_png(HERE / "colors-alpha.png", alpha=True)
    run(args.magick, HERE / "colors.png", "-sampling-factor", "4:4:4", "-quality", "100", HERE / "colors.jpg")
    run(args.magick, HERE / "colors.png", "-define", "webp:lossless=true", HERE / "colors.webp")
    run(args.magick, HERE / "colors-alpha.png", "-define", "webp:lossless=true", HERE / "colors-alpha.webp")
    run(args.magick, HERE / "colors.png", HERE / "colors.psd")
    for extension in ("bmp", "tif", "qoi", "jxl"):
        run(args.magick, HERE / "colors.png", HERE / f"colors.{extension}")
    with tempfile.TemporaryDirectory() as temp:
        merged = Path(temp) / "merged.png"
        layer = Path(temp) / "layer.png"
        make_png(merged, composite=True)
        make_png(layer, layer=True)
        run(args.magick, merged, HERE / "colors.png", layer, HERE / "layers.psd")
    for orientation, name in ((6, "colors-orient-6.png"), (2, "colors-orient-2.png")):
        target = HERE / name
        target.write_bytes((HERE / "colors.png").read_bytes())
        run(args.exiftool, "-overwrite_original", "-n", f"-Orientation={orientation}", target)


if __name__ == "__main__":
    main()
