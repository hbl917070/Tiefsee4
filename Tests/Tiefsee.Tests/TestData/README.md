# 測試圖片

這些圖片由程式產生，可隨專案散布，不包含個人資料。

- `password-aes.zip`、`password-header.7z`：自行產生的加密測試壓縮檔，皆包含 UTF-8 文字檔 `message.txt`，內容為 `Tiefsee encrypted fixture`（無換行），測試密碼為 `tiefsee-test`。ZIP 使用 AES-256 加密資料，7z 同時加密檔頭；前者可在未提供密碼時列出目錄，後者需要密碼才能列出。以 NanaZip 7.0 的 `7z` 命令在只含該文字檔的資料夾分別執行 `7z a -tzip password-aes.zip message.txt -ptiefsee-test -mem=AES256 -mtc=off -mta=off` 和 `7z a -t7z password-header.7z message.txt -ptiefsee-test -mhe=on -mtc=off -mta=off` 產生；加密鹽值與檔案時間可能使重建結果的位元組不同。測試執行只需要產品的 7z.dll，不需要安裝 NanaZip、7z 命令或 RAR。

- `motion-photo-video.mp4`：以 FFmpeg 的 `color` 濾鏡產生 32 × 24 紅色、2 fps、1 秒的 H.264 MP4；用於自行組合 JPEG／HEIF Motion Photo 的影片範圍。HEIF 測試使用合成 box，不代表完整可解碼的 HEIC 照片。重建命令：`ffmpeg -f lavfi -i "color=c=red:s=32x24:r=2:d=1" -c:v libx264 -pix_fmt yuv420p -movflags +faststart -map_metadata -1 -y motion-photo-video.mp4`。

- `colors-lossy.webp`：由 `colors.png` 以 FFmpeg 轉成有損 VP8 WebP，用於檢查 WebP 檔頭的尺寸讀取；重建命令：`ffmpeg -i colors.png -c:v libwebp -lossless 0 -quality 80 -frames:v 1 -map_metadata -1 -y colors-lossy.webp`。

