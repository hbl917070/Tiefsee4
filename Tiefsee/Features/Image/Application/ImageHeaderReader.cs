using System.Buffers.Binary;
using System.IO;
using MetadataExtractor.Formats.Exif;

namespace Tiefsee;

/// <summary>讀取圖片尺寸與方向；ICO 需解碼影格以確認它可供顯示。</summary>
internal static class ImageHeaderReader {
    private const int PngScanBufferSize = 32 * 1024;
    private const int PngLargeChunkThreshold = 16 * 1024;
    internal static int[] ReadSize(string path, out int orientation) {
        using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
        int[] size = ReadSize(stream, path, out string format, out orientation, out bool pngHasExif);
        try {
            if (format == "png" ? pngHasExif : (format == "webp" || format == "jpg") && HasExif(stream, format)) {
                stream.Position = 0;
                var directories = MetadataExtractor.ImageMetadataReader.ReadMetadata(stream);
                foreach (var directory in directories) {
                    if (directory is ExifIfd0Directory && MetadataExtractor.DirectoryExtensions.TryGetInt32(directory, ExifDirectoryBase.TagOrientation, out int value) && value is >= 1 and <= 8) {
                        orientation = value;
                        break;
                    }
                }
            }
        } catch { }
        return size;
    }

    private static int[] ReadSize(Stream stream, string path, out string format, out int orientation, out bool pngHasExif) {
        format = "";
        orientation = 1;
        pngHasExif = false;
        Span<byte> header = stackalloc byte[32];
        int count = stream.ReadAtLeast(header, header.Length, throwOnEndOfStream: false);
        var data = header[..count];
        if (count < 2) throw new InvalidDataException("Image header is truncated.");
        int width, height;

        if (count >= 8 && data[..8].SequenceEqual(new byte[] { 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a })) {
            format = "png";
            if (count < 32 || stream.Length < 33 || BinaryPrimitives.ReadUInt32BigEndian(data[8..12]) != 13 ||
                !data[12..16].SequenceEqual("IHDR"u8)) throw new InvalidDataException("Invalid PNG header.");
            uint w = BinaryPrimitives.ReadUInt32BigEndian(data[16..20]);
            uint h = BinaryPrimitives.ReadUInt32BigEndian(data[20..24]);
            if (w == 0 || h == 0 || w > int.MaxValue || h > int.MaxValue) throw new InvalidDataException("Invalid PNG dimensions.");
            pngHasExif = ValidatePngChunks(stream);
            return [(int)w, (int)h];
        }
        if (count >= 6 && (data[..6].SequenceEqual("GIF87a"u8) || data[..6].SequenceEqual("GIF89a"u8))) {
            format = "gif";
            if (count < 13) throw new InvalidDataException("Invalid GIF header.");
            stream.Position = 13;
            if ((data[10] & 0x80) != 0) Skip(stream, 3L << ((data[10] & 7) + 1));
            return ReadGifSize(stream);
        }
        if (count >= 6 && data[..4].SequenceEqual(new byte[] { 0, 0, 1, 0 })) {
            format = "ico";
            var image = IcoImageHelper.Read(stream);
            return [image.Width, image.Height];
        }
        if (data[..2].SequenceEqual("BM"u8)) {
            format = "bmp";
            if (count < 26) throw new InvalidDataException("Invalid BMP header.");
            uint dibSize = BinaryPrimitives.ReadUInt32LittleEndian(data[14..18]);
            if (dibSize == 12) {
                width = BinaryPrimitives.ReadUInt16LittleEndian(data[18..20]);
                height = BinaryPrimitives.ReadUInt16LittleEndian(data[20..22]);
            } else if (dibSize >= 40 && stream.Length >= 14L + dibSize) {
                width = BinaryPrimitives.ReadInt32LittleEndian(data[18..22]);
                int signedHeight = BinaryPrimitives.ReadInt32LittleEndian(data[22..26]);
                if (signedHeight == int.MinValue) throw new InvalidDataException("Invalid BMP dimensions.");
                height = Math.Abs(signedHeight);
            } else throw new InvalidDataException("Invalid BMP DIB header.");
            return Positive(width, height);
        }
        if (data[0] == 0xff && data[1] == 0xd8) {
            format = "jpg";
            stream.Position = 2;
            return ReadJpegSize(stream, path);
        }
        if (count >= 8 && (data[..4].SequenceEqual("II\x2a\0"u8) || data[..4].SequenceEqual("MM\0\x2a"u8) ||
            data[..4].SequenceEqual("II\x2b\0"u8) || data[..4].SequenceEqual("MM\0\x2b"u8))) {
            format = "tif";
            return ReadTiffSize(stream, data, out orientation);
        }
        if (count >= 12 && data[..4].SequenceEqual("RIFF"u8) && data[8..12].SequenceEqual("WEBP"u8)) {
            format = "webp";
            return GetWebpHeaderSize(stream) ?? throw new InvalidDataException("Invalid WebP header.");
        }
        throw new NotSupportedException("Unsupported image header.");
    }

