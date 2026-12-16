using System.Buffers.Binary;
using System.Text;
using Tiefsee;

namespace Tiefsee.Tests.FileOperations;

[TestClass]
public sealed class MotionPhotoTests {
    private static readonly byte[] XmpIdentifier = Encoding.ASCII.GetBytes("http://ns.adobe.com/xap/1.0/\0");
    private string _temp = null!;
    private byte[] _video = null!;

    [TestInitialize]
    public void Initialize() {
        _temp = Path.Combine(Path.GetTempPath(), "TiefseeTests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(_temp);
        _video = File.ReadAllBytes(Fixture("motion-photo-video.mp4"));
    }

    [TestCleanup]
    public void Cleanup() {
        if (Directory.Exists(_temp)) Directory.Delete(_temp, true);
    }

    // JPEG 的 XMP 記錄影片長度；回傳範圍必須剛好是附加的完整 MP4。
    [TestMethod]
    public void JpegXmpFindsAppendedVideoAndReleasesFile() {
        byte[] jpeg = CreateJpeg(Xmp(_video.Length.ToString()), _video);
        string path = Write("motion.jpg", jpeg);
        Assert.IsTrue(MotionPhotoHelper.HasMotionPhoto(path));
        var range = MotionPhotoHelper.GetVideoRange(path);
        Assert.IsNotNull(range);
        Assert.AreEqual(jpeg.Length - _video.Length, range.VideoStart);
        Assert.AreEqual(_video.Length, range.VideoLength);
        Assert.IsNull(range.SourcePath);
        CollectionAssert.AreEqual(_video, jpeg[(int)range.VideoStart..]);
        File.Delete(path);
        Assert.IsFalse(File.Exists(path));
    }

    // 動態標記、版本、影片類型與長度都須符合目前支援的 XMP 契約。
    [TestMethod]
    [DataRow("0", "1", "video/mp4", "valid")]
    [DataRow("1", "2", "video/mp4", "valid")]
    [DataRow("1", "1", "image/jpeg", "valid")]
    [DataRow("1", "1", "video/mp4", "0")]
    [DataRow("1", "1", "video/mp4", "-1")]
    [DataRow("1", "1", "video/mp4", "999999999")]
    [DataRow("1", "1", "video/mp4", "invalid")]
    public void JpegRejectsInvalidMotionMetadata(string motion, string version, string mime, string length) {
        if (length == "valid") length = _video.Length.ToString();
        string path = Write("invalid.jpg", CreateJpeg(Xmp(length, motion, version, mime), _video));
        Assert.IsFalse(MotionPhotoHelper.HasMotionPhoto(path));
        Assert.IsNull(MotionPhotoHelper.GetVideoRange(path));
    }

    // 即使長度有效，影片開頭也必須是有效大小的 ftyp；短資料及損壞 JPEG 不可辨識。
    [TestMethod]
    public void JpegRejectsInvalidVideoHeaderAndTruncatedInput() {
        byte[] badVideo = (byte[])_video.Clone();
        badVideo[4] = (byte)'x';
        string path = Write("invalid.jpg", CreateJpeg(Xmp(badVideo.Length.ToString()), badVideo));
        Assert.IsFalse(MotionPhotoHelper.HasMotionPhoto(path));
        Assert.IsNull(MotionPhotoHelper.GetVideoRange(path));
        File.WriteAllBytes(path, [0xFF, 0xD8, 0xFF, 0xE1, 0x00, 0x20, 0x00]);
        Assert.IsFalse(MotionPhotoHelper.HasMotionPhoto(path));
        Assert.IsNull(MotionPhotoHelper.GetVideoRange(path));
        Assert.IsFalse(MotionPhotoHelper.HasMotionPhoto(Fixture("colors.jpg")));
        Assert.IsNull(MotionPhotoHelper.GetVideoRange(Fixture("colors.jpg")));
    }

    // 人工 HEIF box 容器搭配實際 MP4，覆蓋 mpvd 與 Samsung sefd 兩種影片位置。
    [TestMethod]
    [DataRow(false)] // mpvd
    [DataRow(true)] // Samsung sefd
    public void HeifContainerFindsExactVideoRange(bool samsung) {
        byte[] heifHeader = Box("ftyp", Encoding.ASCII.GetBytes("heic\0\0\0\0"));
        byte[] prefix = samsung ? Encoding.ASCII.GetBytes("headerMotionPhoto") : [];
        byte[] trailer = samsung ? Box("SEFT", []) : [];
        byte[] container = [.. heifHeader, .. Box(samsung ? "sefd" : "mpvd", [.. prefix, .. _video, .. trailer])];
        string path = Write("motion.heic", container);
        Assert.IsTrue(MotionPhotoHelper.HasMotionPhoto(path));
        var range = MotionPhotoHelper.GetVideoRange(path);
        Assert.IsNotNull(range);
        Assert.AreEqual(heifHeader.Length + 8 + prefix.Length, range.VideoStart);
        Assert.AreEqual(_video.Length, range.VideoLength);
        CollectionAssert.AreEqual(_video, container[(int)range.VideoStart..(int)(range.VideoStart + range.VideoLength)]);
    }

    // 只有 ftyp 標記但缺少 mdat／moov 的 HEIF 影片不是可播放的完整範圍。
    [TestMethod]
    public void HeifMarkerWithoutCompleteVideoHasNoVideoRange() {
        byte[] heif = [.. Box("ftyp", Encoding.ASCII.GetBytes("heic\0\0\0\0")),
                       .. Box("mpvd", Box("ftyp", Encoding.ASCII.GetBytes("isom\0\0\0\0")))];
        string path = Write("incomplete.heic", heif);
        Assert.IsTrue(MotionPhotoHelper.HasMotionPhoto(path));
        Assert.IsNull(MotionPhotoHelper.GetVideoRange(path));
    }

    private static string Fixture(string name) => Path.Combine(AppContext.BaseDirectory, "TestData", name);

    private string Write(string name, byte[] data) {
        string path = Path.Combine(_temp, name);
        File.WriteAllBytes(path, data);
        return path;
    }

    private static byte[] CreateJpeg(string xmp, byte[] video) {
        byte[] source = File.ReadAllBytes(Fixture("colors.jpg"));
        byte[] packet = Encoding.UTF8.GetBytes(xmp);
        int segmentLength = 2 + XmpIdentifier.Length + packet.Length;
        byte[] length = [(byte)(segmentLength >> 8), (byte)segmentLength];
        return [.. source[..2], 0xFF, 0xE1, .. length, .. XmpIdentifier, .. packet, .. source[2..], .. video];
    }

    private static string Xmp(string length, string motion = "1", string version = "1", string mime = "video/mp4") =>
        $"""<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:Camera="http://ns.google.com/photos/1.0/camera/" Camera:MotionPhoto="{motion}" Camera:MotionPhotoVersion="{version}"/><Directory xmlns:Item="http://ns.google.com/photos/1.0/container/item/"><Item Item:Semantic="MotionPhoto" Item:Mime="{mime}" Item:Length="{length}"/></Directory></rdf:RDF></x:xmpmeta>""";

    private static byte[] Box(string type, byte[] payload) {
        byte[] result = new byte[8 + payload.Length];
        BinaryPrimitives.WriteUInt32BigEndian(result, (uint)result.Length);
        Encoding.ASCII.GetBytes(type).CopyTo(result, 4);
        payload.CopyTo(result, 8);
        return result;
    }
}
