# 圖片格式測試覆蓋清單

依 `Www/ts/Config.ts` 預設允許清單盤點；此表記錄目前測試，而不是宣稱產品只支援列出的變體。已驗證表示 C# 服務測試在本機通過，不代表 HTTP、WebView 或 GitHub runner 已完成驗證。

| 格式／副檔名 | 預設處理路徑 | 狀態與素材 |
| --- | --- | --- |
| jpg | jpg | 已驗證多色、尺寸、刪檔；另以 `metadata-exif.jpg` 測相機、曝光、方向、GPS，以 `metadata-exif-xmp.jpg` 測 EXIF 優先；`icc-cmyk.jpg` 測 FOGRA39L CMYK 辨識及轉 sRGB |
| jpeg、jfif、jpe | jpg | 以 JPEG 複本測試副檔名、檔頭辨識、初始化、代表色塊及刪檔；UI 路徑待驗證 |
| png | vips | 已驗證多色、透明、方向 2／6、刪檔；另以 `metadata-xmp.png` 測 XMP 相機資訊、GPS、長度限制及快取失效 |
| webp | vips，magick 備援 | 已驗證無損多色、透明、刪檔；`colors*.webp`；備援與動畫待驗證 |
| psd | magick | 已驗證含完整合成影像的多色、雙層透明 PSD 與刪檔；`icc-linear.psd`、`icc-adobe-rgb.psd` 驗證線性 RGB 與 Adobe RGB 相容 ICC 轉 sRGB。不含合成影像的 PSD 不保證正確顯示 |
| bmp | bitmap | 已驗證多色、尺寸與刪檔；`colors.bmp` |
| tif | tif | 已驗證多色、尺寸與刪檔；`colors.tif` |
| tiff | tif | 以 TIFF 複本測試副檔名、檔頭辨識、初始化、代表色塊及刪檔；UI 路徑待驗證 |
| avif | avif，base64 備援 | 已測自製靜態色塊、尺寸及刪檔；瀏覽器後備及動畫待驗證 |
| qoi、jxl | magick | 已驗證多色、尺寸與刪檔；`colors.qoi`、`colors.jxl` |
| xcf | magick | 可讀取部分 XCF；多圖層合成不在目前支援範圍，相關測試保留但略過 |
| psb、pcx、miff、ppm、tga、xpm、jp2、jpf | magick | 已測自製靜態色塊、尺寸及刪檔；`.jpf` 素材實際是 JP2 容器，未涵蓋 JPEG 2000 Part 2 專屬特性 |
| pgm、pbm | magick | 已測自製灰階／黑白區塊、尺寸及刪檔 |
| heic、heif | magick | 自製 HEIC 已測色塊與刪檔，雙影像 HEIC 已測第一張及 metadata 幀數；HEIF 使用同一 HEIC 容器的副檔名複本，未涵蓋其他編碼 |
| fits、otb、dcm | magick | 自製灰階／黑白色塊已測解碼與刪檔；雙幀 DICOM 的 metadata 已測，單圖解碼問題見下方 |
| hdr、pfm、exr | magick | 自製色塊已測解碼與刪檔；來源為 SDR 色彩，未驗證超過 SDR 範圍的亮度 |
| mng | magick | 已測兩幀初始化與紅藍幀匯出；未測 UI 播放 |
| wmf | magick | 自製向量色塊已測點陣化與刪檔 |
| mpo | JPEG 檔頭辨識為 jpg | 自製雙影像素材，已測前端辨識及第一張圖的 JPEG 解碼；未驗證第二張影像的顯示 |
| sct、mef | magick | 現有工具未能產生可用素材；MEF 為相機 RAW，待有可散布的真實素材 |
| dds | uwp、magick 備援 | 未壓縮色塊已測 magick 路徑；本機 UWP 無法辨識此樣本，Windows 版本與其他 DDS 變體仍待測 |
| jxr、wdp、hdp | hdrfix、uwp 備援 | 自製 SDR JPEG XR 經 UWP 測試色塊與刪檔；WDP／HDP 為同一檔案的副檔名複本，尚未涵蓋 hdrfix 外掛及 HDR 編碼 |
| dng | raw 縮圖或完整解碼 | 自製 Bayer RAW 已測完整解碼、預覽選取、縮圖過小、不存在或 JPEG 尺寸不符時的後備及刪檔 |
| crw、raf、cr2、mrw、nef、x3f、pef、orf、rw2、arw、erf、sr2、srw | raw 縮圖或完整解碼 | 待補可散布的相機素材；自製 DNG 不代表這些相機格式已涵蓋 |
| afphoto、afdesign、af | extractPng | 待補可散布的實際檔案 |
| clip | clip 預覽 | 待補可散布的實際檔案 |
| gif、apng、動態 webp | web | 已測 GIF metadata 與有限循環次數、APNG 類型與幀匯出，以及 WebP 類型與幀匯出；未測 WebView 播放 |
| svg、ico、avifs | web | SVG 與雙幀 AVIFS 已測前端類型辨識，ICO 已測 metadata；未測 WebView 實際顯示或播放 |

