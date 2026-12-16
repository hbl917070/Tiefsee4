namespace Tiefsee;

/// <summary>
/// 執行緒安全的 LRU 快取；容量已滿時移除最久未使用的項目。
/// </summary>
public class LRUCache<TKey, TValue> {
    private readonly int _capacity;
    private readonly Dictionary<TKey, LinkedListNode<CacheItem>> _cache;
    private readonly LinkedList<CacheItem> _lruList;

    public LRUCache(int capacity) {
        if (capacity <= 0) throw new ArgumentOutOfRangeException(nameof(capacity));
        _capacity = capacity;
        _cache = new Dictionary<TKey, LinkedListNode<CacheItem>>(capacity);
        _lruList = new LinkedList<CacheItem>();
    }

    public TValue Get(TKey key) {
        lock (_cache) {
            if (_cache.TryGetValue(key, out var node)) {
                _lruList.Remove(node);
                _lruList.AddFirst(node);
                return node.Value.Value;
            }

            return default;
        }
    }

    public void Add(TKey key, TValue value) {
        lock (_cache) {
            if (_cache.TryGetValue(key, out var existing)) {
                existing.Value.Value = value;
                _lruList.Remove(existing);
                _lruList.AddFirst(existing);
                return;
            }
            if (_cache.Count >= _capacity) {
                // Remove least recently used item.
                _cache.Remove(_lruList.Last.Value.Key);
                _lruList.RemoveLast();
            }

            var cacheItem = new CacheItem { Key = key, Value = value };
            var newNode = new LinkedListNode<CacheItem>(cacheItem);
            _lruList.AddFirst(newNode);
            _cache.Add(key, newNode);
        }
    }

    private class CacheItem {
        public TKey Key { get; set; }
        public TValue Value { get; set; }
    }
}
