using System.Buffers.Binary;
using Tiefsee;

namespace Tiefsee.Tests.Image;

[TestClass]
public sealed class TiffHeaderTests {
    // 經典 TIFF 與 BigTIFF 的 IFD 可在檔案後方；兩種位元組順序均能讀取方向。
    [TestMethod]
    [DataRow(false, false)]
    [DataRow(false, true)]
    [DataRow(true, false)]
    [DataRow(true, true)]
    public void ReadsFirstDirectoryAndOrientation(bool big, bool little) {
        string path = Path.Combine(Path.GetTempPath(), $"Tiefsee-{Guid.NewGuid():N}.tif");
        try {
            File.WriteAllBytes(path, CreateTiff(big, little, 6));
            var service = new ImageProcessingService(Path.GetTempPath(), Path.GetTempPath());
            CollectionAssert.AreEqual(new[] { 640, 480 }, service.GetImgSize(path, false));
            CollectionAssert.AreEqual(new[] { 480, 640 }, service.GetImgSize(path, true));
            using (new FileStream(path, FileMode.Open, FileAccess.ReadWrite, FileShare.None)) { }
        } finally { File.Delete(path); }
    }

    // 無效方向沿用未旋轉，損壞的 IFD 長度或偏移不得回傳尺寸。
    [TestMethod]
    [DataRow(false)]
    [DataRow(true)]
    public void RejectsInvalidDirectoryAndDefaultsInvalidOrientation(bool big) {
        string path = Path.Combine(Path.GetTempPath(), $"Tiefsee-{Guid.NewGuid():N}.tif");
        try {
            var service = new ImageProcessingService(Path.GetTempPath(), Path.GetTempPath());
            byte[] data = CreateTiff(big, true, 99);
            File.WriteAllBytes(path, data);
            CollectionAssert.AreEqual(new[] { 640, 480 }, service.GetImgSize(path, true));
            byte[] truncated = data[..(data.Length - (big ? 21 : 13))];
            File.WriteAllBytes(path, truncated);
            Assert.ThrowsExactly<InvalidDataException>(() => service.GetImgSize(path, true));
            Array.Fill(data, (byte)0xff, big ? 8 : 4, big ? 8 : 4);
            File.WriteAllBytes(path, data);
            File.SetLastWriteTimeUtc(path, DateTime.UtcNow.AddMinutes(1));
            Assert.ThrowsExactly<InvalidDataException>(() => service.GetImgSize(path, true));
        } finally { File.Delete(path); }
    }

    private static byte[] CreateTiff(bool big, bool little, ushort orientation) {
        int offset = 4096;
        int countSize = big ? 8 : 2, entrySize = big ? 20 : 12;
        byte[] data = new byte[offset + countSize + 3 * entrySize + (big ? 8 : 4)];
        data[0] = data[1] = little ? (byte)'I' : (byte)'M';
        void U16(int p, ushort v) { if (little) BinaryPrimitives.WriteUInt16LittleEndian(data.AsSpan(p), v); else BinaryPrimitives.WriteUInt16BigEndian(data.AsSpan(p), v); }
        void U32(int p, uint v) { if (little) BinaryPrimitives.WriteUInt32LittleEndian(data.AsSpan(p), v); else BinaryPrimitives.WriteUInt32BigEndian(data.AsSpan(p), v); }
        void U64(int p, ulong v) { if (little) BinaryPrimitives.WriteUInt64LittleEndian(data.AsSpan(p), v); else BinaryPrimitives.WriteUInt64BigEndian(data.AsSpan(p), v); }
        U16(2, big ? (ushort)43 : (ushort)42);
        if (big) { U16(4, 8); U64(8, (ulong)offset); U64(offset, 3); }
        else { U32(4, (uint)offset); U16(offset, 3); }
        int first = offset + countSize;
        void Entry(int index, ushort tag, ushort type, uint value) {
            int p = first + index * entrySize;
            U16(p, tag); U16(p + 2, type);
            if (big) U64(p + 4, 1); else U32(p + 4, 1);
            int valueOffset = p + (big ? 12 : 8);
            if (type == 3) U16(valueOffset, (ushort)value); else U32(valueOffset, value);
        }
        Entry(0, 256, 4, 640); Entry(1, 257, 3, 480); Entry(2, 274, 3, orientation);
        return data;
    }
}