`layers.psd` 已用 ExifTool 確認有兩層；目前測試只檢查檔案內的合成預覽，未測圖層編輯。GIMP 產生的 `gimp-alpha-layers.psd` 和 `.xcf` 含兩層相同的半透明色塊，預期合成 alpha 為 192；本機實測 PSD 的產品處理結果是 192，XCF 是單層的 128。XCF 多圖層合成目前不保證支援，也沒有近期處理計畫；測試保留並標記 Ignore，供未來評估支援時使用。此結果尚未驗證 HTTP 或 UI。

PhotoCraft 產生的兩個 PSD 使用相同圖層，`photocraft-compatible.psd` 含完整合成影像；`photocraft-no-merged.psd` 的 Version Info 標記沒有完整合成影像。後者只保留供觀察，無正確合成畫面的回歸要求；不代表已測試 Photoshop 儲存的非相容 PSD。完整合成影像與檔案內較小的縮圖是不同資料。

GIF 的 `animation.gif` 在檔案中記錄重複兩次；MetadataExtractor 的顯示文字為 `Twice`，產品直接讀取原始數值，避免依賴描述文字。測試涵蓋有限重複 1、2、3 次、無限循環與沒有循環擴充區塊；後兩者不顯示有限循環次數。這是 metadata 服務測試，未宣稱實際 UI 播放次數已驗證。

早期自製 `synthetic-multiframe.dcm` 錯用單幀 SOP 類型且缺少必要欄位，不能作為完整的多幀 DICOM 素材。後來新增 `synthetic-multiframe-sc.dcm`，使用多幀灰階 Secondary Capture SOP 類型，並以 dicom3tools 20260927 的 `dciodvfy` 驗證未回報錯誤或警告；pydicom 與 ImageMagick 影格集合均可讀取兩幀及已知像素。產品使用的單圖讀取路徑仍回報 `insufficient image data`；測試只接受此預期錯誤，若能正確開啟會失敗並提示改為一般回歸測試。兩個真實多幀 DICOM（17／96 幀）以目前單圖路徑均能讀取；此結果不能推論所有多幀 DICOM 都受影響，也不代表驗證工具能涵蓋標準所有規則。

補充比對：經 DCMTK 3.7.0 重新寫出的自製雙幀檔仍會失敗；另外兩個 [CharruaSoft 未壓縮超音波多幀素材](https://www.charruasoft.com/dicom-samples/)（10／20 幀）及一份 16 幀未壓縮 MR 樣本可正常讀取。使用 DCMTK 將上述真實 17 幀 JPEG 壓縮檔轉為未壓縮後也可讀取。測試只在本機進行，這些額外檔案不包含在版本庫中。自製素材加入足夠的 DICOM 檔尾填充後，單圖讀取可以成功；單憑此觀察尚無法確認解碼器的確切錯誤原因。現階段未加入全影格後備，避免在實際影響範圍未明時增加大量影格的處理成本。

自製 `synthetic-preview-strips.dng` 的 JPEG 預覽為 1200 × 800，分成 10 個 strip；tifffile 可讀出完整影像，但 LibRaw 傳回的 JPEG 只有首個 1200 × 80 strip。產品檢查 JPEG 標頭尺寸，尺寸不符時拒用該預覽並在 RAW 開啟流程回退完整解碼；沒有拼接各 strip。測試用的 7 個真實 RAW 預覽尺寸與 LibRaw 回報一致，另 2 個沒有符合大小條件的預覽；樣本不足以推論真實檔案的整體影響範圍。

## 維護原則與後續範圍

格式或預設處理路徑變動時，應同步更新此清單；相同內容與處理路徑的副檔名可共用素材，但應分別標明實際測試路徑和後備路徑。影片、PDF、文字及外掛格式不屬於此圖片解碼清單。測試方法、素材來源與產生方式見 `Tests/Tiefsee.Tests/Image` 和 `Tests/Tiefsee.Tests/TestData/README.md`。

新增素材時優先使用可公開散布、自行產生且不含個人資訊的小圖；真實相機或專用軟體檔案須確認授權與隱私。應記錄來源、版本、預期結果和限制，CI 不依賴本機桌面檔案或另外下載素材。需要檢查檔案釋放時，先複製到獨立暫存目錄，再驗證讀取後能刪除，避免以強制 GC 掩蓋資源問題。

色彩測試應使用不同位置的非對稱色塊，記錄參考色彩空間、座標、預期值和容差，並以獨立方式核對；透明圖另檢查 alpha。HDR、高位元深度及色彩轉換需要各自適用的參考值，不能直接套用一般 8-bit SDR 色塊。動畫應依適用範圍區分幀內容、延遲、循環、透明與畫面合成；RAW 應分別檢查內嵌預覽、大小不足時的後備與完整解碼。可再補非標準、截斷或損壞輸入，並依產品既有契約驗證錯誤處理。

後續優先補清單中未涵蓋的真實相機 RAW、專用軟體格式、HDR 與不同後備路徑；素材、作業系統或外掛不足時保留限制。後端、HTTP 與 WebView 的結果分開記錄，服務測試通過不代表實際顯示及播放已驗證。大型或昂貴的測試需依 CI 實際耗時決定執行方式。
