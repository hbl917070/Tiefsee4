using Tiefsee;

namespace Tiefsee.Tests.FileTypes;

[TestClass]
public sealed class FileTypeTests {
    private string _temp = null!;

    [TestInitialize]
    public void Initialize() {
        _temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(_temp);
    }

    [TestCleanup]
    public void Cleanup() {
        if (Directory.Exists(_temp)) Directory.Delete(_temp, true);
    }

    // 可辨識的內容應優先於錯誤副檔名，包含靜態與動畫圖片。
    [TestMethod]
    [DataRow("colors.jpg", "jpg")]
    [DataRow("colors.png", "png")]
    [DataRow("colors.psd", "psd")]
    [DataRow("colors.tif", "tif")]
    [DataRow("colors.jxl", "jxl")]
    [DataRow("colors.webp", "webp")]
    [DataRow("animation.webp", "webps")]
    [DataRow("animation.apng", "apng")]
    [DataRow("animation-late.apng", "apng")]
    [DataRow("animation.gif", "gif")]
    public void RecognizedHeaderTakesPriorityOverExtension(string fixture, string expected) {
        string path = Path.Combine(_temp, "image.wrong");
        File.Copy(Path.Combine(AppContext.BaseDirectory, "TestData", fixture), path);
        Assert.AreEqual(expected, FileTypeHelper.GetFileType(path));
        File.Delete(path);
        Assert.IsFalse(File.Exists(path));
    }

    // TIFF 和 BigTIFF 的大小端檔頭，以及 JPEG XL 的兩種檔頭都應辨識。
    [TestMethod]
    [DataRow("49492A00", "tif")] // TIFF，小端
    [DataRow("4D4D002A", "tif")] // TIFF，大端
    [DataRow("49492B00", "tif")] // BigTIFF，小端
    [DataRow("4D4D002B", "tif")] // BigTIFF，大端
    [DataRow("FF0A", "jxl")] // JPEG XL codestream
    [DataRow("0000000C4A584C200D0A870A", "jxl")] // JPEG XL container
    public void RecognizesSupportedHeaderVariants(string hex, string expected) {
        string path = WriteBytes("image.unknown", Convert.FromHexString(hex));
        Assert.AreEqual(expected, FileTypeHelper.GetFileType(path));
    }

    // 未知內容、空檔、截斷檔或不存在的檔案皆以最後一段副檔名回退並轉小寫。
    [TestMethod]
    [DataRow("", "empty.PNG", "png")]
    [DataRow("FFD8", "truncated.BMP", "bmp")]
    [DataRow("89504E470D0A1A", "truncated.TIF", "tif")]
    [DataRow("01020304", "archive.part.JPEG", "jpeg")]
    [DataRow("01020304", "no-extension", "")]
    public void UnknownOrIncompleteContentFallsBackToExtension(string hex, string name, string expected) {
        string path = WriteBytes(name, Convert.FromHexString(hex));
        Assert.AreEqual(expected, FileTypeHelper.GetFileType(path));
    }

    // 檔案不存在時仍可依副檔名辨識，不會嘗試讀取不存在的檔案。
    [TestMethod]
    public void MissingFileFallsBackToExtension() {
        string path = Path.Combine(_temp, "missing.WeBp");
        Assert.AreEqual("webp", FileTypeHelper.GetFileType(path));
        Assert.IsFalse(File.Exists(path));
    }

    // IDAT 之後的圖片資料即使含有 acTL 位元組，也不應被當成動畫控制區塊。
    [TestMethod]
    public void PngDoesNotTreatAnimationMarkerAfterIdatAsApng() {
        string path = WriteBytes("image.dat", Convert.FromHexString(
            "89504E470D0A1A0A" + "0000000D49484452" + "00000000000000000000000000" +
            "00000000" + "0000000849444154" + "086163544C000000"));
        Assert.AreEqual("png", FileTypeHelper.GetFileType(path));
    }

    private string WriteBytes(string name, byte[] bytes) {
        string path = Path.Combine(_temp, name);
        File.WriteAllBytes(path, bytes);
        return path;
    }
}
