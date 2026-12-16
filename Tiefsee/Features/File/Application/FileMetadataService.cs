using MetadataExtractor;
using MetadataExtractor.Formats.Exif;
using MetadataExtractor.Formats.Gif;
using MetadataExtractor.Formats.Xmp;
using MetadataExtractor.IO;
using ImageMagick;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Text;
using Windows.Storage;

namespace Tiefsee;

/// <summary>
/// 檔案中繼資料
/// </summary>
public class FileMetadataService {

    // 解析邏輯或主要解析套件更新後，讓舊版中繼資料 HTTP 快取失效。
    public static readonly string CacheVersion = string.Join("-",
        typeof(FileMetadataService).Module.ModuleVersionId,
        typeof(ImageMetadataReader).Module.ModuleVersionId,
        typeof(XmpCore.XmpMetaFactory).Module.ModuleVersionId,
        typeof(MagickImage).Module.ModuleVersionId);

    // 快取
    private readonly LRUCache<string, FileMetadataResult> _lruGetMetadata = new(500);

    /// <summary>
    /// 取得檔案的 Metadata 資訊
    /// </summary>
    public FileMetadataResult GetMetadata(string path, int maxLength) {

        // 如果存在快取，則直接回傳
        string hash = FileTypeHelper.FileToHash(path) + ":" + maxLength.ToString(CultureInfo.InvariantCulture);
        var lruMetadata = _lruGetMetadata.Get(hash);
        if (lruMetadata != null) { return lruMetadata; }

        FileMetadataResult metadata = new FileMetadataResult();

        metadata.data.Add(new FileMetadataItem { // 建立時間
            group = "Base",
            name = "Creation Time",
            value = File.GetCreationTime(path).ToString("yyyy-MM-dd HH:mm:ss")
        });
        metadata.data.Add(new FileMetadataItem { // 最後修改時間
            group = "Base",
            name = "Last Write Time",
            value = File.GetLastWriteTime(path).ToString("yyyy-MM-dd HH:mm:ss")
        });
        /*metadata.data.Add(new FileMetadataItem { // 上次存取時間
            group = "Base",
            name = "Last Access Time",
            value = File.GetLastAccessTime(path).ToString("yyyy-MM-dd HH:mm:ss")
        });*/
        metadata.data.Add(new FileMetadataItem { // 檔案 size
            group = "Base",
            name = "Length",
            value = new FileInfo(path).Length.ToString()
        });
        string w = "";
        string h = "";
        // ifd0W , ifd0H 儲存 IFD0 的 Image Width/Height 作為沒有其它 Image Width/Height 時的備用
        string ifd0W = "";
        string ifd0H = "";
        bool hasNovelAiPrompt = false;
        IEnumerable<MetadataExtractor.Directory> directories;
        string fileType = FileTypeHelper.GetFileType(path);

        try {
            // MetadataExtractor 尚不支援 JPEG XL；僅白名單格式使用 Magick 讀取 profile。
            directories = fileType == "jxl"
                ? ReadJxlMetadata(path)
                : MetadataExtractor.ImageMetadataReader.ReadMetadata(path);
        }
        catch {
            directories = new List<MetadataExtractor.Directory>();
        }

        foreach (var directory in directories) {
            foreach (var tag in directory.Tags) {

                string group = directory.Name ?? "";
                string name = tag.Name ?? "";
                string value = tag.Description ?? "";
                int tagType = tag.Type;

                if (name == "Red TRC" || name == "Green TRC" || name == "Blue TRC") {
                    continue;
                }
                if (value.Length <= maxLength && NovelAiStealthMetadataReader.ContainsNovelAiPrompt(value)) {
                    hasNovelAiPrompt = true;
                }
                if (value.Length > maxLength) { // 某些圖片可能把二進制資訊封裝進去
                    continue;
                }

                /*if (name == "Textual Data") {
                    try {
                        if (group == "PNG-iTXt") { // utf8 格式
                            byte[] unknow = Encoding.GetEncoding(28591).GetBytes(value);
                            string utf8 = Encoding.UTF8.GetString(unknow);
                            value = utf8;
                        } else if (group == "PNG-tEXt") { // ISO-8859-1 格式
                            //byte[] unknow = Encoding.GetEncoding(28591).GetBytes(value);
                            //string utf8 = Encoding.GetEncoding(28591).GetString(unknow);
                            //value = utf8;
                        } else {
                            continue;
                        }
                    } catch (Exception ee) {
                        Console.WriteLine("Textual Data 解析錯誤:\n" + ee);
                    }
                }*/

                if (group == "Exif SubIFD" && name == "User Comment" && value != "") {
                    try {
                        byte[] unicodeBytes = directory.GetByteArray(tag.Type);
                        var idCode = Encoding.UTF8.GetString(unicodeBytes, 0, 8).TrimEnd('\0', ' ');
                        if (idCode == "UNICODE") { // 如果是 Unicode 編碼

                            string getText(byte[] data) {
                                var ar = new[] { Encoding.Unicode, Encoding.BigEndianUnicode };
                                foreach (var encoding in ar) {
                                    string t = encoding.GetString(data);
                                    if (t.Contains(":") && t.Contains(",")) { // 如果是 ai 繪圖的 Prompt，就一定會有這些符號
                                        // Debug.WriteLine(encoding.HeaderName);
                                        return t;
                                    }
                                }

                                // 如果判斷失敗，則用 UWP 的方式取得
                                string comment = null;
                                Task.Run(async () => {
                                    try {
                                        var f = await StorageFile.GetFileFromPathAsync(path);
                                        var v = await f.Properties.GetDocumentPropertiesAsync();
                                        comment = v.Comment;
                                    }
                                    catch { }
                                }).Wait(); // 等待非同步操作完成

                                if (string.IsNullOrWhiteSpace(comment) == false) {
                                    return comment;
                                }

                                // 如果還是無法取得，則回傳原始資料
                                return value;
                            }

                            var byteArray = unicodeBytes.Skip(8).ToArray(); // 去除前 8 個 byte
                            value = getText(byteArray).Replace("\0", "");
                        }
                    }
                    catch (Exception ee) {
                        Debug.WriteLine("User Comment 解析錯誤:\n" + ee);
                    }
                }

                // sum += ($"{directory.Name} - {tag.Name} = {tag.Description}")+"\n";
                if (tagType == ExifDirectoryBase.TagOrientation) { // 旋轉方向
                    int orientation = directory.TryGetInt32(tag.Type, out int v) ? v : -1;
                    metadata.data.Add(new FileMetadataItem {
                        group = group,
                        name = name,
                        value = OrientationToString(orientation)
                    });
                }
                else if (tagType == ExifDirectoryBase.TagDateTimeOriginal) { // 拍攝時間
                    metadata.data.Add(new FileMetadataItem {
                        group = group,
                        name = name,
                        value = (directory.TryGetDateTime(tag.Type, out DateTime v) ? v : new DateTime(1970, 1, 1)).ToString("yyyy-MM-dd HH:mm:ss")
                    });
                }
                else if (tagType == ExifDirectoryBase.TagExposureBias) { // 曝光補償
                    string val = directory.GetString(tag.Type);
                    metadata.data.Add(new FileMetadataItem {
                        group = group,
                        name = name,
                        value = ExposureBiasToString(val)
                    });
                }
                else if (tagType == ExifDirectoryBase.TagExposureTime) { // 曝光時間
                    string val = directory.GetString(tag.Type);
                    metadata.data.Add(new FileMetadataItem {
                        group = group,
                        name = name,
                        value = ExposureTimeToString(val)
                    });
                }
                else if (tagType == ExifDirectoryBase.TagFlash) { // 閃光燈模式
                    string val = directory.GetString(tag.Type);
                    metadata.data.Add(new FileMetadataItem {
                        group = group,
                        name = "Flash",
                        value = val
                    });
                    metadata.data.Add(new FileMetadataItem {
                        group = group,
                        name = "Flash(text)",
                        value = value
                    });
                }
                else if (name == "Image Width" && group.IndexOf("Thumbnail") == -1) { // Thumbnail 是縮圖
                    // IFD0 為原始圖片的資訊，可能會被編輯後的 Exif 覆蓋 , 所以作為備用
                    if (group == "Exif IFD0")
                        ifd0W = directory.GetString(tag.Type);
                    else
                        w = directory.GetString(tag.Type);
                }
                else if (name == "Image Height" && group.IndexOf("Thumbnail") == -1) {
                    // IFD0 為原始圖片的資訊，可能會被編輯後的 Exif 覆蓋 , 所以作為備用
                    if (group == "Exif IFD0")
                        ifd0H = directory.GetString(tag.Type);
                    else
                        h = directory.GetString(tag.Type);
                }
                else {
                    metadata.data.Add(new FileMetadataItem {
                        group = group,
                        name = name,
                        value = value
                    });
                }
            }
        }

        // XMP 不使用整數 tag，須另外讀取；放在一般 EXIF 之後作為缺值的備用來源。
        foreach (var xmp in directories.OfType<XmpDirectory>()) {
            AddXmpCameraMetadata(metadata, xmp, maxLength);
        }

        // 一般 PNG metadata 沒有 prompt 時，才檢查 NovelAI 的 alpha channel stealth metadata。
        // 此 fallback 保留在 metadata service 內，避免讓 FileInfo2、HeaderHex 與前端模型產生耦合。
        if (!hasNovelAiPrompt
            && NovelAiStealthMetadataReader.TryReadComment(path, maxLength, out string stealthComment)) {
            metadata.data.Add(new FileMetadataItem {
                group = "PNG-stealth",
                name = "Textual Data",
                value = "Comment: " + stealthComment
            });
        }

        // 如果不存在 IFD0 外的 Image Width/Height，則使用 IFD0 的值
        if (w == "" && ifd0W != "")
            w = ifd0W;
        if (h == "" && ifd0H != "")
            h = ifd0H;

        // 新增圖片 size 的資訊
        if (w != "" && h != "") {
            metadata.data.Add(new FileMetadataItem {
                group = "Image",
                name = "Image Width/Height",
                value = $"{w} x {h}"
            });
        }

        // 如果是影片，則另外讀取 Comment 資訊
        if (fileType == "mp4" || fileType == "webm" || fileType == "avi" || fileType == "mkv") {
            string comment = null;
            Task.Run(async () => {
                try {
                    var f = await StorageFile.GetFileFromPathAsync(path);
                    var v = await f.Properties.GetDocumentPropertiesAsync();
                    comment = v.Comment;
                }
                catch { }
            }).Wait(); // 等待非同步操作完成

            if (string.IsNullOrEmpty(comment) == false) {
                metadata.data.Add(new FileMetadataItem {
                    group = "Movie",
                    name = "Comment",
                    value = comment.Trim()
                });
            }
        }
        // 如果是 webp 動圖，則加入「總幀數、循環次數」資訊
        else if (fileType == "webps") {
            var animationInfo = AnimatedImageHelper.GetWebpInfo(path);
            if (animationInfo.FrameCount > 1) {
                metadata.data.Add(new FileMetadataItem {
                    group = "Frames",
                    name = "Frame Count",
                    value = animationInfo.FrameCount.ToString()
                });
            }
            if (animationInfo.LoopCount > 0) {
                metadata.data.Add(new FileMetadataItem {
                    group = "Frames",
                    name = "Loop Count",
                    value = animationInfo.LoopCount.ToString()
                });
            }
        }
        // 如果檔案類型是 APNG，則加入「總幀數、循環次數」資訊
        else if (fileType == "apng") {
            var apngInfo = AnimatedImageHelper.GetApngInfo(path);
            // 總幀數
            if (apngInfo.FrameCount > 0) {
                metadata.data.Add(new FileMetadataItem {
                    group = "Frames",
                    name = "Frame Count",
                    value = apngInfo.FrameCount.ToString()
                });
            }

            // 循環次數
            if (apngInfo.LoopCount > 0) {
                metadata.data.Add(new FileMetadataItem {
                    group = "Frames",
                    name = "Loop Count",
                    value = apngInfo.LoopCount.ToString()
                });
            }
        }
        // 如果檔案類型是 GIF，則加入「總幀數、循環次數」資訊
        else if (fileType == "gif") {
            // 總幀數
            int frames = metadata.data
                .Where(x => x.group == "GIF Control")
                .Where(x => x.name == "Delay")
                .Count();
            if (frames > 0) {
                metadata.data.Add(new FileMetadataItem {
                    group = "Frames",
                    name = "Frame Count",
                    value = frames.ToString()
                });
            }

            // 循環次數
            var gifAnimation = directories.OfType<GifAnimationDirectory>().FirstOrDefault();
            if (gifAnimation != null && gifAnimation.TryGetInt32(GifAnimationDirectory.TagIterationCount, out int iterations) && iterations > 0) {
                metadata.data.Add(new FileMetadataItem {
                    group = "Frames",
                    name = "Loop Count",
                    value = iterations.ToString(CultureInfo.InvariantCulture)
                });
            }
        }
        // 如果檔案類型是 ICO，則加入「總幀數」資訊
        else if (fileType == "ico") {

            int frames = metadata.data
                .Where(x => x.group == "ICO")
                .Where(x => x.name == "Image Size Bytes")
                .Count();
            if (frames > 0) {
                metadata.data.Add(new FileMetadataItem {
                    group = "Frames",
                    name = "Frame Count",
                    value = frames.ToString()
                });
            }
        }
        // 如果檔案類型是 TIF，則加入「總幀數」資訊
        else if (fileType == "tiff" || fileType == "tif") {
            int frames = metadata.data
                .Where(x => x.name == "Page Number")
                .Count();
            if (frames > 1) {
                metadata.data.Add(new FileMetadataItem {
                    group = "Frames",
                    name = "Frame Count",
                    value = frames.ToString()
                });
            }
        }
        // 如果檔案類型是 DCM HEIC，則加入「總幀數」資訊
        else if (fileType == "dcm" || fileType == "heic" || fileType == "heif") {
            int frames = AnimatedImageHelper.GetAnimationInfo(path);
            if (frames > 1) {
                metadata.data.Add(new FileMetadataItem {
                    group = "Frames",
                    name = "Frame Count",
                    value = frames.ToString()
                });
            }
        }

        metadata.code = "1";

        _lruGetMetadata.Add(hash, metadata);
        return metadata;
    }

