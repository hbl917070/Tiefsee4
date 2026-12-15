"""從現有自製色塊產生其他格式；不修改原本的素材。"""
import argparse
import binascii
import struct
import subprocess
import zlib
from pathlib import Path

HERE = Path(__file__).resolve().parent


def make_grayscale_samples():
    gray = (32, 128, 224, 224, 128, 32)
    pixels = bytes(gray[(y // 32) * 3 + x // 32] for y in range(64) for x in range(96))
    (HERE / "blocks.pgm").write_bytes(b"P5\n96 64\n255\n" + pixels)
    # PBM 的 1 是黑色，每列 96 像素可整除為 12 個 bytes。
    rows = bytes(0xff if ((y // 32) * 3 + byte // 4) % 2 else 0 for y in range(64) for byte in range(12))
    (HERE / "blocks.pbm").write_bytes(b"P4\n96 64\n" + rows)


def make_apng(late=False):
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", binascii.crc32(kind + data) & 0xffffffff)

    def pixels(rgb):
        return zlib.compress((b"\0" + bytes(rgb) * 32) * 24, 9)

    def control(sequence, delay):
        return struct.pack(">IIIIIHHBB", sequence, 32, 24, 0, 0, delay, 1000, 0, 0)

    data = b"\x89PNG\r\n\x1a\n"
    data += chunk(b"IHDR", struct.pack(">IIBBBBB", 32, 24, 8, 2, 0, 0, 0))
    if late:
        # 在動畫標記前放入合法文字區塊，確保辨識需要讀過前 100 bytes。
        data += chunk(b"tEXt", b"Comment\0" + b"x" * 1024)
    data += chunk(b"acTL", struct.pack(">II", 2, 3))
    data += chunk(b"fcTL", control(0, 100))
    data += chunk(b"IDAT", pixels((240, 30, 20)))
    data += chunk(b"fcTL", control(1, 200))
    data += chunk(b"fdAT", struct.pack(">I", 2) + pixels((30, 50, 230)))
    data += chunk(b"IEND", b"")
    (HERE / ("animation-late.apng" if late else "animation.apng")).write_bytes(data)


def make_svg():
    colors = ("#f01e14", "#14dc28", "#1e32e6", "#e6d21e", "#14c8d2", "#d21eb4")
    rectangles = [f'<rect x="{i % 3 * 32}" y="{i // 3 * 32}" width="32" height="32" fill="{color}"/>'
                  for i, color in enumerate(colors)]
    (HERE / "colors.svg").write_text('<svg xmlns="http://www.w3.org/2000/svg" width="96" height="64">' +
                                     "".join(rectangles) + "</svg>\n", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--magick", required=True, type=Path)
    args = parser.parse_args()
    source = HERE / "colors.png"
    make_grayscale_samples()
    make_apng()
    make_apng(late=True)
    make_svg()
    for extension in ("psb", "pcx", "ppm", "tga", "miff", "xpm", "jp2"):
        subprocess.run([str(args.magick), str(source), str(HERE / f"colors.{extension}")], check=True)
    subprocess.run([str(args.magick), str(source), f"JP2:{HERE / 'colors.jpf'}"], check=True)
    subprocess.run([str(args.magick), str(source), "-quality", "100", "-define", "heic:lossless=true",
                    str(HERE / "colors.avif")], check=True)
    subprocess.run([str(args.magick), str(source), "-define", "dds:compression=none",
                    str(HERE / "colors.dds")], check=True)
    for extension in ("gif", "webp"):
        subprocess.run([str(args.magick), "-delay", "10", "-size", "32x24", "xc:rgb(240,30,20)",
                        "-delay", "20", "-size", "32x24", "xc:rgb(30,50,230)", "-loop", "3",
                        str(HERE / f"animation.{extension}")], check=True)
    subprocess.run([str(args.magick), "-delay", "10", "-size", "32x24", "xc:rgb(240,30,20)",
                    "-delay", "20", "-size", "32x24", "xc:rgb(30,50,230)", "-loop", "3",
                    f"AVIF:{HERE / 'animation.avifs'}"], check=True)
    subprocess.run([str(args.magick), "-delay", "10", "-size", "32x24", "xc:rgb(240,30,20)",
                    "-delay", "20", "-size", "32x24", "xc:rgb(30,50,230)", "-loop", "4",
                    str(HERE / "animation-loop4.gif")], check=True)


if __name__ == "__main__":
    main()
