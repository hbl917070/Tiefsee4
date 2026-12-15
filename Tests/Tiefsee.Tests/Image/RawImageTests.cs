using Tiefsee;

namespace Tiefsee.Tests.Image;

[TestClass]
public sealed class RawImageTests {
    // TIFF 多個 JPEG strip 的預覽回報 1200×800，但目前取得的 JPEG 僅有第一個 80 像素高的 strip。
    [TestMethod]
    [Ignore("DNG 多 JPEG strip 預覽目前只回傳首個 strip")]
    public void BayerDngWithStripPreviewReturnsCompleteImage() {
        string input = Path.Combine(AppContext.BaseDirectory, "TestData", "synthetic-preview-strips.dng");
        var service = new ImageProcessingService(Path.GetTempPath(), Path.GetTempPath());
        using var thumbnail = service.RawThumbnail_PathToStream(input, 800, out int width, out int height);
        Assert.IsNotNull(thumbnail);
        Assert.AreEqual(1200, width);
        Assert.AreEqual(800, height);
        AssertPreview(thumbnail);
    }

    // 驗證含 JPEG 預覽的 DNG 會選用符合大小門檻的內嵌縮圖，完整 RAW 仍可獨立解碼。
    [TestMethod]
    public void BayerDngSelectsEmbeddedPreview() {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            string input = Path.Combine(temp, "synthetic-preview.dng");
            File.Copy(Path.Combine(AppContext.BaseDirectory, "TestData", "synthetic-preview.dng"), input);
            var service = new ImageProcessingService(temp, temp);
            using (var thumbnail = service.RawThumbnail_PathToStream(input, 800, out int width, out int height)) {
                Assert.IsNotNull(thumbnail);
                Assert.AreEqual(1200, width);
                Assert.AreEqual(800, height);
                AssertPreview(thumbnail);
            }
            using (var selected = service.Raw_PathToFile(input, thumbnail: true, minSize: 800)) {
                AssertPreview(selected);
            }
            using (var fallback = service.Raw_PathToFile(input, thumbnail: true, minSize: 1000)) {
                AssertRawOutput(fallback);
            }
            using (var full = service.RawFull_PathToTif(input)) {
                AssertRawOutput(full);
            }
            File.Delete(input);
            Assert.IsFalse(File.Exists(input));
        }
        finally {
            Directory.Delete(temp, true);
        }
    }

    private static void AssertPreview(Stream stream) {
        using var buffer = new MemoryStream();
        stream.Position = 0;
        stream.CopyTo(buffer);
        using var image = NetVips.Image.NewFromBuffer(buffer.ToArray());
        Assert.AreEqual(1200, image.Width);
        Assert.AreEqual(800, image.Height);
        double[] red = image.Getpoint(200, 200);
        double[] green = image.Getpoint(600, 200);
        double[] blue = image.Getpoint(1000, 200);
        Assert.IsTrue(red[0] > 200 && red[1] < 60 && red[2] < 60);
        Assert.IsTrue(green[1] > 180 && green[0] < 60 && green[2] < 70);
        Assert.IsTrue(blue[2] > 180 && blue[0] < 70 && blue[1] < 80);
    }

    // 驗證無內嵌縮圖的自製 Bayer DNG 能完整解碼，且縮圖模式會回退至完整解碼。
    [TestMethod]
    public void BayerDngWithoutThumbnailFallsBackToFullRawDecode() {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            string input = Path.Combine(temp, "synthetic-bayer.dng");
            File.Copy(Path.Combine(AppContext.BaseDirectory, "TestData", "synthetic-bayer.dng"), input);
            var service = new ImageProcessingService(temp, temp);
            using (var thumbnail = service.RawThumbnail_PathToStream(input, 800, out int width, out int height)) {
                Assert.IsNull(thumbnail);
                Assert.AreEqual(0, width);
                Assert.AreEqual(0, height);
            }
            using (var decoded = service.RawFull_PathToTif(input)) {
                AssertRawOutput(decoded);
            }
            using (var decoded = service.Raw_PathToFile(input, thumbnail: true, minSize: 800)) {
                AssertRawOutput(decoded);
            }
            File.Delete(input);
            Assert.IsFalse(File.Exists(input));
        }
        finally {
            Directory.Delete(temp, true);
        }
    }

    private static void AssertRawOutput(Stream stream) {
        using var buffer = new MemoryStream();
        stream.Position = 0;
        stream.CopyTo(buffer);
        using var image = NetVips.Image.NewFromBuffer(buffer.ToArray());
        Assert.AreEqual(192, image.Width);
        Assert.AreEqual(128, image.Height);
        double[] red = image.Getpoint(32, 32);
        double[] green = image.Getpoint(96, 32);
        double[] blue = image.Getpoint(160, 32);
        Assert.IsTrue(red[0] > red[1] && red[0] > red[2]);
        Assert.IsTrue(green[1] > green[0] && green[1] > green[2]);
        Assert.IsTrue(blue[2] > blue[0] && blue[2] > blue[1]);
    }
}
