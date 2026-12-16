using System.IO.Compression;
using System.Text;
using Tiefsee;

namespace Tiefsee.Tests.Archive;

[TestClass]
public sealed class ArchivePreviewTests {
    private const string Window1 = "window0001";
    private const string Window2 = "window0002";
    private string _temp = null!;
    private string _archive = null!;
    private ArchivePreviewService _service = null!;

    [TestInitialize]
    public void Initialize() {
        _temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(_temp);
        _archive = Path.Combine(_temp, "sample.zip");
        _service = new ArchivePreviewService(Path.Combine(_temp, "preview"));
    }

    [TestCleanup]
    public void Cleanup() {
        _service.Dispose();
        if (Directory.Exists(_temp)) Directory.Delete(_temp, true);
    }

    // 預覽實際 ZIP 內容，並確認重複或並行讀取同一項目取得完整且一致的暫存檔。
    [TestMethod]
    public async Task OpensAndExtractsEntryForConcurrentRequests() {
        CreateArchive(("folder/picture.txt", "image content"), ("other.txt", "other content"));
        var session = await _service.OpenAsync(_archive, "", Window1);
        Assert.AreEqual("ready", session.status);
        var entry = session.entries.Single(item => item.name.Replace('\\', '/') == "folder/picture.txt");
        Assert.IsFalse(entry.isHighRisk);
        Assert.AreEqual(Encoding.UTF8.GetByteCount("image content"), entry.size);

        string[] paths = await Task.WhenAll(
            _service.GetEntryPathAsync(session.sessionId, entry.entryId),
            _service.GetEntryPathAsync(session.sessionId, entry.entryId));
        Assert.AreEqual(paths[0], paths[1]);
        Assert.AreEqual("image content", await File.ReadAllTextAsync(paths[0]));
        Assert.IsTrue(Path.GetFullPath(paths[0]).StartsWith(
            Path.GetFullPath(session.tempDirectory) + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase));
        Assert.AreEqual(paths[0], await _service.GetEntryPathAsync(session.sessionId, entry.entryId));
        Assert.IsTrue(_service.IsArchiveTempPathProtected(paths[0]));
    }

    // 多視窗共用同一來源版本；關閉一個視窗後另一個仍可讀取，最後釋放才移除 session。
    [TestMethod]
    public async Task ClosingOneOwnerKeepsSessionAvailableToOtherOwner() {
        CreateArchive(("file.txt", "shared"));
        var first = await _service.OpenAsync(_archive, "", Window1);
        var second = await _service.OpenAsync(_archive, "", Window2);
        Assert.AreEqual(first.sessionId, second.sessionId);
        Assert.IsTrue(_service.Close(first.sessionId, Window1));
        Assert.IsFalse(_service.Close(first.sessionId, Window1));
        string path = await _service.GetEntryPathAsync(second.sessionId, second.entries[0].entryId);
        Assert.AreEqual("shared", await File.ReadAllTextAsync(path));
        Assert.IsTrue(_service.IsArchiveTempPathProtected(path));
        Assert.AreEqual(1, _service.CloseWindow(Window2));
        Assert.IsFalse(_service.IsArchiveTempPathProtected(path));
        Assert.AreEqual("sessionNotFound", Assert.ThrowsExactly<ArchivePreviewException>(
            () => _service.GetEntry(second.sessionId, second.entries[0].entryId)).ErrorCode);
    }

    // 高風險 entry 可列出 metadata，但不能以預覽服務寫入暫存檔。
    [TestMethod]
    public async Task HighRiskEntryCannotBeMaterialized() {
        CreateArchive(("run.EXE", "not an executable"), ("safe.txt", "safe"));
        var session = await _service.OpenAsync(_archive, "", Window1);
        var blocked = session.entries.Single(item => item.name == "run.EXE");
        var safe = session.entries.Single(item => item.name == "safe.txt");
        Assert.IsTrue(blocked.isHighRisk);
        Assert.IsFalse(safe.isHighRisk);
        Assert.AreEqual(".exe", _service.GetBlockedEntryExtension(session.sessionId, blocked.entryId).ToLowerInvariant());
        var error = await Assert.ThrowsExactlyAsync<ArchivePreviewException>(
            () => _service.GetEntryPathAsync(session.sessionId, blocked.entryId));
        Assert.AreEqual("highRiskEntryBlocked", error.ErrorCode);
        Assert.AreEqual(403, error.StatusCode);
        Assert.AreEqual(0, Directory.GetFiles(session.tempDirectory, "*", SearchOption.AllDirectories).Length);
        Assert.AreEqual("safe", await File.ReadAllTextAsync(await _service.GetEntryPathAsync(session.sessionId, safe.entryId)));
    }

