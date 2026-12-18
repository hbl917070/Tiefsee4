using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;

namespace Tiefsee;

/// <summary>
/// 透過 Windows Imaging Component (WIC) 進行圖片解碼、轉檔與 EXIF 方向讀取
/// </summary>
public static class WicImageHelper {

    private static readonly Guid CLSID_WICImagingFactory = new("cacaf262-9370-4615-a13b-9f5539da4c0a");
    private static readonly Guid GUID_WICPixelFormat32bppBGRA = new("6fddc324-4e03-4bfe-b185-3d77768dc90f");

    [ThreadStatic]
    private static IWICImagingFactory _factory;

    private static IWICImagingFactory GetFactory() {
        if (_factory == null) {
            var type = Type.GetTypeFromCLSID(CLSID_WICImagingFactory);
            _factory = (IWICImagingFactory)Activator.CreateInstance(type);
        }
        return _factory;
    }

    /// <summary>讀取 WIC 第一影格尺寸，不解碼完整像素。</summary>
    internal static int[] ReadSize(string path) {
        GetFactory().CreateDecoderFromFilename(path, IntPtr.Zero, 0x80000000, 0, out var decoder);
        try {
            decoder.GetFrame(0, out var frame);
            try {
                frame.GetSize(out uint width, out uint height);
                if (width == 0 || height == 0 || width > int.MaxValue || height > int.MaxValue)
                    throw new InvalidDataException("Invalid image dimensions.");
                return [(int)width, (int)height];
            }
            finally { Marshal.ReleaseComObject(frame); }
        }
        finally { Marshal.ReleaseComObject(decoder); }
    }

    /// <summary>
    /// 將圖片解碼並轉成 BMP 串流（保留透明通道與色彩轉換）
    /// </summary>
    public static MemoryStream PathToBmpStream(string path) {
        var factory = GetFactory();
        factory.CreateDecoderFromFilename(path, IntPtr.Zero, 0x80000000 /* GENERIC_READ */, 0, out var decoder);
        try {
            decoder.GetFrame(0, out var frame);
            try {
                frame.GetSize(out uint w, out uint h);
                frame.GetPixelFormat(out Guid srcFmt);

                // 未知及第三方解碼器的格式也可能含 Alpha，統一保留透明度。
                Guid targetFmt = GUID_WICPixelFormat32bppBGRA;

                IWICBitmapSource source = frame;
                IWICFormatConverter converter = null;
                IWICColorTransform colorTransform = null;
                try {
                    colorTransform = CreateColorTransform(factory, frame, targetFmt);
                    if (colorTransform != null) {
                        source = colorTransform;
                    }
                    else if (srcFmt != targetFmt) {
                        factory.CreateFormatConverter(out converter);
                        converter.Initialize(frame, ref targetFmt, 0, IntPtr.Zero, 0.0, 0);
                        source = converter;
                    }
                    int width = (int)w;
                    int height = (int)h;
                    int stride = checked(width * 4);
                    int pixelBytes = checked(stride * height);
                    int headerSize = 122;
                    byte[] buffer = new byte[checked(headerSize + pixelBytes)];
                    WriteBmpV4Header(buffer, width, height, pixelBytes);

                    var handle = GCHandle.Alloc(buffer, GCHandleType.Pinned);
                    try {
                        IntPtr ptr = IntPtr.Add(handle.AddrOfPinnedObject(), headerSize);
                        source.CopyPixels(IntPtr.Zero, (uint)stride, (uint)pixelBytes, ptr);
                    }
                    finally {
                        handle.Free();
                    }

                    return new MemoryStream(buffer, 0, buffer.Length, writable: false, publiclyVisible: true);
                }
                finally {
                    if (converter != null) { Marshal.ReleaseComObject(converter); }
                    if (colorTransform != null) { Marshal.ReleaseComObject(colorTransform); }
                }
            }
            finally {
                Marshal.ReleaseComObject(frame);
            }
        }
        finally {
            Marshal.ReleaseComObject(decoder);
        }
    }

