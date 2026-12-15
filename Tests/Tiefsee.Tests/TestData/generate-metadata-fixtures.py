"""建立不包含真實相機或位置資料的 EXIF、XMP 與 ICC 測試素材。"""
import argparse
import ctypes as C
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent


def run(*args):
    subprocess.run([str(arg) for arg in args], check=True)


class XyY(C.Structure):
    _fields_ = [("x", C.c_double), ("y", C.c_double), ("Y", C.c_double)]


class Primaries(C.Structure):
    _fields_ = [("Red", XyY), ("Green", XyY), ("Blue", XyY)]


def create_profiles(lcms_path, target):
    os.add_dll_directory(str(lcms_path.parent))
    lib = C.CDLL(str(lcms_path))
    lib.cmsBuildGamma.argtypes = [C.c_void_p, C.c_double]
    lib.cmsBuildGamma.restype = C.c_void_p
    lib.cmsCreateRGBProfile.argtypes = [C.POINTER(XyY), C.POINTER(Primaries), C.POINTER(C.c_void_p)]
    lib.cmsCreateRGBProfile.restype = C.c_void_p
    lib.cmsCreate_sRGBProfile.restype = C.c_void_p
    lib.cmsSaveProfileToFile.argtypes = [C.c_void_p, C.c_char_p]
    lib.cmsSaveProfileToFile.restype = C.c_int
    lib.cmsCloseProfile.argtypes = [C.c_void_p]
    lib.cmsFreeToneCurve.argtypes = [C.c_void_p]
    gamma = lib.cmsBuildGamma(None, 1.0)
    white = XyY(0.3127, 0.3290, 1.0)
    primaries = Primaries(XyY(0.64, 0.33, 1.0), XyY(0.30, 0.60, 1.0), XyY(0.15, 0.06, 1.0))
    curves = (C.c_void_p * 3)(gamma, gamma, gamma)
    profiles = [lib.cmsCreateRGBProfile(C.byref(white), C.byref(primaries), curves), lib.cmsCreate_sRGBProfile()]
    try:
        for name, profile in zip(("linear.icc", "srgb.icc"), profiles):
            if not profile or not lib.cmsSaveProfileToFile(profile, os.fsencode(target / name)):
                raise RuntimeError(f"無法建立 {name}")
    finally:
        for profile in profiles:
            if profile:
                lib.cmsCloseProfile(profile)
        lib.cmsFreeToneCurve(gamma)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--magick", required=True, type=Path)
    parser.add_argument("--exiftool", required=True, type=Path)
    parser.add_argument("--lcms", required=True, type=Path)
    args = parser.parse_args()

    exif = HERE / "metadata-exif.jpg"
    shutil.copyfile(HERE / "colors.jpg", exif)
    run(args.exiftool, "-overwrite_original", "-n", "-IFD0:Make=Test Make", "-IFD0:Model=Test Camera",
        "-ExifIFD:DateTimeOriginal=2024:02:03 04:05:06", "-IFD0:Orientation=6", "-ExifIFD:FNumber=2.8",
        "-ExifIFD:ExposureTime=1/125", "-GPS:GPSLatitude=12.5", "-GPS:GPSLatitudeRef=N",
        "-GPS:GPSLongitude=45.25", "-GPS:GPSLongitudeRef=E", "-GPS:GPSMapDatum=WGS-84", exif)
    xmp = HERE / "metadata-xmp.png"
    shutil.copyfile(HERE / "colors.png", xmp)
    run(args.exiftool, "-overwrite_original", "-n", "-XMP-tiff:Make=XMP Make", "-XMP-tiff:Model=XMP Camera",
        "-XMP-exif:DateTimeOriginal=2024:02:03 04:05:06", "-XMP-exif:FNumber=2.8",
        "-XMP-exif:ExposureTime=1/125", "-XMP-exif:GPSLatitude=12.5",
        "-XMP-exif:GPSLongitude=45.25", "-XMP-exif:GPSMapDatum=WGS-84", xmp)
    priority = HERE / "metadata-exif-xmp.jpg"
    shutil.copyfile(exif, priority)
    run(args.exiftool, "-overwrite_original", "-XMP-tiff:Make=Different XMP Make",
        "-XMP-tiff:Model=Different XMP Camera", "-XMP-exifEX:LensModel=XMP Lens", priority)
    with tempfile.TemporaryDirectory() as folder:
        temp = Path(folder)
        create_profiles(args.lcms, temp)
        run(args.magick, HERE / "colors.png", "-profile", temp / "linear.icc", HERE / "icc-linear.psd")
        # 獨立參考值：以 Little CMS profile 轉成 sRGB，方便人工查核，不作為測試的來源圖。
        run(args.magick, HERE / "colors.png", "-profile", temp / "linear.icc", "-profile", temp / "srgb.icc", temp / "srgb.png")
        run(args.magick, "identify", "-format", "reference sRGB: %[pixel:p{16,16}]\\n", temp / "srgb.png")


if __name__ == "__main__":
    main()