    // 拒絕會穿越路徑、使用磁碟代號或 Windows 保留名稱的 entry。
    [TestMethod]
    [DataRow("../escape.txt")]
    [DataRow("folder/../../escape.txt")]
    [DataRow("C:/escape.txt")]
    [DataRow("folder/CON.txt")]
    [DataRow("folder/trailing./file.txt")]
    public async Task UnsafeEntryPathIsRejected(string entryName) {
        CreateArchive((entryName, "content"));
        var error = await Assert.ThrowsExactlyAsync<ArchivePreviewException>(
            () => _service.OpenAsync(_archive, "", Window1));
        Assert.AreEqual("unsafeEntryPath", error.ErrorCode);
        Assert.IsFalse(File.Exists(Path.Combine(_temp, "escape.txt")));
    }

    // 大小寫不同但在 Windows 視為相同路徑的 entry 不應共存於預覽 session。
    [TestMethod]
    public async Task CaseInsensitiveEntryCollisionIsRejected() {
        CreateArchive(("folder/Picture.txt", "first"), ("folder/picture.txt", "second"));
        var error = await Assert.ThrowsExactlyAsync<ArchivePreviewException>(
            () => _service.OpenAsync(_archive, "", Window1));
        Assert.AreEqual("entryPathCollision", error.ErrorCode);
    }

    // 壓縮檔來源時間改變時，重新開啟應建立新版本 session，不沿用舊識別碼。
    [TestMethod]
    public async Task ModifiedArchiveGetsNewSession() {
        CreateArchive(("file.txt", "content"));
        var first = await _service.OpenAsync(_archive, "", Window1);
        DateTime originalTime = File.GetLastWriteTimeUtc(_archive);
        File.SetLastWriteTimeUtc(_archive, originalTime.AddMinutes(-5));
        var second = await _service.OpenAsync(_archive, "", Window2);
        Assert.AreNotEqual(first.sessionId, second.sessionId);
        Assert.AreEqual("content", await File.ReadAllTextAsync(await _service.GetEntryPathAsync(second.sessionId, second.entries[0].entryId)));
    }

    // 資料夾可以列出，但不能作為檔案解壓；不存在的 entry 同樣不得解壓。
    [TestMethod]
    public async Task DirectoryEntryCannotBeMaterialized() {
        CreateArchive(("folder/", ""), ("folder/file.txt", "content"));
        var session = await _service.OpenAsync(_archive, "", Window1);
        var directory = session.entries.Single(item => item.isDirectory);
        var error = await Assert.ThrowsExactlyAsync<ArchivePreviewException>(
            () => _service.GetEntryPathAsync(session.sessionId, directory.entryId));
        Assert.AreEqual("entryIsDirectory", error.ErrorCode);
    }

    // 缺少壓縮檔、無效視窗與不存在的 entry 回報明確錯誤，不影響正常 session。
    [TestMethod]
    public async Task InvalidRequestsReturnExpectedErrors() {
        var missing = await Assert.ThrowsExactlyAsync<ArchivePreviewException>(
            () => _service.OpenAsync(_archive, "", Window1));
        Assert.AreEqual("archiveNotFound", missing.ErrorCode);
        CreateArchive(("file.txt", "content"));
        var invalidWindow = await Assert.ThrowsExactlyAsync<ArchivePreviewException>(
            () => _service.OpenAsync(_archive, "", "short"));
        Assert.AreEqual("invalidParameter", invalidWindow.ErrorCode);
        var session = await _service.OpenAsync(_archive, "", Window1);
        var missingEntry = await Assert.ThrowsExactlyAsync<ArchivePreviewException>(
            () => _service.GetEntryPathAsync(session.sessionId, -1));
        Assert.AreEqual("entryNotFound", missingEntry.ErrorCode);
        Assert.AreEqual("content", await File.ReadAllTextAsync(await _service.GetEntryPathAsync(session.sessionId, session.entries[0].entryId)));
    }

