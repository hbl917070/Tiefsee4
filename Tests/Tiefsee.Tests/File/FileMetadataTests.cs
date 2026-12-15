using Tiefsee;

namespace Tiefsee.Tests.FileMetadata;

[TestClass]
public sealed class FileMetadataTests {
    private static string Fixture(string name) => Path.Combine(AppContext.BaseDirectory, "TestData", name);

    private static void AssertMetadata(FileMetadataResult result, string group, string name, string value) {
        Assert.IsTrue(result.data.Any(item => item.group == group && item.name == name && item.value == value),
            $"找不到 {group}/{name}={value}；實際：{string.Join(", ", result.data.Where(item => item.name == name).Select(item => $"{item.group}={item.value}"))}");
    }

    // 驗證 JPEG 內的拍攝時間、方向、曝光和虛構 GPS 資料可經產品服務讀取。
    [TestMethod]
    public void JpegExifReturnsCameraExposureOrientationAndGps() {
        var result = new FileMetadataService().GetMetadata(Fixture("metadata-exif.jpg"), 1000);
        Assert.AreEqual("1", result.code);
        AssertMetadata(result, "Exif IFD0", "Make", "Test Make");
        AssertMetadata(result, "Exif IFD0", "Model", "Test Camera");
        AssertMetadata(result, "Exif IFD0", "Orientation", "90°");
        AssertMetadata(result, "Exif SubIFD", "Date/Time Original", "2024-02-03 04:05:06");
        AssertMetadata(result, "Exif SubIFD", "F-Number", "f/2.8");
        AssertMetadata(result, "Exif SubIFD", "Exposure Time", "1/125 sec");
        AssertMetadata(result, "GPS", "GPS Latitude Ref", "N");
        AssertMetadata(result, "GPS", "GPS Longitude Ref", "E");
        AssertMetadata(result, "GPS", "GPS Map Datum", "WGS-84");
        Assert.IsTrue(result.data.Any(item => item.group == "GPS" && item.name == "GPS Latitude" && item.value.Contains("12") && item.value.Contains("30")));
        Assert.IsTrue(result.data.Any(item => item.group == "GPS" && item.name == "GPS Longitude" && item.value.Contains("45") && item.value.Contains("15")));
    }

    // 驗證 PNG 沒有一般 EXIF 時，XMP 相機資訊與虛構 GPS 會轉為資訊面板使用的欄位。
    [TestMethod]
    public void PngXmpSuppliesCameraExposureAndGpsFallback() {
        var result = new FileMetadataService().GetMetadata(Fixture("metadata-xmp.png"), 1000);
        AssertMetadata(result, "XMP", "Make", "XMP Make");
        AssertMetadata(result, "XMP", "Model", "XMP Camera");
        AssertMetadata(result, "XMP", "Date/Time Original", "2024-02-03 04:05:06");
        AssertMetadata(result, "XMP", "F-Number", "f/2.8");
        AssertMetadata(result, "XMP", "Exposure Time", "1/125 sec");
        AssertMetadata(result, "XMP", "XMP GPS Map Datum", "WGS-84");
        Assert.IsTrue(result.data.Any(item => item.group == "XMP" && item.name == "XMP GPS Latitude" && item.value.Contains("12")));
        Assert.IsTrue(result.data.Any(item => item.group == "XMP" && item.name == "XMP GPS Longitude" && item.value.Contains("45")));
    }

    // 驗證 PSD 內嵌 ICC 描述可透過 metadata 服務讀取。
    [TestMethod]
    public void PsdMetadataContainsEmbeddedIccDescription() {
        var result = new FileMetadataService().GetMetadata(Fixture("icc-linear.psd"), 1000);
        Assert.AreEqual("1", result.code);
        Assert.IsTrue(result.data.Any(item => item.group == "ICC Profile" && item.name == "Profile Description" && item.value.Contains("RGB built-in")));
    }

    // 驗證 CMYK JPEG 內嵌的印刷 ICC profile 可由 metadata 服務辨識。
    [TestMethod]
    public void CmykJpegMetadataContainsEmbeddedIccDescription() {
        var result = new FileMetadataService().GetMetadata(Fixture("icc-cmyk.jpg"), 1000);
        Assert.AreEqual("1", result.code);
        Assert.IsTrue(result.data.Any(item => item.group == "ICC Profile" && item.name == "Profile Description" && item.value.Contains("FOGRA39L Coated")));
    }

    // 驗證 EXIF 已有的欄位優先於衝突的 XMP，缺少的鏡頭欄位仍能從 XMP 補足。
    [TestMethod]
    public void ExifTakesPriorityOverConflictingXmp() {
        var result = new FileMetadataService().GetMetadata(Fixture("metadata-exif-xmp.jpg"), 1000);
        AssertMetadata(result, "Exif IFD0", "Make", "Test Make");
        AssertMetadata(result, "Exif IFD0", "Model", "Test Camera");
        AssertMetadata(result, "XMP", "Lens Model", "XMP Lens");
        Assert.IsFalse(result.data.Any(item => item.group == "XMP" && (item.name == "Make" || item.name == "Model")));
    }

    // 驗證 metadata 長度上限會影響 XMP 結果，且不同上限不會誤用同一份快取。
    [TestMethod]
    public void XmpLengthLimitUsesSeparateCacheEntries() {
        var service = new FileMetadataService();
        string path = Fixture("metadata-xmp.png");
        var shortResult = service.GetMetadata(path, 5);
        Assert.IsFalse(shortResult.data.Any(item => item.group == "XMP" && item.name == "Make"));
        var longResult = service.GetMetadata(path, 1000);
        AssertMetadata(longResult, "XMP", "Make", "XMP Make");
    }

    // 驗證相同路徑的圖片被取代後，metadata 快取不會繼續回傳舊 XMP。
    [TestMethod]
    public void ReplacingFileInvalidatesMetadataCache() {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            string path = Path.Combine(temp, "cache.png");
            File.Copy(Fixture("metadata-xmp.png"), path);
            var service = new FileMetadataService();
            AssertMetadata(service.GetMetadata(path, 1000), "XMP", "Make", "XMP Make");
            File.Copy(Fixture("colors.png"), path, overwrite: true);
            File.SetLastWriteTimeUtc(path, new DateTime(2024, 3, 4, 5, 6, 7, DateTimeKind.Utc));
            var updated = service.GetMetadata(path, 1000);
            Assert.AreEqual("1", updated.code);
            Assert.IsFalse(updated.data.Any(item => item.group == "XMP" && item.name == "Make"));
            File.Delete(path);
            Assert.IsFalse(File.Exists(path));
        }
        finally {
            Directory.Delete(temp, true);
        }
    }

    // 驗證 JPEG 的 EXIF 相機資訊可正確讀取，且讀取後檔案已釋放而可刪除。
    [TestMethod]
    public void JpegExifReadReturnsCameraMetadataAndReleasesFile() {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            string input = Path.Combine(temp, "camera.jpg");
            File.Copy(Path.Combine(AppContext.BaseDirectory, "TestData", "camera.jpg"), input);
            var result = new FileMetadataService().GetMetadata(input, 1000);
            Assert.AreEqual("1", result.code);
            Assert.IsTrue(result.data.Any(item => item.name == "Make" && item.value == "Tiefsee Test"));
            Assert.IsTrue(result.data.Any(item => item.name == "Model" && item.value == "Test Camera"));
            File.Delete(input);
            Assert.IsFalse(File.Exists(input));
        }
        finally {
            Directory.Delete(temp, true);
        }
    }
}
