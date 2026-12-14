import { GroupType } from "../Config";
import { hotkeyActionKeys, HotkeyAction } from "../HotkeyDefinitions";
import { Lib } from "../Lib";
import { TiefseeviewAlignType, TiefseeviewZoomType } from "../Tiefseeview";
import { Toast } from "../Toast";
import { WebAPI } from "../WebAPI";
import { ArchiveApiError } from "../Archive/ArchiveTypes";
import { MainWindow } from "./MainWindow";

export class Script {

    private M: MainWindow;
    public img: ScriptImg;
    public fileLoad: ScriptFileLoad;
    public fileShow: ScriptFileShow;
    public file: ScriptFile;
    public menu: ScriptMenu;
    public open: ScriptOpen;
    public copy: ScriptCopy;
    public setting: ScriptSetting;
    public window: ScriptWindow;
    public bulkView: ScriptBulkView;
    public favorites: ScriptFavorites;

    constructor(M: MainWindow) {
        this.M = M;
        this.img = new ScriptImg(M);
        this.fileLoad = new ScriptFileLoad(M);
        this.fileShow = new ScriptFileShow(M);
        this.file = new ScriptFile(M);
        this.menu = new ScriptMenu(M);
        this.open = new ScriptOpen(M);
        this.copy = new ScriptCopy(M);
        this.setting = new ScriptSetting(M);
        this.window = new ScriptWindow(M);
        this.bulkView = new ScriptBulkView(M);
        this.favorites = new ScriptFavorites(M);
    }

    public async run(s: HotkeyAction, option?: {
        x?: number,
        y?: number,
        distancePx?: number,
        path?: string,
        folderPath?: string,
        filePath?: string,
        numberValue?: number
    }) {

        if (option === undefined) { option = {} }

        // #region 圖片
        if (s === hotkeyActionKeys.imageFitWindowOrImageOriginal) { // 縮放至適合視窗 或 圖片原始大小
            this.img.fitWindowOrImageOriginal();
        }
        else if (s === hotkeyActionKeys.switchFitWindowAndOriginal) { // 縮放至適合視窗/圖片原始大小 切換
            this.img.switchFitWindowAndOriginal();
        }
        else if (s === hotkeyActionKeys.imageFitWindow) { // 強制縮放至適合視窗
            this.img.zoomToFit();
        }
        else if (s === hotkeyActionKeys.imageOriginal) { // 圖片原始大小
            this.img.zoomTo100();
        }
        else if (s === hotkeyActionKeys.imageZoomIn) { // 放大
            this.img.zoomIn(option.x, option.y);
        }
        else if (s === hotkeyActionKeys.imageZoomOut) { // 縮小
            this.img.zoomOut(option.x, option.y);
        }
        else if (s === hotkeyActionKeys.imageRotateCw) { // 順時針90°
            this.img.degForward(option.x, option.y);
        }
        else if (s === hotkeyActionKeys.imageRotateCcw) { // 逆時針90°
            this.img.degReverse(option.x, option.y);
        }
        else if (s === hotkeyActionKeys.imageFlipHorizontal) { // 水平鏡像
            this.img.mirrorHorizontal(option.x, option.y);
        }
        else if (s === hotkeyActionKeys.imageFlipVertical) { // 垂直鏡像
            this.img.mirrorVertica(option.x, option.y);
        }
        else if (s === hotkeyActionKeys.imageInitialRotation) { // 圖初始化旋轉
            this.img.transformRefresh();
        }

        else if (s === hotkeyActionKeys.imageMoveUp) { // 圖片向上移動
            this.img.move("up", option.distancePx);
        }
        else if (s === hotkeyActionKeys.imageMoveDown) { // 圖片向下移動
            this.img.move("down", option.distancePx);
        }
        else if (s === hotkeyActionKeys.imageMoveLeft) { // 圖片向左移動
            this.img.move("left", option.distancePx);
        }
        else if (s === hotkeyActionKeys.imageMoveRight) { // 圖片向右移動
            this.img.move("right", option.distancePx);
        }

        else if (s === hotkeyActionKeys.imageMoveUpOrPrevFile) { // 圖片向上移動 or 上一個檔案
            if (this.M.fileShow.tiefseeview.getIsOverflowY()) {
                this.img.move("up", option.distancePx);
            } else {
                this.fileLoad.prevFile();
            }
        }
        else if (s === hotkeyActionKeys.imageMoveDownOrNextFile) { // 圖片向下移動 or 下一個檔案
            if (this.M.fileShow.tiefseeview.getIsOverflowY()) {
                this.img.move("down", option.distancePx);
            } else {
                this.fileLoad.nextFile();
            }
        }
        else if (s === hotkeyActionKeys.imageMoveLeftOrPrevFile) { // 圖片向左移動 or 上一個檔案
            if (this.M.fileShow.tiefseeview.getIsOverflowX()) {
                this.img.move("left", option.distancePx);
            } else {
                this.fileLoad.prevFile();
            }
        }
        else if (s === hotkeyActionKeys.imageMoveLeftOrNextFile) { // 圖片向左移動 or 下一個檔案
            if (this.M.fileShow.tiefseeview.getIsOverflowX()) {
                this.img.move("left", option.distancePx);
            } else {
                this.fileLoad.nextFile();
            }
        }
        else if (s === hotkeyActionKeys.imageMoveRightOrPrevFile) { // 圖片向右移動 or 上一個檔案
            if (this.M.fileShow.tiefseeview.getIsOverflowX()) {
                this.img.move("right", option.distancePx);
            } else {
                this.fileLoad.prevFile();
            }
        }
        else if (s === hotkeyActionKeys.imageMoveRightOrNextFile) { // 圖片向右移動 or 下一個檔案
            if (this.M.fileShow.tiefseeview.getIsOverflowX()) {
                this.img.move("right", option.distancePx);
            } else {
                this.fileLoad.nextFile();
            }
        }
        else if (s === hotkeyActionKeys.toggleCheckerboardBackground) { // 切換格子背景
            await this.img.toggleCheckerboardBackground();
        }
        // #endregion 

        // #region 檔案
        else if (s === hotkeyActionKeys.newWindow) { // 另開視窗
            await this.open.openNewWindow();
        }
        else if (s === hotkeyActionKeys.prevFile) { // 上一個檔案
            this.fileLoad.prevFile();
        }
        else if (s === hotkeyActionKeys.nextFile) { // 下一個檔案
            this.fileLoad.nextFile();
        }
        else if (s === hotkeyActionKeys.prevDir) { // 上一個資料夾
            this.fileLoad.prevDir();
        }
        else if (s === hotkeyActionKeys.nextDir) { // 下一個資料夾
            this.fileLoad.nextDir();
        }
        else if (s === hotkeyActionKeys.firstFile) { // 第一個檔案
            this.fileLoad.firstFile();
        }
        else if (s === hotkeyActionKeys.lastFile) { // 最後一個檔案
            this.fileLoad.lastFile();
        }
        else if (s === hotkeyActionKeys.firstDir) { // 第一個資料夾
            this.fileLoad.firstDir();
        }
        else if (s === hotkeyActionKeys.lastDir) { // 最後一個資料夾
            this.fileLoad.lastDir();
        }
        else if (s === hotkeyActionKeys.revealInFileExplorer) { // 在檔案總管中顯示
            this.open.revealInFileExplorer();
        }
        else if (s === hotkeyActionKeys.systemContextMenu) { // 系統選單
            this.open.systemContextMenu();
        }
        else if (s === hotkeyActionKeys.renameFile) { // 重新命名
            this.fileLoad.showRenameMsg();
        }
        else if (s === hotkeyActionKeys.undoFileOperation) { // 復原檔案操作
            this.M.fileLoad.undoFileOperation();
        }
        else if (s === hotkeyActionKeys.openWith) { // 用其他程式開啟
            this.open.openWith();
        }
        else if (s === hotkeyActionKeys.fileToRecycleBin) { // 移至資源回收桶
            this.fileLoad.showDeleteMsg("moveToRecycle");
        }
        else if (s === hotkeyActionKeys.fileToPermanentlyDelete) { // 永久刪除
            this.fileLoad.showDeleteMsg("delete");
        }
        else if (s === hotkeyActionKeys.reloadAll) { // 重新載入
            await this.fileLoad.reloadAll();
        }
        else if (s === hotkeyActionKeys.openClipboard) { // 載入剪貼簿內容
            await this.open.openClipboard();
        }
        else if (s === hotkeyActionKeys.loadPath) { // 載入檔案/資料夾
            if (option.path !== undefined && option.path !== "") {
                await this.M.fileLoad.loadFile(option.path);
            }
        }
        else if (s === hotkeyActionKeys.moveFileTo) { // 移動檔案至
            if (option.folderPath !== undefined && option.folderPath !== "") {
                await this.file.moveFileTo(option.folderPath);
            }
        }
        else if (s === hotkeyActionKeys.copyFileTo) { // 複製檔案至
            if (option.folderPath !== undefined && option.folderPath !== "") {
                await this.file.copyFileTo(option.folderPath);
            }
        }
        else if (s === hotkeyActionKeys.openWithSpecifiedApp) { // 用指定程式開啟
            if (option.filePath !== undefined && option.filePath !== "") {
                await this.open.openWithSpecifiedApp(option.filePath);
            }
        }
        else if (s === hotkeyActionKeys.addFileToFavorites) { // 將檔案加入收藏
            await this.favorites.addFile();
        }
        else if (s === hotkeyActionKeys.addDirectoryToFavorites) { // 將資料夾加入收藏
            await this.favorites.addDirectory();
        }
        // #endregion

        // #region 複製
        else if (s === hotkeyActionKeys.copyFile) { // 複製檔案
            this.copy.copyFile();
        }
        else if (s === hotkeyActionKeys.copyFileName) { // 複製檔名
            this.copy.copyName();
        }
        else if (s === hotkeyActionKeys.copyFilePath) { // 複製檔案路徑
            this.copy.copyPath();
        }
        else if (s === hotkeyActionKeys.copyImage) { // 複製影像
            this.copy.copyImage();
        }
        else if (s === hotkeyActionKeys.copyImageBase64) { // 複製影像 Base64
            this.copy.copyImageBase64();
        }
        else if (s === hotkeyActionKeys.copyText) { // 複製文字
            this.copy.copyText();
        }
        else if (s === hotkeyActionKeys.copyPrompt) { // 複製 Prompt
            this.copy.copyPrompt();
        }
        // #endregion

        // #region 佈局
        else if (s === hotkeyActionKeys.maximizeWindow) { // 視窗最大化
            this.window.maximizeWindow();
        }
        else if (s === hotkeyActionKeys.topmost) { // 視窗固定最上層
            this.window.enabledTopmost();
        }
        else if (s === hotkeyActionKeys.fullScreen) { // 全螢幕
            this.window.enabledFullScreen();
        }
        else if (s === hotkeyActionKeys.showToolbar) { // 工具列
            this.window.enabledMainToolbar();
        }
        else if (s === hotkeyActionKeys.showFilePanel) { // 檔案預覽面板
            this.window.enabledMainFileList();
        }
        else if (s === hotkeyActionKeys.showDirectoryPanel) { // 資料夾預覽面板
            this.window.enabledMainDirList();
        }
        else if (s === hotkeyActionKeys.showInformationPanel) { // 詳細資料面板
            this.window.enabledMainExif();
        }
        else if (s === hotkeyActionKeys.closeWindow) { // 關閉程式
            baseWindow.close();
        }
        else if (s === hotkeyActionKeys.showSetting) { // 開啟設定
            await this.setting.showSetting();
        }
        else if (s === hotkeyActionKeys.developerTools) { // 開發人員工具
            await WV_Window.OpenDevTools();
        }
        // #endregion

        // #region 互動
        else if (s === hotkeyActionKeys.saveTextEditor) { // 儲存編輯內容
            if (this.M.textEditor.getIsShow()) {
                this.M.textEditor.save();
            }
            else if (
                this.M.fileShow.getGroupType() === GroupType.txt ||
                this.M.fileShow.getGroupType() === GroupType.monacoEditor ||
                this.M.fileShow.getGroupType() === GroupType.md
            ) {
                await this.file.save();
            }
        }
        // #endregion

        // #region 大量瀏覽模式
        else if (s === hotkeyActionKeys.bulkView) { // 切換大量瀏覽模式
            if (this.M.fileLoad.getIsBulkView()) {
                await this.M.script.bulkView.close();
            } else {
                this.M.script.bulkView.show();
            }
        }
        else if (s === hotkeyActionKeys.closeBulkView) { // 退出大量瀏覽模式
            if (this.M.fileLoad.getIsBulkView()) {
                await this.M.script.bulkView.close();
            }
        }
        else if (s === hotkeyActionKeys.prevRow) { // 上一行
            this.bulkView.rowPrev();
        }
        else if (s === hotkeyActionKeys.nextRow) { // 下一行
            this.bulkView.rowNext();
        }
        else if (s === hotkeyActionKeys.prevPage) { // 上一頁
            this.bulkView.pagePrev();
        }
        else if (s === hotkeyActionKeys.nextPage) { // 下一頁
            this.bulkView.pageNext();
        }
        else if (s === hotkeyActionKeys.firstPage) { // 移至第一頁
            this.bulkView.pageFirst();
        }
        else if (s === hotkeyActionKeys.lastPage) { // 移至最後一頁
            this.bulkView.pageLast();
        }
        else if (s === hotkeyActionKeys.setBulkViewColumns) { // 設定欄數為 1~8
            if (option.numberValue !== undefined) {
                this.bulkView.setColumns(option.numberValue);
            }
        }
        else if (s === hotkeyActionKeys.incrColumns) { // 增加「每行圖片數」
            this.M.bulkView.incrColumns();
        }
        else if (s === hotkeyActionKeys.decColumns) { // 減少「每行圖片數」
            this.M.bulkView.decColumns();
        }
        else if (s === hotkeyActionKeys.incrFixedWidth) { // 增加「鎖定寬度」
            this.M.bulkView.incrFixedWidth();
        }
        else if (s === hotkeyActionKeys.decFixedWidth) { // 減少「鎖定寬度」
            this.M.bulkView.decFixedWidth();
        }
        // #endregion 
    }
}

