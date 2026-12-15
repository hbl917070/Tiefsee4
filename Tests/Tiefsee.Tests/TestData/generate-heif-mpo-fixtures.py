"""產生小型 HEIC／MPO 樣本；Pillow 與 pillow-heif 僅在產生時需要。"""
from pathlib import Path

from PIL import Image, ImageOps
import pillow_heif

HERE = Path(__file__).resolve().parent
pillow_heif.register_heif_opener()
with Image.open(HERE / "colors.png") as image:
    first = image.convert("RGB")
    second = ImageOps.invert(first)
    first.save(HERE / "colors.heic", quality=100)
    first.save(HERE / "multiframe.heic", quality=100, save_all=True, append_images=[second])
    first.save(HERE / "multiframe.mpo", format="MPO", quality=100, subsampling=0,
               save_all=True, append_images=[second])
