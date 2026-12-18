using System.Drawing;
using System.Drawing.Imaging;
using ImageMagick;
using Tiefsee;

namespace Tiefsee.Tests.Image;

[TestClass]
public sealed class WicImageHelperTests {

    // 不透明 JPEG 經 Wpf_PathToStream 轉成 BMP 後，尺寸與色彩正確且不鎖定來源檔。
    [TestMethod]
    public void PathToBmpStreamDecodesOpaqueJpegAndReleasesFile() {
        string temp = CreateTempDir();
        try {
            string path = Path.Combine(temp, "colors.jpg");
            File.Copy(Path.Combine(AppContext.BaseDirectory, "TestData", "colors.jpg"), path);
            var service = new ImageProcessingService(temp, temp);

            using Stream bmpStream = service.Wpf_PathToStream(path);
            byte[] header = new byte[2];
            Assert.AreEqual(2, bmpStream.Read(header, 0, 2));
            Assert.AreEqual((byte)'B', header[0]);
            Assert.AreEqual((byte)'M', header[1]);
            bmpStream.Position = 0;

            using Bitmap bmp = new(bmpStream);
            Assert.AreEqual(96, bmp.Width);
            Assert.AreEqual(64, bmp.Height);
            Color topLeft = bmp.GetPixel(16, 16);
            Assert.IsGreaterThan(200, topLeft.R);
            Assert.IsLessThan(60, topLeft.G);
            Assert.IsLessThan(60, topLeft.B);

            using (new FileStream(path, FileMode.Open, FileAccess.ReadWrite, FileShare.None)) { }
        }
        finally {
            Directory.Delete(temp, true);
        }
    }

    // 含半透明像素的 PNG 轉成 BMP 後，必須保留 Alpha 通道。
    [TestMethod]
    public void PathToBmpStreamPreservesAlphaChannel() {
        string temp = CreateTempDir();
        try {
            string path = Path.Combine(temp, "alpha.png");
            using (var img = new MagickImage(new MagickColor(200, 100, 50, 128), 32, 24)) {
                img.Format = MagickFormat.Png32;
                img.Write(path);
            }

            using MemoryStream bmpStream = WicImageHelper.PathToBmpStream(path);
            using Bitmap bmp = new(bmpStream);
            Assert.AreEqual(32, bmp.Width);
            Assert.AreEqual(24, bmp.Height);
            Color pixel = bmp.GetPixel(10, 10);
            Assert.IsTrue(Math.Abs(pixel.A - 128) <= 2, $"Expected alpha ~128, actual {pixel.A}");
            Assert.IsTrue(Math.Abs(pixel.R - 200) <= 2, $"Expected R ~200, actual {pixel.R}");
            Assert.IsTrue(Math.Abs(pixel.G - 100) <= 2, $"Expected G ~100, actual {pixel.G}");
            Assert.IsTrue(Math.Abs(pixel.B - 50) <= 2, $"Expected B ~50, actual {pixel.B}");
        }
        finally {
            Directory.Delete(temp, true);
        }
    }

    // 2-bit 索引 PNG 的調色盤透明度也必須保留。
    [TestMethod]
    public void PathToBmpStreamPreservesTwoBitIndexedTransparency() {
        string temp = CreateTempDir();
        try {
            string path = Path.Combine(temp, "indexed.png");
            // 兩個像素：透明紅色與不透明綠色；IHDR 指定 2-bit indexed。
            File.WriteAllBytes(path, Convert.FromBase64String(
                "iVBORw0KGgoAAAANSUhEUgAAAAIAAAABAgMAAACJTJcZAAAADFBMVEX/AAAA/wAAAP/////7AGD2AAAABHRSTlMA////sy1AiAAAAApJREFUeJxjEAAAABIAEaVWx04AAAAASUVORK5CYII="));
            using MemoryStream stream = WicImageHelper.PathToBmpStream(path);
            using Bitmap bmp = new(stream);
            Assert.AreEqual(0, bmp.GetPixel(0, 0).A);
            Color green = bmp.GetPixel(1, 0);
            Assert.AreEqual(255, green.A);
            Assert.AreEqual(255, green.G);
        }
        finally {
            Directory.Delete(temp, true);
        }
    }