export class ScriptImg {
    M: MainWindow;
    constructor(_M: MainWindow) {
        this.M = _M;
    }

    /** 檢查當前顯示的類型是否為圖片 */
    public isImg() {
        if (this.M.fileLoad.getGroupType() === GroupType.img) {
            return true;
        }
        if (this.M.fileLoad.getGroupType() === GroupType.imgs) {
            return true;
        }
        if (this.M.fileLoad.getGroupType() === GroupType.video) {
            return true;
        }
        if (this.M.fileLoad.getGroupType() === GroupType.unknown) {
            return true;
        }
        return false;
    }

    /** 切換格子背景 */
    public async toggleCheckerboardBackground() {
        if (this.isImg() === false) { return; }

        this.M.config.settings.other.checkerboardBackground =
            !this.M.config.settings.other.checkerboardBackground;
        this.M.applySetting(this.M.config.settings);
        await this.M.saveSetting();
    }

    /** 縮放至適合視窗 */
    public zoomToFit() {
        if (this.isImg() === false) { return; }
        this.M.fileShow.tiefseeview.zoomFull(TiefseeviewZoomType.fitWindow);
    }

    /** 縮放至圖片原始大小 */
    public zoomTo100() {
        if (this.isImg() === false) { return; }
        this.M.fileShow.tiefseeview.zoomFull(TiefseeviewZoomType.imageOriginal);

        // 對齊
        let alignType: TiefseeviewAlignType = (<any>TiefseeviewAlignType)[this.M.config.settings.image.tiefseeviewAlignType];
        this.M.fileShow.tiefseeview.setAlign(alignType);
    }

    /** 縮放至適合視窗 或 圖片原始大小 */
    public fitWindowOrImageOriginal() {
        if (this.isImg() === false) { return; }
        this.M.fileShow.tiefseeview.zoomFull(TiefseeviewZoomType.fitWindowOrImageOriginal);
    }

    /** 縮放至適合視窗/圖片原始大小 切換 */
    public switchFitWindowAndOriginal() {
        if (this.isImg() === false) { return; }
        if (Math.abs(this.M.fileShow.tiefseeview.getDisplayZoomRatio() - 1) < 0.01) { // 100%
            this.zoomToFit();
        } else { // 不是100%
            this.zoomTo100();
        }
    }

    /** 順時針90° */
    public degForward(x?: number, y?: number) {
        if (this.isImg() === false) { return; }
        this.M.fileShow.tiefseeview.setDegForward(x, y);
    }

    /** 逆時針90° */
    public degReverse(x?: number, y?: number) {
        if (this.isImg() === false) { return; }
        this.M.fileShow.tiefseeview.setDegReverse(x, y);
    }

    /** 水平鏡像 */
    public mirrorHorizontal(x?: number, y?: number) {
        if (this.isImg() === false) { return; }
        this.M.fileShow.tiefseeview.setMirrorHorizontal(!this.M.fileShow.tiefseeview.getMirrorHorizontal(), x, y);
    }

    /** 垂直鏡像 */
    public mirrorVertica(x?: number, y?: number) {
        if (this.isImg() === false) { return; }
        this.M.fileShow.tiefseeview.setMirrorVertica(!this.M.fileShow.tiefseeview.getMirrorVertica(), x, y)
    }

    /** 初始化旋轉 */
    public transformRefresh() {
        if (this.isImg() === false) { return; }
        this.M.fileShow.tiefseeview.transformRefresh(true);
    }

    /** 放大 */
    public zoomIn(x?: number, y?: number) {
        if (this.isImg() === false) { return; }
        this.M.fileShow.tiefseeview.zoomIn(x, y);
    }

    /** 縮小 */
    public zoomOut(x?: number, y?: number) {
        if (this.isImg() === false) { return; }
        this.M.fileShow.tiefseeview.zoomOut(x, y);
    }

    /** 向特定方向移動圖片 */
    public move(type: "up" | "right" | "down" | "left", distance?: number) {
        if (this.isImg() === false) { return; }
        this.M.fileShow.tiefseeview.move(type, distance);
    }


