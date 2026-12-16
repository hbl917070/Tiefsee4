"""產生虛構的多幀灰階 DICOM；pydicom 僅在重建素材時需要。"""
from pathlib import Path

from pydicom.dataset import FileDataset, FileMetaDataset
from pydicom.uid import ExplicitVRLittleEndian, MultiFrameGrayscaleByteSecondaryCaptureImageStorage

HERE = Path(__file__).resolve().parent
output = HERE / "synthetic-multiframe-sc.dcm"
meta = FileMetaDataset()
meta.MediaStorageSOPClassUID = MultiFrameGrayscaleByteSecondaryCaptureImageStorage
meta.MediaStorageSOPInstanceUID = "2.25.100000000000000000000000000000011"
meta.TransferSyntaxUID = ExplicitVRLittleEndian
meta.ImplementationClassUID = "2.25.100000000000000000000000000000012"
dataset = FileDataset(str(output), {}, file_meta=meta, preamble=b"\0" * 128)
dataset.SOPClassUID = meta.MediaStorageSOPClassUID
dataset.SOPInstanceUID = meta.MediaStorageSOPInstanceUID
dataset.PatientName = "Synthetic^Test"
dataset.PatientID = "TEST-ONLY"
dataset.PatientBirthDate = ""
dataset.PatientSex = ""
dataset.StudyInstanceUID = "2.25.100000000000000000000000000000013"
dataset.StudyDate = "20240203"
dataset.StudyTime = "040506"
dataset.ReferringPhysicianName = ""
dataset.StudyID = "TEST"
dataset.AccessionNumber = ""
dataset.SeriesInstanceUID = "2.25.100000000000000000000000000000014"
dataset.Modality = "OT"
dataset.SeriesNumber = "1"
dataset.Laterality = "R"
dataset.ConversionType = "SYN"
dataset.InstanceNumber = "1"
dataset.PatientOrientation = ""
dataset.BurnedInAnnotation = "NO"
dataset.PresentationLUTShape = "IDENTITY"
dataset.RescaleIntercept = "0"
dataset.RescaleSlope = "1"
dataset.RescaleType = "US"
dataset.FrameIncrementPointer = [0x00181063]
dataset.FrameTime = "100"
dataset.Rows, dataset.Columns = 64, 96
dataset.SamplesPerPixel = 1
dataset.PhotometricInterpretation = "MONOCHROME2"
dataset.NumberOfFrames = "2"
dataset.BitsAllocated = dataset.BitsStored = 8
dataset.HighBit, dataset.PixelRepresentation = 7, 0
levels = (32, 128, 224, 224, 128, 32)
frame = bytes(levels[(y // 32) * 3 + x // 32] for y in range(64) for x in range(96))
dataset.PixelData = frame + bytes(255 - value for value in frame)
dataset.save_as(output, enforce_file_format=True)