- `sample.psd`：4 × 3 像素、RGB、8-bit、未壓縮，沒有圖層。
- `camera.jpg`：4 × 3 像素，EXIF Make 為 `Tiefsee Test`，Model 為 `Test Camera`。
- `colors.png`、`colors.jpg`、`colors.webp`、`colors.psd`、`colors.bmp`、`colors.tif`、`colors.qoi`、`colors.jxl`：96 × 64 的六個不對稱色塊；列由上至下分別為 RGB `(240,30,20)`、`(20,220,40)`、`(30,50,230)`、`(230,210,30)`、`(20,200,210)`、`(210,30,180)`，各佔 32 × 32 像素。JPEG 為品質 100、4:4:4；WebP 為無損。
- `colors.psb`、`colors.pcx`、`colors.ppm`、`colors.tga`、`colors.miff`、`colors.xpm`、`colors.jp2`、`colors.jpf`、`colors.avif`、`colors.dds`：由同一組色塊轉成對應格式；`colors.jpf` 實際為 JPEG 2000 JP2 容器，僅測 `.jpf` 路徑，不是 JPEG 2000 Part 2 特有功能樣本。AVIF 使用 ImageMagick `heic:lossless=true`；DDS 使用未壓縮色彩資料。產品輸出色塊逐色頻允許 ±15。
- `blocks.pgm`、`blocks.pbm`：自行產生的 96 × 64 二進位 Netpbm；PGM 六個亮度區塊依序為 32、128、224、224、128、32，PBM 為白黑交錯。產品輸出亮度允許 ±8。
- `colors.hdr`、`colors.pfm`、`colors.exr`：由 SDR 色塊轉出，不涵蓋超出 SDR 的亮度；`colors.ico` 為單圖示色塊。`blocks.fits`、`blocks.otb` 分別由上述灰階及黑白區塊轉出。
- `colors.wmf`：Windows GDI+ 繪製六個向量色塊再轉為可攜式 WMF；`colors.jxr`：Windows WPF 編碼的 SDR JPEG XR。兩者並非實際應用程式文件或 HDR 相機照片。
- `colors.heic`、`multiframe.heic`、`multiframe.mpo`：由色塊產生的 HEIC 單影像、HEIC 雙影像及 JPEG MPO 雙影像；第二張使用反相色塊。MPO 檢查第一張 JPEG，未驗證第二張的產品顯示。
- `colors.svg`、`animation.avifs`：自製 SVG 色塊及兩幀 AVIF 序列；前端測試類型辨識，未驗證瀏覽器顯示。
- `animation.mng`：ImageMagick 製作的 32 × 24 紅藍兩幀，延遲 100／200 毫秒。
- `synthetic-single.dcm`、`synthetic-multiframe.dcm`：早期自行建立的 96 × 64 單幀及雙幀灰階 DICOM；雙幀檔誤用單幀 SOP 類型且缺少必要欄位，不作為符合多幀 IOD 的素材。
- `synthetic-multiframe-sc.dcm`：自製 96 × 64、8-bit、未壓縮雙幀灰階 Secondary Capture，虛構患者與識別碼；第一幀左上色塊亮度 32、第二幀為 223。以 pydicom 3.0.2 產生，並以 dicom3tools 20260927 的 `dciodvfy` 驗證未回報錯誤或警告；這不代表已覆蓋所有 DICOM 標準檢查。雙幀單圖解碼結果見格式覆蓋清單。
- `synthetic-bayer.dng`、`synthetic-preview.dng`、`synthetic-preview-strips.dng`：自行建立的 192 × 128、12-bit Bayer RAW；後兩者含 1200 × 800 JPEG 預覽，分別使用一個與十個 strip。後者測試不完整預覽遭拒後的完整解碼；這些不代表真實相機的私有 RAW 編碼。
- `animation.apng`、`animation-late.apng`：自行產生的 32 × 24 APNG，兩幀分別為紅與藍、延遲 100／200 毫秒，播放 3 次；後者在 `acTL` 前另有 1024 bytes 的文字，測試動畫辨識須讀取前 100 bytes 之後的資料。
- `animation.webp`、`animation.gif`、`animation-loop4.gif`：ImageMagick 產生的紅藍兩幀，延遲 100／200 毫秒。`animation.gif` 的 NETSCAPE 擴充記錄重複 2 次，`animation-loop4.gif` 記錄重複 3 次；此處的重複次數不含首次播放。測試另以暫存複本驗證 0、1、2、3 及沒有循環擴充區塊。
- `colors-alpha.png`、`colors-alpha.webp`：相同色塊的左、中、右欄 alpha 分別是 255、128、0；WebP 為無損。
- `colors-orient-6.png`、`colors-orient-2.png`：相同色塊並分別含 EXIF Orientation 6（順時針 90 度）、2（水平鏡像）。
- `layers.psd`：含底圖與局部半透明藍色圖層，以及預先合成的預覽；左上色塊的預覽為 `(135,40,125)`。ExifTool 顯示兩層。測試驗證合成預覽，不驗證圖層編輯或重新合成。
- `gimp-alpha-layers.xcf`、`gimp-alpha-layers.psd`：由 GIMP 3.2.8 匯入 `colors-alpha.png` 並複製圖層而成；兩層半透明色塊合成後 alpha 應為 192，完全不透明及完全透明的色塊分別為 255 和 0。ExifTool 確認 PSD 含兩層；ImageMagick 分別讀取 XCF 兩層與 PSD 合成預覽，確認圖層像素及 PSD 預覽值。XCF 多圖層合成不在目前支援範圍，相關測試保留並略過，詳見格式覆蓋清單。
- `photocraft-compatible.psd`、`photocraft-no-merged.psd`：PhotoCraft CLI 0.24.6 從 `gimp-alpha-layers.psd` 分別以預設及 `--no-maximize-compatibility` 產生，兩者都有兩個圖層；PSD Version Info 的 `HasRealMergedData` 分別為 true、false。前者用於相容 PSD 測試；後者只供觀察，不要求 Tiefsee 正確顯示，也不視為 Photoshop 實際產出的樣本。
- `metadata-exif.jpg`：虛構相機名稱、2024-02-03 04:05:06、方向 6、f/2.8、1/125 秒，以及虛構座標北緯 12.5°、東經 45.25°、WGS-84。
- `metadata-xmp.png`：以上虛構時間、曝光與座標寫入 XMP，相機名稱為 `XMP Make`／`XMP Camera`，用於測試沒有 EXIF 時的補值。
- `metadata-exif-xmp.jpg`：上述 EXIF 加入相互衝突的 XMP 相機名稱及 `XMP Lens`，測試 EXIF 優先和 XMP 缺值補足。
- `icc-linear.psd`：自行使用 Little CMS 建立 D65、sRGB 原色、gamma 1.0 的線性 RGB ICC 並嵌入色塊；經 sRGB 傳遞曲線計算，前三個色塊中心應約為 `(248,96,79)`、`(79,239,110)`、`(96,122,244)`。另用 ImageMagick／Little CMS 轉換核對首個色塊。測試留每色頻 ±8 容差，以涵蓋產品轉 JPEG 的誤差；它不代表所有 ICC／CMYK 路徑。
- `icc-adobe-rgb.psd`：使用 Little CMS 自行建立 D65、Adobe RGB (1998) 原色及 gamma 563/256 的相容 ICC，並指定給原始色塊；非 Adobe 官方 profile。前三個色塊使用 ImageMagick／Little CMS 轉換 sRGB 得到 `(255,24,11)`、`(0,221,0)`、`(5,46,235)`。產品轉 JPEG 後使用每色頻 ±12 容差。
- `icc-cmyk.jpg`：將原色塊從 sRGB 轉成 FOGRA39L Coated CMYK，嵌入該印刷 profile，JPEG 品質 100。前三個色塊透過 ImageMagick／Little CMS 轉回 sRGB 得 `(228,37,24)`、`(87,175,56)`、`(49,63,146)`；產品路徑使用每色頻 ±12 容差。測試辨識 CMYK、檢查轉換結果及檔案釋放。FOGRA39L profile 來自 [CTAN colorprofiles](https://ctan.org/tex-archive/support/colorprofiles)，SHA-256 為 `b35713ef7eff09349d4c3249e5f377736d06d8a2671c54712971a3546bf17c57`；來源說明記錄 profile 產生者的權利放棄聲明及原資料的 zlib/libpng 授權。profile 內嵌於圖片；重建時需另外取得原 profile。

Adobe RGB 與 CMYK 的參考值使用獨立的 ImageMagick 命令計算，但同樣依賴 Little CMS，因此不是獨立色彩引擎交叉驗證；CMYK 的差異也會受 profile、色域與轉換意圖影響。這兩張圖測服務輸出，不代表 WebView／顯示器的完整色彩呈現。

需要驗證刪除的測試會先複製檔案到獨立暫存資料夾，不會修改原始檔案。色塊的 PNG 基準由 Python 標準函式庫寫出，其他格式由 ImageMagick 7.1.2-38 Q16-HDRI 產生，方向資訊由 ExifTool 13.59 寫入；已另用 ImageMagick 檢查色塊，JPEG 各色塊中心與基準最多相差 1。PSD 經產品轉 JPEG，測試另留容差 15；此容差僅適用這組素材及目前路徑。

重新產生這批 `colors*` 與 `layers.psd`（工具僅用於產生素材，CI 不依賴）：

```powershell
python Tests/Tiefsee.Tests/TestData/generate-fixtures.py --magick <magick.exe的路徑> --exiftool <exiftool.exe的路徑>
```

產生額外格式與動畫素材（先產生 `colors.png`；工具僅用於製作素材）：

```powershell
python Tests/Tiefsee.Tests/TestData/generate-additional-formats.py --magick <magick.exe的路徑>
```

產生其他格式（先產生 `colors.png`、`blocks.pgm`、`blocks.pbm`；以下 Python 套件及工具僅供重新產生素材，CI 執行測試不需要）：

```powershell
# 使用 Python 3.13，預先安裝 pydicom 3.0.2、Pillow 13.0.0、pillow-heif 1.9.0、numpy 2.5.5、tifffile 2026.12.12、imagecodecs 2026.11.11
python Tests/Tiefsee.Tests/TestData/generate-remaining-formats.py --magick <magick.exe的路徑>
python Tests/Tiefsee.Tests/TestData/generate-heif-mpo-fixtures.py
python Tests/Tiefsee.Tests/TestData/generate-dng-fixture.py
python Tests/Tiefsee.Tests/TestData/generate-dicom-multiframe.py
powershell -File Tests/Tiefsee.Tests/TestData/generate-jxr-fixture.ps1
powershell -File Tests/Tiefsee.Tests/TestData/generate-wmf-fixture.ps1
```

產生 EXIF／XMP／ICC 素材（先產生 `colors.png` 和 `colors.jpg`，Little CMS DLL 僅用於產生素材）：

```powershell
python Tests/Tiefsee.Tests/TestData/generate-metadata-fixtures.py --magick <magick.exe的路徑> --exiftool <exiftool.exe的路徑> --lcms <liblcms2-2.dll的路徑>
```

產生 Adobe RGB 相容及 CMYK 素材（需先準備上述 FOGRA39L profile；工具和 profile 均只在產生時需要）：

```powershell
python Tests/Tiefsee.Tests/TestData/generate-icc-fixtures.py --magick <magick.exe的路徑> --lcms <liblcms2-2.dll的路徑> --cmyk-profile <FOGRA39L_coated.icc的路徑>
```

重新產生 GIMP 素材（先確保 `colors-alpha.png` 存在；GIMP 僅用於產生素材，CI 不依賴）：

```powershell
$env:TIEFSEE_FIXTURE_DIR = (Resolve-Path 'Tests/Tiefsee.Tests/TestData').Path
& 'C:\Program Files\GIMP 3\bin\gimp-console-3.exe' --new-instance --no-interface --batch-interpreter=python-fu-eval "--batch=exec(open(__import__('os').path.join(__import__('os').environ['TIEFSEE_FIXTURE_DIR'], 'generate-gimp-fixtures.py'), encoding='utf-8').read())" --quit
```

重新產生 PhotoCraft PSD（先產生 GIMP PSD；PhotoCraft 僅用於製作素材）：

```powershell
photocraft-cli convert --no-gpu Tests/Tiefsee.Tests/TestData/gimp-alpha-layers.psd Tests/Tiefsee.Tests/TestData/photocraft-compatible.psd
photocraft-cli convert --no-gpu --no-maximize-compatibility Tests/Tiefsee.Tests/TestData/gimp-alpha-layers.psd Tests/Tiefsee.Tests/TestData/photocraft-no-merged.psd
```