    public async getImgData(fileInfo2: FileInfo2, renderer: "canvas" | "webgl" = "canvas") {

        let fileTime = `LastWriteTimeUtc=${fileInfo2.LastWriteTimeUtc}`;
        let fileType = Lib.getFileType(fileInfo2); // 取得檔案類型
        let configItem = this.M.config.getAllowFileTypeItem(GroupType.img, fileType); // ex. { ext:"psd", type:"magick" }
        if (configItem === null) {
            configItem = { ext: "", type: "vips", vipsType: "magick" }
        }
        let configType = configItem.type;

        let vipsType = configItem.vipsType as string;
        let arUrl: { scale: number, url: string }[] = [];
        let tileOnlyScales: number[] = [];
        let width = -1;
        let height = -1;
        let imageVipsType: string | undefined;
        let isAnimation = Lib.isAnimation(fileInfo2); // 判斷是否為動圖
        let isFail = false; // true表示圖片載入失敗，回傳 icon
        let path = fileInfo2.Path;

        if (isAnimation) {
            let imgInitInfo = await WebAPI.Img.webInit(fileInfo2);
            if (imgInitInfo.code == "1") {
                width = imgInitInfo.width;
                height = imgInitInfo.height;
                arUrl.push({ scale: 1, url: imgInitInfo.path });
            }
        }
        else if (configType === "vips") {

            // 如果啟用了「開啟 RAW 圖片時，顯示內嵌的預覽圖」，則把 vipsType 內的 raw 替換成 rawThumbnail
            let arVipsType = vipsType.split(",");
            for (let i = 0; i < arVipsType.length; i++) {
                if (arVipsType[i] === "raw") {
                    if (this.M.config.settings.other.rawImageThumbnail) {
                        arVipsType[i] = "rawThumbnail";
                    }
                    else {
                        arVipsType[i] = "rawFull";
                    }
                }
            }
            vipsType = arVipsType.join(",");

            let imgInitInfo = await WebAPI.Img.vipsInit(vipsType, fileInfo2, renderer === "webgl");

            // 如果處理失敗，且 vipsType2 = base64，則先用 canvas 處理成 base64 再上傳到暫存資料夾
            if (imgInitInfo.code != "1" && configItem.vipsType2 === "base64") {
                // console.log("處理失敗，改用 canvas 來處理");
                const url = await WebAPI.getFile(fileInfo2); // 取得圖片網址
                await this.preloadImg(url);
                const can = this.urlToCanvas(url);
                const blob = await this.getCanvasBlob(can, 1, "medium", "png", 0.9);

                if (blob === null) {
                    isFail = true;
                } else {
                    const base64 = await this.blobToBase64(blob);
                    if (base64 !== null) {
                        await WV_Image.Base64ToTempImg(path, base64 as string);
                        imgInitInfo = await WebAPI.Img.vipsInit("base64", fileInfo2, renderer === "webgl");
                    } else {
                        isFail = true;
                    }
                }

                //imgInitInfo = await WebAPI.Img.vipsInit(vipsType, fileInfo2);
            }

            if (imgInitInfo.code == "1") {
                width = imgInitInfo.width;
                height = imgInitInfo.height;
                // 後續的 WebGL ImageSource 需要同一個解碼來源來請求 vips tile。
                imageVipsType = imgInitInfo.vipsType;

                let ratio = Number(this.M.config.settings.image.tiefseeviewBigimgscaleRatio);
                if (isNaN(ratio)) { ratio = 0.8; }
                if (ratio > 0.95) { ratio = 0.95; }
                if (ratio < 0.5) { ratio = 0.5; }

                const previewScale = imgInitInfo.previewScale || 1;
                // 超大 TIFF 只把後端產生的瀏覽器預覽圖交給前端，原始解析度由 tile API 提供。
                arUrl.push({ scale: previewScale, url: await WebAPI.getFile(imgInitInfo.path, fileInfo2.LastWriteTimeUtc) });

                if (imgInitInfo.tileOnlyOriginal) {
                    tileOnlyScales.push(1);
                }

                for (let i = 1; i <= 30; i++) {
                    let scale = Number(Math.pow(ratio, i).toFixed(3));
                    if (imgInitInfo.width * scale < 200 || imgInitInfo.height * scale < 200) { // 如果圖片太小就不處理
                        break;
                    }
                    if (imgInitInfo.tileOnlyOriginal && scale > previewScale) {
                        tileOnlyScales.push(scale);
                        continue;
                    }
                    if (scale >= previewScale) { continue; }
                    let imgU = WebAPI.Img.vipsResize(scale, fileInfo2, fileType, imgInitInfo.vipsType);
                    arUrl.push({ scale: scale, url: imgU })
                }
            }

        }

        else { // 直接開啟網址
            let url = await WebAPI.Img.getUrl(configType, fileInfo2); // 取得圖片網址
            let imgInitInfo = await WebAPI.Img.webInit(url);
            if (imgInitInfo.code == "1") {
                width = imgInitInfo.width;
                height = imgInitInfo.height;
                arUrl.push({ scale: 1, url: imgInitInfo.path });
            }
        }

        if (width === -1) {
            isFail = true;

            let url = await WebAPI.Img.getUrl("icon", fileInfo2); // 取得圖片網址
            width = 256;
            height = 256;
            arUrl.push({ scale: 1, url: url });
        }

        return {
            fileType: fileType,
            isAnimation: isAnimation,
            width: width,
            height: height,
            configItem: configItem,
            vipsType: imageVipsType,
            arUrl: arUrl,
            tileOnlyScales: tileOnlyScales,
            isFail: isFail
        }
    }

    /**
     * 預載入圖片資源
     * @param url 圖片網址
     * @returns true=載入完成、false=載入失敗
     */
    public async preloadImg(url: string): Promise<boolean> {
        let img = document.createElement("img");
        let p = await new Promise((resolve, reject) => {
            img.addEventListener("load", (e) => {
                resolve(true);
            });
            img.addEventListener("error", (e) => {
                resolve(false);
            });
            img.src = url;
        })

        img.src = "";
        // @ts-ignore
        img = null;
        return <boolean>p;
    }

    /**
     * url 轉 Canvas 。只能在網址已經載入完成的情況下使用
     * @param url 圖片網址
     * @returns HTMLCanvasElement
     */
    public urlToCanvas(url: string) {

        let domImg = document.createElement("img");
        domImg.src = url;

        let domCan = document.createElement("canvas");
        domCan.width = domImg.width;
        domCan.height = domImg.height;
        let context0 = domCan.getContext("2d");
        context0?.drawImage(domImg, 0, 0, domImg.width, domImg.height);

        return domCan;
    }

    /** 取得縮放後的 Canvas */
    public getCanvasZoom(img: HTMLCanvasElement | HTMLImageElement | ImageBitmap, zoom: number, quality: ("high" | "low" | "medium")) {

        let width = Math.floor(img.width * zoom);
        let height = Math.floor(img.height * zoom);

        let cs = document.createElement("canvas");
        cs.width = width;
        cs.height = height;
        let context0 = cs.getContext("2d") as CanvasRenderingContext2D;

        context0.imageSmoothingQuality = quality;
        context0.drawImage(img, 0, 0, width, height);
        return cs;
    }

    /**
     * 從 canvas 取得 blob
     */
    public async getCanvasBlob(can: HTMLCanvasElement, zoom: number, quality: "high" | "low" | "medium", type = "png", q = 0.8, bg = "") {

        // let can = await getCanvas();
        if (can === null) { return null; }

        if (zoom < 1) {
            can = this.getCanvasZoom(can, zoom, quality);
        }

        let blob: Blob | null = null;

        await new Promise((resolve, reject) => {
            if (can === null) { return null; }

            let outputType = "image/png";

            if (type === "webp") {
                outputType = "image/webp";
            }
            if (type === "jpg" || type === "jpeg") {
                outputType = "image/jpeg";

                // 背景色改成白色
                let cc = document.createElement("canvas");
                cc.width = can.width;
                cc.height = can.height;
                let context = cc.getContext("2d") as CanvasRenderingContext2D;
                if (bg !== "" && bg !== null && bg !== undefined) {
                    context.fillStyle = bg; // 填滿顏色
                }
                context.fillRect(0, 0, can.width, can.height);
                context.drawImage(can, 0, 0, can.width, can.height);
                can = cc;
            }

            can.toBlob((b) => {
                blob = b;
                resolve(true);
            }, outputType, q);

        })

        return blob;
    }

    /**
     * blob to base64
     */
    public async blobToBase64(blob: Blob): Promise<string | ArrayBuffer | null> {
        return new Promise((resolve, _) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result);
            reader.readAsDataURL(blob);
        });
    }


}

export class ScriptFileLoad {
    M: MainWindow;
    constructor(_M: MainWindow) {
        this.M = _M;
    }

    /** 第一個檔案 */
    public firstFile() {
        this.M.fileLoad.showFile(0);
    }

    /** 最後一個檔案 */
    public lastFile() {
        this.M.fileLoad.showFile(this.M.fileLoad.getWaitingFile().length - 1);
    }

    /** 上一張檔案 */
    public prevFile() {
        this.M.fileLoad.prevFile();
    }

    /** 下一張檔案 */
    public nextFile() {
        this.M.fileLoad.nextFile();
    }

    /** 上一個資料夾 */
    public prevDir() {
        this.M.fileLoad.prevDir();
    }

    /** 下一個資料夾 */
    public nextDir() {
        this.M.fileLoad.nextDir();
    }

    /** 第一個資料夾 */
    public firstDir() {
        this.M.fileLoad.showDir(0);
    }

    /** 最後一個資料夾 */
    public lastDir() {
        this.M.fileLoad.showDir(this.M.fileLoad.getWaitingDirKey().length - 1)
    }

    /** 顯示 刪除當前檔案或資料夾 的對話方塊 */
    public showDeleteMsg(type?: undefined | "delete" | "moveToRecycle") {
        if (this.M.fileLoad.getIsBulkView()) {
            this.showDeleteDirMsg(type);
        } else {
            this.showDeleteFileMsg(type);
        }
    }
    /** 顯示 刪除檔案 的對話方塊 */
    public showDeleteFileMsg(type?: undefined | "delete" | "moveToRecycle", path?: string) {
        this.M.fileLoad.showDeleteFileMsg(type, path);
    }
    /** 顯示 刪除資料夾 的對話方塊 */
    public showDeleteDirMsg(type?: undefined | "delete" | "moveToRecycle", path?: string) {
        this.M.fileLoad.showDeleteDirMsg(type, path);
    }

    /** 顯示 重新命名當前檔案或資料夾 的對話方塊 */
    public async showRenameMsg(path?: string) {
        if (path === undefined) {
            if (this.M.fileLoad.getIsBulkView()) {
                this.showRenameDirMsg(path);
            } else {
                this.showRenameFileMsg(path);
            }
        } else { // 如果有指定路徑，則根據路徑類型來處理
            if (await WV_Directory.Exists(path)) {
                this.showRenameDirMsg(path);
            }
            if (await WV_File.Exists(path)) {
                this.showRenameFileMsg(path);
            }
        }
    }
    /** 顯示 重新命名檔案 的對話方塊 */
    public showRenameFileMsg(path?: string) {
        this.M.fileLoad.showRenameFileMsg(path);
    }
    /** 顯示 重新命名資料夾 的對話方塊 */
    public showRenameDirMsg(path?: string) {
        this.M.fileLoad.showRenameDirMsg(path);
    }