    // ZIP 可先讀取目錄；未輸入密碼時禁止解壓，錯誤密碼不妨礙後續使用正確密碼。
    [TestMethod]
    public async Task EncryptedZipRequiresCorrectPasswordBeforeExtraction() {
        CopyEncryptedFixture("password-aes.zip");
        var locked = await _service.OpenAsync(_archive, "", Window1);
        Assert.IsTrue(locked.hasEncryptedEntries);
        Assert.IsFalse(locked.isPasswordVerified);
        var entry = locked.entries.Single(item => item.name == "message.txt");
        var required = await Assert.ThrowsExactlyAsync<ArchivePreviewException>(
            () => _service.GetEntryPathAsync(locked.sessionId, entry.entryId));
        Assert.AreEqual("passwordRequired", required.ErrorCode);
        Assert.AreEqual(401, required.StatusCode);
        Assert.AreEqual(0, Directory.GetFiles(locked.tempDirectory, "*", SearchOption.AllDirectories).Length);

        var wrong = await Assert.ThrowsExactlyAsync<ArchivePreviewException>(
            () => _service.OpenAsync(_archive, "incorrect", Window1));
        Assert.AreEqual("passwordIncorrect", wrong.ErrorCode);
        Assert.AreEqual(401, wrong.StatusCode);
        var unlocked = await _service.OpenAsync(_archive, "tiefsee-test", Window1);
        Assert.AreEqual(locked.sessionId, unlocked.sessionId);
        Assert.IsTrue(unlocked.isPasswordVerified);
        Assert.AreEqual("Tiefsee encrypted fixture", await File.ReadAllTextAsync(
            await _service.GetEntryPathAsync(unlocked.sessionId, entry.entryId)));
    }

    // 加密 7z 檔頭無法先列出檔名；缺少或錯誤密碼應拒絕，正確密碼可開啟並解壓。
    [TestMethod]
    public async Task Encrypted7zHeaderRequiresPasswordToOpen() {
        CopyEncryptedFixture("password-header.7z");
        var required = await Assert.ThrowsExactlyAsync<ArchivePreviewException>(
            () => _service.OpenAsync(_archive, "", Window1));
        Assert.AreEqual("passwordRequired", required.ErrorCode);
        Assert.AreEqual(401, required.StatusCode);
        var wrong = await Assert.ThrowsExactlyAsync<ArchivePreviewException>(
            () => _service.OpenAsync(_archive, "incorrect", Window1));
        Assert.AreEqual("passwordIncorrect", wrong.ErrorCode);
        Assert.AreEqual(401, wrong.StatusCode);
        var unlocked = await _service.OpenAsync(_archive, "tiefsee-test", Window1);
        Assert.IsTrue(unlocked.hasEncryptedEntries);
        Assert.IsTrue(unlocked.isPasswordVerified);
        var entry = unlocked.entries.Single(item => item.name == "message.txt");
        Assert.AreEqual("Tiefsee encrypted fixture", await File.ReadAllTextAsync(
            await _service.GetEntryPathAsync(unlocked.sessionId, entry.entryId)));
    }

    // 密碼僅由同一服務實例在記憶體快取；關閉 session 後可重用，新實例則須重新輸入。
    [TestMethod]
    [DataRow("password-aes.zip")]
    [DataRow("password-header.7z")]
    public async Task VerifiedPasswordIsReusedOnlyWithinService(string fixture) {
        CopyEncryptedFixture(fixture);
        var unlocked = await _service.OpenAsync(_archive, "tiefsee-test", Window1);
        Assert.IsTrue(unlocked.isPasswordVerified);
        Assert.IsTrue(_service.Close(unlocked.sessionId, Window1));
        var reopened = await _service.OpenAsync(_archive, "", Window2);
        Assert.IsTrue(reopened.isPasswordVerified);
        Assert.AreEqual("Tiefsee encrypted fixture", await File.ReadAllTextAsync(
            await _service.GetEntryPathAsync(reopened.sessionId, reopened.entries.Single().entryId)));
        _service.Dispose();

        using var fresh = new ArchivePreviewService(Path.Combine(_temp, "fresh-preview"));
        if (fixture.EndsWith(".7z", StringComparison.Ordinal)) {
            var required = await Assert.ThrowsExactlyAsync<ArchivePreviewException>(
                () => fresh.OpenAsync(_archive, "", Window1));
            Assert.AreEqual("passwordRequired", required.ErrorCode);
        }
        else {
            var locked = await fresh.OpenAsync(_archive, "", Window1);
            Assert.IsFalse(locked.isPasswordVerified);
            var required = await Assert.ThrowsExactlyAsync<ArchivePreviewException>(
                () => fresh.GetEntryPathAsync(locked.sessionId, locked.entries.Single().entryId));
            Assert.AreEqual("passwordRequired", required.ErrorCode);
        }
    }

    private void CopyEncryptedFixture(string name) {
        _archive = Path.Combine(_temp, name);
        File.Copy(Path.Combine(AppContext.BaseDirectory, "TestData", name), _archive);
    }

    private void CreateArchive(params (string Name, string Content)[] entries) {
        using var zip = ZipFile.Open(_archive, ZipArchiveMode.Create);
        foreach (var (name, content) in entries) {
            var entry = zip.CreateEntry(name);
            using var writer = new StreamWriter(entry.Open(), new UTF8Encoding(false));
            writer.Write(content);
        }
    }
}
