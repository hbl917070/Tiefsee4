using Tiefsee;

namespace Tiefsee.Tests;

[TestClass]
public sealed class FileWatcherTests {
    private const string Key = "fileList";

    private static FileWatcherData Event(string type, string path, string oldPath = "") => new() {
        Key = Key, ChangeType = type, FullPath = path, OldFullPath = oldPath, FileType = "file"
    };

    public static IEnumerable<object[]> Cases() {
        var rename = Event("renamed", @"C:\Example.jpg", @"C:\example.jpg");
        var duplicateDelete = Event("deleted", @"C:\example.jpg");
        var otherDelete = Event("deleted", @"C:\EXAMPLE.jpg");
        var created = Event("created", @"C:\example.jpg");
        var normalRename = Event("renamed", @"C:\new.jpg", @"C:\old.jpg");
        var normalDelete = Event("deleted", @"C:\old.jpg");
        var sameName = Event("renamed", @"C:\old.jpg", @"C:\old.jpg");
        yield return ["大小寫重新命名前的重複刪除", new[] { duplicateDelete, rename }, new[] { rename }];
        yield return ["大小寫重新命名後的重複刪除", new[] { rename, duplicateDelete }, new[] { rename }];
        yield return ["不同批次的獨立刪除保留通知", new[] { duplicateDelete }, new[] { duplicateDelete }];
        yield return ["不同批次的重新命名保留通知", new[] { rename }, new[] { rename }];
        yield return ["保留大小寫不同檔案的刪除", new[] { duplicateDelete, rename, otherDelete }, new[] { rename, otherDelete }];
        yield return ["舊路徑重新建立後的刪除不能被省略", new[] { rename, created, duplicateDelete }, new[] { rename, duplicateDelete }];
        yield return ["一般重新命名不視為重複刪除", new[] { normalDelete, normalRename }, new[] { normalDelete, normalRename }];
        yield return ["完全相同的路徑不視為大小寫重新命名", new[] { normalDelete, sameName }, new[] { normalDelete, sameName }];
    }

    // 驗證不同檔案監看事件組合會合併成預期通知；各案例的測試情境見上方中文說明。
    [TestMethod]
    [DynamicData(nameof(Cases))]
    public void MergeEventsPreservesExpectedChanges(string name, FileWatcherData[] input, FileWatcherData[] expected) {
        CollectionAssert.AreEqual(expected, FileWatcherService.MergeEvents(Key, input), name);
    }
}
