using System.Text.Json;
using Tiefsee;

namespace Tiefsee.Tests.Image;

[TestClass]
public sealed class AnimatedImageTests {
    // 驗證由兩張不同圖片產生的 HEIC 能回報正確總幀數。
    [TestMethod]
    public void HeicMetadataReportsTwoFrames() {
        string path = Path.Combine(AppContext.BaseDirectory, "TestData", "multiframe.heic");
        var result = new FileMetadataService().GetMetadata(path, 1000);
        Assert.IsTrue(result.data.Any(item => item.group == "Frames" && item.name == "Frame Count" && item.value == "2"));
    }

    // 驗證 MNG 解碼與幀匯出能保留紅、藍兩幀，不將多幀誤認成單幀。
    [TestMethod]
    public void MngExtractionPreservesTwoFrames() {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            string input = Path.Combine(temp, "animation.mng");
            string output = Path.Combine(temp, "frames");
            File.Copy(Path.Combine(AppContext.BaseDirectory, "TestData", "animation.mng"), input);
            Assert.AreEqual("mng", FileTypeHelper.GetFileType(input));
            var imageResult = new ImageProcessingService(temp, temp).GetImgInitInfo(input, "magick", "magick");
            Assert.AreEqual("1", imageResult.code);
            Assert.AreEqual(32, imageResult.width);
            Assert.AreEqual(24, imageResult.height);
            Assert.AreEqual(output, AnimatedImageHelper.ExtractFrames(input, output));
            using (var info = JsonDocument.Parse(File.ReadAllText(Path.Combine(output, "info.json")))) {
                Assert.AreEqual(2, info.RootElement.GetProperty("frameCount").GetInt32());
            }
            using (var first = NetVips.Image.NewFromBuffer(File.ReadAllBytes(Path.Combine(output, "1.png"))))
            using (var second = NetVips.Image.NewFromBuffer(File.ReadAllBytes(Path.Combine(output, "2.png")))) {
                double[] red = first.Getpoint(16, 12);
                double[] blue = second.Getpoint(16, 12);
                Assert.IsTrue(red[0] > 200 && red[2] < 60);
                Assert.IsTrue(blue[0] < 60 && blue[2] > 200);
            }
            File.Delete(input);
            Assert.IsFalse(File.Exists(input));
        }
        finally {
            Directory.Delete(temp, true);
        }
    }

    // 驗證 ICO 的檔案類型和內嵌影像數可由 metadata 服務讀取。
    [TestMethod]
    public void IcoMetadataReportsImageCount() {
        string path = Path.Combine(AppContext.BaseDirectory, "TestData", "colors.ico");
        Assert.AreEqual("ico", FileTypeHelper.GetFileType(path));
        var metadata = new FileMetadataService().GetMetadata(path, 1000);
        Assert.AreEqual("1", metadata.code);
        Assert.IsTrue(metadata.data.Any(item => item.group == "Frames" && item.name == "Frame Count" && item.value == "1"));
    }

    // 驗證自製雙幀 DICOM 可透過 metadata 服務取得總幀數。
    [TestMethod]
    public void DicomMetadataReportsTwoFrames() {
        string path = Path.Combine(AppContext.BaseDirectory, "TestData", "synthetic-multiframe.dcm");
        var result = new FileMetadataService().GetMetadata(path, 1000);
        Assert.IsTrue(result.data.Any(item => item.group == "Frames" && item.name == "Frame Count" && item.value == "2"));
    }

    // 此雙幀 DICOM 目前以產品單圖路徑讀取時回報資料不足，與完整多幀讀取有差異。
    [TestMethod]
    [Ignore("雙幀 DICOM 以單圖路徑讀取時回報 insufficient image data")]
    public void DicomMultiframeInitializationReadsFirstFrame() {
        string path = Path.Combine(AppContext.BaseDirectory, "TestData", "synthetic-multiframe.dcm");
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            var result = new ImageProcessingService(temp, temp).GetImgInitInfo(path, "magick", "magick");
            Assert.AreEqual("1", result.code);
            Assert.AreEqual(96, result.width);
            Assert.AreEqual(64, result.height);
        }
        finally {
            Directory.Delete(temp, true);
        }
    }

    // 驗證 GIF metadata 可讀取兩幀及有限的循環次數。
    [TestMethod]
    public void GifMetadataReportsFramesAndLoopCount() {
        string path = Path.Combine(AppContext.BaseDirectory, "TestData", "animation-loop4.gif");
        Assert.AreEqual("gif", FileTypeHelper.GetFileType(path));
        var metadata = new FileMetadataService().GetMetadata(path, 1000);
        Assert.IsTrue(metadata.data.Any(item => item.group == "Frames" && item.name == "Frame Count" && item.value == "2"));
        Assert.IsTrue(metadata.data.Any(item => item.group == "Frames" && item.name == "Loop Count" && item.value == "3"),
            string.Join(", ", metadata.data.Where(item => item.group is "Frames" or "GIF Animation").Select(item => $"{item.group}/{item.name}={item.value}")));
    }

    // 檔案記錄重複兩次時，metadata 描述為 Twice，目前產品未將它轉為循環次數。
    [TestMethod]
    [Ignore("GIF Iteration Count 為 Twice 時尚未轉成 Loop Count")]
    public void GifMetadataReportsTwoIterations() {
        string path = Path.Combine(AppContext.BaseDirectory, "TestData", "animation.gif");
        var metadata = new FileMetadataService().GetMetadata(path, 1000);
        Assert.IsTrue(metadata.data.Any(item => item.group == "Frames" && item.name == "Loop Count" && item.value == "2"));
    }

    // 驗證動畫 WebP 的類型辨識、幀匯出和兩幀不同的顏色。
    [TestMethod]
    public void AnimatedWebpExtractionPreservesFrameContent() {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            string input = Path.Combine(temp, "animation.webp");
            string output = Path.Combine(temp, "frames");
            File.Copy(Path.Combine(AppContext.BaseDirectory, "TestData", "animation.webp"), input);
            Assert.AreEqual("webps", FileTypeHelper.GetFileType(input));
            Assert.AreEqual(output, AnimatedImageHelper.ExtractFrames(input, output));
            using (var info = JsonDocument.Parse(File.ReadAllText(Path.Combine(output, "info.json")))) {
                Assert.AreEqual(2, info.RootElement.GetProperty("frameCount").GetInt32());
                Assert.AreEqual(100, info.RootElement.GetProperty("frames").GetProperty("1").GetProperty("Delay").GetInt32());
                Assert.AreEqual(200, info.RootElement.GetProperty("frames").GetProperty("2").GetProperty("Delay").GetInt32());
            }
            using (var first = NetVips.Image.NewFromBuffer(File.ReadAllBytes(Path.Combine(output, "1.png"))))
            using (var second = NetVips.Image.NewFromBuffer(File.ReadAllBytes(Path.Combine(output, "2.png")))) {
                double[] red = first.Getpoint(16, 12);
                double[] blue = second.Getpoint(16, 12);
                Assert.IsTrue(red[0] > 200 && red[1] < 60 && red[2] < 60);
                Assert.IsTrue(blue[0] < 60 && blue[1] < 80 && blue[2] > 200);
            }
            File.Delete(input);
            Assert.IsFalse(File.Exists(input));
        }
        finally {
            Directory.Delete(temp, true);
        }
    }

    // 驗證 APNG 偵測、逐幀匯出、不同畫面、延遲與有限循環次數。
    [TestMethod]
    [DataRow("animation.apng")]
    [DataRow("animation-late.apng")]
    public void ApngExtractionPreservesFramesTimingAndLoopCount(string fixtureName) {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            string input = Path.Combine(temp, "animation.png");
            string output = Path.Combine(temp, "frames");
            File.Copy(Path.Combine(AppContext.BaseDirectory, "TestData", fixtureName), input);
            Assert.AreEqual("apng", FileTypeHelper.GetFileType(input));
            Assert.AreEqual(output, AnimatedImageHelper.ExtractFrames(input, output));
            using (var info = JsonDocument.Parse(File.ReadAllText(Path.Combine(output, "info.json")))) {
                var root = info.RootElement;
                Assert.AreEqual(2, root.GetProperty("frameCount").GetInt32());
                Assert.AreEqual(3, root.GetProperty("loopCount").GetInt32());
                Assert.AreEqual(100, root.GetProperty("frames").GetProperty("1").GetProperty("Delay").GetInt32());
                Assert.AreEqual(200, root.GetProperty("frames").GetProperty("2").GetProperty("Delay").GetInt32());
            }
            using (var first = NetVips.Image.NewFromBuffer(File.ReadAllBytes(Path.Combine(output, "0.png"))))
            using (var second = NetVips.Image.NewFromBuffer(File.ReadAllBytes(Path.Combine(output, "1.png")))) {
                Assert.AreEqual(32, first.Width);
                Assert.AreEqual(24, first.Height);
                CollectionAssert.AreEqual(new double[] { 240, 30, 20 }, first.Getpoint(16, 12));
                CollectionAssert.AreEqual(new double[] { 30, 50, 230 }, second.Getpoint(16, 12));
            }
            File.Delete(input);
            Assert.IsFalse(File.Exists(input));
        }
        finally {
            Directory.Delete(temp, true);
        }
    }
}