    /** 重新載入 檔案+檔案預覽面板+資料夾預覽面板 */
    public async reloadAll() {
        this.M.msgbox.closeAll();
        this.M.menu.close();
        const ref = this.M.fileLoad.getCurrentFileRef();
        const reloadPath = ref?.kind === "archive"
            ? ref.archivePath
            : this.M.fileLoad.getFilePath();
        if (reloadPath === undefined) { return; }
        await this.M.fileLoad.loadFile(reloadPath);
        await this.reloadDirPanel();
    }

    /** 重新載入 檔案預覽面板 */
    public async reloadFilePanel() {
        await this.M.fileLoad.reloadFilePanel();
    }

    /** 重新載入 資料夾預覽面板 */
    public async reloadDirPanel() {
        await this.M.fileLoad.reloadDirPanel();
    }

}

export class ScriptFileShow {
    M: MainWindow;
    constructor(_M: MainWindow) {
        this.M = _M;
    }
}

export class ScriptFile {
    M: MainWindow;
    constructor(_M: MainWindow) {
        this.M = _M;
    }

    /** 快速拖曳(拖出檔案) */
    public dragDropFile(path?: string) {
        setTimeout(async () => {
            let physicalPath: string | undefined;
            if (this.M.fileLoad.getIsArchiveMode() && (path === undefined || this.M.fileLoad.isArchiveEntryPath(path))) {
                physicalPath = await this.M.script.open.resolvePhysicalPath(path);
            } else {
                physicalPath = path;
                if (physicalPath === undefined) {
                    if (this.M.fileLoad.getIsBulkView()) {
                        physicalPath = this.M.fileLoad.getDirPath();
                    } else {
                        physicalPath = this.M.fileLoad.getFilePath();
                    }
                }
                if (this.M.fileLoad.getIsArchiveMode()
                    && physicalPath !== undefined
                    && await WV_File.Exists(physicalPath) === false
                    && await WV_Directory.Exists(physicalPath) === false) {
                    return;
                }
            }
            if (physicalPath === undefined) { return; }
            if (physicalPath.length > 255) {
                physicalPath = await WV_Path.GetShortPath(physicalPath); // 把長路經轉回虛擬路徑，避免某些程式不支援長路經
            }
            WV_File.DragDropFile(physicalPath);
        }, 50);
    }

    /** 顯示檔案原生右鍵選單 */
    public async showContextMenu(path?: string) {
        let physicalPath: string | undefined;
        if (this.M.fileLoad.getIsArchiveMode() && (path === undefined || this.M.fileLoad.isArchiveEntryPath(path))) {
            physicalPath = await this.M.script.open.resolvePhysicalPath(path);
        } else {
            physicalPath = path;
            if (physicalPath === undefined) {
                physicalPath = this.M.fileLoad.getIsBulkView()
                    ? this.M.fileLoad.getDirPath()
                    : this.M.fileLoad.getFilePath();
            }
            if (this.M.fileLoad.getIsArchiveMode()
                && physicalPath !== undefined
                && await WV_File.Exists(physicalPath) === false
                && await WV_Directory.Exists(physicalPath) === false) {
                return;
            }
        }
        if (physicalPath === undefined) { return; }
        if (physicalPath.length > 255) {
            physicalPath = await WV_Path.GetShortPath(physicalPath);
        }
        WV_File.ShowContextMenu(physicalPath, true);
    }

    /** 儲存文字檔 */
    public async save(btn?: HTMLElement) {
        if (this.M.fileLoad.getIsArchiveMode()) { return; }
        const t = await this.M.fileShow.iframes.getText();
        const path = this.M.fileLoad.getFilePath();
        this.M.msgbox.closeAll(); // 關閉所有訊息視窗
        if (t == null) {
            Toast.show(this.M.i18n.t("msg.saveFailed"), 1000 * 3); // 儲存失敗
            return;
        }
        try {
            await WV_File.SetText(path, t);
            Toast.show(this.M.i18n.t("msg.saveComplete"), 1000 * 3); // 儲存完成
        } catch (e) {
            Toast.show(this.M.i18n.t("msg.saveFailed") + ":\n" + e, 1000 * 3);
        }
    }

    /** 移動目前檔案至指定資料夾 */
    public async moveFileTo(folderPath: string) {
        if (this.M.fileLoad.getIsBulkView() || this.M.fileLoad.getIsArchiveMode()) { return; }

        const sourcePath = this.M.fileLoad.getFilePath();
        if (await WV_File.Exists(sourcePath) === false) { return; }
        const destPath = Lib.combine([folderPath.trim(), Lib.getFileName(sourcePath)]);
        const folderName = Lib.getFileName(folderPath.trim().replace(/[\\/]+$/, ""));
        if (!this.M.fileLoad.beginFileMutation()) return;
        try {
            const err = await WV_File.Move(sourcePath, destPath);
            if (err !== "") {
                Toast.show(err, 1000 * 3);
                return;
            }
            this.M.fileLoad.clearUndoHistory();

            const arFile = this.M.fileLoad.getWaitingFile();
            const index = arFile.indexOf(sourcePath);
            if (index !== -1) {
                arFile.splice(index, 1);
                this.M.mainFileList.init();
                await this.M.fileLoad.showFile(index);
            }

            Toast.show(this.M.i18n.t("msg.moveFileToCompleted", { name: folderName }), 1000 * 3);
        } finally { this.M.fileLoad.endFileMutation(); }
    }

    /** 複製目前檔案至指定資料夾 */
    public async copyFileTo(folderPath: string) {
        if (this.M.fileLoad.getIsBulkView() || this.M.fileLoad.getIsArchiveMode()) { return; }

        const sourcePath = this.M.fileLoad.getFilePath();
        if (await WV_File.Exists(sourcePath) === false) { return; }
        const destPath = Lib.combine([folderPath.trim(), Lib.getFileName(sourcePath)]);
        const folderName = Lib.getFileName(folderPath.trim().replace(/[\\/]+$/, ""));
        if (!this.M.fileLoad.beginFileMutation()) return;
        try {
            const err = await WV_File.Copy(sourcePath, destPath);
            if (err !== "") {
                Toast.show(err, 1000 * 3);
                return;
            }

            Toast.show(this.M.i18n.t("msg.copyFileToCompleted", { name: folderName }), 1000 * 3);
        } finally { this.M.fileLoad.endFileMutation(); }
    }
}

export class ScriptMenu {
    M: MainWindow;
    constructor(_M: MainWindow) {
        this.M = _M;
    }

    /** 依路徑來源重設共用檔案選單的檔案修改項目，避免前一次選單狀態殘留。 */
    private updateFileMutationActions(domFileBox: HTMLElement, path: string | null) {
        const isArchiveMode = this.M.fileLoad.getIsArchiveMode();
        const canModify = isArchiveMode === false
            || (path !== null
                && this.M.fileLoad.isArchiveSiblingPath(path)
                && this.M.fileLoad.isCurrentArchiveSourcePath(path) === false);
        const display = canModify ? "" : "none";
        const renameAction = domFileBox.querySelector(".js-renameFile") as HTMLElement | null;
        const deleteAction = domFileBox.querySelector(".js-showDeleteFileMsg") as HTMLElement | null;
        if (renameAction !== null) { renameAction.style.display = display; }
        if (deleteAction !== null) { deleteAction.style.display = display; }
        this.updateFileFavoritesAction(domFileBox, path);
    }

    private updateFileFavoritesAction(menu: HTMLElement, path: string | null) {
        const display = path && this.M.fileLoad.isArchiveEntryPath(path) ? "none" : "";
        menu.querySelectorAll<HTMLElement>(".js-addFileToFavorites, .js-favorites-separator")
            .forEach(element => element.style.display = display);
    }

    /** 關閉所有 menu */
    close(domMenu?: Element) {
        this.M.menu.close(domMenu);
    }

    /** 顯示選單 檔案 */
    async showMenuFile(btn?: HTMLElement, path?: string, type?: "file" | "dir") {
        let domMenu = document.getElementById("menu-file") as HTMLElement;
        let domOpenFileBox = domMenu.querySelector(".js-openFileBox") as HTMLElement; // 載入檔案
        const currentPath = path ?? this.M.fileLoad.getFilePath();
        this.updateFileFavoritesAction(domMenu, currentPath);

        if (path !== undefined) { // 指定路徑
            domMenu.setAttribute("data-path", path);
            domOpenFileBox.style.display = "none"; // 隱藏「另開視窗」

            if (type === "dir") {
                domMenu.setAttribute("showType", GroupType.bulkView);
            } else {
                let fileExt = Lib.getExtension(path).replace(".", "");
                let showType = this.M.fileLoad.fileExtToGroupType(fileExt);
                domMenu.setAttribute("showType", showType);
            }
            await this.M.mainMenu.updateOtherAppList(path);
        } else {
            domMenu.setAttribute("data-path", "");
            domMenu.setAttribute("showType", "");
            domOpenFileBox.style.display = "";
            await this.M.mainMenu.updateOtherAppList(this.M.fileLoad.getFilePath());
        }

        if (btn === undefined) {
            this.M.menu.openAtOrigin(domMenu, 0, 0);
        } else {
            this.M.menu.openAtButton(domMenu, btn, "menuActive");
        }

    }

    /** 顯示選單 開啟檔案 (用於 起始畫面) */
    async showMenuOpenFile(btn?: HTMLElement) {
        let domMenu = document.getElementById("menu-openfile") as HTMLElement;

        if (btn === undefined) {
            this.M.menu.openAtOrigin(domMenu, 0, 0);
        } else {
            this.M.menu.openAtButton(domMenu, btn, "menuActive");
        }
    }