    /// <summary>使用 Magick 讀取 JPEG XL profile，交給現有解析器處理。</summary>
    private static IReadOnlyList<MetadataExtractor.Directory> ReadJxlMetadata(string path) {
        var directories = new List<MetadataExtractor.Directory>();
        using var image = new MagickImage();
        image.Ping(path);

        try {
            byte[] exif = image.GetExifProfile()?.ToByteArray();
            if (exif != null) {
                // Magick 的 profile 可能以 Exif\0\0 開頭；ExifReader 從 TIFF 標頭讀起。
                int offset = exif.Length >= 6 && exif[0] == 0x45 && exif[1] == 0x78 &&
                    exif[2] == 0x69 && exif[3] == 0x66 && exif[4] == 0 && exif[5] == 0 ? 6 : 0;
                directories.AddRange(new ExifReader().Extract(new ByteArrayReader(exif, offset, false), 0));
            }
        }
        catch (Exception e) {
            Debug.WriteLine("JPEG XL EXIF 解析錯誤: " + e.Message);
        }
        try {
            byte[] xmp = image.GetXmpProfile()?.ToByteArray();
            if (xmp != null) directories.Add(new XmpReader().Extract(xmp));
        }
        catch (Exception e) {
            Debug.WriteLine("JPEG XL XMP 解析錯誤: " + e.Message);
        }
        return directories;
    }

