using System.Text;
using System.Text.Json;
using Tiefsee;

namespace Tiefsee.Tests.App;

[TestClass]
public sealed class InstancePipeProtocolTests {
    private const int ExpectedMaxMessageBytes = 1024 * 1024; // native host 的協定上限
    // 序列化需維持 native host 使用的欄位名稱，並保留 Unicode、多檔案與跳脫字元。
    [TestMethod]
    public void OpenMessagePreservesArgumentsAndWireFormat() {
        string[] args = [@"C:\圖片\空 白.png", "quote\" and \\ slash\nline", "", "😀"];
        Assert.IsTrue(InstancePipeProtocol.TrySerialize("open", args, out byte[] data));
        using var json = JsonDocument.Parse(data);
        Assert.AreEqual("open", json.RootElement.GetProperty("Command").GetString());
        var jsonArgs = json.RootElement.GetProperty("Args");
        CollectionAssert.AreEqual(args, jsonArgs.EnumerateArray().Select(item => item.GetString()).ToArray());
        Assert.IsFalse(json.RootElement.TryGetProperty("command", out _));

        Assert.IsTrue(InstancePipeProtocol.TryDeserialize(data, out var message));
        Assert.AreEqual("open", message.Command);
        CollectionAssert.AreEqual(args, message.Args);
    }

    // 模擬 native host 直接送出未跳脫的 UTF-8、反斜線與引號，不依賴 C# 序列化器產生輸入。
    [TestMethod]
    public void DeserializesNativeHostStyleMessage() {
        const string json = """{"Command":"open","Args":["C:\\照片\\image.png","a\"b","😀"]}""";
        Assert.IsTrue(InstancePipeProtocol.TryDeserialize(Encoding.UTF8.GetBytes(json), out var message));
        Assert.AreEqual("open", message.Command);
        CollectionAssert.AreEqual(new[] { @"C:\照片\image.png", "a\"b", "😀" }, message.Args);
    }

    // 關閉命令使用空參數陣列；解析舊資料時缺少或為 null 的參數也會正規化為空陣列。
    [TestMethod]
    [DataRow("""{"Command":"closeAll","Args":[]}""")]
    [DataRow("""{"Command":"closeAll"}""")]
    [DataRow("""{"Command":"closeAll","Args":null}""")]
    public void CloseAllAcceptsEmptyOrMissingArguments(string json) {
        Assert.IsTrue(InstancePipeProtocol.TryDeserialize(Encoding.UTF8.GetBytes(json), out var message));
        Assert.AreEqual("closeAll", message.Command);
        Assert.AreEqual(0, message.Args.Length);
    }

    // 關閉命令序列化後仍是 native host 可用的命令名稱及空陣列。
    [TestMethod]
    public void SerializeCloseAllUsesEmptyArgumentArray() {
        Assert.IsTrue(InstancePipeProtocol.TrySerialize("closeAll", [], out byte[] data));
        using var json = JsonDocument.Parse(data);
        Assert.AreEqual("closeAll", json.RootElement.GetProperty("Command").GetString());
        Assert.AreEqual(0, json.RootElement.GetProperty("Args").GetArrayLength());
    }

    // 錯誤 JSON、未知命令或不符合欄位型別的訊息不得交給啟動處理器。
    [TestMethod]
    [DataRow("")]
    [DataRow("{")]
    [DataRow("null")]
    [DataRow("""{"Command":"unknown","Args":[]}""")]
    [DataRow("""{"Command":"Open","Args":[]}""")]
    [DataRow("""{"Args":[]}""")]
    [DataRow("""{"command":"open","Args":[]}""")]
    [DataRow("""{"Command":"open","Args":"not-an-array"}""")]
    [DataRow("""{"Command":"open","Args":[123]}""")]
    public void InvalidMessageIsRejected(string json) {
        Assert.IsFalse(InstancePipeProtocol.TryDeserialize(Encoding.UTF8.GetBytes(json), out var message));
        Assert.IsNull(message);
    }

    // 無效 UTF-8 不應變成可執行的啟動命令。
    [TestMethod]
    public void InvalidUtf8IsRejected() {
        byte[] prefix = Encoding.UTF8.GetBytes("{\"Command\":\"open\",\"Args\":[\"");
        byte[] suffix = Encoding.UTF8.GetBytes("\"]}");
        byte[] data = [.. prefix, 0xFF, .. suffix];
        Assert.IsFalse(InstancePipeProtocol.TryDeserialize(data, out var message));
        Assert.IsNull(message);
    }

    // 上限按序列化後的 UTF-8 位元組計算；恰好 1 MiB 可傳送，多一個位元組不可傳送。
    [TestMethod]
    public void SerializeEnforcesByteLimit() {
        Assert.IsTrue(InstancePipeProtocol.TrySerialize("open", [""], out byte[] baseline));
        int payloadLength = ExpectedMaxMessageBytes - baseline.Length;
        string payload = new('a', payloadLength);
        Assert.IsTrue(InstancePipeProtocol.TrySerialize("open", [payload], out byte[] atLimit));
        Assert.AreEqual(ExpectedMaxMessageBytes, atLimit.Length);
        Assert.IsTrue(InstancePipeProtocol.TryDeserialize(atLimit, out var message));
        Assert.AreEqual(payload, message.Args[0]);

        Assert.IsFalse(InstancePipeProtocol.TrySerialize("open", [payload + "a"], out byte[] overLimit));
        Assert.AreEqual(ExpectedMaxMessageBytes + 1, overLimit.Length);
        Assert.IsFalse(InstancePipeProtocol.TryDeserialize(overLimit, out var rejected));
        Assert.IsNull(rejected);
    }

    // 以原生 UTF-8 JSON 測試位元組上限，避免只驗證 C# 序列化器自己的輸出。
    [TestMethod]
    public void DeserializeCountsUtf8BytesAtLimit() {
        const string prefix = """{"Command":"open","Args":["照片"]}""";
        byte[] json = Encoding.UTF8.GetBytes(prefix);
        byte[] padded = new byte[ExpectedMaxMessageBytes + 1];
        json.CopyTo(padded, 0);
        padded.AsSpan(json.Length).Fill((byte)' ');
        Assert.IsTrue(InstancePipeProtocol.TryDeserialize(padded.AsSpan(0, ExpectedMaxMessageBytes), out var message));
        Assert.AreEqual("照片", message.Args[0]);
        Assert.IsFalse(InstancePipeProtocol.TryDeserialize(padded, out var rejected));
        Assert.IsNull(rejected);
    }

    // 管道名稱使用 port 檔名，與 native host 尋找既有實例的命名一致。
    [TestMethod]
    public void PipeNameContainsPort() {
        Assert.AreEqual("tiefsee-4876", InstancePipeProtocol.GetPipeName("4876"));
    }
}