    // GIF 與 BMP 的 WIC 解碼器可能不支援色彩設定查詢，仍應能解碼。
    [TestMethod]
    [DataRow("colors.bmp", 96, 64)]
    [DataRow("animation.gif", 32, 24)]
    [DataRow("colors.tif", 96, 64)]
    [DataRow("colors.jxr", 96, 64)]
    public void WicDecodesFormatsWithOrWithoutColorContextSupport(string fileName, int width, int height) {
        string temp = CreateTempDir();
        try {
            string path = Path.Combine(temp, fileName);
            File.Copy(Path.Combine(AppContext.BaseDirectory, "TestData", fileName), path);
            using (MemoryStream stream = WicImageHelper.PathToBmpStream(path))
            using (Bitmap image = new(stream)) {
                Assert.AreEqual(width, image.Width);
                Assert.AreEqual(height, image.Height);
                Color pixel = image.GetPixel(8, 8);
                Assert.IsGreaterThan(180, pixel.R);
                Assert.IsLessThan(80, pixel.G);
                Assert.IsLessThan(80, pixel.B);
            }
            using (Bitmap image = WicImageHelper.PathToBitmap(path)) {
                Assert.AreEqual(width, image.Width);
                Assert.AreEqual(height, image.Height);
                Color pixel = image.GetPixel(8, 8);
                Assert.IsGreaterThan(180, pixel.R);
                Assert.IsLessThan(80, pixel.G);
                Assert.IsLessThan(80, pixel.B);
            }
            using (new FileStream(path, FileMode.Open, FileAccess.ReadWrite, FileShare.None)) { }
        }
        finally { Directory.Delete(temp, true); }
    }

