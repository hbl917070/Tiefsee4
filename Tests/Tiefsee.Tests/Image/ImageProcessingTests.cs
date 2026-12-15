using Tiefsee;

namespace Tiefsee.Tests.Image;

[TestClass]
public sealed class ImageProcessingTests {
    private static readonly (int X, int Y, int R, int G, int B)[] ColorSamples = [
        (16, 16, 240, 30, 20), (48, 16, 20, 220, 40), (80, 16, 30, 50, 230),
        (16, 48, 230, 210, 30), (48, 48, 20, 200, 210), (80, 48, 210, 30, 180)
    ];

    // 驗證各格式透過產品初始化後，主要色塊的位置與顏色正確，且原檔可刪除。
    [TestMethod]
    [DataRow("colors.png", "vips", 0)]
    [DataRow("colors.webp", "vips", 0)]
    [DataRow("colors.jpg", "jpg", 8)]
    [DataRow("colors.psd", "magick", 15)]
    [DataRow("colors.bmp", "bitmap", 15)]
    [DataRow("colors.tif", "tif", 15)]
    [DataRow("colors.qoi", "magick", 15)]
    [DataRow("colors.jxl", "magick", 15)]
    [DataRow("colors.psb", "magick", 15)]
    [DataRow("colors.pcx", "magick", 15)]
    [DataRow("colors.ppm", "magick", 15)]
    [DataRow("colors.tga", "magick", 15)]
    [DataRow("colors.miff", "magick", 15)]
    [DataRow("colors.xpm", "magick", 15)]
    [DataRow("colors.jp2", "magick", 15)]
    [DataRow("colors.jpf", "magick", 15)]
    [DataRow("colors.avif", "avif", 15)]
    [DataRow("colors.dds", "magick", 15)]
    [DataRow("colors.hdr", "magick", 20)]
    [DataRow("colors.pfm", "magick", 15)]
    [DataRow("colors.exr", "magick", 15)]
    [DataRow("colors.jxr", "uwp", 15)]
    [DataRow("colors.heic", "magick", 15)]
    [DataRow("multiframe.heic", "magick", 15)]
    [DataRow("multiframe.mpo", "jpg", 15)]
    [DataRow("colors.wmf", "magick", 15)]
    public void InitializationPreservesColorBlocksAndReleasesSource(string fileName, string type, int tolerance) {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            string input = Path.Combine(temp, fileName);
            File.Copy(Path.Combine(AppContext.BaseDirectory, "TestData", fileName), input);
            var result = new ImageProcessingService(temp, temp).GetImgInitInfo(input, type, type);
            Assert.AreEqual("1", result.code);
            Assert.AreEqual(96, result.width);
            Assert.AreEqual(64, result.height);
            // 從記憶體檢查輸出，避免測試自身的 libvips 檔案快取持有原檔。
            using (var image = NetVips.Image.NewFromBuffer(File.ReadAllBytes(result.path))) {
                foreach (var (x, y, r, g, b) in ColorSamples) {
                    AssertRgb(image, x, y, r, g, b, tolerance);
                }
            }
            File.Delete(input);
            Assert.IsFalse(File.Exists(input));
        }
        finally {
            Directory.Delete(temp, true);
        }
    }

    // 驗證共用格式的常用副檔名使用相同內容時仍能辨識、初始化與釋放。
    [TestMethod]
    [DataRow("colors.jpg", "jpeg", "jpg", "jpg")]
    [DataRow("colors.jpg", "jfif", "jpg", "jpg")]
    [DataRow("colors.jpg", "jpe", "jpg", "jpg")]
    [DataRow("colors.tif", "tiff", "tif", "tif")]
    [DataRow("colors.heic", "heif", "heif", "magick")]
    [DataRow("colors.jxr", "wdp", "wdp", "uwp")]
    [DataRow("colors.jxr", "hdp", "hdp", "uwp")]
    public void AliasExtensionRecognizesAndInitializesImage(string fixture, string extension, string type, string decoder) {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            string input = Path.Combine(temp, "image." + extension);
            File.Copy(Path.Combine(AppContext.BaseDirectory, "TestData", fixture), input);
            Assert.AreEqual(type, FileTypeHelper.GetFileType(input));
            var result = new ImageProcessingService(temp, temp).GetImgInitInfo(input, decoder, decoder);
            Assert.AreEqual("1", result.code);
            Assert.AreEqual(96, result.width);
            Assert.AreEqual(64, result.height);
            using (var image = NetVips.Image.NewFromBuffer(File.ReadAllBytes(result.path))) {
                AssertRgb(image, 16, 16, 240, 30, 20, 15);
            }
            File.Delete(input);
            Assert.IsFalse(File.Exists(input));
        }
        finally {
            Directory.Delete(temp, true);
        }
    }

    // 驗證灰階 PGM 與黑白 PBM 在產品解碼後的亮度、尺寸及檔案釋放。
    [TestMethod]
    [DataRow("blocks.pgm", 32, 128, 224, 224, 128, 32)]
    [DataRow("blocks.pbm", 255, 0, 255, 0, 255, 0)]
    [DataRow("blocks.fits", 32, 128, 224, 224, 128, 32)]
    [DataRow("blocks.otb", 255, 0, 255, 0, 255, 0)]
    [DataRow("synthetic-single.dcm", 32, 128, 224, 224, 128, 32)]
    public void GrayscaleInitializationPreservesBlocksAndReleasesSource(string fileName,
        int a, int b, int c, int d, int e, int f) {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            string input = Path.Combine(temp, fileName);
            File.Copy(Path.Combine(AppContext.BaseDirectory, "TestData", fileName), input);
            var result = new ImageProcessingService(temp, temp).GetImgInitInfo(input, "magick", "magick");
            Assert.AreEqual("1", result.code);
            Assert.AreEqual(96, result.width);
            Assert.AreEqual(64, result.height);
            using (var image = NetVips.Image.NewFromBuffer(File.ReadAllBytes(result.path))) {
                int[] values = [a, b, c, d, e, f];
                for (int index = 0; index < ColorSamples.Length; index++) {
                    var (x, y, _, _, _) = ColorSamples[index];
                    double[] pixel = image.Getpoint(x, y);
                    Assert.IsTrue(Math.Abs(pixel[0] - values[index]) <= 8,
                        $"({x}, {y}): expected {values[index]} ± 8, actual {pixel[0]}");
                }
            }
            File.Delete(input);
            Assert.IsFalse(File.Exists(input));
        }
        finally {
            Directory.Delete(temp, true);
        }
    }

    // 驗證初始化後完全不透明、半透明及全透明像素的 alpha 均被保留。
    [TestMethod]
    [DataRow("colors-alpha.png", "vips")]
    [DataRow("colors-alpha.webp", "vips")]
    public void InitializationPreservesAlpha(string fileName, string type) {
        string path = Path.Combine(AppContext.BaseDirectory, "TestData", fileName);
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            var result = new ImageProcessingService(temp, temp).GetImgInitInfo(path, type, type);
            Assert.AreEqual("1", result.code);
            using var image = NetVips.Image.NewFromBuffer(File.ReadAllBytes(result.path));
            Assert.AreEqual(255d, image.Getpoint(16, 16)[3]);
            Assert.AreEqual(128d, image.Getpoint(48, 16)[3]);
            Assert.AreEqual(0d, image.Getpoint(80, 16)[3]);
            AssertRgb(image, 16, 16, 240, 30, 20, 0);
            AssertRgb(image, 48, 16, 20, 220, 40, 0);
        }
        finally {
            Directory.Delete(temp, true);
        }
    }

    // 驗證 PNG 的 EXIF 旋轉與鏡像會正規化成正確的尺寸與像素位置。
    [TestMethod]
    [DataRow("colors-orient-6.png", 64, 96, 230, 210, 30)]
    [DataRow("colors-orient-2.png", 96, 64, 30, 50, 230)]
    public void PngInitializationAppliesExifOrientation(string fileName, int width, int height, int r, int g, int b) {
        string path = Path.Combine(AppContext.BaseDirectory, "TestData", fileName);
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            var result = new ImageProcessingService(temp, temp).GetImgInitInfo(path, "vips", "vips");
            Assert.AreEqual("1", result.code);
            Assert.AreEqual(width, result.width);
            Assert.AreEqual(height, result.height);
            using var image = NetVips.Image.NewFromBuffer(File.ReadAllBytes(result.path));
            AssertRgb(image, 16, 16, r, g, b, 0);
        }
        finally {
            Directory.Delete(temp, true);
        }
    }

    private static void AssertRgb(NetVips.Image image, int x, int y, int r, int g, int b, int tolerance) {
        double[] pixel = image.Getpoint(x, y);
        int[] expected = [r, g, b];
        for (int channel = 0; channel < expected.Length; channel++) {
            Assert.IsTrue(Math.Abs(pixel[channel] - expected[channel]) <= tolerance,
                $"({x}, {y}) channel {channel}: expected {expected[channel]} ± {tolerance}, actual {pixel[channel]}");
        }
    }

    // 驗證附線性 RGB ICC 的 PSD 依產品色彩處理轉換，顏色接近獨立計算的 sRGB 參考值。
    [TestMethod]
    public void EmbeddedLinearRgbProfileConvertsToSrgb() {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            string input = Path.Combine(temp, "icc-linear.psd");
            File.Copy(Path.Combine(AppContext.BaseDirectory, "TestData", "icc-linear.psd"), input);
            var result = new ImageProcessingService(temp, temp).GetImgInitInfo(input, "magick", "magick");
            Assert.AreEqual("1", result.code);
            using (var image = NetVips.Image.NewFromBuffer(File.ReadAllBytes(result.path))) {
                AssertRgb(image, 16, 16, 248, 96, 79, 8);
                AssertRgb(image, 48, 16, 79, 239, 110, 8);
                AssertRgb(image, 80, 16, 96, 122, 244, 8);
            }
            File.Delete(input);
            Assert.IsFalse(File.Exists(input));
        }
        finally {
            Directory.Delete(temp, true);
        }
    }

    // 驗證 Adobe RGB 相容及 CMYK ICC 經產品實際路徑轉為 sRGB，色塊接近獨立參考值且原檔可刪除。
    [TestMethod]
    [DataRow("icc-adobe-rgb.psd", "magick", false, 255, 24, 11, 0, 221, 0, 5, 46, 235)]
    [DataRow("icc-cmyk.jpg", "jpg", true, 228, 37, 24, 87, 175, 56, 49, 63, 146)]
    public void EmbeddedColorProfileConvertsToSrgb(string fileName, string type, bool isCmyk,
        int r1, int g1, int b1, int r2, int g2, int b2, int r3, int g3, int b3) {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            string input = Path.Combine(temp, fileName);
            File.Copy(Path.Combine(AppContext.BaseDirectory, "TestData", fileName), input);
            var service = new ImageProcessingService(temp, temp);
            Assert.AreEqual(isCmyk, service.IsCMYK(input));
            var result = service.GetImgInitInfo(input, type, type);
            Assert.AreEqual("1", result.code);
            Assert.AreEqual(96, result.width);
            Assert.AreEqual(64, result.height);
            using (var image = NetVips.Image.NewFromBuffer(File.ReadAllBytes(result.path))) {
                AssertRgb(image, 16, 16, r1, g1, b1, 12);
                AssertRgb(image, 48, 16, r2, g2, b2, 12);
                AssertRgb(image, 80, 16, r3, g3, b3, 12);
            }
            File.Delete(input);
            Assert.IsFalse(File.Exists(input));
        }
        finally {
            Directory.Delete(temp, true);
        }
    }

    // 驗證含半透明圖層的 PSD 使用正確的合成預覽，讀取後不鎖定原檔。
    [TestMethod]
    public void LayeredPsdInitializationPreservesCompositeAndReleasesSource() {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            string input = Path.Combine(temp, "layers.psd");
            File.Copy(Path.Combine(AppContext.BaseDirectory, "TestData", "layers.psd"), input);
            var result = new ImageProcessingService(temp, temp).GetImgInitInfo(input, "magick", "magick");
            Assert.AreEqual("1", result.code);
            Assert.AreEqual(96, result.width);
            Assert.AreEqual(64, result.height);
            using (var image = NetVips.Image.NewFromBuffer(File.ReadAllBytes(result.path))) {
                AssertRgb(image, 16, 16, 135, 40, 125, 15);
                AssertRgb(image, 48, 16, 20, 220, 40, 15);
            }
            File.Delete(input);
            Assert.IsFalse(File.Exists(input));
        }
        finally {
            Directory.Delete(temp, true);
        }
    }

    // 驗證含完整合成影像的雙透明圖層 PSD 可正確讀取，且讀取後不鎖定原檔。
    [TestMethod]
    [DataRow("gimp-alpha-layers.psd")]
    [DataRow("photocraft-compatible.psd")]
    public void CompatibleLayeredPsdPreservesCompositeAlphaAndReleasesSource(string fileName) =>
        AssertLayeredComposite(fileName);

    // XCF 目前顯示單一圖層而非合成結果；修正後移除 Ignore 啟用回歸測試。
    [TestMethod]
    [Ignore("XCF 目前只解碼首個圖層，未合成所有圖層")]
    public void GimpLayeredXcfPreservesCompositeAlphaAndReleasesSource() =>
        AssertLayeredComposite("gimp-alpha-layers.xcf");

    private static void AssertLayeredComposite(string fileName) {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            string input = Path.Combine(temp, fileName);
            File.Copy(Path.Combine(AppContext.BaseDirectory, "TestData", fileName), input);
            var result = new ImageProcessingService(temp, temp).GetImgInitInfo(input, "magick", "magick");
            Assert.AreEqual("1", result.code);
            Assert.AreEqual(96, result.width);
            Assert.AreEqual(64, result.height);
            using (var image = NetVips.Image.NewFromBuffer(File.ReadAllBytes(result.path))) {
                AssertRgb(image, 16, 16, 240, 30, 20, 2);
                AssertRgb(image, 48, 16, 20, 220, 40, 2);
                Assert.AreEqual(255d, image.Getpoint(16, 16)[3]);
                Assert.AreEqual(192d, image.Getpoint(48, 16)[3]);
                Assert.AreEqual(0d, image.Getpoint(80, 16)[3]);
            }
            File.Delete(input);
            Assert.IsFalse(File.Exists(input));
        }
        finally {
            Directory.Delete(temp, true);
        }
    }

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
