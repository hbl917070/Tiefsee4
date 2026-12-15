using Tiefsee;

namespace Tiefsee.Tests.FileMetadata;

[TestClass]
public sealed class FileMetadataTests {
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