    /** 顯示選單 複製 */
    showMenuCopy(btn?: HTMLElement, path?: string, type?: "file" | "dir") {
        let domMenu = document.getElementById("menu-copy") as HTMLElement;
        let domMenuCopyText = domMenu.querySelector(".js-copyText") as HTMLElement;

        let showType = "";
        let fileExt = "";
        if (path !== undefined) {

            domMenu.setAttribute("data-path", path);
            if (type === "dir") {
                domMenu.setAttribute("showType", GroupType.bulkView);
            } else {
                fileExt = Lib.getExtension(path).replace(".", "");
                showType = this.M.fileLoad.fileExtToGroupType(fileExt);
                domMenu.setAttribute("showType", showType);
            }

        } else {
            fileExt = Lib.getExtension(this.M.fileLoad.getFilePath()).replace(".", "");
            showType = this.M.fileLoad.fileExtToGroupType(fileExt);
            domMenu.setAttribute("showType", "");
            domMenu.setAttribute("data-path", "");
        }

        // 顯示或隱藏複製文字
        if (fileExt === "svg" || showType === GroupType.txt) {
            domMenuCopyText.style.display = "";
        } else {
            domMenuCopyText.style.display = "none";
        }

        if (btn === undefined) {
            this.M.menu.openAtOrigin(domMenu, 0, 0);
        } else {
            this.M.menu.openAtButton(domMenu, btn, "menuActive");
        }
    }

    /** 顯示選單 Layout */
    showLayout(btn?: HTMLElement) {
        this.M.mainMenu.updateMenuLayoutCheckState();
        let dom = document.getElementById("menu-layout");
        if (btn === undefined) {
            this.M.menu.openAtOrigin(dom, 0, 0);
        } else {
            this.M.menu.openAtButton(dom, btn, "menuActive");
        }
    }

    /** 顯示選單 旋轉與鏡像 */
    showMenuRotation(btn?: HTMLElement) {
        if (btn === undefined) {
            this.M.menu.openAtOrigin(document.getElementById("menu-rotate"), 0, 0);
        } else {
            this.M.menu.openAtButton(document.getElementById("menu-rotate"), btn, "menuActive");
        }
    }

    /** 顯示選單 搜圖 */
    showMenuImageSearch(btn?: HTMLElement, path?: string) {
        let domMenu = document.getElementById("menu-imgSearch") as HTMLElement;
        if (path !== undefined) {
            domMenu.setAttribute("data-path", path);
        } else {
            domMenu.setAttribute("data-path", "");
        }

        if (btn === undefined) {
            this.M.menu.openAtOrigin(domMenu, 0, 0);
        } else {
            this.M.menu.openAtButton(domMenu, btn, "menuActive");
        }
    }

    /** 顯示選單 排序 */
    showMenuSort(btn?: HTMLElement, type?: ("file" | "dir" | undefined)) {

        let domMenu = document.querySelector("#menu-sort") as HTMLElement;
        let domMenuFilebox = domMenu.querySelector(".js-filebox") as HTMLElement;
        let domMenuDirbox = domMenu.querySelector(".js-dirbox") as HTMLElement;

        if (type === "file") {
            domMenuFilebox.style.display = "";
            domMenuDirbox.style.display = "none";
        } else if (type === "dir") {
            domMenuFilebox.style.display = "none";
            domMenuDirbox.style.display = "";
        } else {
            domMenuFilebox.style.display = "";
            domMenuDirbox.style.display = "";
        }

        if (btn === undefined) {
            this.M.menu.openAtOrigin(domMenu, 0, 0);
        } else {
            this.M.menu.openAtButton(domMenu, btn, "menuActive");
        }
    }

    /** 顯示選單 大量瀏覽模式設定 */
    showMenuBulkView(btn?: HTMLElement) {
        if (btn === undefined) {
            this.M.menu.openAtOrigin(document.getElementById("menu-bulkView"), 0, 0);
        } else {
            this.M.menu.openAtButton(document.getElementById("menu-bulkView"), btn, "menuActive");
        }
    }

    /** 顯示右鍵選單 圖片 */
    showRightMenuImage(x?: number, y?: number) {
        let dom = document.getElementById("menu-rightMenuImage");
        if (x !== undefined && y !== undefined) {
            this.M.menu.openAtPoint(dom, x, y);
        } else {
            this.M.menu.openAtMouse(dom, 0, -85);
        }
        this.M.mainMenu.updateRightMenuImageZoomRatioTxt(); // 更新 右鍵選單的圖片縮放比例
    }
    /** 顯示右鍵選單 起始畫面 */
    showRightMenuWelcome(x?: number, y?: number) {
        let dom = document.getElementById("menu-rightMenuWelcome");
        if (x !== undefined && y !== undefined) {
            this.M.menu.openAtPoint(dom, x, y);
        } else {
            this.M.menu.openAtMouse(dom, 0, 0);
        }
    }
    /** 顯示右鍵選單 大量瀏覽模式 */
    showRightMenuBulkView(e: MouseEvent, x?: number, y?: number) {

        let dom = e.target as HTMLElement;
        let path = null;

        if (dom !== null) {
            while (true) { // 取得 bulkView-item 的 data-path
                if (dom.classList.contains("bulkView-item")) {
                    path = dom.getAttribute("data-path");
                    break;
                }
                if (dom === document.body) { break; }
                dom = dom.parentNode as HTMLElement; // 往往上層找
            }
        }

        let domMenu = document.querySelector("#menu-rightMenuBulkView") as HTMLElement;
        let domFileBox = document.querySelector("#menu-fileBox") as HTMLElement;
        let domFileName = domFileBox.querySelector(".js-fileName") as HTMLInputElement;
        this.updateFileMutationActions(domFileBox, path);
        if (path !== null) {
            domFileBox.style.display = "";
            domMenu.appendChild(domFileBox);
            domFileBox.setAttribute("data-path", path);
            domFileName.value = Lib.getFileName(path); // 顯示檔名
        } else {
            domFileBox.style.display = "none"; // 隱藏檔案區塊
        }

        if (x !== undefined && y !== undefined) {
            this.M.menu.openAtPoint(domMenu, x, y);
        } else {
            this.M.menu.openAtMouse(domMenu, 0, 0);
        }
    }

    /** 顯示右鍵選單 檔案預覽面板 */
    showRightMenuFilePanel(e: MouseEvent) {

        let dom = e.target as HTMLElement;
        let path = null;

        while (true) { // 取得 bulkView-item 的 data-path
            if (dom.classList.contains("fileList-item")) {
                path = dom.getAttribute("data-path");
                break;
            }
            if (dom === document.body) { break; }
            dom = dom.parentNode as HTMLElement; // 往往上層找
        }

        let domMenu = document.querySelector("#menu-rightMenuFilePanel") as HTMLElement;
        let domFileBox = document.querySelector("#menu-fileBox") as HTMLElement;
        let domFileName = domFileBox.querySelector(".js-fileName") as HTMLInputElement;
        this.updateFileMutationActions(domFileBox, path);
        if (path !== null) {
            domFileBox.style.display = "";
            domMenu.appendChild(domFileBox);
            domFileBox.setAttribute("data-path", path);
            domFileName.value = Lib.getFileName(path); // 顯示檔名
        } else {
            domFileBox.style.display = "none"; // 隱藏檔案區塊
        }
        this.M.menu.openAtMouse(domMenu, 0, 0);
    }

    /** 顯示右鍵選單 檔案 */
    showRightMenuFile(e: MouseEvent) {

        let dom = e.target as HTMLElement;
        let path = null;

        while (true) { // 取得 data-path
            let p = dom.getAttribute("data-path");
            if (p !== null) {
                path = p;
                break;
            }
            if (dom === document.body) { break; }
            dom = dom.parentNode as HTMLElement; // 往往上層找
        }

        let domMenu = document.querySelector("#menu-rightMenuFile") as HTMLElement;
        let domFileBox = document.querySelector("#menu-fileBox") as HTMLElement;
        let domFileName = domFileBox.querySelector(".js-fileName") as HTMLInputElement;
        this.updateFileMutationActions(domFileBox, path);
        if (path !== null) {
            domFileBox.style.display = "";
            domMenu.appendChild(domFileBox);
            domFileBox.setAttribute("data-path", path);
            domFileName.value = Lib.getFileName(path); // 顯示檔名
        } else {
            domFileBox.style.display = "none"; // 隱藏檔案區塊
        }
        this.M.menu.openAtMouse(domMenu, 0, 0);
    }

    /** 顯示右鍵選單 資料夾預覽面板 */
    showRightMenuDirPanel(e: MouseEvent) {

        let dom = e.target as HTMLElement;
        let path = null;

        while (true) { // 取得 bulkView-item 的 data-path
            if (dom.classList.contains("dirList-item")) {
                path = dom.getAttribute("data-path");
                break;
            }
            if (dom === document.body) { break; }
            dom = dom.parentNode as HTMLElement; // 往往上層找
        }

        let domMenu = document.querySelector("#menu-rightMenuDirPanel") as HTMLElement;
        const isArchiveFile = path !== null && this.M.fileLoad.getIsArchiveMode();
        let domFileBox = document.querySelector(isArchiveFile ? "#menu-fileBox" : "#menu-dirBox") as HTMLElement;
        const domOtherFileBox = document.querySelector(isArchiveFile ? "#menu-dirBox" : "#menu-fileBox") as HTMLElement;
        let domFileName = domFileBox.querySelector(".js-fileName") as HTMLInputElement;
        domOtherFileBox.style.display = "none";
        this.updateFileMutationActions(domFileBox, path);
        if (path !== null) {
            domFileBox.style.display = "";
            domMenu.appendChild(domFileBox);
            domFileBox.setAttribute("data-path", path);
            domFileName.value = Lib.getFileName(path); // 顯示檔名
        } else {
            domFileBox.style.display = "none"; // 隱藏檔案區塊
        }
        this.M.menu.openAtMouse(domMenu, 0, 0);
    }

    /** 顯示右鍵選單 輸入框 */
    showRightMenuTextbox(x?: number, y?: number) {
        let domInput = document.activeElement;
        if (domInput === null) { return false; }
        let isReadonly = domInput.getAttribute("readonly") != null;
        var dom_cut = document.getElementById("menuitem-text-cut") as HTMLElement; // 剪下
        var dom_paste = document.getElementById("menuitem-text-paste") as HTMLElement; // 貼上
        if (isReadonly) {
            dom_cut.style.display = "none";
            dom_paste.style.display = "none";
        } else {
            dom_cut.style.display = "flex";
            dom_paste.style.display = "flex";
        }

        var dom = document.getElementById("menu-text");
        if (x !== undefined && y !== undefined) {
            this.M.menu.openAtPoint(dom, x, y);
        } else {
            this.M.menu.openAtMouse(dom, 0, 0);
        }
    }