    // 損壞的像素資料使解碼失敗後，兩個入口都應釋放來源檔。
    [TestMethod]
    public void CorruptImageFailureReleasesSourceFile() {
        string temp = CreateTempDir();
        try {
            string path = Path.Combine(temp, "corrupt.jpg");
            byte[] bytes = File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "TestData", "colors.jpg"));
            File.WriteAllBytes(path, bytes.AsSpan(0, bytes.Length / 2).ToArray());
            for (int i = 0; i < 5; i++) {
                Assert.ThrowsExactly<System.Runtime.InteropServices.COMException>(() => WicImageHelper.PathToBmpStream(path));
                using (new FileStream(path, FileMode.Open, FileAccess.ReadWrite, FileShare.None)) { }
                Assert.ThrowsExactly<System.Runtime.InteropServices.COMException>(() => WicImageHelper.PathToBitmap(path));
                using (new FileStream(path, FileMode.Open, FileAccess.ReadWrite, FileShare.None)) { }
            }
        }
        finally {
            Directory.Delete(temp, true);
        }
    }

    // 異常 APP1 長度與空 ICC 區段不應讓原本能由 WIC 解碼的 JPEG 退回檔案圖示。
    [TestMethod]
    public void JpegWithOversizedMetadataAndEmptyIccStillLoads() {
        string temp = CreateTempDir();
        try {
            string path = Path.Combine(temp, "oversized-metadata.jpg");
            byte[] jpeg = File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "TestData", "colors.jpg"));
            using (var file = File.Create(path)) {
                file.Write(jpeg, 0, 2); // SOI
                file.Write(new byte[] { 0xff, 0xe1, 0x00, 0x22 });
                file.Write(new byte[32 + 65536]); // APP1 宣告 32 bytes，實際多出 65536 bytes
                file.Write(new byte[] { 0xff, 0xe2, 0x00, 0x10 });
                file.Write("ICC_PROFILE\0"u8);
                file.Write(new byte[] { 1, 1 }); // 合法的片段編號，但沒有 profile 內容
                file.Write(jpeg, 2, jpeg.Length - 2);
            }
            var service = new ImageProcessingService(temp, temp);
            CollectionAssert.AreEqual(new[] { 96, 64 }, service.GetImgSize(path, true));
            var info = service.GetImgInitInfo(path, "vips", "jpg");
            Assert.AreEqual("1", info.code);
            Assert.AreEqual(96, info.width);
            Assert.AreEqual(64, info.height);
            using (var image = WicImageHelper.PathToBitmap(path)) {
                Assert.AreEqual(96, image.Width);
                Assert.IsGreaterThan(180, image.GetPixel(16, 16).R);
            }
            using (var stream = WicImageHelper.PathToBmpStream(path))
            using (var image = new Bitmap(stream)) {
                Assert.AreEqual(64, image.Height);
                Assert.IsGreaterThan(180, image.GetPixel(16, 16).R);
            }
            using (new FileStream(path, FileMode.Open, FileAccess.ReadWrite, FileShare.None)) { }
        }
        finally { Directory.Delete(temp, true); }
    }

    // CMYK JPEG 經 Wpf_PathToStream 與 GetImgInitInfo("wpf") 處理後，應維持正確色相。
    [TestMethod]
    public void CmykJpegConvertsToBmpAndInitializesViaWpfRoute() {
        string temp = CreateTempDir();
        try {
            string path = Path.Combine(temp, "cmyk.jpg");
            using (var img = new MagickImage(MagickColors.Red, 32, 24)) {
                img.ColorSpace = ColorSpace.CMYK;
                img.Format = MagickFormat.Jpeg;
                img.Quality = 95;
                img.Write(path);
            }

            var service = new ImageProcessingService(temp, temp);
            using (Stream bmpStream = service.Wpf_PathToStream(path))
            using (Bitmap bmp = new(bmpStream)) {
                Assert.AreEqual(32, bmp.Width);
                Assert.AreEqual(24, bmp.Height);
                Color pixel = bmp.GetPixel(16, 12);
                Assert.IsGreaterThan(180, pixel.R);
                Assert.IsLessThan(80, pixel.G);
                Assert.IsLessThan(80, pixel.B);
            }

            var info = service.GetImgInitInfo(path, "wpf", "wpf");
            Assert.AreEqual("1", info.code);
            Assert.AreEqual(32, info.width);
            Assert.AreEqual(24, info.height);
            Assert.IsTrue(File.Exists(info.path));

            using (new FileStream(path, FileMode.Open, FileAccess.ReadWrite, FileShare.None)) { }
        }
        finally {
            Directory.Delete(temp, true);
        }
    }

    // 16-bit RGBA PNG 轉成 Bitmap 時應自動轉為 32bppArgb 而不拋出 stride 例外。
    [TestMethod]
    public void PathToBitmapHandles16BitRgbaPng() {
        string temp = CreateTempDir();
        try {
            string path = Path.Combine(temp, "rgba16.png");
            using (var img = new MagickImage(new MagickColor(0, 255, 0, 128), 32, 24)) {
                img.Depth = 16;
                img.Format = MagickFormat.Png64;
                img.Write(path);
            }

            using Bitmap bmp = WicImageHelper.PathToBitmap(path);
            Assert.AreEqual(32, bmp.Width);
            Assert.AreEqual(24, bmp.Height);
            Assert.AreEqual(PixelFormat.Format32bppArgb, bmp.PixelFormat);
        }
        finally {
            Directory.Delete(temp, true);
        }
    }

    [TestMethod]
    public void WpfInitializationPreservesStraightAlphaColors() {
        string temp = CreateTempDir();
        try {
            string path = Path.Combine(temp, "alpha.png");
            using (var image = new MagickImage(new MagickColor(200, 100, 50, 128), 32, 24)) {
                image.Format = MagickFormat.Png32;
                image.Write(path);
            }
            var result = new ImageProcessingService(temp, temp).GetImgInitInfo(path, "wpf", "wpf");
            Assert.AreEqual("1", result.code);
            using var output = NetVips.Image.NewFromBuffer(File.ReadAllBytes(result.path));
            double[] pixel = output.Getpoint(10, 10);
            Assert.AreEqual(4, pixel.Length);
            Assert.IsTrue(Math.Abs(pixel[0] - 200) <= 3, $"R={pixel[0]}");
            Assert.IsTrue(Math.Abs(pixel[1] - 100) <= 3, $"G={pixel[1]}");
            Assert.IsTrue(Math.Abs(pixel[2] - 50) <= 3, $"B={pixel[2]}");
            Assert.IsTrue(Math.Abs(pixel[3] - 128) <= 3, $"A={pixel[3]}");
        }
        finally { Directory.Delete(temp, true); }
    }

    [TestMethod]
    public void EmbeddedCmykProfileConvertsToSrgbInBothWicPaths() {
        string temp = CreateTempDir();
        try {
            string path = Path.Combine(temp, "cmyk.jpg");
            File.Copy(Path.Combine(AppContext.BaseDirectory, "TestData", "icc-cmyk.jpg"), path);
            using (MemoryStream stream = WicImageHelper.PathToBmpStream(path))
            using (Bitmap bmp = new(stream)) {
                AssertRgbReference(bmp.GetPixel(16, 16), 228, 37, 24);
                AssertRgbReference(bmp.GetPixel(48, 16), 87, 175, 56);
                AssertRgbReference(bmp.GetPixel(80, 16), 49, 63, 146);
            }
            using (Bitmap bmp = WicImageHelper.PathToBitmap(path)) {
                AssertRgbReference(bmp.GetPixel(16, 16), 228, 37, 24);
                AssertRgbReference(bmp.GetPixel(48, 16), 87, 175, 56);
                AssertRgbReference(bmp.GetPixel(80, 16), 49, 63, 146);
            }
            using (new FileStream(path, FileMode.Open, FileAccess.ReadWrite, FileShare.None)) { }
        }
        finally { Directory.Delete(temp, true); }
    }

    [TestMethod]
    public void EmbeddedLinearRgbProfileConvertsToSrgb() {
        string temp = CreateTempDir();
        try {
            string path = Path.Combine(temp, "linear.png");
            using (var profileImage = new MagickImage(Path.Combine(AppContext.BaseDirectory, "TestData", "icc-linear.psd")))
            using (var image = new MagickImage(Path.Combine(AppContext.BaseDirectory, "TestData", "colors.png"))) {
                var profile = profileImage.GetColorProfile();
                Assert.IsNotNull(profile);
                image.SetProfile(profile);
                image.Write(path);
            }
            using (MemoryStream stream = WicImageHelper.PathToBmpStream(path))
            using (Bitmap bmp = new(stream)) {
                AssertRgbReference(bmp.GetPixel(16, 16), 248, 96, 79);
                AssertRgbReference(bmp.GetPixel(48, 16), 79, 239, 110);
            }
            using (Bitmap bmp = WicImageHelper.PathToBitmap(path)) {
                AssertRgbReference(bmp.GetPixel(16, 16), 248, 96, 79);
                AssertRgbReference(bmp.GetPixel(48, 16), 79, 239, 110);
            }
        }
        finally { Directory.Delete(temp, true); }
    }

    [TestMethod]
    [DataRow(MagickFormat.Png32)]
    [DataRow(MagickFormat.Png64)]
    public void EmbeddedProfilePreservesAlphaAndConvertsColor(MagickFormat format) {
        string temp = CreateTempDir();
        try {
            string path = Path.Combine(temp, "profile-alpha.png");
            using (var profileImage = new MagickImage(Path.Combine(AppContext.BaseDirectory, "TestData", "icc-linear.psd")))
            using (var image = new MagickImage(new MagickColor(200, 100, 50, 128), 32, 24)) {
                var profile = profileImage.GetColorProfile();
                Assert.IsNotNull(profile);
                image.SetProfile(profile);
                image.Format = format;
                image.Write(path);
            }
            using (MemoryStream stream = WicImageHelper.PathToBmpStream(path))
            using (Bitmap image = new(stream)) {
                Color pixel = image.GetPixel(10, 10);
                Assert.IsTrue(Math.Abs(pixel.A - 128) <= 2, $"A={pixel.A}");
                AssertRgbReference(pixel, 229, 168, 122);
            }
            using (Bitmap image = WicImageHelper.PathToBitmap(path)) {
                Color pixel = image.GetPixel(10, 10);
                Assert.IsTrue(Math.Abs(pixel.A - 128) <= 2, $"A={pixel.A}");
                AssertRgbReference(pixel, 229, 168, 122);
            }
            var result = new ImageProcessingService(temp, temp).GetImgInitInfo(path, "wpf", "wpf");
            Assert.AreEqual("1", result.code);
            using (var image = NetVips.Image.NewFromBuffer(File.ReadAllBytes(result.path))) {
                double[] pixel = image.Getpoint(10, 10);
                Assert.AreEqual(4, pixel.Length);
                Assert.IsTrue(Math.Abs(pixel[0] - 229) <= 15 && Math.Abs(pixel[1] - 168) <= 15 &&
                    Math.Abs(pixel[2] - 122) <= 15 && Math.Abs(pixel[3] - 128) <= 2,
                    $"RGBA=({string.Join(", ", pixel)})");
            }
            using (new FileStream(path, FileMode.Open, FileAccess.ReadWrite, FileShare.None)) { }
        }
        finally { Directory.Delete(temp, true); }
    }

    private static void AssertRgbReference(Color pixel, int r, int g, int b) {
        Assert.IsTrue(Math.Abs(pixel.R - r) <= 15 && Math.Abs(pixel.G - g) <= 15 && Math.Abs(pixel.B - b) <= 15,
            $"Expected ({r}, {g}, {b}), actual ({pixel.R}, {pixel.G}, {pixel.B})");
    }

    // 讀取含 EXIF 方向與不支援 metadata 容器的圖片時，應回傳正確方向或不拋例外回傳 1。
    [TestMethod]
    public void GetExifOrientationReadsExifAndHandlesUnsupportedMetadata() {
        string exifJpg = Path.Combine(AppContext.BaseDirectory, "TestData", "metadata-exif.jpg");
        string bmpPath = Path.Combine(AppContext.BaseDirectory, "TestData", "colors.bmp");

        Assert.AreEqual(6, WicImageHelper.GetExifOrientation(exifJpg));
        Assert.AreEqual(1, WicImageHelper.GetExifOrientation(bmpPath));
    }

    private static string CreateTempDir() {
        string dir = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        return dir;
    }
}
