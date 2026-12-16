using Tiefsee;

namespace Tiefsee.Tests.FileOperations;

[TestClass]
public sealed class FileTransferTests {
    private string _temp = null!;
    private string _source = null!;

    [TestInitialize]
    public void Initialize() {
        _temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        string sourceDir = Path.Combine(_temp, "來源");
        Directory.CreateDirectory(sourceDir);
        _source = Path.Combine(sourceDir, "原圖.txt");
        File.WriteAllText(_source, "source content");
    }

    [TestCleanup]
    public void Cleanup() {
        if (Directory.Exists(_temp)) Directory.Delete(_temp, true);
    }

    // 完整目標路徑可複製或移動；複製保留來源，移動移除來源，內容均正確。
    [TestMethod]
    [DataRow(false)]
    [DataRow(true)]
    public void AbsoluteDestinationPreservesContents(bool move) {
        string destination = Path.Combine(_temp, "複本.txt");
        Transfer(move, _source, destination);
        Assert.AreEqual("source content", File.ReadAllText(destination));
        Assert.AreEqual(!move, File.Exists(_source));
        if (!move) Assert.AreEqual("source content", File.ReadAllText(_source));
    }

    // 相對目標以來源資料夾為基準，並處理空白、斜線及相對路徑片段。
    [TestMethod]
    [DataRow(false)]
    [DataRow(true)]
    public void RelativeDestinationUsesSourceDirectory(bool move) {
        string destination = Path.Combine(_temp, "目標", "複本.txt");
        Directory.CreateDirectory(Path.GetDirectoryName(destination)!);
        Transfer(move, _source, "  ../目標/複本.txt  ");
        Assert.AreEqual("source content", File.ReadAllText(destination));
        Assert.AreEqual(!move, File.Exists(_source));
    }

    // 目標資料夾不存在但上一層存在時，允許建立一層並完成操作。
    [TestMethod]
    [DataRow(false)]
    [DataRow(true)]
    public void CreatesOneMissingDestinationDirectory(bool move) {
        string destination = Path.Combine(_temp, "來源", "新資料夾", "複本.txt");
        Transfer(move, _source, "新資料夾/複本.txt");
        Assert.AreEqual("source content", File.ReadAllText(destination));
        Assert.AreEqual(!move, File.Exists(_source));
    }

    // 目標已存在時不得覆寫；無論複製或移動，來源和目標內容都要保留。
    [TestMethod]
    [DataRow(false)]
    [DataRow(true)]
    public void ExistingDestinationDoesNotOverwriteEitherFile(bool move) {
        string destination = Path.Combine(_temp, "existing.txt");
        File.WriteAllText(destination, "destination content");
        Assert.ThrowsExactly<IOException>(() => Transfer(move, _source, destination));
        Assert.AreEqual("source content", File.ReadAllText(_source));
        Assert.AreEqual("destination content", File.ReadAllText(destination));
    }

    // 來源與目標相同時，複製回報衝突，移動維持原狀，兩者均保留內容。
    [TestMethod]
    [DataRow(false)]
    [DataRow(true)]
    public void SameSourceAndDestinationPreservesFile(bool move) {
        if (move) Transfer(true, _source, _source);
        else Assert.ThrowsExactly<IOException>(() => Transfer(false, _source, _source));
        Assert.AreEqual("source content", File.ReadAllText(_source));
    }

    // 目標路徑缺少多層資料夾時拒絕操作，不建立資料夾也不移除來源。
    [TestMethod]
    [DataRow(false)]
    [DataRow(true)]
    public void MissingParentDirectoryDoesNotChangeSource(bool move) {
        string missing = Path.Combine(_temp, "來源", "missing");
        Assert.ThrowsExactly<DirectoryNotFoundException>(() => Transfer(move, _source, "missing/nested/file.txt"));
        Assert.IsFalse(Directory.Exists(missing));
        Assert.AreEqual("source content", File.ReadAllText(_source));
    }

    // 空白目標與 Windows 磁碟相對路徑不能依賴程序的目前工作目錄。
    [TestMethod]
    [DataRow(false, "")]
    [DataRow(true, "  ")]
    [DataRow(false, "C:relative.txt")]
    [DataRow(true, "C:relative.txt")]
    public void InvalidDestinationDoesNotChangeSource(bool move, string destination) {
        Assert.ThrowsExactly<ArgumentException>(() => Transfer(move, _source, destination));
        Assert.AreEqual("source content", File.ReadAllText(_source));
    }

    // 找不到來源時不得建立目標檔案，已有的其他檔案不受影響。
    [TestMethod]
    [DataRow(false)]
    [DataRow(true)]
    public void MissingSourceDoesNotCreateDestination(bool move) {
        string missingSource = Path.Combine(_temp, "missing.txt");
        string destination = Path.Combine(_temp, "destination.txt");
        Assert.ThrowsExactly<FileNotFoundException>(() => Transfer(move, missingSource, destination));
        Assert.IsFalse(File.Exists(destination));
        Assert.AreEqual("source content", File.ReadAllText(_source));
    }

    private static void Transfer(bool move, string source, string destination) {
        if (move) FileTransferHelper.Move(source, destination);
        else FileTransferHelper.Copy(source, destination);
    }
}
