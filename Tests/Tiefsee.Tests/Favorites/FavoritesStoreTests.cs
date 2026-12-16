using System.Text.Json;
using Tiefsee;

namespace Tiefsee.Tests.Favorites;

[TestClass]
public sealed class FavoritesStoreTests {
    private string _directory = null!;
    private string _path = null!;
    private FavoritesStoreService _store = null!;

    [TestInitialize]
    public void Initialize() {
        _directory = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        _path = Path.Combine(_directory, "Favorites.json");
        _store = new FavoritesStoreService(_path);
    }

    [TestCleanup]
    public void Cleanup() {
        if (Directory.Exists(_directory)) Directory.Delete(_directory, true);
    }

    // 尚未建立收藏檔時回傳空文件，且讀取不會建立檔案。
    [TestMethod]
    public async Task MissingFileReturnsEmptyDocumentWithoutCreatingFile() {
        using var result = JsonDocument.Parse(await _store.ReadJson());
        Assert.AreEqual(1, result.RootElement.GetProperty("version").GetInt32());
        Assert.AreEqual(0, result.RootElement.GetProperty("items").GetArrayLength());
        Assert.IsFalse(File.Exists(_path));
    }

    // 覆寫既有收藏後，路徑、群組內容與載入模式會正規化，且不留下暫存檔。
    [TestMethod]
    public async Task SaveAndReadNormalizesItemsAndReplacesExistingDocument() {
        string filePath = Path.Combine(_directory, "sub", "..", "image.png");
        string directoryPath = Path.Combine(_directory, "folder", ".");
        var input = new FavoritesDocument {
            Items = [
                new() { Id = "group", Type = "group", Path = "ignored", Items = [
                    new() { Id = "file", Type = "file", Path = filePath, LoadContent = "firstDirectory", Items = [new() { Id = "ignored" }] },
                    new() { Id = "folder", Type = "directory", Path = directoryPath, LoadContent = "firstDirectory" },
                    new() { Id = "default", Type = "directory", Path = directoryPath, LoadContent = "invalid" },
                ] },
            ],
        };
        await _store.SaveJson("""{"version":1,"items":[]}""");
        await _store.SaveJson(JsonSerializer.Serialize(input));

        using var result = JsonDocument.Parse(await _store.ReadJson());
        var group = result.RootElement.GetProperty("items")[0];
        Assert.AreEqual("group", group.GetProperty("id").GetString());
        Assert.AreEqual("", group.GetProperty("path").GetString());
        var items = group.GetProperty("items");
        Assert.AreEqual(3, items.GetArrayLength());
        Assert.AreEqual(Path.GetFullPath(filePath), items[0].GetProperty("path").GetString());
        Assert.AreEqual("firstFile", items[0].GetProperty("loadContent").GetString());
        Assert.AreEqual(0, items[0].GetProperty("items").GetArrayLength());
        Assert.AreEqual(Path.GetFullPath(directoryPath), items[1].GetProperty("path").GetString());
        Assert.AreEqual("firstDirectory", items[1].GetProperty("loadContent").GetString());
        Assert.AreEqual("firstFile", items[2].GetProperty("loadContent").GetString());
        Assert.AreEqual(0, Directory.GetFiles(_directory, "*.tmp").Length);
    }

    // 拒絕無效的收藏資料，保留原有檔案及其內容。
    [TestMethod]
    [DataRow("""{"version":2,"items":[]}""")] // 不支援的版本
    [DataRow("""{"version":1,"items":null}""")] // 缺少項目清單
    [DataRow("""{"version":1,"items":[{"id":"","type":"file","path":"a"}]}""")] // 空識別碼
    [DataRow("""{"version":1,"items":[{"id":"x","type":"group","items":[{"id":"x","type":"file","path":"a"}]}]}""")] // 跨層重複識別碼
    [DataRow("""{"version":1,"items":[{"id":"x","type":"group","items":[{"id":"y","type":"group"}]}]}""")] // 巢狀群組
    [DataRow("""{"version":1,"items":[{"id":"x","type":"unknown","path":"a"}]}""")] // 無效類型
    [DataRow("""{"version":1,"items":[{"id":"x","type":"file","path":"  "}]}""")] // 空白路徑
    public async Task InvalidSaveLeavesExistingFileUnchanged(string invalidJson) {
        await _store.SaveJson("""{"version":1,"items":[{"id":"saved","type":"file","path":"a"}]}""");
        string before = await File.ReadAllTextAsync(_path);
        await Assert.ThrowsExactlyAsync<InvalidDataException>(() => _store.SaveJson(invalidJson));
        Assert.AreEqual(before, await File.ReadAllTextAsync(_path));
        using var result = JsonDocument.Parse(await _store.ReadJson());
        Assert.AreEqual("saved", result.RootElement.GetProperty("items")[0].GetProperty("id").GetString());
        Assert.AreEqual(0, Directory.GetFiles(_directory, "*.tmp").Length);
    }

    // JSON 格式錯誤時不覆寫既有收藏。
    [TestMethod]
    public async Task InvalidJsonDoesNotOverwriteExistingFile() {
        await _store.SaveJson("""{"version":1,"items":[]}""");
        string before = await File.ReadAllTextAsync(_path);
        await Assert.ThrowsExactlyAsync<JsonException>(() => _store.SaveJson("{"));
        Assert.AreEqual(before, await File.ReadAllTextAsync(_path));
    }

    // 讀取不支援的收藏版本時回報錯誤。
    [TestMethod]
    public async Task ReadRejectsUnsupportedVersion() {
        Directory.CreateDirectory(_directory);
        await File.WriteAllTextAsync(_path, """{"version":2,"items":[]}""");
        await Assert.ThrowsExactlyAsync<InvalidDataException>(() => _store.ReadJson());
    }
}