    /// <summary>
    /// 將圖片解碼並轉成未預乘 Alpha 的 <see cref="Bitmap"/>（32bppArgb）
    /// </summary>
    public static Bitmap PathToBitmap(string path) {
        var factory = GetFactory();
        factory.CreateDecoderFromFilename(path, IntPtr.Zero, 0x80000000 /* GENERIC_READ */, 0, out var decoder);
        try {
            decoder.GetFrame(0, out var frame);
            try {
                frame.GetSize(out uint w, out uint h);
                frame.GetPixelFormat(out Guid srcFmt);

                IWICBitmapSource source = frame;
                IWICFormatConverter converter = null;
                IWICColorTransform colorTransform = null;
                try {
                    colorTransform = CreateColorTransform(factory, frame, GUID_WICPixelFormat32bppBGRA);
                    if (colorTransform != null) {
                        source = colorTransform;
                    }
                    else if (srcFmt != GUID_WICPixelFormat32bppBGRA) {
                        factory.CreateFormatConverter(out converter);
                        Guid dstFmt = GUID_WICPixelFormat32bppBGRA;
                        converter.Initialize(frame, ref dstFmt, 0, IntPtr.Zero, 0.0, 0);
                        source = converter;
                    }
                    int width = (int)w;
                    int height = (int)h;
                    Bitmap bmp = new Bitmap(width, height, PixelFormat.Format32bppArgb);
                    try {
                        BitmapData data = bmp.LockBits(
                            new Rectangle(Point.Empty, bmp.Size),
                            ImageLockMode.WriteOnly,
                            PixelFormat.Format32bppArgb);
                        try {
                            source.CopyPixels(IntPtr.Zero, (uint)data.Stride, checked((uint)(data.Height * data.Stride)), data.Scan0);
                        }
                        finally {
                            bmp.UnlockBits(data);
                        }
                        return bmp;
                    }
                    catch {
                        bmp.Dispose();
                        throw;
                    }
                }
                finally {
                    if (converter != null) { Marshal.ReleaseComObject(converter); }
                    if (colorTransform != null) { Marshal.ReleaseComObject(colorTransform); }
                }
            }
            finally {
                Marshal.ReleaseComObject(frame);
            }
        }
        finally {
            Marshal.ReleaseComObject(decoder);
        }
    }

    // 有內嵌色彩設定時轉換至 sRGB；沒有設定則保留 WIC 的預設轉換。
    private static IWICColorTransform CreateColorTransform(IWICImagingFactory factory, IWICBitmapFrameDecode frame, Guid targetFormat) {
        uint count;
        try {
            frame.GetColorContexts(0, IntPtr.Zero, out count);
        }
        catch (COMException ex) when ((uint)ex.HResult == 0x88982F81u) {
            // BMP、GIF 等解碼器不支援此查詢；它們仍可正常解碼像素。
            return null;
        }
        catch (ArgumentException) {
            // 例如 JPEG 含空白或損壞的 ICC 資料時，WIC 可能以 E_INVALIDARG 拒絕查詢。
            return null;
        }
        if (count == 0) return null;

        IWICColorContext sourceContext = null;
        IWICColorContext destinationContext = null;
        IWICColorTransform transform = null;
        IWICFormatConverter indexedConverter = null;
        IntPtr contexts = IntPtr.Zero;
        IntPtr sourcePointer = IntPtr.Zero;
        try {
            factory.CreateColorContext(out sourceContext);
            sourcePointer = Marshal.GetComInterfaceForObject(sourceContext, typeof(IWICColorContext));
            contexts = Marshal.AllocHGlobal(IntPtr.Size);
            Marshal.WriteIntPtr(contexts, sourcePointer);
            frame.GetColorContexts(1, contexts, out uint actual);
            if (actual == 0) return null;
            factory.CreateColorContext(out destinationContext);
            destinationContext.InitializeFromExifColorSpace(1); // sRGB
            factory.CreateColorTransformer(out transform);
            IWICBitmapSource source = frame;
            frame.GetPixelFormat(out Guid frameFormat);
            // WIC 的色彩轉換器不能直接處理索引色，先展開調色盤。
            if (frameFormat == new Guid("6fddc324-4e03-4bfe-b185-3d77768dc901") ||
                frameFormat == new Guid("6fddc324-4e03-4bfe-b185-3d77768dc902") ||
                frameFormat == new Guid("6fddc324-4e03-4bfe-b185-3d77768dc903") ||
                frameFormat == new Guid("6fddc324-4e03-4bfe-b185-3d77768dc904")) {
                factory.CreateFormatConverter(out indexedConverter);
                Guid bgra = GUID_WICPixelFormat32bppBGRA;
                indexedConverter.Initialize(frame, ref bgra, 0, IntPtr.Zero, 0.0, 0);
                source = indexedConverter;
            }
            try {
                transform.Initialize(source, sourceContext, destinationContext, ref targetFormat);
            }
            catch (COMException ex) when ((uint)ex.HResult == 0x800707DBu) {
                // 解碼器回報有 profile，但其內容無效時仍允許顯示圖片。
                return null;
            }
            IWICColorTransform result = transform;
            transform = null;
            return result;
        }
        finally {
            if (contexts != IntPtr.Zero) Marshal.FreeHGlobal(contexts);
            if (sourcePointer != IntPtr.Zero) Marshal.Release(sourcePointer);
            if (transform != null) Marshal.ReleaseComObject(transform);
            if (indexedConverter != null) Marshal.ReleaseComObject(indexedConverter);
            if (destinationContext != null) Marshal.ReleaseComObject(destinationContext);
            if (sourceContext != null) Marshal.ReleaseComObject(sourceContext);
        }
    }