    /** 顯示右鍵選單 一般文字 */
    showRightMenuTxt(x?: number, y?: number) {
        var dom = document.getElementById("menu-txt");
        if (x !== undefined && y !== undefined) {
            this.M.menu.openAtPoint(dom, x, y);
        } else {
            this.M.menu.openAtMouse(dom, 0, 0);
        }
    }

}

export class ScriptOpen {
    M: MainWindow;
    constructor(_M: MainWindow) {
        this.M = _M;
    }

    /**
     * 將目前檔案或 archive entry 解析成可交給 Windows 的實體路徑。
     * archive entry 只接受目前 source 內的 logical path，並透過共用
     * resolver 呼叫 entry-path；不會把 logical path 直接交給 Windows。
     */
    public async resolvePhysicalPath(path?: string): Promise<string | undefined> {
        if (this.M.fileLoad.getIsArchiveMode()) {
            if (path !== undefined && this.M.fileLoad.isArchiveSiblingPath(path)) {
                return path;
            }
            try {
                const physicalPath = await this.M.fileLoad.resolveArchiveEntryPhysicalPath(path);
                if (physicalPath === undefined) {
                    Toast.show(this.M.i18n.t("msg.archiveFileNotReady"), 1000 * 3);
                }
                return physicalPath;
            }
            catch (error) {
                console.warn("[Archive] 取得外部操作實體路徑失敗。", error);
                const message = error instanceof ArchiveApiError && error.errorCode === "highRiskEntryBlocked"
                    ? this.M.i18n.t("msg.archiveHighRiskOperationNotSupported")
                    : this.M.i18n.t("msg.archiveFilePrepareFailed");
                Toast.show(message, 1000 * 3);
                return undefined;
            }
        }

        let physicalPath = path ?? this.M.fileLoad.getFilePath();
        if (physicalPath === undefined) { return undefined; }
        if (physicalPath.length > 255) {
            physicalPath = await WV_Path.GetShortPath(physicalPath);
        }
        return physicalPath;
    }

    /** 載入檔案 */
    public async openFile() {
        let arFile = await WV_File.OpenFileDialog(true, "All files (*.*)|*.*", this.M.i18n.get("menu.openFile"));
        if (arFile.length === 0) { return; }
        if (arFile.length === 1) {
            this.M.fileLoad.loadFile(arFile[0]);
        }
        else {
            this.M.fileLoad.loadFiles(arFile);
        }
    }

    /** 載入剪貼簿內容 */
    public async openClipboard() {

        // if (M.fileLoad.getIsBulkView()) { return; }

        let clipboardContent = await WebAPI.getClipboardContent();
        // console.log(clipboardContent);

        let showErr = () => {
            Toast.show(this.M.i18n.t("msg.cannotOpenClipboard"), 1000 * 3); // 無法開啟剪貼簿的內容
        }

        if (clipboardContent.Type == "html") {

            // 解析 <img src="url">
            let parser = new DOMParser();
            let doc = parser.parseFromString(clipboardContent.Data, "text/html");
            let arImg = doc.querySelectorAll("img");

            // 如果是來自 word 的資料，圖片標籤為 <v:imagedata src="file:///C:/Users/u1/AppData/Local/Temp/msohtmlclip1/01/clip_image001.png"/>
            if (arImg.length === 0) {
                arImg = doc.querySelectorAll("v\\:imagedata");
            }

            // 取得所有圖片的 src，並去除重複
            let arSrc = [];
            for (let i = 0; i < arImg.length; i++) {
                let src = arImg[i].getAttribute("src");
                if (src === null) { continue; }
                if (arSrc.indexOf(src) === -1) {
                    arSrc.push(src);
                }
            }

            // console.log(arSrc);

            let downloadAll = async () => {
                let path;
                for (let i = 0; i < arSrc.length; i++) {
                    let src = arSrc[i];
                    let base64;
                    if (src.startsWith("file://")) {
                        const url = WebAPI.getFile(Lib.urlToPath(src))
                        let file = await this.M.downloadFileFromUrl(url);
                        if (file != null) {
                            base64 = await Lib.readFileAsDataURL(file);
                        }
                    }
                    else if (src.startsWith("http")) {
                        const url = WebAPI.forwardGet(src);
                        let file = await this.M.downloadFileFromUrl(url);
                        if (file != null) {
                            base64 = await Lib.readFileAsDataURL(file);
                        }
                    }
                    else if (src.startsWith("data:image/")) {
                        base64 = src;
                    }

                    if (base64 !== undefined) {
                        let extension = await Lib.getExtensionFromBase64(base64); // 取得副檔名
                        if (extension !== "") {
                            path = await WV_File.Base64ToTempFile(base64, extension);
                        }
                    }
                }

                if (path !== undefined) {
                    await this.M.fileLoad.loadFile(path); // 重新載入圖片
                    return;
                }
                showErr();
            }

            // 如果圖片數量大於 10，則跳出詢問視窗
            if (arSrc.length >= 10) {
                this.M.msgbox.show({
                    type: "txt",
                    txt: this.M.i18n.t("msg.downloadImages", { n: arSrc.length }), // 此操作將下載 n 張圖片，是否繼續？
                    funcYes: async (dom: HTMLElement, value: string) => {
                        this.M.msgbox.close(dom);
                        await downloadAll();
                    }
                });
            } else {
                await downloadAll();
            }
            return;
        }

        else if (clipboardContent.Type == "url") {
            const url = WebAPI.forwardGet(clipboardContent.Data);
            let file = await this.M.downloadFileFromUrl(url);
            if (file != null) {
                let base64 = await Lib.readFileAsDataURL(file);
                let extension = await Lib.getExtensionFromBase64(base64); // 取得副檔名
                if (extension !== "") {
                    let path = await WV_File.Base64ToTempFile(base64, extension);
                    await this.M.fileLoad.loadFile(path); // 下載檔案後，重新載入圖片
                    return;
                }
            }
        }

        else if (clipboardContent.Type == "file" || clipboardContent.Type == "dir") {
            await this.M.fileLoad.loadFile(clipboardContent.Data); // 重新載入圖片
            return;
        }

        else if (clipboardContent.Type == "img") {
            let base64 = clipboardContent.Data;
            let extension = await Lib.getExtensionFromBase64(base64); // 取得副檔名
            if (extension !== "") {
                let path = await WV_File.Base64ToTempFile(base64, extension);
                await this.M.fileLoad.loadFile(path); // 重新載入圖片
                return;
            }
        }

        showErr();
    }

    /** 另開視窗 */
    public async openNewWindow(path?: string) {
        if (this.M.fileLoad.getIsArchiveMode()) {
            const ref = this.M.fileLoad.getCurrentFileRef();
            if (ref?.kind !== "archive") { return; }
            // archive entry 沒有獨立的啟動參數；新視窗一律重新開啟原始壓縮檔。
            path = ref.archivePath;
        } else if (path === undefined) {
            path = this.M.fileLoad.getFilePath(); // 目前顯示的檔案
        }
        if (path === undefined) { return; }
        let exePath = await WV_Window.GetTiefseePath();
        await this.M.saveSetting();
        WV_RunApp.ProcessStart(exePath, `"${path}"`, true, false);
    }

    /** 解析多幀圖片 */
    public async showFrames(path?: string) {
        // 詳細資料面板傳入的是 FileInfo2.Path；archive mode 下改以目前
        // entry identity 重新走 entry-path，避免把 materialized path 當成身份。
        path = await this.resolvePhysicalPath(this.M.fileLoad.getIsArchiveMode() ? undefined : path);
        if (path === undefined) { return; }
        let exePath = await WV_Window.GetTiefseePath();
        await this.M.saveSetting();
        WV_RunApp.ProcessStart(exePath, `showFrames "${path}"`, true, false);
    }

    /** 在檔案總管顯示 */
    public async revealInFileExplorer(path?: string) {
        if (this.M.fileLoad.getIsArchiveMode() && (path === undefined || this.M.fileLoad.isArchiveEntryPath(path))) {
            path = await this.resolvePhysicalPath(path);
        } else if (this.M.fileLoad.getIsArchiveMode() && path !== undefined) {
            if (await WV_File.Exists(path) === false && await WV_Directory.Exists(path) === false) { return; }
        } else if (path === undefined) {
            if (this.M.fileLoad.getIsBulkView()) {
                path = this.M.fileLoad.getDirPath();
                if (await WV_Directory.Exists(path) === false) { return; }
            } else {
                path = await this.resolvePhysicalPath();
                if (path === undefined || await WV_File.Exists(path) === false) { return; }
            }
        }
        if (path === undefined) { return; }
        // 把長路經轉回虛擬路徑
        if (path.length > 255) {
            path = await WV_Path.GetShortPath(path);
        }
        WV_File.ShowOnExplorer(path);
    }

    /** 顯示檔案右鍵選單 */
    public async systemContextMenu(path?: string) {
        if (this.M.fileLoad.getIsArchiveMode() && (path === undefined || this.M.fileLoad.isArchiveEntryPath(path))) {
            path = await this.resolvePhysicalPath(path);
        } else if (this.M.fileLoad.getIsArchiveMode() && path !== undefined) {
            if (await WV_File.Exists(path) === false && await WV_Directory.Exists(path) === false) { return; }
        } else if (path === undefined) {
            if (this.M.fileLoad.getIsBulkView()) {
                path = this.M.fileLoad.getDirPath();
                if (await WV_Directory.Exists(path) === false) { return; }
            } else {
                path = this.M.fileLoad.getFilePath();
                if (await WV_File.Exists(path) === false) { return; }
            }
        }
        if (path === undefined) { return; }
        // 把長路經轉回虛擬路徑
        if (path.length > 255) {
            path = await WV_Path.GetShortPath(path);
        }
        WV_File.ShowContextMenu(path, true);
    }