    /// <summary>從 WebP RIFF 首個影像區塊讀取畫布尺寸；無法辨識時回傳 null。</summary>
    internal static int[] GetWebpHeaderSize(string path) {
        using var stream = new FileStream(path, FileMode.Open, FileAccess.Read,
            FileShare.ReadWrite | FileShare.Delete, bufferSize: 1, FileOptions.None);
        return GetWebpHeaderSize(stream);
    }

    internal static int[] GetWebpHeaderSize(Stream stream) {
        stream.Position = 0;
        Span<byte> header = stackalloc byte[30];
        int read = 0;
        while (read < header.Length) {
            int count = stream.Read(header[read..]);
            if (count == 0) break;
            read += count;
        }
        if (read < 25 || !header[..4].SequenceEqual("RIFF"u8) || !header.Slice(8, 4).SequenceEqual("WEBP"u8)) return null;
        long riffEnd = (long)System.Buffers.Binary.BinaryPrimitives.ReadUInt32LittleEndian(header[4..8]) + 8;
        uint chunkSize = System.Buffers.Binary.BinaryPrimitives.ReadUInt32LittleEndian(header[16..20]);
        if (riffEnd > stream.Length || riffEnd < 20 || 20L + chunkSize > riffEnd) return null;

        if (header.Slice(12, 4).SequenceEqual("VP8X"u8)) {
            if (read < 30 || chunkSize != 10) return null;
            int width = 1 + header[24] + (header[25] << 8) + (header[26] << 16);
            int height = 1 + header[27] + (header[28] << 8) + (header[29] << 16);
            return (long)width * height <= uint.MaxValue ? [width, height] : null;
        }
        if (header.Slice(12, 4).SequenceEqual("VP8L"u8)) {
            if (chunkSize < 5 || header[20] != 0x2f || (header[24] & 0xe0) != 0) return null;
            uint bits = System.Buffers.Binary.BinaryPrimitives.ReadUInt32LittleEndian(header[21..25]);
            return [(int)(bits & 0x3fff) + 1, (int)((bits >> 14) & 0x3fff) + 1];
        }
        if (header.Slice(12, 4).SequenceEqual("VP8 "u8)) {
            if (read < 30 || chunkSize < 10 || (header[20] & 1) != 0 ||
                header[23] != 0x9d || header[24] != 0x01 || header[25] != 0x2a) return null;
            int width = System.Buffers.Binary.BinaryPrimitives.ReadUInt16LittleEndian(header[26..28]) & 0x3fff;
            int height = System.Buffers.Binary.BinaryPrimitives.ReadUInt16LittleEndian(header[28..30]) & 0x3fff;
            return width > 0 && height > 0 ? [width, height] : null;
        }
        return null;
    }

    // 跳過資料內容，但確認 IDAT 與 IEND 完整存在，避免只憑 IHDR 接受截斷檔案。
    private static bool ValidatePngChunks(Stream stream) {
        bool sawIdat = false, sawNonemptyIdat = false, afterIdat = false, hasExif = false;
        // 共享寫入時，每次查詢 Length 都可能觸發系統呼叫；掃描期間使用同一個長度。
        long fileLength = stream.Length;
        long offset = 33, bufferStart = -1;
        int bufferLength = 0;
        uint previousChunkLength = 0;
        byte[] buffer = System.Buffers.ArrayPool<byte>.Shared.Rent(PngScanBufferSize);
        try {
            while (offset <= fileLength - 12) {
                if (offset < bufferStart || offset + 8 > bufferStart + bufferLength) {
                    if (previousChunkLength >= PngLargeChunkThreshold && stream is FileStream file) {
                        // 大區塊的下一個標頭通常超出緩衝區；固定偏移讀取避免預讀整段影像資料。
                        int read = 0;
                        while (read < 8) {
                            int n = RandomAccess.Read(file.SafeFileHandle, buffer.AsSpan(read, 8 - read), offset + read);
                            if (n == 0) throw new InvalidDataException("Truncated PNG chunk.");
                            read += n;
                        }
                        bufferLength = 8;
                    } else {
                        stream.Position = offset;
                        int available = (int)Math.Min(PngScanBufferSize, fileLength - offset);
                        bufferLength = stream.ReadAtLeast(buffer.AsSpan(0, available), 8, throwOnEndOfStream: false);
                        if (bufferLength < 8) throw new InvalidDataException("Truncated PNG chunk.");
                    }
                    bufferStart = offset;
                }
                var chunk = buffer.AsSpan((int)(offset - bufferStart), 8);
                uint length = BinaryPrimitives.ReadUInt32BigEndian(chunk[..4]);
                if ((long)length + 12 > fileLength - offset) throw new InvalidDataException("Truncated PNG chunk.");
                var type = chunk[4..8];
                if (type.SequenceEqual("eXIf"u8)) hasExif = true;
                if (type.SequenceEqual("IDAT"u8)) {
                    if (afterIdat) throw new InvalidDataException("Nonconsecutive PNG data chunks.");
                    sawIdat = true;
                    sawNonemptyIdat |= length > 0;
                } else {
                    if (sawIdat) afterIdat = true;
                    if (type.SequenceEqual("IEND"u8)) {
                        if (length != 0 || !sawNonemptyIdat) throw new InvalidDataException("Invalid PNG end chunk.");
                        if (stream.Length != fileLength) throw new InvalidDataException("PNG length changed during reading.");
                        return hasExif;
                    }
                }
                previousChunkLength = length;
                offset += (long)length + 12;
            }
            throw new InvalidDataException("PNG image data or end chunk is missing.");
        } finally {
            System.Buffers.ArrayPool<byte>.Shared.Return(buffer);
        }
    }

