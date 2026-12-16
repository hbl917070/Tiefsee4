using Tiefsee;

namespace Tiefsee.Tests.Image;

[TestClass]
public sealed class RawImageTests {
    // 多 JPEG strip 預覽只傳回首個 strip 時拒用縮圖，並回退至完整 RAW 解碼。
    [TestMethod]
    public void BayerDngWithIncompleteStripPreviewFallsBackToRaw() {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            string input = Path.Combine(temp, "synthetic-preview-strips.dng");
            File.Copy(Path.Combine(AppContext.BaseDirectory, "TestData", "synthetic-preview-strips.dng"), input);
            var service = new ImageProcessingService(temp, temp);
            using (var thumbnail = service.RawThumbnail_PathToStream(input, 800, out int width, out int height)) {
                Assert.IsNull(thumbnail);
                Assert.AreEqual(0, width);
                Assert.AreEqual(0, height);
            }
            using (var output = service.Raw_PathToFile(input, thumbnail: true, minSize: 800)) {
                AssertRawOutput(output);
            }
            // 舊版預處理快取即使仍存在，也不能繼續顯示不完整的縮圖。
            string oldCache = Path.Combine(temp, FileTypeHelper.FileToHash(input) + "_rawThumbnail_jpg100_v1.jpg");
            File.WriteAllBytes(oldCache, [1, 2, 3]);
            var init = service.GetImgInitInfo(input, "rawThumbnail", "rawThumbnail");
            Assert.AreEqual("1", init.code);
            Assert.AreEqual(192, init.width);
            Assert.AreEqual(128, init.height);
            Assert.AreNotEqual(oldCache, init.path);
            Assert.IsTrue(File.Exists(oldCache));
            // 舊縮放和 WebGL tile 快取不得被使用；新版快取仍須命中。
            string hash = FileTypeHelper.FileToHash(input);
            string oldResize = Path.Combine(temp, $"{hash}_rawThumbnail_0.5_jpg100_v1.jpg");
            File.WriteAllBytes(oldResize, [1, 2, 3]);
            string resized = service.VipsResize(input, 0.5, "dng", "rawThumbnail");
            Assert.AreNotEqual(oldResize, resized);
            using (var image = NetVips.Image.NewFromBuffer(File.ReadAllBytes(resized))) {
                Assert.AreEqual(96, image.Width);
                Assert.AreEqual(64, image.Height);
            }
            Assert.AreEqual(resized, service.VipsResize(input, 0.5, "dng", "rawThumbnail"));

            string decoderKey = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(
                System.Text.Encoding.UTF8.GetBytes("rawThumbnail\ndng")));
            var source = new FileInfo(input);
            string oldTile = Path.Combine(temp, $"{hash}_{source.Length}_{source.LastWriteTimeUtc.Ticks}_{decoderKey}_source-region-v6-jpg100_0.5_64_0_0_0.png");
            File.WriteAllBytes(oldTile, [1, 2, 3]);
            byte[] tileBytes;
            using (var tile = service.VipsTile(input, 0, 0, 0.5, 64, 0, "dng", "rawThumbnail")) {
                using var buffer = new MemoryStream();
                tile.CopyTo(buffer);
                tileBytes = buffer.ToArray();
            }
            using (var image = NetVips.Image.NewFromBuffer(tileBytes)) {
                Assert.AreEqual(64, image.Width);
                Assert.AreEqual(64, image.Height);
            }
            using (var tile = service.VipsTile(input, 0, 0, 0.5, 64, 0, "dng", "rawThumbnail")) {
                using var buffer = new MemoryStream();
                tile.CopyTo(buffer);
                CollectionAssert.AreEqual(tileBytes, buffer.ToArray());
            }
            CollectionAssert.AreEqual(new byte[] { 1, 2, 3 }, File.ReadAllBytes(oldTile));

            // 完整 RAW 路徑保留原本的快取鍵，避免無關快取失效。
            string otherResize = Path.Combine(temp, $"{hash}_rawFull_0.5_jpg100_v1.jpg");
            File.WriteAllBytes(otherResize, [1, 2, 3]);
            Assert.AreEqual(otherResize, service.VipsResize(input, 0.5, "dng", "rawFull"));
            File.Delete(input);
            Assert.IsFalse(File.Exists(input));
        }
        finally {
            Directory.Delete(temp, true);
        }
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
