using Tiefsee;

namespace Tiefsee.Tests.FileOperations;

[TestClass]
public sealed class UndoRenameTests {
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

    // 檔案與資料夾重新命名後，使用原項目身分可還原名稱及內容。
    [TestMethod]
    [DataRow(false)]
    [DataRow(true)]
    public void UndoRestoresOriginalNameAndContents(bool directory) {
        string original = Path.Combine(_temp, "original");
        string current = Path.Combine(_temp, "renamed");
        CreateItem(original, directory, "original content");
        MoveItem(original, current, directory);
        var identity = FileOperationUndoHelper.GetIdentity(current);

        FileOperationUndoHelper.Undo(current, original, identity, directory);
        Assert.IsFalse(ItemExists(current, directory));
        Assert.AreEqual("original content", ReadItem(original, directory));
    }

    // 原路徑已有其他項目時不得覆寫，兩邊的內容均須保留。
    [TestMethod]
    [DataRow(false)]
    [DataRow(true)]
    public void UndoRejectsOccupiedOriginalPath(bool directory) {
        string original = Path.Combine(_temp, "original");
        string current = Path.Combine(_temp, "renamed");
        CreateItem(current, directory, "renamed content");
        var identity = FileOperationUndoHelper.GetIdentity(current);
        CreateItem(original, directory, "other content");

        Assert.ThrowsExactly<IOException>(() => FileOperationUndoHelper.Undo(current, original, identity, directory));
        Assert.AreEqual("renamed content", ReadItem(current, directory));
        Assert.AreEqual("other content", ReadItem(original, directory));
    }

    // 記錄身分後若目前路徑已換成其他項目，不得將新項目當作原項目復原。
    [TestMethod]
    [DataRow(false)]
    [DataRow(true)]
    public void UndoRejectsReplacementAtCurrentPath(bool directory) {
        string original = Path.Combine(_temp, "original");
        string current = Path.Combine(_temp, "renamed");
        string displaced = Path.Combine(_temp, "displaced");
        CreateItem(current, directory, "first content");
        var identity = FileOperationUndoHelper.GetIdentity(current);
        MoveItem(current, displaced, directory);
        CreateItem(current, directory, "replacement content");

        Assert.ThrowsExactly<IOException>(() => FileOperationUndoHelper.Undo(current, original, identity, directory));
        Assert.IsFalse(ItemExists(original, directory));
        Assert.AreEqual("replacement content", ReadItem(current, directory));
        Assert.AreEqual("first content", ReadItem(displaced, directory));
    }

    // 僅改變大小寫時，同一項目不應被誤判為原路徑衝突。
    [TestMethod]
    [DataRow(false)]
    [DataRow(true)]
    public void UndoRestoresOriginalLetterCase(bool directory) {
        string original = Path.Combine(_temp, "Original");
        string current = Path.Combine(_temp, "original");
        CreateItem(current, directory, "content");
        var identity = FileOperationUndoHelper.GetIdentity(current);

        FileOperationUndoHelper.Undo(current, original, identity, directory);
        Assert.AreEqual("Original", Path.GetFileName(Directory.GetFileSystemEntries(_temp).Single()));
        Assert.AreEqual("content", ReadItem(original, directory));
    }

    // 項目不存在時無法讀取身分，也不得以舊身分復原。
    [TestMethod]
    public void MissingItemCannotBeIdentifiedOrRestored() {
        string current = Path.Combine(_temp, "renamed");
        string original = Path.Combine(_temp, "original");
        Assert.ThrowsExactly<System.ComponentModel.Win32Exception>(() => FileOperationUndoHelper.GetIdentity(current));
        CreateItem(current, false, "content");
        var identity = FileOperationUndoHelper.GetIdentity(current);
        File.Delete(current);
        Assert.ThrowsExactly<System.ComponentModel.Win32Exception>(() => FileOperationUndoHelper.Undo(current, original, identity, false));
        Assert.IsFalse(File.Exists(original));
    }

    private static void CreateItem(string path, bool directory, string content) {
        if (directory) Directory.CreateDirectory(path);
        File.WriteAllText(directory ? Path.Combine(path, "content.txt") : path, content);
    }

    private static void MoveItem(string source, string destination, bool directory) {
        if (directory) Directory.Move(source, destination);
        else File.Move(source, destination);
    }

    private static bool ItemExists(string path, bool directory) => directory ? Directory.Exists(path) : File.Exists(path);

    private static string ReadItem(string path, bool directory) => File.ReadAllText(directory ? Path.Combine(path, "content.txt") : path);
}
