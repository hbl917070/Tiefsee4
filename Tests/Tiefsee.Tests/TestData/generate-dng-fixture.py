"""產生自製 12-bit Bayer DNG；numpy／tifffile 僅供產生素材。"""
from pathlib import Path
import numpy as np
import tifffile

HERE = Path(__file__).resolve().parent
height, width = 128, 192
levels = ((3600, 400, 300), (300, 3400, 400), (350, 500, 3400),
          (3300, 3100, 400), (300, 3000, 3100), (3100, 350, 2800))
pixels = np.zeros((height, width), dtype=np.uint16)
for y in range(height):
    for x in range(width):
        rgb = levels[(y // 64) * 3 + x // 64]
        channel = ((0, 1), (1, 2))[y % 2][x % 2]
        pixels[y, x] = rgb[channel]

tags = [
    (271, "s", 0, "Synthetic", False),
    (272, "s", 0, "Synthetic Test", False),
    (33421, "H", 2, (2, 2), False),
    (33422, "B", 4, (0, 1, 1, 2), False),
    (50706, "B", 4, (1, 4, 0, 0), False),
    (50707, "B", 4, (1, 1, 0, 0), False),
    (50708, "s", 0, "Synthetic Test", False),
    (50713, "H", 2, (1, 1), False),
    (50714, "I", 1, 0, False),
    (50717, "I", 1, 4095, False),
    (50721, "2i", 9, (1, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1, 1), False),
    (50728, "2I", 3, (1, 1, 1, 1, 1, 1), False),
    (50778, "H", 1, 21, False),
]
tifffile.imwrite(HERE / "synthetic-bayer.dng", pixels, photometric=32803, metadata=None, extratags=tags)

# IFD0 是彩色 JPEG 預覽；SubIFD 是同樣的 Bayer RAW。預覽大於產品的 800 像素門檻。
preview = np.empty((800, 1200, 3), dtype=np.uint8)
for y in range(800):
    for x in range(1200):
        preview[y, x] = ((240, 30, 20), (20, 220, 40), (30, 50, 230),
                         (230, 210, 30), (20, 200, 210), (210, 30, 180))[(y // 400) * 3 + x // 400]
for name, rows_per_strip in (("synthetic-preview.dng", 800), ("synthetic-preview-strips.dng", 80)):
    with tifffile.TiffWriter(HERE / name) as writer:
        writer.write(preview, photometric="rgb", compression="jpeg", rowsperstrip=rows_per_strip,
                     subfiletype=1, subifds=1, metadata=None, extratags=[tags[0], tags[1], tags[4], tags[5], tags[6]])
        writer.write(pixels, photometric=32803, metadata=None, extratags=tags)
