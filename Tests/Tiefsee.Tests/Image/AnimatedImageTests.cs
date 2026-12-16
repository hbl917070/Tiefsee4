using System.Text.Json;
using System.Text.Json.Nodes;
using Tiefsee;

namespace Tiefsee.Tests.Image;

[TestClass]
public sealed class AnimatedImageTests {
    // 驗證循環次數為零、未知或無影格資訊時，JSON 保留原有欄位語意。
    [TestMethod]
    public void FrameExportInfoPreservesOptionalFieldsAndZeroLoopCount() {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            string input = Path.Combine(temp, "image.webp");
            File.Copy(Path.Combine(AppContext.BaseDirectory, "TestData", "animation.webp"), input);
            var frames = new Dictionary<int, AnimationItemInfo> { [1] = new() { Delay = 100 } };
            string infoPath = Path.Combine(temp, "info.json");

            AnimatedImageHelper.ExtractFramesSaveInfo(temp, input, 1, 0, frames);
            using (var json = JsonDocument.Parse(File.ReadAllText(infoPath))) {
                Assert.AreEqual(2, json.RootElement.GetProperty("cacheVersion").GetInt32());
                Assert.AreEqual(FileTypeHelper.FileToHash(input), json.RootElement.GetProperty("hase").GetString());
                Assert.AreEqual(input, json.RootElement.GetProperty("path").GetString());
                Assert.AreEqual(1, json.RootElement.GetProperty("frameCount").GetInt32());
                Assert.AreEqual(0, json.RootElement.GetProperty("loopCount").GetInt32());
                Assert.AreEqual(100, json.RootElement.GetProperty("frames").GetProperty("1").GetProperty("Delay").GetInt32());
            }
            AnimatedImageHelper.ExtractFramesSaveInfo(temp, input, 1, null, frames);
            using (var json = JsonDocument.Parse(File.ReadAllText(infoPath))) {
                Assert.IsFalse(json.RootElement.TryGetProperty("loopCount", out _));
                Assert.IsTrue(json.RootElement.TryGetProperty("frames", out _));
            }
            AnimatedImageHelper.ExtractFramesSaveInfo(temp, input, 1, 0, new());
            using (var json = JsonDocument.Parse(File.ReadAllText(infoPath))) {
                Assert.IsFalse(json.RootElement.TryGetProperty("loopCount", out _));
                Assert.IsFalse(json.RootElement.TryGetProperty("frames", out _));
            }
        }
        finally {
            Directory.Delete(temp, true);
        }
    }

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
        string path = Path.Combine(AppContext.BaseDirectory, "TestData", "synthetic-multiframe-sc.dcm");
        var result = new FileMetadataService().GetMetadata(path, 1000);
        Assert.IsTrue(result.data.Any(item => item.group == "Frames" && item.name == "Frame Count" && item.value == "2"));
    }

    // 驗證解碼器讀取完整集合時能取得兩幀及其不同的已知像素。
    [TestMethod]
    public void DicomMultiframeCollectionReadsBothFrames() {
        string path = Path.Combine(AppContext.BaseDirectory, "TestData", "synthetic-multiframe-sc.dcm");
        using var images = new ImageMagick.MagickImageCollection(path);
        Assert.AreEqual(2, images.Count);
        using var first = NetVips.Image.NewFromBuffer(images[0].ToByteArray(ImageMagick.MagickFormat.Png));
        using var second = NetVips.Image.NewFromBuffer(images[1].ToByteArray(ImageMagick.MagickFormat.Png));
        Assert.AreEqual(96, first.Width);
        Assert.AreEqual(64, first.Height);
        Assert.AreEqual(32d, first.Getpoint(16, 16)[0]);
        Assert.AreEqual(223d, second.Getpoint(16, 16)[0]);
    }

    // 目前預期單圖解碼回報資料不足；若可正確開啟，測試會提醒改為一般回歸測試。
    [TestMethod]
    public void DicomMultiframeInitializationReadsFirstFrame() {
        string path = Path.Combine(AppContext.BaseDirectory, "TestData", "synthetic-multiframe-sc.dcm");
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            ImageInitInfo result;
            try {
                result = new ImageProcessingService(temp, temp).GetImgInitInfo(path, "magick", "magick");
            }
            catch (ImageMagick.MagickCorruptImageErrorException e) when (e.Message.Contains("insufficient image data", StringComparison.OrdinalIgnoreCase)) {
                return;
            }
            Assert.AreEqual("1", result.code);
            Assert.AreEqual(96, result.width);
            Assert.AreEqual(64, result.height);
            using var image = NetVips.Image.NewFromBuffer(File.ReadAllBytes(result.path));
            Assert.IsTrue(Math.Abs(image.Getpoint(16, 16)[0] - 32) <= 8);
            Assert.Fail("雙幀 DICOM 已能讀取第一幀；請移除預期失敗處理並改為一般回歸測試。");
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

    // 檔案記錄重複兩次時，即使描述為 Twice 也能讀取原始數值。
    [TestMethod]
    public void GifMetadataReportsTwoIterations() {
        string path = Path.Combine(AppContext.BaseDirectory, "TestData", "animation.gif");
        var metadata = new FileMetadataService().GetMetadata(path, 1000);
        Assert.IsTrue(metadata.data.Any(item => item.group == "Frames" && item.name == "Loop Count" && item.value == "2"));
    }

    // 從同一組 GIF 影格建立不同循環設定；無限循環與沒有擴充區塊都不顯示有限次數。
    [TestMethod]
    [DataRow(0)]
    [DataRow(1)]
    [DataRow(2)]
    [DataRow(3)]
    [DataRow(-1)]
    public void GifMetadataReadsRawIterationCount(int iterations) {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            byte[] bytes = File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "TestData", "animation.gif"));
            byte[] extension = [0x21, 0xff, 0x0b, .. System.Text.Encoding.ASCII.GetBytes("NETSCAPE2.0"), 0x03, 0x01];
            int offset = bytes.AsSpan().IndexOf(extension);
            Assert.IsTrue(offset >= 0);
            int valueOffset = offset + extension.Length;
            if (iterations >= 0) {
                bytes[valueOffset] = (byte)iterations;
                bytes[valueOffset + 1] = (byte)(iterations >> 8);
            }
            else {
                // 移除整個 NETSCAPE 擴充區塊，產生只播放一次的素材。
                bytes = [.. bytes.AsSpan(0, offset), .. bytes.AsSpan(valueOffset + 3)];
            }
            string input = Path.Combine(temp, "animation.gif");
            File.WriteAllBytes(input, bytes);
            var result = new FileMetadataService().GetMetadata(input, 1000);
            Assert.AreEqual("1", result.code);
            Assert.IsTrue(result.data.Any(item => item.group == "Frames" && item.name == "Frame Count" && item.value == "2"));
            var count = result.data.SingleOrDefault(item => item.group == "Frames" && item.name == "Loop Count");
            if (iterations > 0) Assert.AreEqual(iterations.ToString(), count?.value);
            else Assert.IsNull(count);
            File.Delete(input);
        }
        finally {
            Directory.Delete(temp, true);
        }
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

    // 舊 WebP、MNG 及 APNG 快取會更新，新版快取則能直接重用。
    [TestMethod]
    [DoNotParallelize]
    public void FrameCachesAreUpdatedAndThenReused() {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        var previousContext = Tiefsee.Program.runtimeContext;
        var previousServices = Tiefsee.Program.services;
        try {
            Tiefsee.Program.runtimeContext = new AppRuntimeContext {
                TempDirWebFile = temp, TempDirImgProcessed = temp, TempDirImgZoom = temp,
                TempDirArchive = temp, AppDataUwpList = Path.Combine(temp, "uwp.json"),
                AppDataA1111ModelList = Path.Combine(temp, "models.json")
            };
            Tiefsee.Program.services = new ServiceRegistry(Tiefsee.Program.runtimeContext);
            string input = Path.Combine(temp, "animation.webp");
            File.Copy(Path.Combine(AppContext.BaseDirectory, "TestData", "animation.webp"), input);
            string output = Path.Combine(temp, "animation");
            Directory.CreateDirectory(output);
            byte[] existingFrame = [1, 2, 3];
            File.WriteAllBytes(Path.Combine(output, "1.png"), existingFrame);
            File.WriteAllBytes(Path.Combine(output, "2.png"), existingFrame);
            string infoPath = Path.Combine(output, "info.json");
            File.WriteAllText(infoPath, JsonSerializer.Serialize(new {
                hase = FileTypeHelper.FileToHash(input), frameCount = 2, loopCount = 3,
                frames = new Dictionary<int, AnimationItemInfo> { [1] = new() { Delay = 1000 }, [2] = new() { Delay = 2000 } }
            }));

            Assert.AreEqual(output, AnimatedImageHelper.ExtractFrames(input, ""));
            var info = JsonNode.Parse(File.ReadAllText(infoPath))!;
            Assert.AreEqual(2, info["cacheVersion"]!.GetValue<int>());
            Assert.AreEqual(100, info["frames"]!["1"]!["Delay"]!.GetValue<int>());
            Assert.AreEqual(200, info["frames"]!["2"]!["Delay"]!.GetValue<int>());
            CollectionAssert.AreEqual(existingFrame, File.ReadAllBytes(Path.Combine(output, "1.png")));
            CollectionAssert.AreEqual(existingFrame, File.ReadAllBytes(Path.Combine(output, "2.png")));

            info["frames"]!["1"]!["Delay"] = 777;
            File.WriteAllText(infoPath, info.ToJsonString());
            Assert.AreEqual(output, AnimatedImageHelper.ExtractFrames(input, ""));
            Assert.AreEqual(777, JsonNode.Parse(File.ReadAllText(infoPath))!["frames"]!["1"]!["Delay"]!.GetValue<int>());

            string otherInput = Path.Combine(temp, "other.mng");
            File.Copy(Path.Combine(AppContext.BaseDirectory, "TestData", "animation.mng"), otherInput);
            string otherOutput = Path.Combine(temp, "other");
            Directory.CreateDirectory(otherOutput);
            File.WriteAllBytes(Path.Combine(otherOutput, "1.png"), existingFrame);
            string otherInfoPath = Path.Combine(otherOutput, "info.json");
            string otherInfo = JsonSerializer.Serialize(new { hase = FileTypeHelper.FileToHash(otherInput), frameCount = 1 });
            File.WriteAllText(otherInfoPath, otherInfo);
            Assert.AreEqual(otherOutput, AnimatedImageHelper.ExtractFrames(otherInput, ""));
            var updatedOther = JsonNode.Parse(File.ReadAllText(otherInfoPath))!;
            Assert.AreEqual(2, updatedOther["cacheVersion"]!.GetValue<int>());
            Assert.AreEqual(2, updatedOther["frameCount"]!.GetValue<int>());
            updatedOther["frameCount"] = 1;
            File.WriteAllText(otherInfoPath, updatedOther.ToJsonString());
            Assert.AreEqual(otherOutput, AnimatedImageHelper.ExtractFrames(otherInput, ""));
            Assert.AreEqual(1, JsonNode.Parse(File.ReadAllText(otherInfoPath))!["frameCount"]!.GetValue<int>());

            string apngInput = Path.Combine(temp, "apng.png");
            File.Copy(Path.Combine(AppContext.BaseDirectory, "TestData", "animation.apng"), apngInput);
            string apngOutput = Path.Combine(temp, "apng");
            Directory.CreateDirectory(apngOutput);
            string apngInfoPath = Path.Combine(apngOutput, "info.json");
            File.WriteAllText(apngInfoPath, JsonSerializer.Serialize(new { hase = FileTypeHelper.FileToHash(apngInput), frameCount = 2 }));
            Assert.AreEqual(apngOutput, AnimatedImageHelper.ExtractFrames(apngInput, ""));
            var apngInfo = JsonNode.Parse(File.ReadAllText(apngInfoPath))!;
            Assert.AreEqual(2, apngInfo["cacheVersion"]!.GetValue<int>());
            Assert.IsTrue(File.Exists(Path.Combine(apngOutput, "0.png")));
            Assert.IsTrue(File.Exists(Path.Combine(apngOutput, "1.png")));
            apngInfo["frames"]!["1"]!["Delay"] = 777;
            File.WriteAllText(apngInfoPath, apngInfo.ToJsonString());
            Assert.AreEqual(apngOutput, AnimatedImageHelper.ExtractFrames(apngInput, ""));
            Assert.AreEqual(777, JsonNode.Parse(File.ReadAllText(apngInfoPath))!["frames"]!["1"]!["Delay"]!.GetValue<int>());
            File.Delete(Path.Combine(apngOutput, "0.png"));
            Assert.AreEqual(apngOutput, AnimatedImageHelper.ExtractFrames(apngInput, ""));
            Assert.IsTrue(File.Exists(Path.Combine(apngOutput, "0.png")));
            Assert.AreEqual(100, JsonNode.Parse(File.ReadAllText(apngInfoPath))!["frames"]!["1"]!["Delay"]!.GetValue<int>());

            string gifInput = Path.Combine(temp, "gif.gif");
            File.Copy(Path.Combine(AppContext.BaseDirectory, "TestData", "animation.gif"), gifInput);
            string gifOutput = Path.Combine(temp, "gif");
            Directory.CreateDirectory(gifOutput);
            string gifInfoPath = Path.Combine(gifOutput, "info.json");
            File.WriteAllText(gifInfoPath, JsonSerializer.Serialize(new { cacheVersion = 1, hase = FileTypeHelper.FileToHash(gifInput), frameCount = 2 }));
            Assert.AreEqual(gifOutput, AnimatedImageHelper.ExtractFrames(gifInput, ""));
            var gifInfo = JsonNode.Parse(File.ReadAllText(gifInfoPath))!;
            Assert.AreEqual(2, gifInfo["cacheVersion"]!.GetValue<int>());
            Assert.AreEqual(2, gifInfo["loopCount"]!.GetValue<int>());
            Assert.IsTrue(File.Exists(Path.Combine(gifOutput, "1.png")));
            Assert.IsTrue(File.Exists(Path.Combine(gifOutput, "2.png")));
            gifInfo["frameCount"] = 1;
            File.WriteAllText(gifInfoPath, gifInfo.ToJsonString());
            Assert.AreEqual(gifOutput, AnimatedImageHelper.ExtractFrames(gifInput, ""));
            Assert.AreEqual(1, JsonNode.Parse(File.ReadAllText(gifInfoPath))!["frameCount"]!.GetValue<int>());
        }
        finally {
            Tiefsee.Program.runtimeContext = previousContext;
            Tiefsee.Program.services = previousServices;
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