    /// <summary>
    /// 透過 WIC 讀取圖片的 EXIF Orientation（1~8）
    /// </summary>
    public static int GetExifOrientation(string path) {
        var factory = GetFactory();
        factory.CreateDecoderFromFilename(path, IntPtr.Zero, 0x80000000 /* GENERIC_READ */, 0, out var decoder);
        try {
            decoder.GetFrame(0, out var frame);
            try {
                if (frame.GetMetadataQueryReader(out var reader) < 0 || reader == null) {
                    return 1;
                }
                try {
                    IntPtr pv = Marshal.AllocHGlobal(24);
                    try {
                        for (int i = 0; i < 24; i++) { Marshal.WriteByte(pv, i, 0); }
                        int hr = reader.GetMetadataByName("/app1/ifd/exif:{uint=274}", pv);
                        if (hr >= 0) {
                            ushort vt = (ushort)Marshal.ReadInt16(pv, 0);
                            if (vt == 18 /* VT_UI2 */ || vt == 2 /* VT_I2 */) {
                                int val = (ushort)Marshal.ReadInt16(pv, 8);
                                if (val >= 1 && val <= 8) { return val; }
                            }
                            else if (vt == 19 /* VT_UI4 */ || vt == 3 /* VT_I4 */) {
                                int val = Marshal.ReadInt32(pv, 8);
                                if (val >= 1 && val <= 8) { return val; }
                            }
                        }
                        return 1;
                    }
                    finally {
                        PropVariantClear(pv);
                        Marshal.FreeHGlobal(pv);
                    }
                }
                finally {
                    Marshal.ReleaseComObject(reader);
                }
            }
            finally {
                Marshal.ReleaseComObject(frame);
            }
        }
        finally {
            Marshal.ReleaseComObject(decoder);
        }
    }

    private static void WriteBmpV4Header(byte[] buf, int width, int height, int pixelBytes) {
        const int headerSize = 122; // 14 (BITMAPFILEHEADER) + 108 (BITMAPV4HEADER)
        int fileSize = headerSize + pixelBytes;
        buf[0] = (byte)'B';
        buf[1] = (byte)'M';
        BitConverter.TryWriteBytes(buf.AsSpan(2, 4), fileSize);
        BitConverter.TryWriteBytes(buf.AsSpan(10, 4), headerSize);
        BitConverter.TryWriteBytes(buf.AsSpan(14, 4), 108);
        BitConverter.TryWriteBytes(buf.AsSpan(18, 4), width);
        BitConverter.TryWriteBytes(buf.AsSpan(22, 4), -height); // 由上而下寫入像素，避免額外垂直翻轉
        BitConverter.TryWriteBytes(buf.AsSpan(26, 2), (short)1);
        BitConverter.TryWriteBytes(buf.AsSpan(28, 2), (short)32);
        BitConverter.TryWriteBytes(buf.AsSpan(30, 4), 3); // BI_BITFIELDS
        BitConverter.TryWriteBytes(buf.AsSpan(34, 4), pixelBytes);
        BitConverter.TryWriteBytes(buf.AsSpan(54, 4), 0x00FF0000u);
        BitConverter.TryWriteBytes(buf.AsSpan(58, 4), 0x0000FF00u);
        BitConverter.TryWriteBytes(buf.AsSpan(62, 4), 0x000000FFu);
        BitConverter.TryWriteBytes(buf.AsSpan(66, 4), 0xFF000000u);
        BitConverter.TryWriteBytes(buf.AsSpan(70, 4), 0x73524742u); // LCS_sRGB
    }

    [DllImport("ole32.dll")]
    private static extern int PropVariantClear(IntPtr pvar);

