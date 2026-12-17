using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Tiefsee;

namespace Tiefsee.Tests.Image;

[TestClass]
public sealed class ImageHttpCacheTests {
    private static readonly object ListenerGate = new();

    // 初始化與縮放 API 都必須拒絕舊 ETag，並對目前版本正常回傳 304。
    [TestMethod]
    [DataRow("init", "ico")]
    [DataRow("init", "vips")]
    [DataRow("resize", "ico")]
    public async Task ImageEndpointsReplaceLegacyEtagsAndRevalidate(string endpoint, string decoder) {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            string path = Path.Combine(temp, "image.ico");
            File.Copy(Path.Combine(AppContext.BaseDirectory, "TestData", "colors.ico"), path);
            var handler = new ImageHttpEndpoints(null!, new ImageProcessingService(temp, temp));
            string oldEtag = File.GetLastWriteTime(path).ToFileTimeUtc().ToString();
            var first = await Request(handler, path, endpoint, decoder, oldEtag);
            Assert.AreEqual(HttpStatusCode.OK, first.Status);
            if (endpoint == "init") AssertInitSucceeded(first.Body);
            Assert.IsFalse(string.IsNullOrEmpty(first.Etag));
            Assert.AreNotEqual(oldEtag, first.Etag);

            var unchanged = await Request(handler, path, endpoint, decoder, first.Etag);
            Assert.AreEqual(HttpStatusCode.NotModified, unchanged.Status);
            Assert.AreEqual(first.Etag, unchanged.Etag);

            File.SetLastWriteTime(path, File.GetLastWriteTime(path).AddMinutes(1));
            var changed = await Request(handler, path, endpoint, decoder, first.Etag);
            Assert.AreEqual(HttpStatusCode.OK, changed.Status);
            Assert.AreNotEqual(first.Etag, changed.Etag);
        } finally { Directory.Delete(temp, true); }
    }

    // 原本未版本化及 RAW 舊版 ETag 也不能被新的共用版本誤認成有效。
    [TestMethod]
    public async Task InitRejectsUnversionedAndRawLegacyEtags() {
        string temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try {
            string path = Path.Combine(temp, "image.png");
            File.Copy(Path.Combine(AppContext.BaseDirectory, "TestData", "colors.png"), path);
            var handler = new ImageHttpEndpoints(null!, new ImageProcessingService(temp, temp));
            string plain = File.GetLastWriteTime(path).ToFileTimeUtc().ToString();
            foreach (string old in new[] { plain, LegacyEtag(path, ImageProcessingService.RawPreviewCacheVersion) }) {
                var response = await Request(handler, path, "init", "vips", old);
                Assert.AreEqual(HttpStatusCode.OK, response.Status);
                Assert.AreNotEqual(old, response.Etag);
            }
            string rawPath = Path.Combine(temp, "image.dng");
            File.Copy(Path.Combine(AppContext.BaseDirectory, "TestData", "synthetic-preview-strips.dng"), rawPath);
            var raw = await Request(handler, rawPath, "init", "rawThumbnail", LegacyEtag(rawPath, ImageProcessingService.RawPreviewCacheVersion));
            Assert.AreEqual(HttpStatusCode.OK, raw.Status);
            AssertInitSucceeded(raw.Body);
            Assert.AreNotEqual(LegacyEtag(rawPath, ImageProcessingService.RawPreviewCacheVersion), raw.Etag);
        } finally { Directory.Delete(temp, true); }
    }

    private static void AssertInitSucceeded(string body) {
        using var json = JsonDocument.Parse(body.TrimStart('\uFEFF'));
        Assert.AreEqual("1", json.RootElement.GetProperty("code").GetString());
    }

    private static string LegacyEtag(string path, string version) {
        string ticks = File.GetLastWriteTime(path).ToFileTimeUtc().ToString();
        byte[] digest = SHA256.HashData(Encoding.UTF8.GetBytes(ticks + "-" + version));
        return "\"" + Convert.ToHexString(digest.AsSpan(0, 16)) + "\"";
    }

    private static async Task<(HttpStatusCode Status, string? Etag, string Body)> Request(ImageHttpEndpoints handler, string path, string endpoint, string decoder, string? etag) {
        using var listener = StartListener();
        string baseUrl = listener.Prefixes.Single();
        using var client = new HttpClient(new HttpClientHandler { AutomaticDecompression = DecompressionMethods.Brotli }) { Timeout = TimeSpan.FromSeconds(10) };
        using var request = new HttpRequestMessage(HttpMethod.Get, baseUrl);
        if (etag != null) request.Headers.TryAddWithoutValidation("If-None-Match", etag);
        Task<HttpResponseMessage> pending = client.SendAsync(request);
        var context = await listener.GetContextAsync().WaitAsync(TimeSpan.FromSeconds(10));
        var args = new Dictionary<string, string> { ["path"] = path, ["type"] = decoder,
            ["scale"] = "0.5", ["fileType"] = "ico", ["vipsType"] = decoder };
        try {
            var data = new RequestData { context = context, args = args };
            if (endpoint == "init") await handler.ImgVipsInit(data);
            else await handler.ImgVipsResize(data);
        } finally { context.Response.Close(); }
        using var response = await pending;
        return (response.StatusCode, response.Headers.ETag?.ToString(), endpoint == "init" ? await response.Content.ReadAsStringAsync() : "");
    }

    private static HttpListener StartListener() {
        lock (ListenerGate) {
            for (int attempt = 0; ; attempt++) {
                using var reservation = new TcpListener(IPAddress.Loopback, 0);
                reservation.Start();
                int port = ((IPEndPoint)reservation.LocalEndpoint).Port;
                reservation.Stop();
                var listener = new HttpListener();
                listener.Prefixes.Add($"http://127.0.0.1:{port}/");
                try {
                    listener.Start();
                    return listener;
                } catch (HttpListenerException ex) when (attempt < 9 && (ex.ErrorCode == 32 || ex.ErrorCode == 5 || ex.ErrorCode == 183)) {
                    listener.Close();
                }
            }
        }
    }
}
