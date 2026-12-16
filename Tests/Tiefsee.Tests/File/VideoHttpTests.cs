using System.Buffers.Binary;
using System.Net;
using System.Net.Sockets;
using System.Text;
using Tiefsee;

namespace Tiefsee.Tests.FileOperations;

[TestClass]
public sealed class VideoHttpTests {
    private static readonly object ListenerGate = new();
    private string _temp = null!;
    private string _videoPath = null!;
    private byte[] _video = null!;
    private byte[] _motionVideo = null!;

    [TestInitialize]
    public void Initialize() {
        _temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(_temp);
        _motionVideo = File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "TestData", "motion-photo-video.mp4"));
        _video = Enumerable.Range(0, 100_000).Select(i => (byte)(i % 251)).ToArray();
        _videoPath = Path.Combine(_temp, "video.mp4");
        File.WriteAllBytes(_videoPath, _video);
    }

    [TestCleanup]
    public void Cleanup() {
        if (Directory.Exists(_temp)) Directory.Delete(_temp, true);
    }

    // 未指定範圍時回傳完整檔案；內容必須與來源位元組一致。
    [TestMethod]
    public async Task FullResponseContainsEntireVideo() {
        var response = await Request(_videoPath, null);
        Assert.AreEqual(HttpStatusCode.OK, response.Status);
        Assert.IsNull(response.ContentRange);
        CollectionAssert.AreEqual(_video, response.Body);
    }

    // 固定、開放結尾、尾段及超出檔尾的範圍都需回傳正確標頭與包含端點的位元組。
    [TestMethod]
    [DataRow("bytes=0-0", 0, 0)]
    [DataRow("bytes=2-9", 2, 9)]
    [DataRow("bytes=65530-65540", 65530, 65540)]
    [DataRow("bytes=5-", 5, -1)]
    [DataRow("bytes=-10", -10, -1)]
    [DataRow("bytes=99998-999999", 99998, -1)]
    [DataRow("bytes=-999999", 0, -1)]
    public async Task ValidRangeReturnsCorrectSlice(string range, int first, int last) {
        var response = await Request(_videoPath, range);
        int start = first < 0 ? _video.Length + first : first;
        int end = last < 0 ? _video.Length - 1 : last;
        Assert.AreEqual(HttpStatusCode.PartialContent, response.Status);
        Assert.AreEqual($"bytes {start}-{end}/{_video.Length}", response.ContentRange);
        CollectionAssert.AreEqual(_video[start..(end + 1)], response.Body);
    }

    // 不可滿足、倒序、多區段或不支援的單位應回傳 416 與實際總長度。
    [TestMethod]
    [DataRow("bytes=100000-")]
    [DataRow("bytes=5-4")]
    [DataRow("bytes=-0")]
    [DataRow("bytes=0-1,3-4")]
    [DataRow("items=0-1")]
    public async Task InvalidRangeReturns416(string range) {
        var response = await Request(_videoPath, range);
        Assert.AreEqual(HttpStatusCode.RequestedRangeNotSatisfiable, response.Status);
        Assert.AreEqual($"bytes */{_video.Length}", response.ContentRange);
        Assert.AreEqual(0, response.Body.Length);
    }

    // 影片位於 Motion Photo 容器內時，HTTP 範圍相對於影片，而非外層檔案開頭。
    [TestMethod]
    public async Task MotionPhotoRangeUsesEmbeddedVideoOffset() {
        byte[] container = [.. Box("ftyp", Encoding.ASCII.GetBytes("heic\0\0\0\0")), .. Box("mpvd", _motionVideo), .. Box("free", [1, 2, 3])];
        string path = Path.Combine(_temp, "motion.heic");
        File.WriteAllBytes(path, container);
        var full = await Request(path, null, motionPhoto: true);
        Assert.AreEqual(HttpStatusCode.OK, full.Status);
        CollectionAssert.AreEqual(_motionVideo, full.Body);
        var partial = await Request(path, "bytes=3-17", motionPhoto: true);
        Assert.AreEqual(HttpStatusCode.PartialContent, partial.Status);
        Assert.AreEqual($"bytes 3-17/{_motionVideo.Length}", partial.ContentRange);
        CollectionAssert.AreEqual(_motionVideo[3..18], partial.Body);
        var invalid = await Request(path, $"bytes={_motionVideo.Length}-", motionPhoto: true);
        Assert.AreEqual(HttpStatusCode.RequestedRangeNotSatisfiable, invalid.Status);
        Assert.AreEqual($"bytes */{_motionVideo.Length}", invalid.ContentRange);
    }

    // 不存在的檔案與不含影片的 Motion Photo 不應回傳成功狀態。
    [TestMethod]
    public async Task MissingVideoAndMotionPhotoReturn404() {
        Assert.AreEqual(HttpStatusCode.NotFound, (await Request(Path.Combine(_temp, "missing.mp4"), null)).Status);
        Assert.AreEqual(HttpStatusCode.NotFound, (await Request(_videoPath, null, motionPhoto: true)).Status);
    }

    // 空檔沒有可滿足的位元組範圍，回傳總長度為零。
    [TestMethod]
    public async Task EmptyFileRangeReturns416() {
        File.WriteAllBytes(_videoPath, []);
        var response = await Request(_videoPath, "bytes=0-0");
        Assert.AreEqual(HttpStatusCode.RequestedRangeNotSatisfiable, response.Status);
        Assert.AreEqual("bytes */0", response.ContentRange);
        Assert.AreEqual(0, response.Body.Length);
    }

    private static async Task<(HttpStatusCode Status, string? ContentRange, byte[] Body)> Request(string path, string? range, bool motionPhoto = false) {
        // 測試使用一次性 localhost listener；直接呼叫正式影片 handler，不涵蓋 WebServer 路由和授權。
        using var listener = new HttpListener();
        int port;
        lock (ListenerGate) {
            using var reservation = new TcpListener(IPAddress.Loopback, 0);
            reservation.Start();
            port = ((IPEndPoint)reservation.LocalEndpoint).Port;
            reservation.Stop();
            listener.Prefixes.Add($"http://127.0.0.1:{port}/");
            listener.Start();
        }
        using var client = new HttpClient { Timeout = TimeSpan.FromSeconds(10) };
        using var request = new HttpRequestMessage(HttpMethod.Get, $"http://127.0.0.1:{port}/api/files/video");
        if (range != null) request.Headers.TryAddWithoutValidation("Range", range);
        Task<HttpResponseMessage> pending = client.SendAsync(request);
        var context = await listener.GetContextAsync().WaitAsync(TimeSpan.FromSeconds(10));
        var data = new RequestData { context = context, args = new() { ["path"] = path, ["windowId"] = "testwindow", ["motionPhoto"] = motionPhoto ? "1" : "0" } };
        try { await new VideoHttpEndpoints(null!).GetVideo(data); }
        finally { context.Response.Close(); }
        using var response = await pending;
        return (response.StatusCode, response.Content.Headers.ContentRange?.ToString(), await response.Content.ReadAsByteArrayAsync());
    }

    private static byte[] Box(string type, byte[] payload) {
        byte[] result = new byte[8 + payload.Length];
        BinaryPrimitives.WriteUInt32BigEndian(result, (uint)result.Length);
        Encoding.ASCII.GetBytes(type).CopyTo(result, 4);
        payload.CopyTo(result, 8);
        return result;
    }
}
