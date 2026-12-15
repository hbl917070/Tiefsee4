"""產生 Adobe RGB 相容與 CMYK ICC 圖片；僅供開發時使用。"""
import argparse
import ctypes as C
import importlib.util
import os
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent


def run(*args):
    subprocess.run([str(arg) for arg in args], check=True)


def make_adobe_rgb_profile(lcms, output):
    sys.dont_write_bytecode = True
    spec = importlib.util.spec_from_file_location("fixtures", HERE / "generate-metadata-fixtures.py")
    fixtures = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(fixtures)
    fixtures.create_profiles(lcms, output.parent)
    os.add_dll_directory(str(lcms.parent))
    lib = C.CDLL(str(lcms))
    lib.cmsBuildGamma.argtypes = [C.c_void_p, C.c_double]
    lib.cmsBuildGamma.restype = C.c_void_p
    lib.cmsCreateRGBProfile.argtypes = [C.POINTER(fixtures.XyY), C.POINTER(fixtures.Primaries), C.POINTER(C.c_void_p)]
    lib.cmsCreateRGBProfile.restype = C.c_void_p
    lib.cmsSaveProfileToFile.argtypes = [C.c_void_p, C.c_char_p]
    lib.cmsSaveProfileToFile.restype = C.c_int
    lib.cmsCloseProfile.argtypes = [C.c_void_p]
    lib.cmsFreeToneCurve.argtypes = [C.c_void_p]
    curve = lib.cmsBuildGamma(None, 563 / 256)
    white = fixtures.XyY(0.3127, 0.3290, 1)
    primaries = fixtures.Primaries(fixtures.XyY(0.64, 0.33, 1), fixtures.XyY(0.21, 0.71, 1), fixtures.XyY(0.15, 0.06, 1))
    curves = (C.c_void_p * 3)(curve, curve, curve)
    profile = lib.cmsCreateRGBProfile(C.byref(white), C.byref(primaries), curves)
    try:
        if not profile or not lib.cmsSaveProfileToFile(profile, os.fsencode(output)):
            raise RuntimeError("無法建立 Adobe RGB 相容 profile")
    finally:
        if profile:
            lib.cmsCloseProfile(profile)
        lib.cmsFreeToneCurve(curve)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--magick", required=True, type=Path)
    parser.add_argument("--lcms", required=True, type=Path)
    parser.add_argument("--cmyk-profile", required=True, type=Path)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as folder:
        temp = Path(folder)
        adobe = temp / "adobe-compatible.icc"
        make_adobe_rgb_profile(args.lcms, adobe)
        # 色塊的數值指定為 Adobe RGB；不可先轉換而改變測試輸入。
        run(args.magick, HERE / "colors.png", "-profile", adobe, HERE / "icc-adobe-rgb.psd")
        run(args.magick, HERE / "colors.png", "-profile", temp / "srgb.icc", "-profile", args.cmyk_profile,
            "-sampling-factor", "1x1", "-quality", "100", HERE / "icc-cmyk.jpg")
        for name in ("icc-adobe-rgb.psd", "icc-cmyk.jpg"):
            reference = temp / (name + ".png")
            run(args.magick, f"{HERE / name}[0]", "-intent", "perceptual", "-profile", temp / "srgb.icc", reference)
            run(args.magick, "identify", "-format", name + " %[pixel:p{16,16}] %[pixel:p{48,16}] %[pixel:p{80,16}]\\n", reference)


if __name__ == "__main__":
    main()