    /** 列印 */
    public async print(path?: string) {
        path = await this.resolvePhysicalPath(path);
        if (path === undefined) { return; }
        // if (await WV_File.Exists(path) === false) { return; }
        WV_File.PrintFile(path);
    }

    /** 設成桌布 */
    public async setAsDesktop(path?: string) {
        path = await this.resolvePhysicalPath(path);
        if (path === undefined) { return; }
        if (await WV_File.Exists(path) === false) { return; }
        WV_System.SetWallpaper(path);
    }

    /** 選擇其他應用程式*/
    public async openWith(path?: string) {
        path = await this.resolvePhysicalPath(path);
        if (path === undefined) { return; }
        if (await WV_File.Exists(path) === false) { return; }
        WV_RunApp.ShowMenu(path);
    }

    /** 使用指定程式開啟目前檔案 */
    public async openWithSpecifiedApp(appPath: string, filePath?: string) {
        if (this.M.fileLoad.getIsBulkView()) { return; }

        filePath = await this.resolvePhysicalPath(filePath);
        if (filePath === undefined) { return; }
        // if (await WV_File.Exists(appPath) === false) { return; }
        if (await WV_File.Exists(filePath) === false) { return; }

        const appName = Lib.getFileName(appPath);
        const isSuccess = await WV_RunApp.ProcessStart(appPath, `"${filePath}"`, true, false);
        if (isSuccess) {
            // 已用「{name}」開啟
            Toast.show(this.M.i18n.t("msg.openWithSpecifiedAppCompleted", { name: appName }), 1000 * 3);
            return;
        }

        // 無法用「{name}」開啟
        Toast.show(this.M.i18n.t("msg.openWithSpecifiedAppFailed", { name: appName }), 1000 * 3);
    }

}

/** 收藏操作入口集中於 Script，供選單與日後快捷鍵共用。 */
export class ScriptFavorites {
    private M: MainWindow;

    constructor(M: MainWindow) {
        this.M = M;
    }

    public async addFile(path?: string) {
        const filePath = path ?? this.M.fileLoad.getFilePath();
        if (!filePath || this.M.fileLoad.isArchiveEntryPath(filePath)) return;
        await this.M.favorites.quickAdd("file", filePath);
    }

    public async addDirectory(path?: string) {
        await this.M.favorites.quickAdd("directory", path ?? this.M.fileLoad.getDirPath());
    }
}

export class ScriptCopy {

    M: MainWindow;
    constructor(_M: MainWindow) {
        this.M = _M;
    }

    /** 複製 檔案 */
    public async copyFile(path?: string) {
        path = await this.M.script.open.resolvePhysicalPath(path);
        if (path === undefined) { return; }
        if (await WV_File.Exists(path) === false) { return; }
        await WV_System.SetClipboard_File(path);
        Toast.show(this.M.i18n.t("msg.copyFile"), 1000 * 3); // 已將「檔案」複製至剪貼簿
    }

    /** 複製 檔名或資料夾名 */
    public async copyName(path?: string) {
        if (this.M.fileLoad.getIsBulkView()) {
            await this.copyDirName(path);
        } else {
            await this.copyFileName(path);
        }
    }
    /** 複製 檔名 */
    public async copyFileName(path?: string) {
        if (path === undefined) {
            path = this.M.fileLoad.getFilePath();
        }
        let name = Lib.getFileName(path);
        await WV_System.SetClipboard_Text(name);
        Toast.show(this.M.i18n.t("msg.copyFileName"), 1000 * 3); // 已將「檔案名稱」複製至剪貼簿
    }
    /** 複製 資料夾名 */
    public async copyDirName(path?: string) {
        if (path === undefined) {
            path = this.M.fileLoad.getDirPath();
        }
        let name = Lib.getFileName(path);
        await WV_System.SetClipboard_Text(name);
        Toast.show(this.M.i18n.t("msg.copyDirName"), 1000 * 3); // 已將「資料夾名稱」複製至剪貼簿
    }

    /** 複製 檔案路徑 或 資料夾路徑 */
    public async copyPath(path?: string) {
        if (this.M.fileLoad.getIsArchiveMode() || this.M.fileLoad.getIsBulkView()) {
            await this.copyFilePath(path);
        } else {
            await this.copyDirPath(path);
        }
    }
    /** 複製 檔案路徑 */
    public async copyFilePath(path?: string) {
        if (path === undefined) {
            path = this.M.fileLoad.getFilePath();
        }
        await WV_System.SetClipboard_Text(path);
        Toast.show(this.M.i18n.t("msg.copyFilePath"), 1000 * 3); // 已將「檔案路徑」複製至剪貼簿
    }
    /** 複製 資料夾路徑 */
    public async copyDirPath(path?: string) {
        if (path === undefined) {
            path = this.M.fileLoad.getDirPath();
        }
        await WV_System.SetClipboard_Text(path);
        Toast.show(this.M.i18n.t("msg.copyDirPath"), 1000 * 3); // 已將「資料夾路徑」複製至剪貼簿
    }

    /** 複製 影像 */
    public async copyImage(path?: string) {
        const isCurrentFile = path === undefined || path === this.M.fileLoad.getFilePath();
        path = await this.M.script.open.resolvePhysicalPath(path);
        if (path === undefined) { return; }

        let fileInfo2 = await WebAPI.getFileInfo2(path);
        if (fileInfo2.Type === "none") { return; } // 如果檔案不存在
        let imgType = Lib.getFileType(fileInfo2); // 取得檔案類型

        if (this.M.fileLoad.getIsBulkView() === false
            && isCurrentFile
            && this.M.fileLoad.getGroupType() === GroupType.video
        ) {
            let base64 = await this.M.fileShow.tiefseeview.getCanvasBase64(1, "medium"); // 把圖片繪製到canvas上面，在取得base64
            await WV_System.SetClipboard_Base64ToImage(base64, false);

        } else if (imgType === "jpg") {
            await WV_System.SetClipboard_FileToImage(path, false); // 直接用C#讀取圖片

        } else if (imgType === "png" || imgType === "gif" || imgType === "bmp") {
            await WV_System.SetClipboard_FileToImage(path, true);

        } else {
            let imgData = await this.M.script.img.getImgData(fileInfo2);
            let imtUrl = imgData.arUrl[0].url;
            let p = await this.M.script.img.preloadImg(imtUrl);
            if (p === false) {
                console.log("複製影像失敗。無法載入圖片");
                return null;
            }
            let canvas = await this.M.script.img.urlToCanvas(imtUrl);
            let blob = await this.M.script.img.getCanvasBlob(canvas, 1, "medium", "png", 0.9);
            if (blob === null) { return; }
            let base64 = await this.M.script.img.blobToBase64(blob);
            if (typeof base64 !== "string") { return; }
            await WV_System.SetClipboard_Base64ToImage(base64, true);
        }

        let msg = this.M.i18n.t("msg.copyImage"); // 已將「影像」複製至剪貼簿
        Toast.show(msg, 1000 * 3);

        /*if (this.M.fileLoad.getGroupType() === GroupType.img) {
            if (imgType === "apng" || imgType === "webp" || imgType === "svg") { // 只有瀏覽器支援的圖片格式
                let base64 = await this.M.fileShow.tiefseeview.getCanvasBase64(1, "medium"); // 把圖片繪製到canvas上面，再取得base64
                await WV_System.SetClipboard_Base64ToImage(base64, true);
            } else if (imgType === "jpg") {
                await WV_System.SetClipboard_FileToImage(path, false); // 直接用C#讀取圖片
            } else if (imgType === "png" || imgType === "gif" || imgType === "bmp") {
                await WV_System.SetClipboard_FileToImage(path, true);
            } else {
                let imgUrl = this.M.fileShow.tiefseeview.getUrl(); // 取得圖片網址
                let base64: string = await Lib.sendGet("base64", imgUrl); // 取得檔案的base64
                await WV_System.SetClipboard_Base64ToImage(base64, true);
            }
            Toast.show(msg, 1000 * 3);
        }
        if (this.M.fileLoad.getGroupType() === GroupType.unknown) {
            let imgUrl = this.M.fileShow.tiefseeview.getUrl(); // 取得圖片網址
            let base64: string = await Lib.sendGet("base64", imgUrl); // 取得檔案的base64
            await WV_System.SetClipboard_Base64ToImage(base64, true);
            Toast.show(msg, 1000 * 3);
        }
        if (this.M.fileLoad.getGroupType() === GroupType.video) {
            let base64 = await this.M.fileShow.tiefseeview.getCanvasBase64(1, "medium"); // 把圖片繪製到canvas上面，在取得base64
            await WV_System.SetClipboard_Base64ToImage(base64, false);
            Toast.show(msg, 1000 * 3);
        }*/
    }

    /** 複製 影像 Base64  */
    public async copyImageBase64(path?: string) {
        const isCurrentFile = path === undefined || path === this.M.fileLoad.getFilePath();
        path = await this.M.script.open.resolvePhysicalPath(path);
        if (path === undefined) { return; }
        const fileInfo2 = await WebAPI.getFileInfo2(path);
        if (fileInfo2.Type === "none") { return; } // 如果檔案不存在
        const imgType = Lib.getFileType(fileInfo2); // 取得檔案類型

        if (this.M.fileLoad.getIsBulkView() === false
            && isCurrentFile
            && this.M.fileLoad.getGroupType() === GroupType.video
        ) {

            const base64 = await this.M.fileShow.tiefseeview.getCanvasBase64(1, "medium"); // 把圖片繪製到 canvas 上面，再取得 base64
            await WV_System.SetClipboard_Text(base64);

        } else if (imgType === "svg") {

            const base64: string = await Lib.sendGet("base64", WebAPI.getFile(path)); // 取得檔案的 base64
            await WV_System.SetClipboard_Text(base64);

        } else {

            const imgData = await this.M.script.img.getImgData(fileInfo2);
            const imtUrl = imgData.arUrl[0].url;
            const p = await this.M.script.img.preloadImg(imtUrl);
            if (p === false) {
                console.log("複製影像 Base64 失敗。無法載入圖片");
                return null;
            }
            const canvas = await this.M.script.img.urlToCanvas(imtUrl);
            const blob = await this.M.script.img.getCanvasBlob(canvas, 1, "medium", "png", 0.9);
            if (blob === null) { return; }
            const base64 = await this.M.script.img.blobToBase64(blob);
            if (typeof base64 !== "string") { return; }
            await WV_System.SetClipboard_Text(base64);
        }

        Toast.show(this.M.i18n.t("msg.copyIamgeBase64"), 1000 * 3); // 已將「影像base64」複製至剪貼簿
    }

