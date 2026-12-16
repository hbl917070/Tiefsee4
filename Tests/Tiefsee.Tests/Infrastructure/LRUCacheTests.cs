using Tiefsee;

namespace Tiefsee.Tests.Infrastructure;

[TestClass]
public sealed class LRUCacheTests {
    // 不存在的 key 回傳預設值；取得已存在的項目會更新最近使用順序。
    [TestMethod]
    public void GetPromotesEntryAndEvictsLeastRecentlyUsed() {
        var cache = new LRUCache<string, string>(2);
        Assert.IsNull(cache.Get("missing"));
        cache.Add("a", "first");
        cache.Add("b", "second");
        Assert.AreEqual("first", cache.Get("a"));
        cache.Add("c", "third");
        Assert.IsNull(cache.Get("b"));
        Assert.AreEqual("first", cache.Get("a"));
        Assert.AreEqual("third", cache.Get("c"));
    }

    // 對已存在的 key 寫入新值會更新其使用順序，不應提早淘汰其他項目。
    [TestMethod]
    public void ReplacingExistingKeyUpdatesValueAndRecency() {
        var cache = new LRUCache<string, string>(2);
        cache.Add("a", "old");
        cache.Add("b", "second");
        cache.Add("a", "updated");
        cache.Add("c", "third");
        Assert.IsNull(cache.Get("b"));
        Assert.AreEqual("updated", cache.Get("a"));
        Assert.AreEqual("third", cache.Get("c"));
        cache.Add("d", "fourth");
        Assert.IsNull(cache.Get("a"));
        Assert.AreEqual("third", cache.Get("c"));
        Assert.AreEqual("fourth", cache.Get("d"));
    }

    // 容量未滿時重複寫入也不應留下多餘項目，影響後續淘汰。
    [TestMethod]
    public void ReplacingKeyBeforeCapacityDoesNotConsumeAnotherSlot() {
        var cache = new LRUCache<int, string>(2);
        cache.Add(1, "old");
        cache.Add(1, "new");
        cache.Add(2, "two");
        Assert.AreEqual("new", cache.Get(1));
        cache.Add(3, "three");
        Assert.IsNull(cache.Get(2));
        Assert.AreEqual("new", cache.Get(1));
        Assert.AreEqual("three", cache.Get(3));
    }

    // 最小容量仍可更新同一項目，再於加入其他 key 時正確淘汰。
    [TestMethod]
    public void CapacityOneReplacesAndEvicts() {
        var cache = new LRUCache<string, string>(1);
        cache.Add("a", "old");
        cache.Add("a", "new");
        Assert.AreEqual("new", cache.Get("a"));
        cache.Add("b", "other");
        Assert.IsNull(cache.Get("a"));
        Assert.AreEqual("other", cache.Get("b"));
    }

    // 非正容量不能提供可用快取，應在建構時明確拒絕。
    [TestMethod]
    [DataRow(0)]
    [DataRow(-1)]
    public void RejectsNonPositiveCapacity(int capacity) {
        Assert.ThrowsExactly<ArgumentOutOfRangeException>(() => new LRUCache<string, string>(capacity));
    }

    // 多個執行緒同時查詢、更新及淘汰時，快取結構不可損壞或產生例外。
    [TestMethod]
    public void ConcurrentReadsAndWritesRemainUsable() {
        var cache = new LRUCache<int, string>(8);
        Parallel.For(0, 8, worker => {
            for (int i = 0; i < 2000; i++) {
                cache.Add(worker, $"{worker}:{i}");
                cache.Get((worker + i) % 8);
                cache.Add(100 + i % 4, "shared");
            }
        });
        cache.Add(999, "final");
        Assert.AreEqual("final", cache.Get(999));
    }

    // 同一圖片的冷快取可能由多個 metadata 請求同時產生，所有請求皆應成功。
    [TestMethod]
    public async Task ConcurrentMetadataRequestsForSameFileSucceed() {
        string path = Path.Combine(AppContext.BaseDirectory, "TestData", "metadata-exif.jpg");
        var service = new FileMetadataService();
        using var start = new Barrier(8);
        var tasks = Enumerable.Range(0, 8).Select(_ => Task.Factory.StartNew(() => {
            Assert.IsTrue(start.SignalAndWait(TimeSpan.FromSeconds(10)));
            return service.GetMetadata(path, 1000);
        }, CancellationToken.None, TaskCreationOptions.LongRunning, TaskScheduler.Default)).ToArray();
        var results = await Task.WhenAll(tasks);
        foreach (var result in results) {
            Assert.AreEqual("1", result.code);
            Assert.IsTrue(result.data.Any(item => item.name == "Make" && item.value == "Test Make"));
        }
    }
}