    /// <summary>將常見 XMP 相機欄位轉為資訊面板使用的 EXIF 欄位。</summary>
    private void AddXmpCameraMetadata(FileMetadataResult metadata, XmpDirectory directory, int maxLength) {
        var properties = directory.GetXmpProperties();

        string Read(params string[] keys) {
            foreach (string key in keys) {
                if (properties.TryGetValue(key, out string value) && !string.IsNullOrWhiteSpace(value) && value.Length <= maxLength)
                    return value.Trim();
            }
            return null;
        }
        void Add(string name, string value) {
            if (!string.IsNullOrWhiteSpace(value) && value.Length <= maxLength &&
                !metadata.data.Any(item => item.name == name && !string.IsNullOrWhiteSpace(item.value))) {
                metadata.data.Add(new FileMetadataItem { group = "XMP", name = name, value = value });
            }
        }
        string Number(string value) {
            if (value == null) return null;
            string[] parts = value.Split('/');
            if (parts.Length > 2 || !double.TryParse(parts[0], NumberStyles.Float, CultureInfo.InvariantCulture, out double number)) return null;
            if (parts.Length == 2) {
                if (!double.TryParse(parts[1], NumberStyles.Float, CultureInfo.InvariantCulture, out double denominator) || denominator == 0) return null;
                number /= denominator;
            }
            return double.IsFinite(number) ? number.ToString("0.##", CultureInfo.InvariantCulture) : null;
        }
        void AddExifEnum(string key, int tag) {
            if (int.TryParse(Read(key), NumberStyles.Integer, CultureInfo.InvariantCulture, out int value)) {
                var exif = new ExifSubIfdDirectory();
                exif.Set(tag, value);
                Add(exif.GetTagName(tag), exif.GetDescription(tag));
            }
        }

        Add("Make", Read("tiff:Make"));
        Add("Model", Read("tiff:Model"));
        Add("Lens Model", Read("exifEX:LensModel", "aux:Lens"));
        string date = Read("exif:DateTimeOriginal");
        // 部分 XMP 以 EXIF 慣例使用 yyyy:MM:dd，而非 ISO 日期的連字號。
        if (date != null && date.Length >= 10 && date[4] == ':' && date[7] == ':')
            date = date[..4] + "-" + date[5..7] + "-" + date[8..];
        if (DateTimeOffset.TryParse(date, CultureInfo.InvariantCulture, DateTimeStyles.None, out var dateTime))
            Add("Date/Time Original", dateTime.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture));
        string fNumber = Number(Read("exif:FNumber"));
        if (fNumber != null) Add("F-Number", "f/" + fNumber);
        string exposure = Read("exif:ExposureTime");
        if (Number(exposure) != null) Add("Exposure Time", ExposureTimeToString(exposure));
        Add("ISO Speed Ratings", Read("exif:ISOSpeedRatings[1]"));
        string bias = Read("exif:ExposureBiasValue");
        if (Number(bias) != null) Add("Exposure Bias Value", ExposureBiasToString(bias));
        string focalLength = Number(Read("exif:FocalLength"));
        if (focalLength != null) Add("Focal Length", focalLength + " mm");
        string focal35 = Number(Read("exif:FocalLengthIn35mmFilm"));
        if (focal35 != null) Add("Focal Length 35", focal35 + " mm");
        string aperture = Number(Read("exif:MaxApertureValue"));
        if (aperture != null && double.TryParse(aperture, NumberStyles.Float, CultureInfo.InvariantCulture, out double apex))
            Add("Max Aperture Value", "f/" + Math.Pow(2, apex / 2).ToString("0.##", CultureInfo.InvariantCulture));
        if (int.TryParse(Read("exif:MeteringMode"), out int metering)) {
            var exif = new ExifSubIfdDirectory();
            exif.Set(ExifDirectoryBase.TagMeteringMode, metering);
            Add("Metering Mode", exif.GetDescription(ExifDirectoryBase.TagMeteringMode));
        }
        // 使用與 EXIF 相同的描述器，讓 API 回傳的名稱與值保持一致。
        AddExifEnum("exif:ExposureProgram", ExifDirectoryBase.TagExposureProgram);
        AddExifEnum("exif:ExposureMode", ExifDirectoryBase.TagExposureMode);
        AddExifEnum("exif:WhiteBalance", ExifDirectoryBase.TagWhiteBalanceMode);
        AddExifEnum("exif:LightSource", ExifDirectoryBase.TagWhiteBalance);
        AddExifEnum("exif:Contrast", ExifDirectoryBase.TagContrast);
        AddExifEnum("exif:Saturation", ExifDirectoryBase.TagSaturation);
        AddExifEnum("exif:Sharpness", ExifDirectoryBase.TagSharpness);
        AddExifEnum("exif:SceneCaptureType", ExifDirectoryBase.TagSceneCaptureType);
        AddExifEnum("exif:ColorSpace", ExifDirectoryBase.TagColorSpace);
        Add("Exif Version", Read("exif:ExifVersion"));
        string zoom = Number(Read("exif:DigitalZoomRatio"));
        if (zoom != null) Add("Digital Zoom Ratio", zoom);
        Add("Software", Read("tiff:Software"));

