using System.Buffers.Binary;
using ImageMagick;
using Tiefsee;

namespace Tiefsee.Tests.Image;

[TestClass]
public sealed class IcoPreviewTests {
    // 不同尺寸與色彩的影格可驗證尺寸、輸出內容及透明度確實屬於同一影格。
    [TestMethod]
    [DataRow(false)]
    [DataRow(true)]
    public void InitializationSelectsLargestDecodableFrame(bool corruptLargest) {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            byte[] small = MakePng(16, MagickColors.Red);
            byte[] large = corruptLargest ? [1, 2, 3, 4] : MakePng(64, MagickColors.Transparent);
            string path = Path.Combine(temp, "image.ico");
            File.WriteAllBytes(path, CreateIco((16, small), (64, large)));
            var service = new ImageProcessingService(temp, temp);
            int expected = corruptLargest ? 16 : 64;
            CollectionAssert.AreEqual(new[] { expected, expected }, service.GetImgSize(path, false));
            var result = service.GetImgInitInfo(path, "ico", "ico");
            Assert.AreEqual(expected, result.width);
            Assert.AreEqual(expected, result.height);
            using var output = new MagickImage(result.path);
            Assert.AreEqual((uint)expected, output.Width);
            Assert.AreEqual((uint)expected, output.Height);
            var pixel = output.GetPixels().GetPixel(0, 0).ToColor();
            if (!corruptLargest) Assert.AreEqual((byte)0, pixel!.A);
            else { Assert.AreEqual((byte)255, pixel!.R); Assert.AreEqual((byte)0, pixel.G); Assert.AreEqual((byte)0, pixel.B); }
        } finally { Directory.Delete(temp, true); }
    }

    // ICO 解碼由呼叫端明確指定；一般 vips 路徑不自動轉成 ICO 預覽。
    [TestMethod]
    public void InitializationUsesRequestedDecoder() {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            string icoPath = Path.Combine(temp, "image.ico");
            File.Copy(Path.Combine(AppContext.BaseDirectory, "TestData", "colors.ico"), icoPath);
            string pngPath = Path.Combine(temp, "image.png");
            File.Copy(Path.Combine(AppContext.BaseDirectory, "TestData", "colors.png"), pngPath);
            var service = new ImageProcessingService(temp, temp);
            var vips = service.GetImgInitInfo(icoPath, "vips", "vips");
            Assert.AreEqual(icoPath, vips.path);
            Assert.ThrowsExactly<InvalidDataException>(() => service.GetImgInitInfo(pngPath, "ico", "ico"));
        } finally { Directory.Delete(temp, true); }
    }

    // 同尺寸影格的目錄色深不可信；實際 RGBA PNG 應優先於 RGB PNG。
    [TestMethod]
    [DataRow(false)]
    [DataRow(true)]
    public void SameSizePrefersActualPngColorDepth(bool rgbaFirst) {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            byte[] rgb = File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "TestData", "colors.png"));
            byte[] rgba = File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "TestData", "colors-alpha.png"));
            byte[] ico = rgbaFirst ? CreateIco((96, rgba), (96, rgb)) : CreateIco((96, rgb), (96, rgba));
            ico[7] = ico[23] = 64;
            // 為 RGB 偽造較高目錄色深，RGBA 則使用常見的零值。
            BinaryPrimitives.WriteUInt16LittleEndian(ico.AsSpan(rgbaFirst ? 12 : 28, 2), 0);
            BinaryPrimitives.WriteUInt16LittleEndian(ico.AsSpan(rgbaFirst ? 28 : 12, 2), 64);
            string path = Path.Combine(temp, "same-size.ico");
            File.WriteAllBytes(path, ico);
            // 模擬舊排序規則已產生預覽；新規則不可沿用該檔案。
            string oldPreview = Path.Combine(temp, FileTypeHelper.FileToHash(path) + "_ico_v1.png");
            File.WriteAllBytes(oldPreview, rgb);
            var service = new ImageProcessingService(temp, temp);
            CollectionAssert.AreEqual(new[] { 96, 64 }, service.GetImgSize(path, false));
            var result = service.GetImgInitInfo(path, "ico", "ico");
            Assert.AreEqual(96, result.width);
            Assert.AreEqual(64, result.height);
            using var output = new MagickImage(result.path);
            Assert.AreEqual((byte)0, output.GetPixels().GetPixel(80, 16).ToColor()!.A);
            Assert.AreNotEqual(oldPreview, result.path);
        } finally { Directory.Delete(temp, true); }
    }

    // DIB 的實際 32-bit 色深應優先於目錄聲稱更高色深的 RGB PNG。
    [TestMethod]
    public void SameSizeUsesDibHeaderDepth() {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            byte[] source = File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "TestData", "colors.ico"));
            int offset = (int)BinaryPrimitives.ReadUInt32LittleEndian(source.AsSpan(18, 4));
            int length = (int)BinaryPrimitives.ReadUInt32LittleEndian(source.AsSpan(14, 4));
            byte[] dib = source.AsSpan(offset, length).ToArray();
            using var blue = new MagickImage(MagickColors.Blue, 96, 64);
            byte[] ico = CreateIco((96, blue.ToByteArray(MagickFormat.Png)), (96, dib));
            ico[7] = ico[23] = 64;
            BinaryPrimitives.WriteUInt16LittleEndian(ico.AsSpan(12, 2), 64);
            BinaryPrimitives.WriteUInt16LittleEndian(ico.AsSpan(28, 2), 0);
            string path = Path.Combine(temp, "mixed.ico");
            File.WriteAllBytes(path, ico);
            var result = new ImageProcessingService(temp, temp).GetImgInitInfo(path, "ico", "ico");
            using var output = new MagickImage(result.path);
            var pixel = output.GetPixels().GetPixel(16, 16).ToColor()!;
            Assert.IsTrue(pixel.R > pixel.B);
        } finally { Directory.Delete(temp, true); }
    }

    // 色彩資訊較完整但資料損壞時，仍須嘗試同尺寸的其他影格。
    [TestMethod]
    public void SameSizeFallsBackWhenHigherDepthFrameIsCorrupt() {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            byte[] rgb = File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "TestData", "colors.png"));
            byte[] rgba = File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "TestData", "colors-alpha.png"))[..33];
            byte[] ico = CreateIco((96, rgba), (96, rgb));
            ico[7] = ico[23] = 64;
            string path = Path.Combine(temp, "corrupt.ico");
            File.WriteAllBytes(path, ico);
            var service = new ImageProcessingService(temp, temp);
            CollectionAssert.AreEqual(new[] { 96, 64 }, service.GetImgSize(path, false));
            var result = service.GetImgInitInfo(path, "ico", "ico");
            using var output = new MagickImage(result.path);
            Assert.AreEqual((byte)255, output.GetPixels().GetPixel(80, 16).ToColor()!.A);
        } finally { Directory.Delete(temp, true); }
    }

    // 相同 RGB 色深時，tRNS 透明資訊不應被忽略。
    [TestMethod]
    public void SameSizePrefersPngWithTransparencyChunk() {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            byte[] rgb = File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "TestData", "colors.png"));
            byte[] transparent = AddTransparencyChunk(rgb);
            byte[] ico = CreateIco((96, rgb), (96, transparent));
            ico[7] = ico[23] = 64;
            string path = Path.Combine(temp, "transparent.ico");
            File.WriteAllBytes(path, ico);
            var result = new ImageProcessingService(temp, temp).GetImgInitInfo(path, "ico", "ico");
            using var output = new MagickImage(result.path);
            Assert.AreEqual((byte)0, output.GetPixels().GetPixel(16, 16).ToColor()!.A);
        } finally { Directory.Delete(temp, true); }
    }

    // 8-bit 索引色的 RGB 調色盤比 8-bit 灰階加 alpha 更適合預設彩色預覽。
    [TestMethod]
    [DataRow(false)]
    [DataRow(true)]
    public void SameSizePrefersIndexedColorOverGrayAlpha(bool indexedFirst) {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            byte[] indexed = MakeSmallPng(indexed: true);
            byte[] gray = MakeSmallPng(indexed: false);
            byte[] ico = indexedFirst ? CreateIco((16, indexed), (16, gray)) : CreateIco((16, gray), (16, indexed));
            string path = Path.Combine(temp, "indexed.ico");
            File.WriteAllBytes(path, ico);
            // 舊版排序選灰階；驗證新規則不重用舊預覽。
            File.WriteAllBytes(Path.Combine(temp, FileTypeHelper.FileToHash(path) + "_ico_v1.png"), gray);
            var service = new ImageProcessingService(temp, temp);
            CollectionAssert.AreEqual(new[] { 16, 16 }, service.GetImgSize(path, false));
            var result = service.GetImgInitInfo(path, "ico", "ico");
            using var output = new MagickImage(result.path);
            var pixel = output.GetPixels().GetPixel(0, 0).ToColor()!;
            Assert.AreEqual((byte)255, pixel.R);
            Assert.AreEqual((byte)0, pixel.G);
            Assert.AreEqual((byte)0, pixel.B);
        } finally { Directory.Delete(temp, true); }
    }

    // 透明索引圖僅能使用調色盤顏色，不應壓過同尺寸的完整 RGB 圖片。
    [TestMethod]
    [DataRow(false)]
    [DataRow(true)]
    public void SameSizePrefersTrueColorOverTransparentIndexed(bool indexedFirst) {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            byte[] indexed = MakeSmallPng(indexed: true);
            using var png = new MemoryStream();
            png.Write(indexed.AsSpan(0, 48));
            WritePngChunk(png, "tRNS"u8, new byte[] { 0 });
            png.Write(indexed.AsSpan(48));
            byte[] transparentIndexed = png.ToArray();
            byte[] rgb = MakeSmallPng(indexed: false, rgb: true);
            byte[] ico = indexedFirst ? CreateIco((16, transparentIndexed), (16, rgb)) : CreateIco((16, rgb), (16, transparentIndexed));
            string path = Path.Combine(temp, "color.ico");
            File.WriteAllBytes(path, ico);
            File.WriteAllBytes(Path.Combine(temp, FileTypeHelper.FileToHash(path) + "_ico_v1.png"), transparentIndexed);
            var service = new ImageProcessingService(temp, temp);
            CollectionAssert.AreEqual(new[] { 16, 16 }, service.GetImgSize(path, false));
            var result = service.GetImgInitInfo(path, "ico", "ico");
            using var output = new MagickImage(result.path);
            var pixel = output.GetPixels().GetPixel(0, 0).ToColor()!;
            Assert.AreEqual((byte)0, pixel.R);
            Assert.AreEqual((byte)0, pixel.G);
            Assert.AreEqual((byte)255, pixel.B);
            Assert.AreEqual((byte)255, pixel.A);
        } finally { Directory.Delete(temp, true); }
    }

    // 用最小有效 PNG 建立索引色及灰階加 alpha 圖片，避免依賴編碼器的自動色彩最佳化。
    private static byte[] MakeSmallPng(bool indexed, bool rgb = false) {
        using var output = new MemoryStream();
        output.Write(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 });
        byte[] ihdr = new byte[13];
        BinaryPrimitives.WriteUInt32BigEndian(ihdr.AsSpan(0, 4), 16);
        BinaryPrimitives.WriteUInt32BigEndian(ihdr.AsSpan(4, 4), 16);
        ihdr[8] = 8; ihdr[9] = indexed ? (byte)3 : rgb ? (byte)2 : (byte)4;
        WritePngChunk(output, "IHDR"u8, ihdr);
        if (indexed) WritePngChunk(output, "PLTE"u8, new byte[] { 255, 0, 0 });
        using var compressed = new MemoryStream();
        using (var zlib = new System.IO.Compression.ZLibStream(compressed, System.IO.Compression.CompressionLevel.Fastest, leaveOpen: true)) {
            for (int y = 0; y < 16; y++) {
                zlib.WriteByte(0);
                for (int x = 0; x < 16; x++) {
                    zlib.WriteByte(indexed || rgb ? (byte)0 : (byte)128);
                    if (rgb) { zlib.WriteByte(0); zlib.WriteByte(255); }
                    else if (!indexed) zlib.WriteByte(255);
                }
            }
        }
        WritePngChunk(output, "IDAT"u8, compressed.ToArray());
        WritePngChunk(output, "IEND"u8, []);
        return output.ToArray();
    }

    private static void WritePngChunk(Stream output, ReadOnlySpan<byte> type, ReadOnlySpan<byte> data) {
        Span<byte> number = stackalloc byte[4];
        BinaryPrimitives.WriteUInt32BigEndian(number, (uint)data.Length);
        output.Write(number); output.Write(type); output.Write(data);
        uint crc = 0xffffffff;
        foreach (byte value in type) crc = UpdateCrc(crc, value);
        foreach (byte value in data) crc = UpdateCrc(crc, value);
        BinaryPrimitives.WriteUInt32BigEndian(number, ~crc);
        output.Write(number);
    }

    private static uint UpdateCrc(uint crc, byte value) {
        crc ^= value;
        for (int i = 0; i < 8; i++) crc = (crc >> 1) ^ ((crc & 1) != 0 ? 0xedb88320u : 0);
        return crc;
    }

    private static byte[] AddTransparencyChunk(byte[] png) {
        // 在 IHDR 後插入透明色 RGB(240, 30, 20)，並計算 PNG chunk CRC。
        byte[] chunk = [0, 0, 0, 6, (byte)'t', (byte)'R', (byte)'N', (byte)'S', 0, 240, 0, 30, 0, 20, 0, 0, 0, 0];
        uint crc = 0xffffffff;
        foreach (byte value in chunk.AsSpan(4, 10)) {
            crc ^= value;
            for (int i = 0; i < 8; i++) crc = (crc >> 1) ^ ((crc & 1) != 0 ? 0xedb88320u : 0);
        }
        BinaryPrimitives.WriteUInt32BigEndian(chunk.AsSpan(14, 4), ~crc);
        using var output = new MemoryStream();
        output.Write(png.AsSpan(0, 33)); output.Write(chunk); output.Write(png.AsSpan(33));
        return output.ToArray();
    }

    private static byte[] MakePng(uint size, IMagickColor<byte> color) {
        using var image = new MagickImage(color, size, size);
        return image.ToByteArray(MagickFormat.Png);
    }

    private static byte[] CreateIco(params (int Size, byte[] Bytes)[] frames) {
        using var output = new MemoryStream();
        using var writer = new BinaryWriter(output);
        writer.Write((ushort)0); writer.Write((ushort)1); writer.Write((ushort)frames.Length);
        int offset = 6 + 16 * frames.Length;
        foreach (var frame in frames) {
            writer.Write((byte)(frame.Size == 256 ? 0 : frame.Size));
            writer.Write((byte)(frame.Size == 256 ? 0 : frame.Size));
            writer.Write((byte)0); writer.Write((byte)0);
            writer.Write((ushort)1); writer.Write((ushort)32);
            writer.Write(frame.Bytes.Length); writer.Write(offset);
            offset += frame.Bytes.Length;
        }
        foreach (var frame in frames) writer.Write(frame.Bytes);
        return output.ToArray();
    }
}
