using Tiefsee;

namespace Tiefsee.Tests.Image;

[TestClass]
public sealed class ImageProcessingTests {
    // 驗證 PSD 初始化後輸出可解碼、尺寸正確，且原始檔案已釋放而可刪除。
    [TestMethod]
    public void PsdInitializationReleasesSourceFile() {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            string input = Path.Combine(temp, "sample.psd");
            File.Copy(Path.Combine(AppContext.BaseDirectory, "TestData", "sample.psd"), input);
            var service = new ImageProcessingService(temp, temp);
            var result = service.GetImgInitInfo(input, "magick", "magick");
            Assert.AreEqual("1", result.code);
            Assert.AreEqual(4, result.width);
            Assert.AreEqual(3, result.height);
            Assert.IsTrue(File.Exists(result.path));
            using (var decoded = NetVips.Image.NewFromFile(result.path)) {
                Assert.AreEqual(4, decoded.Width);
                Assert.AreEqual(3, decoded.Height);
                Assert.IsTrue(decoded.WriteToMemory<byte>().Length > 0);
            }
            File.Delete(input);
            Assert.IsFalse(File.Exists(input));
        }
        finally {
            Directory.Delete(temp, true);
        }
    }
}