    // 只跳讀區塊標頭；內容未明或損壞時交由既有 metadata 解析器判斷。
    private static bool HasExif(Stream stream, string format) {
        try {
            if (format == "jpg") {
                stream.Position = 2;
                Span<byte> bytes = stackalloc byte[6];
                while (true) {
                    if (stream.ReadByte() != 0xff) return true;
                    int marker;
                    do { marker = stream.ReadByte(); } while (marker == 0xff);
                    if (marker is 0xda or 0xd9) return false;
                    if (marker < 0 || marker == 0) return true;
                    if (marker == 1 || marker is >= 0xd0 and <= 0xd7) continue;
                    stream.ReadExactly(bytes[..2]);
                    int length = BinaryPrimitives.ReadUInt16BigEndian(bytes[..2]) - 2;
                    if (length < 0 || length > stream.Length - stream.Position) return true;
                    long end = stream.Position + length;
                    if (marker == 0xe1 && length >= 6) {
                        stream.ReadExactly(bytes);
                        if (bytes.SequenceEqual("Exif\0\0"u8)) return true;
                    }
                    stream.Position = end;
                }
            }
            Span<byte> chunk = stackalloc byte[8];
            stream.Position = 4;
            stream.ReadExactly(chunk[..4]);
            long endOfContainer = Math.Min(stream.Length, 8L + BinaryPrimitives.ReadUInt32LittleEndian(chunk[..4]));
            stream.Position = 12;
            while (stream.Position + 8 <= endOfContainer) {
                stream.ReadExactly(chunk);
                uint length = BinaryPrimitives.ReadUInt32LittleEndian(chunk[4..]);
                if (chunk[..4].SequenceEqual("EXIF"u8)) return true;
                long remaining = (long)length + (length & 1);
                if (remaining > endOfContainer - stream.Position) return true;
                stream.Position += remaining;
            }
            return stream.Position != endOfContainer;
        } catch (EndOfStreamException) { return true; }
    }

    private static int[] ReadGifSize(Stream stream) {
        Span<byte> descriptor = stackalloc byte[9];
        while (true) {
            int block = stream.ReadByte();
            if (block == 0x2c) {
                stream.ReadExactly(descriptor);
                return Positive(BinaryPrimitives.ReadUInt16LittleEndian(descriptor[4..6]),
                    BinaryPrimitives.ReadUInt16LittleEndian(descriptor[6..8]));
            }
            if (block != 0x21 || stream.ReadByte() < 0) throw new InvalidDataException("GIF image not found.");
            int length;
            while ((length = stream.ReadByte()) > 0) Skip(stream, length);
            if (length < 0) throw new InvalidDataException("Invalid GIF extension.");
        }
    }

    private static void Skip(Stream stream, long length) {
        if (length > stream.Length - stream.Position) throw new InvalidDataException("Truncated image block.");
        stream.Seek(length, SeekOrigin.Current);
    }

