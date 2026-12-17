using System.Buffers.Binary;
using System.IO;
using ImageMagick;

namespace Tiefsee;

/// <summary>選擇並解碼 ICO 中最大的有效圖示。</summary>
internal static class IcoImageHelper {
    private const int MaxEntryBytes = 32 * 1024 * 1024;
    internal readonly record struct Image(byte[] Png, int Width, int Height);

    internal static Image Read(Stream stream) {
        stream.Position = 0;
        Span<byte> header = stackalloc byte[6];
        stream.ReadExactly(header);
        if (!header[..4].SequenceEqual(new byte[] { 0, 0, 1, 0 })) throw new InvalidDataException("Invalid ICO header.");
        int count = BinaryPrimitives.ReadUInt16LittleEndian(header[4..]);
        long directoryEnd = 6L + count * 16L;
        if (count == 0 || directoryEnd > stream.Length) throw new InvalidDataException("Invalid ICO directory.");
        var entries = new List<(byte[] Entry, int Width, int Height, int Index)>();
        for (int i = 0; i < count; i++) {
            byte[] entry = new byte[16];
            stream.ReadExactly(entry);
            int width = entry[0] == 0 ? 256 : entry[0];
            int height = entry[1] == 0 ? 256 : entry[1];
            uint size = BinaryPrimitives.ReadUInt32LittleEndian(entry.AsSpan(8, 4));
            uint offset = BinaryPrimitives.ReadUInt32LittleEndian(entry.AsSpan(12, 4));
            if (size == 0 || size > MaxEntryBytes || offset < directoryEnd || (long)offset + size > stream.Length) continue;
            entries.Add((entry, width, height, i));
        }
        // 相同尺寸依色彩資料精度、彩色能力、透明資訊及原始順序決定。
        var candidates = entries.Select(x => {
            var quality = ReadColorQuality(stream, x.Entry);
            return (x.Entry, x.Width, x.Height, x.Index, quality.ColorDepth, quality.IsColor, quality.HasAlpha);
        }).OrderByDescending(x => x.Width * x.Height).ThenByDescending(x => x.ColorDepth)
          .ThenByDescending(x => x.IsColor)
          .ThenByDescending(x => x.HasAlpha).ThenBy(x => x.Index).ToArray();
        Exception lastError = null;
        foreach (var candidate in candidates) {
            try {
                byte[] entry = candidate.Entry;
                int size = (int)BinaryPrimitives.ReadUInt32LittleEndian(entry.AsSpan(8, 4));
                uint offset = BinaryPrimitives.ReadUInt32LittleEndian(entry.AsSpan(12, 4));
                byte[] single = new byte[22 + size];
                single[2] = 1; single[4] = 1;
                entry.CopyTo(single, 6);
                BinaryPrimitives.WriteUInt32LittleEndian(single.AsSpan(18, 4), 22);
                stream.Position = offset;
                stream.ReadExactly(single.AsSpan(22));
                using var image = new MagickImage(single, new MagickReadSettings { Format = MagickFormat.Ico });
                if (image.Width != candidate.Width || image.Height != candidate.Height) continue;
                return new Image(image.ToByteArray(MagickFormat.Png), checked((int)image.Width), checked((int)image.Height));
            } catch (MagickException e) { lastError = e; }
        }
        throw new InvalidDataException("ICO contains no decodable image.", lastError);
    }

    private static (int ColorDepth, bool IsColor, bool HasAlpha) ReadColorQuality(Stream stream, byte[] entry) {
        uint length = BinaryPrimitives.ReadUInt32LittleEndian(entry.AsSpan(8, 4));
        uint offset = BinaryPrimitives.ReadUInt32LittleEndian(entry.AsSpan(12, 4));
        Span<byte> header = stackalloc byte[26];
        stream.Position = offset;
        int read = stream.ReadAtLeast(header[..(int)Math.Min((uint)header.Length, length)], (int)Math.Min((uint)header.Length, length), false);
        if (read >= 26 && header[..8].SequenceEqual(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 }) &&
            BinaryPrimitives.ReadUInt32BigEndian(header[8..12]) == 13 && header[12..16].SequenceEqual("IHDR"u8)) {
            int channels = header[25] switch { 0 or 3 or 4 => 1, 2 or 6 => 3, _ => 0 };
            if (channels != 0 && header[24] is 1 or 2 or 4 or 8 or 16) {
                return (channels * header[24], header[25] is 2 or 3 or 6,
                    header[25] is 4 or 6 || HasPngTransparency(stream, offset, length));
            }
        }
        if (read >= 16) {
            uint size = BinaryPrimitives.ReadUInt32LittleEndian(header[..4]);
            if (size == 12) return DibQuality(BinaryPrimitives.ReadUInt16LittleEndian(header[10..12]));
            if (size >= 40 && size <= length) {
                int depth = BinaryPrimitives.ReadUInt16LittleEndian(header[14..16]);
                return DibQuality(depth);
            }
        }
        return DibQuality(BinaryPrimitives.ReadUInt16LittleEndian(entry.AsSpan(6, 2)));
    }

    // 索引色的精度取索引位元數，而不是把調色盤當成完整真彩色。
    private static (int ColorDepth, bool IsColor, bool HasAlpha) DibQuality(int depth) =>
        (depth == 32 ? 24 : depth, depth > 0, depth == 32);

    // RGB、灰階和索引色 PNG 也可能透過 tRNS 保存透明資訊。
    private static bool HasPngTransparency(Stream stream, uint offset, uint length) {
        long end = (long)offset + length;
        stream.Position = (long)offset + 8;
        Span<byte> chunk = stackalloc byte[8];
        while (stream.Position <= end - 12) {
            stream.ReadExactly(chunk);
            uint size = BinaryPrimitives.ReadUInt32BigEndian(chunk[..4]);
            if ((long)size + 4 > end - stream.Position) return false;
            if (chunk[4..8].SequenceEqual("tRNS"u8)) return true;
            if (chunk[4..8].SequenceEqual("IDAT"u8) || chunk[4..8].SequenceEqual("IEND"u8)) return false;
            stream.Position += size + 4L;
        }
        return false;
    }
}
