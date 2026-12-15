"""產生額外科學、HDR、點陣及多幀樣本；pydicom 僅在產生時需要。"""
import argparse
import datetime
import subprocess
from pathlib import Path

from pydicom.dataset import FileDataset, FileMetaDataset
from pydicom.uid import ExplicitVRLittleEndian, SecondaryCaptureImageStorage

HERE = Path(__file__).resolve().parent


def make_dicom():
    meta = FileMetaDataset()
    meta.MediaStorageSOPClassUID = SecondaryCaptureImageStorage
    meta.MediaStorageSOPInstanceUID = "2.25.100000000000000000000000000000001"
    meta.TransferSyntaxUID = ExplicitVRLittleEndian
    meta.ImplementationClassUID = "2.25.100000000000000000000000000000002"
    dataset = FileDataset(str(HERE / "synthetic-multiframe.dcm"), {}, file_meta=meta, preamble=b"\0" * 128)
    dataset.SOPClassUID = meta.MediaStorageSOPClassUID
    dataset.SOPInstanceUID = meta.MediaStorageSOPInstanceUID
    dataset.Modality = "OT"
    dataset.PatientName = "Synthetic^Test"
    dataset.PatientID = "TEST-ONLY"
    dataset.StudyDate = datetime.date(2024, 2, 3).strftime("%Y%m%d")
    dataset.Rows, dataset.Columns = 64, 96
    dataset.SamplesPerPixel = 1
    dataset.PhotometricInterpretation = "MONOCHROME2"
    dataset.NumberOfFrames = "2"
    dataset.BitsAllocated = dataset.BitsStored = 8
    dataset.HighBit, dataset.PixelRepresentation = 7, 0
    levels = (32, 128, 224, 224, 128, 32)
    frame = bytes(levels[(y // 32) * 3 + x // 32] for y in range(64) for x in range(96))
    dataset.PixelData = frame + bytes(255 - value for value in frame)
    dataset.save_as(dataset.filename, enforce_file_format=True)
    dataset.NumberOfFrames = "1"
    dataset.PixelData = frame
    dataset.save_as(str(HERE / "synthetic-single.dcm"), enforce_file_format=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--magick", required=True, type=Path)
    args = parser.parse_args()
    source = HERE / "colors.png"
    for extension in ("hdr", "pfm", "exr", "ico"):
        subprocess.run([str(args.magick), str(source), str(HERE / f"colors.{extension}")], check=True)
    for extension in ("fits", "otb"):
        input_file = HERE / ("blocks.pgm" if extension == "fits" else "blocks.pbm")
        subprocess.run([str(args.magick), str(input_file), str(HERE / f"blocks.{extension}")], check=True)
    subprocess.run([str(args.magick), "-delay", "10", "-size", "32x24", "xc:rgb(240,30,20)",
                    "-delay", "20", "-size", "32x24", "xc:rgb(30,50,230)", "-loop", "3",
                    str(HERE / "animation.mng")], check=True)
    make_dicom()


if __name__ == "__main__":
    main()