    private static int[] ReadTiffSize(Stream stream, ReadOnlySpan<byte> header, out int orientation) {
        bool little = header[0] == (byte)'I';
        bool big = ReadUInt16(header[2..4], little) == 43;
        int headerLength = big ? 16 : 8;
        if (header.Length < headerLength || (big && (ReadUInt16(header[4..6], little) != 8 || ReadUInt16(header[6..8], little) != 0)))
            throw new InvalidDataException("Invalid BigTIFF header.");
        ulong ifdOffset = big ? ReadUInt64(header[8..16], little) : ReadUInt32(header[4..8], little);
        int countBytes = big ? 8 : 2;
        int entryBytes = big ? 20 : 12;
        if (ifdOffset < (ulong)headerLength || ifdOffset > (ulong)Math.Max(0, stream.Length - countBytes))
            throw new InvalidDataException("Invalid TIFF directory offset.");
        stream.Position = (long)ifdOffset;
        Span<byte> bytes = stackalloc byte[20];
        stream.ReadExactly(bytes[..countBytes]);
        ulong entries = big ? ReadUInt64(bytes[..8], little) : ReadUInt16(bytes[..2], little);
        if (entries > (ulong)((stream.Length - stream.Position) / entryBytes)) throw new InvalidDataException("Invalid TIFF directory length.");
        int width = 0, height = 0;
        orientation = 1;
        for (ulong i = 0; i < entries; i++) {
            stream.ReadExactly(bytes[..entryBytes]);
            int tag = ReadUInt16(bytes[..2], little);
            if (tag != 256 && tag != 257 && tag != 274) continue;
            int type = ReadUInt16(bytes[2..4], little);
            ulong count = big ? ReadUInt64(bytes[4..12], little) : ReadUInt32(bytes[4..8], little);
            if (tag == 274 && (count != 1 || type != 3)) continue;
            if (count != 1 || (type is not (3 or 4) && !(big && type == 16))) throw new InvalidDataException("Invalid TIFF dimension field.");
            var field = big ? bytes[12..20] : bytes[8..12];
            ulong value = type == 3 ? ReadUInt16(field, little) : type == 4 ? ReadUInt32(field, little) : ReadUInt64(field, little);
            if (value > int.MaxValue) throw new InvalidDataException("Invalid TIFF dimensions.");
            if (tag == 256) width = (int)value;
            else if (tag == 257) height = (int)value;
            else if (value is >= 1 and <= 8) orientation = (int)value;
        }
        return Positive(width, height);
    }

    private static ushort ReadUInt16(ReadOnlySpan<byte> bytes, bool little) => little
        ? BinaryPrimitives.ReadUInt16LittleEndian(bytes) : BinaryPrimitives.ReadUInt16BigEndian(bytes);
    private static uint ReadUInt32(ReadOnlySpan<byte> bytes, bool little) => little
        ? BinaryPrimitives.ReadUInt32LittleEndian(bytes) : BinaryPrimitives.ReadUInt32BigEndian(bytes);
    private static ulong ReadUInt64(ReadOnlySpan<byte> bytes, bool little) => little
        ? BinaryPrimitives.ReadUInt64LittleEndian(bytes) : BinaryPrimitives.ReadUInt64BigEndian(bytes);

    private static int[] ReadJpegSize(Stream stream, string path) {
        try {
            return ReadJpegHeaderSize(stream);
        }
        catch (InvalidDataException) {
            // 部分 JPEG 的 metadata 長度有誤，但 Windows 解碼器仍能找到有效影格。
            try {
                return WicImageHelper.ReadSize(path);
            }
            catch (System.Runtime.InteropServices.COMException ex) {
                throw new InvalidDataException("Invalid JPEG header.", ex);
            }
        }
    }

    private static int[] ReadJpegHeaderSize(Stream stream) {
        Span<byte> segment = stackalloc byte[5];
        while (true) {
            if (stream.ReadByte() != 0xff) throw new InvalidDataException("Invalid JPEG marker.");
            int marker;
            do { marker = stream.ReadByte(); } while (marker == 0xff);
            if (marker < 0 || marker == 0 || marker == 0xd9 || marker == 0xda)
                throw new InvalidDataException("JPEG dimensions not found.");
            if (marker == 0x01 || marker is >= 0xd0 and <= 0xd7) continue;
            stream.ReadExactly(segment[..2]);
            int length = BinaryPrimitives.ReadUInt16BigEndian(segment[..2]);
            if (length < 2 || length - 2L > stream.Length - stream.Position)
                throw new InvalidDataException("Invalid JPEG segment length.");
            bool isFrame = marker is >= 0xc0 and <= 0xcf && marker is not (0xc4 or 0xc8 or 0xcc);
            if (isFrame) {
                if (length < 8) throw new InvalidDataException("Invalid JPEG frame.");
                stream.ReadExactly(segment);
                return Positive(BinaryPrimitives.ReadUInt16BigEndian(segment[3..5]), BinaryPrimitives.ReadUInt16BigEndian(segment[1..3]));
            }
            stream.Seek(length - 2, SeekOrigin.Current);
        }
    }

    private static int[] Positive(int width, int height) => width > 0 && height > 0
        ? [width, height] : throw new InvalidDataException("Invalid image dimensions.");
}