    /** 複製 Base64  */
    public async copyTextBase64(path?: string) {
        path = await this.M.script.open.resolvePhysicalPath(path);
        if (path === undefined) { return; }
        if (await WV_File.Exists(path) === false) { return; }

        const base64: string = await Lib.sendGet("base64", WebAPI.getFile(path)); // 取得檔案的 base64
        await WV_System.SetClipboard_Text(base64);
        Toast.show(this.M.i18n.t("msg.copyBase64"), 1000 * 3); // 已將「base64」複製至剪貼簿
    }

    /** 複製 文字 */
    public async copyText(path?: string) {
        path = await this.M.script.open.resolvePhysicalPath(path);
        if (path === undefined) { return; }
        if (await WV_File.Exists(path) === false) { return; }
        await WV_System.SetClipboard_FileToText(path);
        Toast.show(this.M.i18n.t("msg.copyText"), 1000 * 3); // 已將「文字」複製至剪貼簿
    }

    /** 複製 詳細資料面板中的 Prompt */
    public async copyPrompt() {
        const targetNames = ["positive_prompt", "prompt", "description"];
        const exifItems = document.querySelectorAll("#mainExif .mainExifItem");

        // 取第一個符合條件的 Prompt 來複製
        for (const item of exifItems) {
            const name = (item.querySelector(".mainExifName")?.textContent ?? "").trim().toLowerCase();
            if (targetNames.includes(name) === false) { continue; }

            const copyText = item.getAttribute("data-copy-text") ?? "";
            if (copyText === "") { continue; }

            await WV_System.SetClipboard_Text(copyText);
            Toast.show(this.M.i18n.t("msg.copyPrompt"), 1000 * 3);
            return;
        }

        Toast.show(this.M.i18n.t("msg.promptNotFound"), 1000 * 3); // 未找到 Prompt
    }
}

export class ScriptSetting {

    M: MainWindow;
    constructor(_M: MainWindow) {
        this.M = _M;
    }

    /**
     * 開啟 設定 視窗
     * @param toPage 開啟指定的頁簽
     * @param toDom 捲動到特定的標題
     */
    public async showSetting(toPage = "", toDom = "") {

        // 儲存目前的設定值
        await this.M.saveSetting();

        // 新開視窗
        let isRun = await WV_Window.NewSubWindow(
            `SettingWindow.html?toPage=${toPage}&toDom=${toDom}`,
            [],
            "settingWindow");

        // 如果有正常開啟視窗
        if (isRun) {
            // 顯示 loading 畫面
            let domLoading = document.querySelector("#loadingSetting") as HTMLElement;
            if (domLoading.getAttribute("active") != "true") {
                domLoading.setAttribute("active", "true");
                // 1秒後隱藏 loading 畫面
                setTimeout(() => {
                    domLoading.setAttribute("active", "");
                }, 1000);
            }
        }
    }
}

export class ScriptWindow {

    domLoading = document.querySelector("#loadingWindow") as HTMLElement;
    btnTopmost = document.querySelector("#menu-layout .js-topmost") as HTMLElement;
    btnMainToolbar = document.querySelector("#menu-layout .js-mainToolbar") as HTMLElement;
    btnMainDirList = document.querySelector("#menu-layout .js-mainDirList") as HTMLElement;
    btnMainFileList = document.querySelector("#menu-layout .js-mainFileList") as HTMLElement;
    btnMainExif = document.querySelector("#menu-layout .js-mainExif") as HTMLElement;
    btnFullScreen = document.querySelector("#menu-layout .js-fullScreen") as HTMLDivElement;

    isTopmost: boolean = false;

    M: MainWindow;
    constructor(_M: MainWindow) {
        this.M = _M;
    }


    /** 取得當前的語言 */
    public getLang() {
        // 語言
        let lang = this.M.config.settings.other.lang;
        if (lang === "") { // 如果未設定過語言
            lang = Lib.getBrowserLang(); // 從瀏覽器取得使用者當前使用的語言
        }
        return lang;
    }

    /** 顯示或隱藏 loading */
    public enabledLoading(val: boolean) {
        if (val) {
            this.domLoading.style.display = "flex";
        } else {
            this.domLoading.style.display = "none";
        }
    }

    /** 啟用或關閉 全螢幕 */
    public enabledFullScreen(val?: boolean) {
        this.M.fullScreen.setEnabled(val);
    }

    /** 啟用或關閉 視窗固定最上層 */
    public enabledTopmost(val?: boolean) {
        if (val === undefined) { val = !this.isTopmost }
        this.isTopmost = val;
        baseWindow.topMost = val;
        this.M.mainMenu.setMenuLayoutCheckState(this.btnTopmost, val);
        WV_Window.TopMost = val;
    }

    /** 啟用或關閉 工具列 */
    public enabledMainToolbar(val?: boolean) {
        if (val === undefined) { val = !this.M.config.settings.layout.mainToolbarEnabled }
        this.M.mainMenu.setMenuLayoutCheckState(this.btnMainToolbar, val);
        this.M.mainToolbar.setEnabled(val);
    }

    /** 啟用或關閉 資料夾預覽視窗 */
    public enabledMainDirList(val?: boolean) {
        if (val === undefined) { val = !this.M.config.settings.layout.dirListEnabled }
        this.M.mainMenu.setMenuLayoutCheckState(this.btnMainDirList, val);
        this.M.mainDirList.setEnabled(val);
    }

    /** 啟用或關閉 檔案預覽視窗 */
    public enabledMainFileList(val?: boolean) {
        if (val === undefined) { val = !this.M.config.settings.layout.fileListEnabled }
        this.M.mainMenu.setMenuLayoutCheckState(this.btnMainFileList, val);
        this.M.mainFileList.setEnabled(val);
    }

    /** 啟用或關閉 詳細資料視窗 */
    public enabledMainExif(val?: boolean) {
        if (val === undefined) { val = !this.M.config.settings.layout.mainExifEnabled }
        this.M.mainMenu.setMenuLayoutCheckState(this.btnMainExif, val);
        this.M.informationPanel.setEnabled(val);
    }

    /** 啟用或關閉 視窗最大化 */
    public maximizeWindow(val?: boolean) {
        if (val === undefined) {
            let WindowState = baseWindow.windowState;
            val = WindowState === "Maximized" && this.M.fullScreen.getEnabled() === false;
            val = !val;
        }
        if (val) {
            setTimeout(() => {
                baseWindow.maximized();
            }, 50);
        } else {
            baseWindow.normal();
        }
    }
}

export class ScriptBulkView {

    M: MainWindow;
    constructor(_M: MainWindow) {
        this.M = _M;
    }

    /**
     * 進入大量瀏覽模式。
     * archive mode 只依賴 metadata 建立 BulkView，不先要求目前 entry
     * 成功 materialize；否則目前 entry 解壓失敗時會停在半切換狀態。
     */
    public async show() {
        if (this.M.fileLoad.getIsBulkView() === true) { return; }
        if (this.M.fileLoad.getGroupType() === GroupType.welcome) { return; }
        this.M.fileLoad.enableBulkView(true);
        if (this.M.fileLoad.getGroupType() !== GroupType.none) {
            if (this.M.fileLoad.getIsArchiveMode()) {
                await this.M.fileShow.openBulkView();
            }
            else {
                await this.M.fileLoad.showFile();
            }
        }
    }

    /** 結束 大量瀏覽模式 */
    public async close(flag?: number) {
        if (this.M.fileLoad.getIsBulkView() === false) { return; }
        const previousPath = this.M.fileLoad.getFilePath();
        this.M.bulkView.saveCurrentState();
        this.M.fileLoad.enableBulkView(false);
        await this.M.fileLoad.showFile(flag);

        // 只有選擇其他圖片時才重新置中；返回原圖片保留使用者的捲動位置。
        if (flag !== undefined && this.M.fileLoad.getFilePath() !== previousPath) {
            await Lib.sleep(10);
            if (!this.M.fileLoad.getIsBulkView()) {
                this.M.mainFileList.setStartLocationWhenVisible();
            }
        }
    }

    /** 下一頁 */
    public pageNext() {
        if (this.M.fileLoad.getIsBulkView() === false) { return; }
        this.M.bulkView.pageNext();
    }

    /** 上一頁 */
    public pagePrev() {
        if (this.M.fileLoad.getIsBulkView() === false) { return; }
        this.M.bulkView.pagePrev();
    }

    /** 下一行 */
    public rowNext() {
        if (this.M.fileLoad.getIsBulkView() === false) { return; }
        this.M.bulkView.rowNext();
    }

    /** 上一行 */
    public rowPrev() {
        if (this.M.fileLoad.getIsBulkView() === false) { return; }
        this.M.bulkView.rowPrev();
    }

    /** 第一頁 */
    public pageFirst() {
        if (this.M.fileLoad.getIsBulkView() === false) { return; }
        this.M.bulkView.pageFirst();
    }

    /** 最後一頁 */
    public pageLast() {
        if (this.M.fileLoad.getIsBulkView() === false) { return; }
        this.M.bulkView.pageLast();
    }

    /** 設定 欄數 */
    public setColumns(val: number) {
        if (this.M.fileLoad.getIsBulkView() === false) { return; }
        this.M.bulkView.setColumns(val);
    }
}