        // XMP Flash 是結構化欄位；只有五個值齊全且有效時才還原 EXIF 位元欄位。
        if (bool.TryParse(Read("exif:Flash/exif:Fired"), out bool fired) &&
            bool.TryParse(Read("exif:Flash/exif:Function"), out bool function) &&
            bool.TryParse(Read("exif:Flash/exif:RedEyeMode"), out bool redEye) &&
            int.TryParse(Read("exif:Flash/exif:Return"), out int flashReturn) && flashReturn >= 0 && flashReturn <= 3 &&
            int.TryParse(Read("exif:Flash/exif:Mode"), out int flashMode) && flashMode >= 0 && flashMode <= 3) {
            int flash = (fired ? 1 : 0) | (flashReturn << 1) | (flashMode << 3) |
                (function ? 32 : 0) | (redEye ? 64 : 0);
            var exif = new ExifSubIfdDirectory();
            exif.Set(ExifDirectoryBase.TagFlash, flash);
            Add("Flash", flash.ToString(CultureInfo.InvariantCulture));
            Add("Flash(text)", exif.GetDescription(ExifDirectoryBase.TagFlash));
        }
        else if (bool.TryParse(Read("exif:Flash/exif:Fired"), out bool firedOnly)) {
            // 其他子欄位缺漏時，只呈現已知的觸發狀態，不推測閃光燈模式。
            int flash = firedOnly ? 1 : 0;
            var exif = new ExifSubIfdDirectory();
            exif.Set(ExifDirectoryBase.TagFlash, flash);
            Add("Flash", flash.ToString(CultureInfo.InvariantCulture));
            Add("Flash(text)", exif.GetDescription(ExifDirectoryBase.TagFlash));
        }
        if (int.TryParse(Read("tiff:Orientation"), out int orientation) && orientation >= 1 && orientation <= 8)
            Add("Orientation", OrientationToString(orientation));
        // XMP GPS 是包含方向的單一文字欄位，和 EXIF GPS 不能逐欄混用。
        const string exifNamespace = "http://ns.adobe.com/exif/1.0/";
        try {
            Add("XMP GPS Latitude", directory.XmpMeta.GetPropertyString(exifNamespace, "GPSLatitude"));
            Add("XMP GPS Longitude", directory.XmpMeta.GetPropertyString(exifNamespace, "GPSLongitude"));
            Add("XMP GPS Map Datum", directory.XmpMeta.GetPropertyString(exifNamespace, "GPSMapDatum"));
        }
        catch (Exception e) {
            Debug.WriteLine("XMP GPS 解析錯誤: " + e.Message);
        }
    }

    /// <summary>
    /// 旋轉資訊
    /// </summary>
    private string OrientationToString(int orientation) {
        if (orientation == 1) { return "0°"; }
        if (orientation == 2) { return "Mirror horizontal"; }
        if (orientation == 3) { return "180°"; }
        if (orientation == 4) { return "Mirror vertical"; }
        if (orientation == 5) { return "270°, Mirror horizontal"; }
        if (orientation == 6) { return "90°"; }
        if (orientation == 7) { return "90°, Mirror horizontal"; }
        if (orientation == 8) { return "270°"; }
        return "undefined";
    }

    /// <summary>
    /// 曝光時間
    /// </summary>
    private string ExposureTimeToString(string val) {

        //if (val == "0") { return val; }
        string[] ar = val.Split('/');
        if (ar.Length == 1) {
            return val + " sec";
        }

        try {
            double n1 = double.Parse(ar[0].Trim(), CultureInfo.InvariantCulture);
            double n2 = double.Parse(ar[1].Trim(), CultureInfo.InvariantCulture);
            double n3 = 1 / (n1 / n2);
            float n4 = (float)decimal.Round((decimal)n3, 1); // 小數兩位
            return "1/" + n4 + " sec";
        }
        catch (Exception) {
        }
        return "0";
    }

    /// <summary>
    /// 曝光補償
    /// </summary>
    private string ExposureBiasToString(string val) {

        //if (val == "0") { return val; }
        string[] ar = val.Split('/');
        if (ar.Length == 1) {
            return val;
        }

        try {
            double n1 = Double.Parse(ar[0].Trim(), CultureInfo.InvariantCulture);
            double n2 = Double.Parse(ar[1].Trim(), CultureInfo.InvariantCulture);
            double n3 = n1 / n2;
            float n4 = (float)decimal.Round((decimal)n3, 2); // 小數兩位
            if (n4 > 0) {
                return "+" + n4 + " EV";
            }
            else {
                return "" + n4 + " EV";
            }
        }
        catch { }
        return "0";
    }
}