    [ComImport, Guid("ec5ec8a9-c395-4314-9c77-54d7a935ff70"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IWICImagingFactory {
        void CreateDecoderFromFilename(
            [MarshalAs(UnmanagedType.LPWStr)] string wzFilename,
            IntPtr pguidVendor,
            uint dwDesiredAccess,
            uint metadataOptions,
            out IWICBitmapDecoder ppIDecoder);
        void CreateDecoderFromStream();
        void CreateDecoderFromFileHandle();
        void CreateComponentInfo();
        void CreateDecoder();
        void CreateEncoder();
        void CreatePalette();
        void CreateFormatConverter(out IWICFormatConverter ppIFormatConverter);
        void CreateBitmapScaler();
        void CreateBitmapClipper();
        void CreateBitmapFlipRotator();
        void CreateStream();
        void CreateColorContext(out IWICColorContext context);
        void CreateColorTransformer(out IWICColorTransform transform);
    }

    [ComImport, Guid("9EDDE9E7-8DEE-47ea-99DF-E6FAF2ED44BF"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IWICBitmapDecoder {
        void QueryCapability();
        void Initialize();
        void GetContainerFormat(out Guid pguidContainerFormat);
        void GetDecoderInfo();
        void CopyPalette();
        void GetMetadataQueryReader(out IWICMetadataQueryReader ppIMetadataQueryReader);
        void GetPreview();
        void GetColorContexts();
        void GetThumbnail();
        void GetFrameCount(out uint pCount);
        void GetFrame(uint index, out IWICBitmapFrameDecode ppIBitmapFrame);
    }

    [ComImport, Guid("00000120-a8f2-4877-ba0a-fd2b6645fb94"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IWICBitmapSource {
        void GetSize(out uint puiWidth, out uint puiHeight);
        void GetPixelFormat(out Guid pPixelFormat);
        void GetResolution(out double pDpiX, out double pDpiY);
        void CopyPalette(IntPtr pIPalette);
        void CopyPixels(IntPtr prc, uint cbStride, uint cbBufferSize, IntPtr pbBuffer);
    }

    [ComImport, Guid("3B16811B-6A43-4ec9-A813-3D930C13B940"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IWICBitmapFrameDecode : IWICBitmapSource {
        new void GetSize(out uint puiWidth, out uint puiHeight);
        new void GetPixelFormat(out Guid pPixelFormat);
        new void GetResolution(out double pDpiX, out double pDpiY);
        new void CopyPalette(IntPtr pIPalette);
        new void CopyPixels(IntPtr prc, uint cbStride, uint cbBufferSize, IntPtr pbBuffer);
        [PreserveSig]
        int GetMetadataQueryReader(out IWICMetadataQueryReader ppIMetadataQueryReader);
        void GetColorContexts(uint cCount, IntPtr ppIColorContexts, out uint pcActualCount);
        void GetThumbnail(out IWICBitmapSource ppIThumbnail);
    }

    [ComImport, Guid("00000301-a8f2-4877-ba0a-fd2b6645fb94"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IWICFormatConverter : IWICBitmapSource {
        new void GetSize(out uint puiWidth, out uint puiHeight);
        new void GetPixelFormat(out Guid pPixelFormat);
        new void GetResolution(out double pDpiX, out double pDpiY);
        new void CopyPalette(IntPtr pIPalette);
        new void CopyPixels(IntPtr prc, uint cbStride, uint cbBufferSize, IntPtr pbBuffer);
        void Initialize(IWICBitmapSource pISource, ref Guid dstFormat, int dither, IntPtr pIPalette, double alphaThresholdPercent, int paletteTranslate);
        void CanConvert(ref Guid srcPixelFormat, ref Guid dstPixelFormat, [MarshalAs(UnmanagedType.Bool)] out bool pfCanConvert);
    }

    [ComImport, Guid("3C613A02-34B2-44EA-9A7C-45AEA9C6FD6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IWICColorContext {
        void InitializeFromFilename();
        void InitializeFromMemory();
        void InitializeFromExifColorSpace(uint value);
        void GetType(out uint type);
        void GetProfileBytes();
        void GetExifColorSpace();
    }

    [ComImport, Guid("B66F034F-D0E2-40AB-B436-6DE39E321A94"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IWICColorTransform : IWICBitmapSource {
        new void GetSize(out uint width, out uint height);
        new void GetPixelFormat(out Guid format);
        new void GetResolution(out double x, out double y);
        new void CopyPalette(IntPtr palette);
        new void CopyPixels(IntPtr rect, uint stride, uint size, IntPtr buffer);
        void Initialize(IWICBitmapSource source, IWICColorContext sourceContext, IWICColorContext destinationContext, ref Guid format);
    }

    [ComImport, Guid("30989668-E1C9-4597-B395-458EEDB808DF"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IWICMetadataQueryReader {
        void GetContainerFormat(out Guid pguidContainerFormat);
        void GetLocation();
        [PreserveSig]
        int GetMetadataByName([MarshalAs(UnmanagedType.LPWStr)] string wzName, IntPtr pvarValue);
        void GetEnumerator();
    }
}
