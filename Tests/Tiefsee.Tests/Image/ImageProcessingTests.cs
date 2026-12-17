using Tiefsee;

namespace Tiefsee.Tests.Image;

[TestClass]
public sealed class ImageProcessingTests {
    // 容器中的 PNG 必須包含完整 IEND，並且不能重用舊版截斷的預覽。
    [TestMethod]
    public void ExtractPngInitializationIncludesEndChunkAndReplacesOldCache() {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            byte[] png = File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "TestData", "colors.png"));
            string input = Path.Combine(temp, "sample.afphoto");
            File.WriteAllBytes(input, "container"u8.ToArray().Concat(png).Concat("trailer"u8.ToArray()).ToArray());
            var service = new ImageProcessingService(temp, temp);
            using (var extracted = service.ExtractPngToStream(input)) {
                using var copy = new MemoryStream();
                extracted.Position = 0;
                extracted.CopyTo(copy);
                CollectionAssert.AreEqual(png, copy.ToArray());
            }
            string oldCache = Path.Combine(temp, FileTypeHelper.FileToHash(input) + "_extractPng_jpg100_v1.jpg");
            File.WriteAllBytes(oldCache, png[..^8]);
            var result = service.GetImgInitInfo(input, "extractPng", "extractPng");
            Assert.AreEqual("1", result.code);
            Assert.AreEqual(96, result.width);
            Assert.AreEqual(64, result.height);
            Assert.AreNotEqual(oldCache, result.path);
            CollectionAssert.AreEqual(png, File.ReadAllBytes(result.path));
        } finally { Directory.Delete(temp, true); }
    }

    private static readonly (int X, int Y, int R, int G, int B)[] ColorSamples = [
        (16, 16, 240, 30, 20), (48, 16, 20, 220, 40), (80, 16, 30, 50, 230),
        (16, 48, 230, 210, 30), (48, 48, 20, 200, 210), (80, 48, 210, 30, 180)
    ];

    // 常見圖片與動畫的檔頭尺寸，包含 EXIF 方向及快取命中。
    [TestMethod]
    [DataRow("colors.jpg", 96, 64, 96, 64)]
    [DataRow("metadata-exif.jpg", 96, 64, 64, 96)]
    [DataRow("colors.png", 96, 64, 96, 64)]
    [DataRow("colors-orient-6.png", 96, 64, 64, 96)]
    [DataRow("colors.bmp", 96, 64, 96, 64)]
    [DataRow("colors.tif", 96, 64, 96, 64)]
    [DataRow("colors.ico", 96, 64, 96, 64)]
    [DataRow("animation.gif", 32, 24, 32, 24)]
    [DataRow("colors.webp", 96, 64, 96, 64)]
    [DataRow("colors-lossy.webp", 96, 64, 96, 64)]
    [DataRow("animation.webp", 32, 24, 32, 24)]
    public void GetImgSizeReadsHeadersAndOrientation(string fixture, int width, int height, int orientedWidth, int orientedHeight) {
        string path = Path.Combine(AppContext.BaseDirectory, "TestData", fixture);
        var service = new ImageProcessingService(Path.GetTempPath(), Path.GetTempPath());
        CollectionAssert.AreEqual(new[] { width, height }, service.GetImgSize(path, false));
        CollectionAssert.AreEqual(new[] { orientedWidth, orientedHeight }, service.GetImgSize(path, true));
        CollectionAssert.AreEqual(new[] { width, height }, service.GetImgSize(path, false));
    }

    // 檔案被取代後即使路徑不變，也不能沿用舊尺寸。
    [TestMethod]
    public void GetImgSizeInvalidatesCacheWhenFileChanges() {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            string path = Path.Combine(temp, "image.png");
            File.Copy(Path.Combine(AppContext.BaseDirectory, "TestData", "colors.png"), path);
            var service = new ImageProcessingService(temp, temp);
            CollectionAssert.AreEqual(new[] { 96, 64 }, service.GetImgSize(path, false));
            File.Copy(Path.Combine(AppContext.BaseDirectory, "TestData", "colors-orient-6.png"), path, true);
            File.SetLastWriteTimeUtc(path, DateTime.UtcNow.AddMinutes(1));
            CollectionAssert.AreEqual(new[] { 64, 96 }, service.GetImgSize(path, true));
            using (new FileStream(path, FileMode.Open, FileAccess.ReadWrite, FileShare.None)) { }
        } finally { Directory.Delete(temp, true); }
    }

    // GIF 邏輯畫布與第一影格不相同時，沿用原本 WPF 的第一影格尺寸。
    [TestMethod]
    public void GetImgSizeUsesGifFirstFrameDimensions() {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            byte[] gif = File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "TestData", "animation.gif"));
            gif[6] = 100; gif[7] = 0; gif[8] = 80; gif[9] = 0;
            string path = Path.Combine(temp, "image.gif");
            File.WriteAllBytes(path, gif);
            var service = new ImageProcessingService(temp, temp);
            CollectionAssert.AreEqual(new[] { 32, 24 }, service.GetImgSize(path, false));
        } finally { Directory.Delete(temp, true); }
    }

    // WebP 的 EXIF 位於影像資料後方時，跳過影像資料後仍需讀到方向。
    [TestMethod]
    public void GetImgSizeReadsWebpExifAfterImageData() {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            byte[] png = File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "TestData", "colors-orient-6.png"));
            int pos = 8;
            byte[]? exif = null;
            while (pos + 12 <= png.Length) {
                int length = (int)System.Buffers.Binary.BinaryPrimitives.ReadUInt32BigEndian(png.AsSpan(pos, 4));
                if (png.AsSpan(pos + 4, 4).SequenceEqual("eXIf"u8)) { exif = png.AsSpan(pos + 8, length).ToArray(); break; }
                pos += 12 + length;
            }
            Assert.IsNotNull(exif);
            byte[] webp = File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "TestData", "animation.webp"));
            webp[20] |= 0x08;
            using var output = new MemoryStream();
            output.Write(webp);
            output.Write("EXIF"u8);
            Span<byte> lengthBytes = stackalloc byte[4];
            System.Buffers.Binary.BinaryPrimitives.WriteUInt32LittleEndian(lengthBytes, (uint)exif.Length);
            output.Write(lengthBytes);
            output.Write(exif);
            if ((exif.Length & 1) != 0) output.WriteByte(0);
            byte[] bytes = output.ToArray();
            System.Buffers.Binary.BinaryPrimitives.WriteUInt32LittleEndian(bytes.AsSpan(4, 4), (uint)bytes.Length - 8);
            string path = Path.Combine(temp, "oriented.webp");
            File.WriteAllBytes(path, bytes);
            var service = new ImageProcessingService(temp, temp);
            CollectionAssert.AreEqual(new[] { 24, 32 }, service.GetImgSize(path, true));
        } finally { Directory.Delete(temp, true); }
    }

    // 尺寸查詢快取的方向也必須供後續影像正規化使用。
    [TestMethod]
    public void JpegInitializationUsesSameOrientationAsSize() {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            string path = Path.Combine(temp, "image.jpg");
            File.Copy(Path.Combine(AppContext.BaseDirectory, "TestData", "metadata-exif.jpg"), path);
            var service = new ImageProcessingService(temp, temp);
            CollectionAssert.AreEqual(new[] { 64, 96 }, service.GetImgSize(path, true));
            var result = service.GetImgInitInfo(path, "vips", "vips");
            Assert.AreEqual(64, result.width);
            Assert.AreEqual(96, result.height);
            using var image = NetVips.Image.NewFromBuffer(File.ReadAllBytes(result.path));
            Assert.AreEqual(64, image.Width);
            Assert.AreEqual(96, image.Height);
        } finally { Directory.Delete(temp, true); }
    }

    // 不支援的格式及截斷檔頭不應被誤判成有尺寸的圖片。
    [TestMethod]
    public void GetImgSizeRejectsUnsupportedAndTruncatedHeaders() {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            string path = Path.Combine(temp, "image");
            var service = new ImageProcessingService(temp, temp);
            File.WriteAllBytes(path, "not an image"u8.ToArray());
            Assert.ThrowsExactly<NotSupportedException>(() => service.GetImgSize(path, false));
            byte[] png = File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "TestData", "colors.png"));
            File.WriteAllBytes(path, png[..24]);
            Assert.ThrowsExactly<InvalidDataException>(() => service.GetImgSize(path, false));
            byte[] jpeg = File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "TestData", "colors.jpg"));
            File.WriteAllBytes(path, jpeg[..10]);
            Assert.ThrowsExactly<InvalidDataException>(() => service.GetImgSize(path, false));
            Assert.ThrowsExactly<FileNotFoundException>(() => service.GetImgSize(Path.Combine(temp, "missing"), false));
        } finally { Directory.Delete(temp, true); }
    }

    // IHDR 完整並不代表影像資料完整；截斷資料或遺失結尾均不得回傳尺寸。
    [TestMethod]
    [DataRow("header")]
    [DataRow("idat")]
    [DataRow("iend")]
    [DataRow("chunk-length")]
    public void GetImgSizeRejectsPngWithIncompleteImageChunks(string kind) {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            byte[] png = File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "TestData", "colors.png"));
            int idat = 8;
            while (!png.AsSpan(idat + 4, 4).SequenceEqual("IDAT"u8))
                idat += 12 + (int)System.Buffers.Binary.BinaryPrimitives.ReadUInt32BigEndian(png.AsSpan(idat, 4));
            int idatLength = (int)System.Buffers.Binary.BinaryPrimitives.ReadUInt32BigEndian(png.AsSpan(idat, 4));
            byte[] bad = kind switch {
                "header" => png[..33],
                "idat" => png[..(idat + 8 + idatLength - 1)],
                "iend" => png[..^12],
                _ => (byte[])png.Clone()
            };
            if (kind == "chunk-length") bad.AsSpan(idat, 4).Fill(0xff);
            string path = Path.Combine(temp, "broken.png");
            File.WriteAllBytes(path, bad);
            var service = new ImageProcessingService(temp, temp);
            Assert.ThrowsExactly<InvalidDataException>(() => service.GetImgSize(path, false));
            File.WriteAllBytes(path, png);
            CollectionAssert.AreEqual(new[] { 96, 64 }, service.GetImgSize(path, false));
        } finally { Directory.Delete(temp, true); }
    }

    // 多個 IDAT 在共享寫入開啟時仍能跳讀，且檔案中途截斷必須報錯。
    [TestMethod]
    public void GetImgSizeHandlesManyPngDataChunksAndSharedFile() {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            byte[] source = File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "TestData", "colors-orient-6.png"));
            byte[] split = SplitPngDataChunks(source);
            using (var image = NetVips.Image.NewFromBuffer(split)) {
                Assert.AreEqual(96, image.Width);
                Assert.AreEqual(64, image.Height);
            }
            string path = Path.Combine(temp, "split.png");
            File.WriteAllBytes(path, split);
            var service = new ImageProcessingService(temp, temp);
            using (new FileStream(path, FileMode.Open, FileAccess.ReadWrite, FileShare.ReadWrite | FileShare.Delete)) {
                CollectionAssert.AreEqual(new[] { 64, 96 }, service.GetImgSize(path, true));
            }
            File.WriteAllBytes(path, split[..^15]);
            Assert.ThrowsExactly<InvalidDataException>(() => service.GetImgSize(path, false));
        } finally { Directory.Delete(temp, true); }
    }

    // 大區塊後改以固定偏移讀取標頭，仍需辨識後續 EXIF 與截斷。
    [TestMethod]
    public void GetImgSizeHandlesPngWithLargeChunkBeforeExif() {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            byte[] png = File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "TestData", "colors-orient-6.png"));
            // 超過掃描緩衝上限，確保下一個區塊一定要重新讀取。
            byte[] text = new byte[70000];
            text[0] = (byte)'k'; text[1] = 0; Array.Fill(text, (byte)'a', 2, text.Length - 2);
            using var output = new MemoryStream();
            output.Write(png.AsSpan(0, 33));
            Span<byte> header = stackalloc byte[8];
            System.Buffers.Binary.BinaryPrimitives.WriteUInt32BigEndian(header, (uint)text.Length);
            "tEXt"u8.CopyTo(header[4..]);
            output.Write(header); output.Write(text);
            uint crc = 0xffffffff;
            foreach (byte b in header[4..]) crc = UpdatePngCrc(crc, b);
            foreach (byte b in text) crc = UpdatePngCrc(crc, b);
            Span<byte> checksum = stackalloc byte[4];
            System.Buffers.Binary.BinaryPrimitives.WriteUInt32BigEndian(checksum, ~crc);
            output.Write(checksum); output.Write(png.AsSpan(33));
            byte[] bytes = output.ToArray();
            string path = Path.Combine(temp, "large-chunk.png");
            File.WriteAllBytes(path, bytes);
            var service = new ImageProcessingService(temp, temp);
            CollectionAssert.AreEqual(new[] { 64, 96 }, service.GetImgSize(path, true));
            File.WriteAllBytes(path, bytes[..^12]);
            Assert.ThrowsExactly<InvalidDataException>(() => service.GetImgSize(path, true));
        } finally { Directory.Delete(temp, true); }
    }

    private static byte[] SplitPngDataChunks(byte[] png) {
        using var output = new MemoryStream();
        output.Write(png.AsSpan(0, 8));
        int offset = 8;
        Span<byte> header = stackalloc byte[8];
        Span<byte> checksum = stackalloc byte[4];
        while (offset < png.Length) {
            int length = checked((int)System.Buffers.Binary.BinaryPrimitives.ReadUInt32BigEndian(png.AsSpan(offset, 4)));
            if (!png.AsSpan(offset + 4, 4).SequenceEqual("IDAT"u8)) {
                output.Write(png.AsSpan(offset, length + 12));
            } else {
                var payload = png.AsSpan(offset + 8, length);
                for (int i = 0; i < payload.Length; i += 3) {
                    var part = payload.Slice(i, Math.Min(3, payload.Length - i));
                    System.Buffers.Binary.BinaryPrimitives.WriteUInt32BigEndian(header, (uint)part.Length);
                    "IDAT"u8.CopyTo(header[4..]);
                    output.Write(header); output.Write(part);
                    uint crc = 0xffffffff;
                    foreach (byte b in header[4..]) crc = UpdatePngCrc(crc, b);
                    foreach (byte b in part) crc = UpdatePngCrc(crc, b);
                    System.Buffers.Binary.BinaryPrimitives.WriteUInt32BigEndian(checksum, ~crc);
                    output.Write(checksum);
                }
            }
            offset += length + 12;
        }
        return output.ToArray();
    }

    private static uint UpdatePngCrc(uint crc, byte value) {
        crc ^= value;
        for (int i = 0; i < 8; i++) crc = (crc >> 1) ^ ((crc & 1) != 0 ? 0xedb88320u : 0);
        return crc;
    }

    // 區段長度錯誤與非法尺寸不得進入快取，修復後可正常讀取。
    [TestMethod]
    [DataRow("colors.jpg")]
    [DataRow("colors.png")]
    public void GetImgSizeRejectsInvalidFieldsAndAllowsRetry(string fixture) {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            string path = Path.Combine(temp, "image");
            byte[] original = File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "TestData", fixture));
            byte[] invalid = (byte[])original.Clone();
            if (fixture.EndsWith("jpg")) { invalid[4] = 0xff; invalid[5] = 0xff; }
            else invalid.AsSpan(16, 4).Clear();
            File.WriteAllBytes(path, invalid);
            var service = new ImageProcessingService(temp, temp);
            Assert.ThrowsExactly<InvalidDataException>(() => service.GetImgSize(path, false));
            File.WriteAllBytes(path, original);
            CollectionAssert.AreEqual(new[] { 96, 64 }, service.GetImgSize(path, false));
            int[] size = service.GetImgSize(path, false);
            size[0] = 1;
            CollectionAssert.AreEqual(new[] { 96, 64 }, service.GetImgSize(path, false));
        } finally { Directory.Delete(temp, true); }
    }

    // WebP 檔頭支援有損、無損、透明與動畫圖片，讀取後釋放來源檔案。
    [TestMethod]
    [DataRow("colors.webp", 96, 64)]
    [DataRow("colors-lossy.webp", 96, 64)]
    [DataRow("colors-alpha.webp", 96, 64)]
    [DataRow("animation.webp", 32, 24)]
    public void WebpHeaderReadsSizeAndReleasesFile(string fixture, int width, int height) {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            string input = Path.Combine(temp, "image.webp");
            File.Copy(Path.Combine(AppContext.BaseDirectory, "TestData", fixture), input);
            CollectionAssert.AreEqual(new[] { width, height }, ImageHeaderReader.GetWebpHeaderSize(input));
            using (new FileStream(input, FileMode.Open, FileAccess.ReadWrite, FileShare.None)) { }
            File.Delete(input);
            Assert.IsFalse(File.Exists(input));
        }
        finally {
            Directory.Delete(temp, true);
        }
    }

    // 備援不嘗試載入其他格式；損壞的 WebP 也不回傳虛假的尺寸。
    [TestMethod]
    public void WebpHeaderRejectsOtherFormatsAndInvalidWebp() {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            string input = Path.Combine(temp, "invalid.webp");
            File.WriteAllBytes(input, System.Text.Encoding.ASCII.GetBytes("RIFFxxxxWEBPVP8 "));
            Assert.IsNull(ImageHeaderReader.GetWebpHeaderSize(input));
            Assert.IsNull(ImageHeaderReader.GetWebpHeaderSize(Path.Combine(AppContext.BaseDirectory, "TestData", "colors.svg")));
        }
        finally {
            Directory.Delete(temp, true);
        }
    }

    // 截斷與錯誤 RIFF／chunk 長度不得當作完整檔頭，避免回傳不可信的尺寸。
    [TestMethod]
    [DataRow("colors-lossy.webp")]
    [DataRow("colors.webp")]
    [DataRow("animation.webp")]
    public void WebpHeaderRejectsTruncatedContainer(string fixture) {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            byte[] source = File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "TestData", fixture));
            string input = Path.Combine(temp, "truncated.webp");
            File.WriteAllBytes(input, source[..24]);
            Assert.IsNull(ImageHeaderReader.GetWebpHeaderSize(input));
            byte[] invalidLength = (byte[])source.Clone();
            invalidLength[16] = 0xff; invalidLength[17] = 0xff;
            invalidLength[18] = 0xff; invalidLength[19] = 0x7f;
            File.WriteAllBytes(input, invalidLength);
            Assert.IsNull(ImageHeaderReader.GetWebpHeaderSize(input));
        }
        finally {
            Directory.Delete(temp, true);
        }
    }

    // 檢查 VP8 起始碼、VP8L 版本與 VP8X 畫布上限，不把錯誤檔頭當成有效尺寸。
    [TestMethod]
    [DataRow("colors-lossy.webp", 23, 0)]
    [DataRow("colors.webp", 24, 0x20)]
    public void WebpHeaderRejectsInvalidBitstreamHeader(string fixture, int index, int value) {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            byte[] bytes = File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "TestData", fixture));
            bytes[index] = (byte)value;
            string input = Path.Combine(temp, "invalid.webp");
            File.WriteAllBytes(input, bytes);
            Assert.IsNull(ImageHeaderReader.GetWebpHeaderSize(input));
        }
        finally {
            Directory.Delete(temp, true);
        }
    }

    [TestMethod]
    public void WebpHeaderRejectsOversizedCanvas() {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            byte[] bytes = File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "TestData", "animation.webp"));
            bytes.AsSpan(24, 6).Fill(0xff);
            string input = Path.Combine(temp, "oversized.webp");
            File.WriteAllBytes(input, bytes);
            Assert.IsNull(ImageHeaderReader.GetWebpHeaderSize(input));
        }
        finally {
            Directory.Delete(temp, true);
        }
    }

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

    // 目前不保證 XCF 多圖層合成；保留素材與測試供未來評估支援時使用。
    [TestMethod]
    [Ignore("XCF 多圖層合成不在目前支援範圍")]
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
