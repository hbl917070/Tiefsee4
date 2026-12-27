import { BaseWindow } from "../BaseWindow";
import { getExceptionMessage } from "../ApiResponse";
import { IndexedDBManager } from "./IndexedDBManager";
import { MainToolbar } from "./MainToolbar";
import { FileLoad } from "./FileLoad";
import { MainFileList } from "./MainFileList";
import { MainDirList } from "./MainDirList";
import { InformationPanel } from "./InformationPanel/InformationPanel";
import { FileShow } from "./FileShow";
import { FileSort } from "./FileSort";
import { DirSort } from "./DirSort";
import { ImgSearch } from "./ImgSearch";
import { MainMenu } from "./MainMenu";
import { Menu } from "./Menu";
import { LargeBtn } from "./LargeBtn";
import { BulkView } from "./BulkView";
import { Script } from "./Script";
import { Hotkey } from "./Hotkey";
import { TiefseeScroll } from "../TiefseeScroll";
import { I18n } from "../I18n";
import { WebAPI } from "../WebAPI";
import { Config } from "../Config";
import { cloneToolbarCustomization, restoreToolbarCustomization } from "../Toolbar/ToolbarCustomization";
import { Msgbox } from "../Msgbox";
import { Toast } from "../Toast";
import { Lib } from "../Lib";
import { SelectionManager } from "../SelectionManager";
import { FullScreen } from "./FullScreen";
import { ToolbarBack } from "./ToolbarBack";
import { TextEditor } from "./TextEditor";
import { Favorites } from "./Favorites";
import "../DateExtensions";
import { HotkeyAction } from "../HotkeyDefinitions";
import { RequestLimiter } from "../RequestLimiter";

declare global {
    var mainWindow: MainWindow;
}

document.addEventListener("DOMContentLoaded", async () => {
    BaseWindow.init();
    window.mainWindow = new MainWindow();
});

export class MainWindow {

    public quickLookUp;

    public domToolbar: HTMLElement;
    public domMainL: HTMLElement;
    public domMainR: HTMLElement;

    public db: IndexedDBManager | null = null;
    public i18n;
    public config;
    public mainToolbar;
    public fileLoad;
    public fileShow;
    public fileSort;
    public dirSort;
    public mainFileList;
    public mainDirList;
    public imgSearch;
    public informationPanel;
    public menu;
    public mainMenu;
    public largeBtn;
    public script;
    public msgbox;
    public bulkView;
    public toolbarBack;
    public fullScreen;
    public textEditor;
    public favorites: Favorites;
    public imageRequestLimiter: RequestLimiter;
    public updateDomVisibility;

    public applySetting;
    public saveSetting;
    public getIsQuickLook;
    public downloadFileFromUrl;

    constructor() {

        //baseWindow = new BaseWindow(); // 初始化視窗

        this.quickLookUp = quickLookUp;

        const _domToolbar = document.getElementById("main-toolbar") as HTMLElement; // 工具列
        const _domMainL = document.getElementById("main-L") as HTMLElement; // 左邊區域
        const _domMainR = document.getElementById("main-R") as HTMLElement; // 左邊區域

        // 面板可重新排序或暫時隱藏，依可見順序只在相鄰面板間繪製分隔線。
        const panelContainers = Array.from(document.querySelectorAll<HTMLElement>(".main-C > div"));
        function updatePanelDividers() {
            const visiblePanels = panelContainers.filter(panel => {
                const content = panel.querySelector<HTMLElement>(":scope > .main-item");
                return !content || (content.getAttribute("active") === "true" && content.getAttribute("hide") !== "true");
            }).sort((a, b) => Number(a.style.order) - Number(b.style.order));
            panelContainers.forEach(panel => panel.classList.toggle("panel-divider", visiblePanels.includes(panel) && panel !== visiblePanels[visiblePanels.length - 1]));
        }
        const panelVisibilityObserver = new MutationObserver(updatePanelDividers);
        panelContainers.forEach(panel => {
            const content = panel.querySelector<HTMLElement>(":scope > .main-item");
            if (content) panelVisibilityObserver.observe(content, { attributes: true, attributeFilter: ["active", "hide"] });
        });

        let _firstRun = true; // 用於判斷是否為第一次執行
        let _startType = 0; // 1=直接啟動  2=快速啟動  3=快速啟動+常駐  4=單一執行個體  5=單一執行個體+常駐

        /** 是否為快速預覽 */
        var _isQuickLook = false;
        /** 讓同一次 QuickLook 的定位、檔案載入與影片播放共用取消狀態。 */
        let _quickLookController: AbortController | null = null;
        // 網址下載與瀏覽器拖曳的圖片共用相同的 50 MB 上限（十進位 bytes）
        const maxImageFileSize = 50 * 1000 * 1000;

        this.domToolbar = _domToolbar;
        this.domMainL = _domMainL;
        this.domMainR = _domMainR;
        this.imageRequestLimiter = new RequestLimiter(4);

        var _db: IndexedDBManager;
        const _config = this.config = new Config(baseWindow);
        const _i18n = this.i18n = new I18n();
        _i18n.pushData(langData);
        const _msgbox = this.msgbox = new Msgbox(_i18n);
        const _fileLoad = this.fileLoad = new FileLoad(this);
        const _fileShow = this.fileShow = new FileShow(this);
        const _fileSort = this.fileSort = new FileSort(this);
        const _dirSort = this.dirSort = new DirSort(this);
        const _mainFileList = this.mainFileList = new MainFileList(this);
        const _mainDirList = this.mainDirList = new MainDirList(this);
        const _imgSearch = this.imgSearch = new ImgSearch(this);
        const _informationPanel = this.informationPanel = new InformationPanel(this);
        const _mainToolbar = this.mainToolbar = new MainToolbar(this);
        const _menu = this.menu = new Menu(this);
        const _mainMenu = this.mainMenu = new MainMenu(this);
        const _largeBtn = this.largeBtn = new LargeBtn(this);
        const _script = this.script = new Script(this);
        const _bulkView = this.bulkView = new BulkView(this);
        const _toolbarBack = this.toolbarBack = new ToolbarBack();
        const _fullScreen = this.fullScreen = new FullScreen(this);
        const _textEditor = this.textEditor = new TextEditor(this);
        this.favorites = new Favorites(this);

        this.applySetting = applySetting;
        this.saveSetting = saveSetting;
        this.getIsQuickLook = getIsQuickLook;
        this.updateDomVisibility = updateDomVisibility;
        this.downloadFileFromUrl = downloadFileFromUrl;

        new Hotkey(this);

        // 指定允許被選取的元素
        const selectionManager = new SelectionManager("whitelist");
        selectionManager.add(".mainExifName"); // 詳細資料面板的標題
        selectionManager.add(".mainExifValue"); // 詳細資料面板的內容
        selectionManager.add(".mainExifValue .lora"); // 詳細資料面板的內容
        selectionManager.add(".mainExifRelatedText *"); // 相關檔案的文字
        selectionManager.add(".msgbox-txt *"); // 訊息視窗的標題
        selectionManager.add("#menu-lora .js-info *"); // lora 預覽視窗
        selectionManager.add("[allowSelection]");

        (async () => {

            _db = await new IndexedDBManager("tiefseeDB", 2);
            this.db = _db;

            _fileShow.openNone(); // 不顯示任何東西

            WV_Window.SetMinimumSize(250 * window.devicePixelRatio, 250 * window.devicePixelRatio); // 設定視窗最小size

            _fileShow.tiefseeview.setMargin(0, 0, 0, 0);

            // 視窗改變大小時觸發
            baseWindow.sizeChangeEvents.push(async () => {
                // 必須在視窗化的狀態下記錄size，不可以在最大化的時候記錄size
                if (baseWindow.windowState === "Normal") {
                    _config.settings.position.width = baseWindow.width;
                    _config.settings.position.height = baseWindow.height;
                }
            });

            // 關閉視窗前觸發
            baseWindow.closingEvents.push(async () => {

                if (getIsQuickLook() === false) { // 正常視窗(不是快速預覽)
                    /*if (script.setting.temp_setting != null) { // 如果有開啟 設定視窗
                        if (await script.setting.temp_setting.Visible === true) {
                            await script.setting.temp_setting.RunJs("setting.saveData();"); // 關閉前先儲存設定
                            await Lib.sleep(30); // js無法呼叫C#的非同步函數，所以必須加上延遲，避免執行js前程式就被關閉
                        }
                    }*/
                    WV_System.DeleteTemp(100, 300, 300); // 清理圖片與壓縮檔暫存
                    await saveSetting(); // 儲存 setting.json
                    return true;

                } else {
                    quickLookUp(); // 關閉 快速預覽
                    return false;
                }
            });

            // 設定icon
            async function initIcon() {
                const path = Lib.combine([await WV_Window.GetAppDirPath(), "Www\\img\\logo.ico"]);
                WV_Window.SetIcon(path);
            }
            initIcon();

            // 封鎖原生右鍵選單
            document.addEventListener("contextmenu", (e) => {
                // if (Lib.isTextFocused() === false) { // 焦點不在輸入框上          
                // }
                e.preventDefault();
            })

            // 圖片區域也允許拖曳視窗
            _fileShow.dom_imgview.addEventListener("mousedown", async (e) => {
                // 圖片沒有出現滾動條
                if (_fileShow.tiefseeview.getIsOverflowX() === false && _fileShow.tiefseeview.getIsOverflowY() === false) {
                    if (e.button === 0) { // 滑鼠左鍵
                        let WindowState = baseWindow.windowState;
                        if (WindowState === "Normal") {
                            WV_Window.WindowDrag("move");
                        }
                    }
                }
                window.focus();
            });
            /*fileShow.dom_imgview.addEventListener("touchstart", async (e) => { // 雙指縮放時可能衝突
                // 圖片沒有出現滾動條
                if (fileShow.tiefseeview.getIsOverflowX() === false && fileShow.tiefseeview.getIsOverflowY() === false) {
                    let WindowState = baseWindow.windowState;
                    if (WindowState === "Normal") {
                        baseWindow.touchDrop.start(fileShow.dom_imgview, e, "move");
                    }
                }
            });*/

            // double click 最大化或視窗化
            Lib.addEventDblclick(_domToolbar, async (e) => { // 工具列
                // 如果是按鈕就不雙擊全螢幕
                const dom = e.target as HTMLDivElement;
                if (dom) {
                    if (dom.classList.contains("js-noDrag")) { return; }
                }
                const windowState = baseWindow.windowState
                if (windowState === "Maximized" && _fullScreen.getEnabled() === false) {
                    baseWindow.normal();
                } else {
                    setTimeout(() => { // 直接全螢幕會與視窗拖曳衝突，所以加入延遲
                        baseWindow.maximized();
                    }, 150);
                }
            });
            Lib.addEventDblclick(_fileShow.iframes.welcomeview.dom, async () => { // 歡迎頁面
                const windowState = baseWindow.windowState
                if (windowState === "Maximized" && _fullScreen.getEnabled() === false) {
                    baseWindow.normal();
                } else {
                    setTimeout(() => {
                        baseWindow.maximized();
                    }, 150);
                }
            });

            // 讓工具列允許拖曳視窗
            Lib.addDragThresholdListener(_domToolbar, 1, async (e) => { // 移動一定距離後觸發
                if (_fullScreen.getEnabled() === true) { return; }
                const dom = e.target as HTMLDivElement;
                if (dom) {
                    if (dom.classList.contains("js-noDrag")) { return; }
                }
                if (e.button === 0) { // 滑鼠左鍵
                    await WV_Window.WindowDrag("move");
                }
            });
            _domToolbar.addEventListener("touchstart", async (e) => {
                if (_fullScreen.getEnabled() === true) { return; }
                const dom = e.target as HTMLDivElement;
                if (dom) {
                    if (dom.classList.contains("js-noDrag")) { return; }
                }
                const isShowScroll = _domToolbar.scrollWidth > _domToolbar.clientWidth; // 判斷當前是否有滾動條
                if (isShowScroll === false) {
                    baseWindow.touchDrop.start(_domToolbar, e, "move");
                }
            });

            // 在工具列滾動時，進行水平移動
            _domToolbar.addEventListener("wheel", (e: WheelEvent) => {

                const scrollLeft = _domToolbar.scrollLeft;
                const deltaY = e.deltaY; // 上下滾動的量

                if (deltaY > 0) { // 往右
                    _domToolbar.scroll(scrollLeft + 20, 0);
                }
                if (deltaY < 0) { // 往左
                    _domToolbar.scroll(scrollLeft - 20, 0);
                }
            }, false);

            new TiefseeScroll().initGeneral(_domToolbar, "x"); // 滾動條元件


            // 讓歡迎畫面允許拖曳視窗
            _fileShow.iframes.welcomeview.dom.addEventListener("mousedown", async (e) => {

                // 排除不允許拖拉的物件
                const dom = e.target as HTMLDivElement;
                if (dom) {
                    if (dom.classList.contains("js-noDrag")) { return; }
                }
                e.preventDefault();

                if (e.button === 0) { // 滑鼠左鍵
                    let WindowState = baseWindow.windowState;
                    if (WindowState === "Normal") {
                        WV_Window.WindowDrag("move");
                    }
                }
            });

            // #region 自定義滑鼠

            // 按下
            _fileShow.dom_imgview.addEventListener("mousedown", (e) => {
                let sc: HotkeyAction | "none" = "none";
                let type = e.button;

                if (type === 1) { // 滾輪鍵
                    sc = _config.settings.mouse.scrollWheelButton;
                }
                if (type === 3) { // 按鍵4
                    sc = _config.settings.mouse.mouseButton4;
                }
                if (type === 4) { // 按鍵5
                    sc = _config.settings.mouse.mouseButton5;
                }
                if (sc !== "none") {
                    let offsetX = e.x - _fileShow.dom_imgview.getBoundingClientRect().left;
                    let offsetY = e.y - _fileShow.dom_imgview.getBoundingClientRect().top;
                    _script.run(sc, { x: offsetX, y: offsetY });
                }
            })

            // 雙擊左鍵
            Lib.addEventDblclick(_fileShow.dom_imgview, async (e: MouseEvent) => { // 圖片物件
                const sc = _config.settings.mouse.leftDoubleClick;
                const offsetX = e.x - _fileShow.dom_imgview.getBoundingClientRect().left;
                const offsetY = e.y - _fileShow.dom_imgview.getBoundingClientRect().top;
                _script.run(sc, { x: offsetX, y: offsetY });
            });

            // 覆寫滾動事件
            _fileShow.tiefseeview.setEventMouseWheel((type: ("up" | "down"), e: WheelEvent, offsetX: number, offsetY: number) => {
                let sc: HotkeyAction | "none" = "none";

                if (type === "up") {
                    if (e.ctrlKey) {
                        sc = _config.settings.mouse.scrollUpCtrl;
                    } else if (e.shiftKey) {
                        sc = _config.settings.mouse.scrollUpShift;
                    } else if (e.altKey) {
                        sc = _config.settings.mouse.scrollUpAlt;
                    } else {
                        sc = _config.settings.mouse.scrollUp;
                    }
                } else {
                    if (e.ctrlKey) {
                        sc = _config.settings.mouse.scrollDownCtrl;
                    } else if (e.shiftKey) {
                        sc = _config.settings.mouse.scrollDownShift;
                    } else if (e.altKey) {
                        sc = _config.settings.mouse.scrollDownAlt;
                    } else {
                        sc = _config.settings.mouse.scrollDown;
                    }
                }

                _script.run(sc, { x: offsetX, y: offsetY });
            });

            // #endregion

            window.addEventListener("dragenter", dragenter, false);
            window.addEventListener("dragover", dragover, false);
            window.addEventListener("drop", drop, false);

            function dragenter(e: DragEvent) {
                e.stopPropagation();
                e.preventDefault();
            }

            function dragover(e: DragEvent) {
                e.stopPropagation();
                e.preventDefault();
            }
            async function drop(e: DragEvent) {

                // e.stopPropagation();

                // 如果是直接從 iframe子頁面 強制觸發的事件
                const e2 = (e.detail as any).event;
                if (e2 !== undefined) { e = e2; }

                if (e.dataTransfer === null) { return; }

                const files = e.dataTransfer.files;
                const text = e.dataTransfer.getData("text/plain"); // 取得拖曳進來的文字，或圖片的網址
                const textUrl = e.dataTransfer.getData("text/uri-list");
                /*console.log(e.dataTransfer.types)
                console.log(text)
                console.log(textUrl)
                console.log(e.dataTransfer.getData("text/html"))
                console.log(files)*/

                // 下載檔案後，判斷是否需要重新載入圖片 
                async function reloadImageAfterDownload(path: string) {
                    if (_fileLoad.getIsBulkView() === false) { // 一般圖片模式，直接重新載入
                        await _fileLoad.loadFile(path);
                    } else { // 大量瀏覽模式，與目前所在目錄不同才重新載入
                        if (Lib.getDirectoryName(path) !== _fileLoad.getDirPath()) {
                            await _fileLoad.loadFile(path);
                        }
                    }
                }

                // 如果是 Stable Diffusion webui 的圖片，則直接開啟檔案
                if (text.search(/^http:\/\/127\.0\.0\.1:\d+\/file=/) === 0) {

                    // ex: http://127.0.0.1:7860/file=D:/ai/a.png

                    e.preventDefault();

                    let path = text.match(/file=(.+)/)?.[1] || "";
                    path = Lib.urlToPath(path);
                    await _fileLoad.loadFile(path);
                }

                // 如果是 Stable Diffusion webui 的圖片，則直接開啟檔案
                else if (text.search(/^http:\/\/127\.0\.0\.1:\d+\/.*\?filename=([^&]+).*$/) === 0) {

                    // ex: http://127.0.0.1:7860/sd_extra_networks/thumb?filename=D%3A/ai/stable-diffusion-webui/models/Lora/aaa.png&mtime=1676408109.8893292

                    e.preventDefault();

                    const regex = /^http:\/\/127\.0\.0\.1:\d+\/.*\?filename=([^&]+).*$/;
                    const match = text.match(regex);
                    if (match) {
                        let path = decodeURIComponent(match[1]);
                        path = Lib.urlToPath(path);
                        await _fileLoad.loadFile(path);
                    }
                }

                // 如果是 discord 的圖片
                else if (text.indexOf("https://cdn.discordapp.com/attachments/") === 0) {

                    e.preventDefault();

                    const file = await downloadFileFromUrl(WebAPI.forwardGet(text));
                    if (file != null) {
                        const base64 = await Lib.readFileAsDataURL(file);
                        const extension = await Lib.getExtensionFromBase64(base64); // 取得副檔名
                        if (extension !== "") {
                            let path = await WV_File.Base64ToTempFile(base64, extension);
                            await reloadImageAfterDownload(path); // 下載檔案後，判斷是否需要重新載入圖片
                        }
                    }
                }

                // 本機的檔案
                else if ((text.indexOf("file://") === 0) && files.length > 0) {

                    let path = Lib.urlToPath(text); // 取得檔案路徑

                    await _fileLoad.loadDropFile([path]);
                    e.preventDefault();
                }

                // 網頁的圖片
                else if (text.search(/^((blob:)?http[s]?|file):[/][/]/) === 0 && files.length > 0) {

                    e.preventDefault();

                    // 瀏覽器提供 File 時會直接轉成 data URL，不會經過下方的網址下載檢查
                    if (files[0].size > maxImageFileSize) {
                        Toast.show(_i18n.t("msg.fileSizeExceededLimit"), 1000 * 3);
                        return;
                    }

                    const base64 = await Lib.readFileAsDataURL(files[0]);
                    const extension = await Lib.getExtensionFromBase64(base64); // 取得副檔名

                    if (extension !== "") {
                        const path = await WV_File.Base64ToTempFile(base64, extension);
                        await reloadImageAfterDownload(path); // 下載檔案後，判斷是否需要重新載入圖片
                    } else { // 檔案解析失敗的話，嘗試從網址下載

                        let path;
                        if (text.search(/^http[s]:[/][/]/) === 0) path = WebAPI.forwardGet(text);
                        else if (text.search(/^file:[/][/]/) === 0) path = WebAPI.getFile(Lib.urlToPath(text));
                        else path = text;

                        const file = await downloadFileFromUrl(path);
                        if (file != null) {
                            let base64 = await Lib.readFileAsDataURL(file);
                            let extension = await Lib.getExtensionFromBase64(base64); // 取得副檔名
                            if (extension !== "") {
                                let path = await WV_File.Base64ToTempFile(base64, extension);
                                await reloadImageAfterDownload(path); // 下載檔案後，判斷是否需要重新載入圖片
                            }
                        }
                        // Toast.show(i18n.t("msg.unsupportedFileTypes"), 1000 * 3); // 不支援的檔案類型
                    }

                }

                // 圖片 data URL（base64 或百分比編碼）
                else if (/^data:image\//i.test(text)) {
                    e.preventDefault();

                    // 每個位元組最多以三個字元（%XX）表示，先限制輸入以避免解碼過大的資料。
                    const comma = text.indexOf(",");
                    if (comma < 0) { return; }
                    if (text.length - comma - 1 > maxImageFileSize * 3) {
                        Toast.show(_i18n.t("msg.fileSizeExceededLimit"), 1000 * 3);
                        return;
                    }

                    let base64: string;
                    try {
                        // 交由瀏覽器解析 data URL，再統一轉成後端接受的 base64 格式。
                        const blob = await (await fetch(text)).blob();
                        if (blob.size > maxImageFileSize) {
                            Toast.show(_i18n.t("msg.fileSizeExceededLimit"), 1000 * 3);
                            return;
                        }
                        base64 = await Lib.readFileAsDataURL(blob);
                    } catch (error) {
                        console.error("無法解析圖片 data URL", error);
                        return;
                    }
                    const extension = await Lib.getExtensionFromBase64(base64); // 取得副檔名
                    if (extension !== "") {
                        let path = await WV_File.Base64ToTempFile(base64, extension);
                        if (path !== "false") {
                            await reloadImageAfterDownload(path); // 下載檔案後，判斷是否需要重新載入圖片
                        }
                    }
                }

                // 如果是超連結
                else if (text.search(/^http[s]:[/][/]/) === 0) {

                    e.preventDefault();

                    const file = await downloadFileFromUrl(WebAPI.forwardGet(text));
                    if (file != null) {
                        let base64 = await Lib.readFileAsDataURL(file);
                        let extension = await Lib.getExtensionFromBase64(base64); // 取得副檔名
                        if (extension !== "") {
                            let path = await WV_File.Base64ToTempFile(base64, extension);
                            await reloadImageAfterDownload(path); // 下載檔案後，判斷是否需要重新載入圖片
                        }
                    }
                }

                // 某些應用程式的檔案連結，例如vscode
                else if (textUrl.search(/^file:[/][/]/) === 0) {
                    e.preventDefault();
                    const path = Lib.urlToPath(textUrl);
                    await _fileLoad.loadFile(path);
                }

                // 本機的檔案
                else if ((text === "" || text.indexOf("file://") === 0) && files.length > 0) {
                    // 取得拖曳進來的檔案路徑
                    chrome.webview.postMessageWithAdditionalObjects("FilesDropped", files);
                    const arFile = await baseWindow.getDropPath();

                    if (arFile === undefined) { return; }
                    await _fileLoad.loadDropFile(arFile);
                    e.preventDefault();
                }
            }

            // ----------------

            // 如果點擊地圖超連結，就用瀏覽器打開
            baseWindow.onNewWindowRequested = (url: string) => {
				try {
					const mapUrl = new URL(url);
					if (mapUrl.protocol !== "https:") { return; }
					const hostname = mapUrl.hostname.toLowerCase();
					if (hostname === "maps.google.com" || hostname === "maps.google.com.tw" || hostname.endsWith(".google.com") ||
						hostname === "openstreetmap.org" || hostname.endsWith(".openstreetmap.org") ||
						hostname === "amap.com" || hostname.endsWith(".amap.com")) {
						WV_RunApp.OpenUrl(mapUrl.href);
					}
				} catch { }
            }

            // 按下右鍵時
            baseWindow.onRightClick = (x: number, y: number) => {
                // console.log(x, y);
                x = x / window.devicePixelRatio;
                y = y / window.devicePixelRatio;
                if (y <= 30) {
                    _mainMenu.showMenu(new MouseEvent("mouseup"), x, y);
                }
            }

        })();

        /** 從網址下載圖片；即使回應沒有 Content-Length，也依實際接收量套用大小上限 */
        async function downloadFileFromUrl(imageUrl: string): Promise<File | null> {
            const timeout = 20 * 1000; // 逾時
            // 判定不接受回應時要求中止 fetch，減少後續不必要的傳輸
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), timeout);

            _script.window.enabledLoading(true);

            try {
                const response = await fetch(imageUrl, { signal: controller.signal });

                // 判斷請求是否成功
                if (response.status !== 200) {
                    controller.abort();
                    Toast.show(_i18n.t("msg.fileDownloadFailed") + ` (code:${response.status})`, 1000 * 3); // 檔案下載失敗
                    return null;
                }

                // 有長度標頭時先拒絕；代理或分塊回應可能不提供 Content-Length
                const contentLength = response.headers.get("content-length");
                if (contentLength && parseInt(contentLength, 10) > maxImageFileSize) {
                    controller.abort();
                    Toast.show(_i18n.t("msg.fileSizeExceededLimit"), 1000 * 3); // 檔案大小超過限制
                    return null;
                }

                // 判斷檔案類型是否為圖片
                const contentType = response.headers.get("content-type");
                // console.log(contentType)
                if (!contentType || !contentType.startsWith("image/")) {
                    controller.abort();
                    Toast.show(_i18n.t("msg.unsupportedFileTypes"), 1000 * 3); // 不支援的檔案類型
                    return null;
                }

                const chunks: ArrayBuffer[] = [];
                let receivedBytes = 0;
                if (response.body === null) {
                    throw new Error("Response body is unavailable");
                }
                const reader = response.body.getReader();
                // 逐塊計數，避免缺失或不實的 Content-Length 讓超限內容完整進入記憶體
                while (true) {
                    const { done, value } = await reader.read();
                    if (done) { break; }
                    if (value.byteLength > maxImageFileSize - receivedBytes) {
                        controller.abort();
                        Toast.show(_i18n.t("msg.fileSizeExceededLimit"), 1000 * 3);
                        return null;
                    }
                    receivedBytes += value.byteLength;
                    // 保留此 chunk 的精確範圍，並符合 File 建構子要求的 BlobPart 型別
                    const chunk = new ArrayBuffer(value.byteLength);
                    new Uint8Array(chunk).set(value);
                    chunks.push(chunk);
                }

                const fileName = imageUrl.substring(imageUrl.lastIndexOf("/") + 1);
                return new File(chunks, fileName, { type: contentType });
            } catch (error) {
                Toast.show(_i18n.t("msg.fileDownloadFailed"), 1000 * 3); // 檔案下載失敗
                console.error(error);
                return null;
            } finally {
                clearTimeout(timeoutId);
                _script.window.enabledLoading(false);
            }
        }

        /**
         * 覆寫 onCreate (由C#呼叫)
         * @param json 
         */
        baseWindow.onCreate = async (json: AppInfo) => {

            baseWindow.appInfo = json;
            _startType = json.startType;

            _isQuickLook = false;

            if (json.quickLookRunType === 0) { // 一般啟動

                if (_firstRun === true) { // 首次開啟視窗

                    _firstRun = false;

                    initSetting(json.settingTxt); // 初始讀取設定
                    await initLastPosition(); // 初始 套用上次的視窗狀態與坐標
                    initLoad(json.args); // 初始 載入檔案           

                } else { // 單純開啟圖片(用於 單一執行個體)

                    WV_Window.ShowWindow(); // 顯示視窗
                    initLoad(json.args); // 初始載入檔案
                }
            }

            if (json.quickLookRunType !== 0) { // 快速預覽

                _msgbox.closeAll();
                initSetting(json.settingTxt); // 初始讀取設定

                let isKeyboardSpace = json.quickLookRunType === 1; // 按著空白鍵
                let isMouseMiddle = json.quickLookRunType === 2; // 按著滑鼠中鍵(滾輪)

                if ((isKeyboardSpace && _config.settings.quickLook.keyboardSpaceRun) ||
                    (isMouseMiddle && _config.settings.quickLook.mouseMiddleRun)) {
                    if (_startType == 4 || _startType == 5) { // 單純開啟圖片(用於 單一執行個體)
                        WV_Window.ShowWindow(); // 顯示視窗 
                        initLoad(json.args); // 初始載入檔案
                    } else {
                        _quickLookController?.abort();
                        const controller = _quickLookController = new AbortController();
                        _isQuickLook = true;
                        _fileShow.openNone(); // 避免卡在上一張圖片
                        await initQuickLookPosition(controller.signal); // 初始 快速啟動的坐標
                        // 定位期間可能已放開按鍵；不要再啟動檔案載入。
                        if (controller.signal.aborted) return;
                        initLoad(json.args, controller.signal); // 初始 載入檔案
                    }
                    checkDownKey();
                }
            }

            window.focus();

            setTimeout(() => { // 延遲執行，避免剛啟動視窗時，因被搶走焦點導致右鍵選單被關閉
                window.onblur = function () { // 視窗失去焦點
                    _menu.close(); // 關閉menu
                };
            }, 1000);
        }

        /**
         * 關閉 快速預覽 (由C#呼叫)
         */
        async function quickLookUp() {
            // 如果是單一執行個體，就不關閉視窗
            if (_startType === 2 || _startType === 3) {
                const closingController = _quickLookController;
                closingController?.abort();
                // 密碼視窗可能正等待 Promise；先取消並等待 archive 載入流程清理，避免下一次開啟永遠卡在 loading。
                await _fileLoad.cancelArchivePasswordInput();
                if (_quickLookController !== closingController) return;
                // QuickLook 只是隱藏視窗，不會觸發 FormClosed；隱藏前要先釋放 archive session，避免 7z 持續鎖住來源檔。
                await _fileLoad.leaveArchiveMode();
                // 等待清理期間可能已開始下一次預覽；舊的關閉流程不能把新視窗藏掉。
                if (_quickLookController !== closingController) return;
                _fileShow.openNone();
                _quickLookController = null;
                await WV_Window.Hide();
            }
            // console.log("關閉 快速預覽")
        }

        /** 
         * 初始 快速預覽的視窗坐標
         */
        async function initQuickLookPosition(signal: AbortSignal) {

            // 取得滑鼠所在的螢幕資訊
            const mousePosition = await WV_System.GetMousePosition();
            if (signal.aborted) return;
            const screen = await WV_System.GetScreenFromPoint(mousePosition[0], mousePosition[1]);
            if (signal.aborted) return;
            const screenX = screen[0];
            const screenY = screen[1];
            const screenW = screen[2];
            const screenH = screen[3];

            const rate = 0.8; // 全螢幕的 80%

            // 置中的坐標與size
            const width = screenW * rate;
            const height = screenH * rate;
            const left = screenX + ((screenW - width) / 2);
            const top = screenY + ((screenH - height) / 2);

            // 放開按鍵後不能讓仍在等待定位的 QuickLook 又把視窗顯示出來。
            if (signal.aborted) return;
            await WV_Window.ShowWindowAtPosition(left, top, width, height, "Normal"); // 顯示視窗
        }

        /** 
         * 初始 套用上次的視窗狀態與坐標
         */
        async function initLastPosition() {
            let txtPosition = _config.settings.position;
            if (txtPosition.left !== -9999) {
                if (txtPosition.windowState == "Maximized") {
                    await WV_Window.ShowWindowAtPosition(
                        txtPosition.left, txtPosition.top,
                        // 800 * window.devicePixelRatio, 600 * window.devicePixelRatio,
                        txtPosition.width, txtPosition.height,
                        "Maximized"
                    ); // 顯示視窗 
                } else if (txtPosition.windowState == "Normal") {
                    await WV_Window.ShowWindowAtPosition(
                        txtPosition.left, txtPosition.top,
                        txtPosition.width, txtPosition.height,
                        "Normal"
                    ); // 顯示視窗 
                } else {
                    await WV_Window.ShowWindow(); // 顯示視窗 
                    await WV_Window.SetSize(800 * window.devicePixelRatio, 600 * window.devicePixelRatio); // 初始化視窗大小
                }

            } else {

                await WV_Window.ShowWindow(); // 顯示視窗 
                await WV_Window.SetSize(800 * window.devicePixelRatio, 600 * window.devicePixelRatio); // 初始化視窗大小

            }
        }

        /** 
         * 初始 載入檔案
         */
        async function initLoad(args: string[], signal?: AbortSignal) {
            // 一般開檔不傳 signal；QuickLook 傳入同一個工作階段的取消訊號。
            if (signal?.aborted) return;
            _msgbox.closeAll(); // 關閉所有訊息視窗
            _menu.close();

            // 如果是長路經，路徑開頭會是「\\?\」，將其去除
            args = args.map(arg => arg.startsWith("\\\\?\\") ? arg.slice(4) : arg);

            if (args.length > 0 && args[0] === "none") {
                args.shift(); // 把陣列的第一個元素從其中刪除
            }

            // 解析多幀圖片
            if (args.length >= 2 && args[0] === "showFrames") {
                _script.window.enabledLoading(true);
                args.shift(); // 把陣列的第一個元素從其中刪除
                try {
                    const dirPath = await WebAPI.extractFrames(args[0]);
                    if (signal?.aborted !== true) {
                        _script.bulkView.show();
                        await _fileLoad.loadFile(dirPath, undefined, false, 0, signal); // 載入單張圖片
                    }
                } catch {
                    if (signal?.aborted) return;
                    _fileShow.openWelcome();
                    Toast.show(_i18n.t("msg.imageAnalysisFailed"), 1000 * 3); // 圖片解析失敗
                } finally {
                    _script.window.enabledLoading(false);
                }
                return;
            }

            if (args.length === 0) {
                _fileShow.openWelcome();

            } else if (args.length === 1) {
                if (args[0] === "") {
                    _fileShow.openWelcome();
                } else {
                    await _fileLoad.loadFile(args[0], undefined, false, 0, signal); // 載入單張圖片
                }

            } else {

                try {
                    const arPath = await WebAPI.Directory.getFiles2(args);
                    if (signal?.aborted) return;
                    await _fileLoad.loadFiles(arPath); // 載入多張圖片
                }
                catch (error) {
                    if (signal?.aborted) return;
                    // 多檔案來源解析失敗時不進入部分載入狀態，直接回到歡迎頁並提示使用者。
                    console.error("[MainWindow] 多檔案載入失敗。", error);
                    await _fileShow.openWelcome();
                    Toast.show(_i18n.t("msg.fileReadFailed", { message: getExceptionMessage(error) }), 1000 * 3);
                }

            }

            // 在圖片載入完成後，更新「用其他APP開啟檔案」的列表
            setTimeout(() => {
                _mainMenu.updateOtherAppList(undefined);
            }, 1000 * 2);
        }

        /** 
         * 初始 讀取設定
         */
        function initSetting(settingTxt: string) {
            const defaultToolbarCustomization = cloneToolbarCustomization(_config.settings.toolbarCustomization);
            let userSetting = {};
            try {
                userSetting = JSON.parse(settingTxt);
            } catch (e) { }
            $.extend(true, _config.settings, userSetting);
            restoreToolbarCustomization(_config.settings.toolbarCustomization, userSetting, defaultToolbarCustomization);
            applySetting(_config.settings, true);
        }

        /**
         * 再次檢查目前是否按著空白鍵或滑鼠中鍵
         */
        async function checkDownKey() {
            const json = JSON.parse(await WV_System.GetDownKey());
            const keyboardSpaceRun = _config.settings.quickLook.keyboardSpaceRun;
            const mouseMiddleRun = _config.settings.quickLook.mouseMiddleRun;
            if ((json.isKeyboardSpace && keyboardSpaceRun) || (json.isMouseMiddle && mouseMiddleRun)) {

            } else {
                quickLookUp(); // 關閉 快速預覽
            }
        }

        /**
         * 目前是否為快速預覽
         */
        function getIsQuickLook() {
            return _isQuickLook;
        }

        /**
         * 更新元素顯示或隱藏
         * <div show-not="img,txt,"> 表示在img或txt的狀態下，不顯示此元素
         * <div show-only="img,txt,"> 表示僅在img或txt的狀態下，顯示此元素
         * 結尾一定要「,」
         */
        function updateDomVisibility() {

            const bodyShowType = document.body.getAttribute("showType");
            if (bodyShowType === null) { return; }

            function getShowType(dom: Element) {
                while (true) { // 取得 bulkView-item 的 data-path
                    const showType = dom.getAttribute("showType");
                    if (showType !== null && showType !== "") {
                        return showType;
                    }
                    if (dom === document.body) { break; }
                    dom = dom.parentNode as HTMLElement; // 往往上層找
                }
                return bodyShowType;
            }

            let arDom = document.querySelectorAll(`[show-not]`);
            for (let i = 0; i < arDom.length; i++) {
                const dom = arDom[i];
                let showType = getShowType(dom);
                if (dom.getAttribute("show-not")?.indexOf(showType + ",") !== -1) {
                    dom.classList.add("js-showType-none");
                } else {
                    dom.classList.remove("js-showType-none");
                }
            }

            arDom = document.querySelectorAll(`[show-only]`);
            for (let i = 0; i < arDom.length; i++) {
                const dom = arDom[i];
                let showType = getShowType(dom);
                if (dom.getAttribute("show-only")?.indexOf(showType + ",") !== -1) {
                    dom.classList.remove("js-showType-none");
                } else {
                    dom.classList.add("js-showType-none");
                }
            }
        }

        /**
         * 套用設定
         * @param settings 
         * @param isStart 是否為第一次呼叫
         */
        function applySetting(settings: any, isStart = false) {

            const cssRoot = document.body;

            _config.settings = settings;

            // -----------

            // 視窗樣式
            baseWindow.setWindowAttribute(_config.settings.theme.windowStyle);

            // -----------

            // 語言
            const lang = _script.window.getLang();
            _i18n.setLang(lang);

            // -----------

            const tiefseeviewImageRendering = Number(_config.settings["image"]["tiefseeviewImageRendering"]); // 設定 圖片的渲染模式
            _fileShow.tiefseeview.setRendering(tiefseeviewImageRendering);

            // 影片播放設定
            _fileShow.videoToolbar.setSettings(
                _config.settings.video.muted,
                _config.settings.video.volume,
                _config.settings.video.playbackRate);

            // 使用格子背景
            cssRoot.setAttribute("checkerboard-background", _config.settings.other.checkerboardBackground ? "true" : "false");

            _fileShow.tiefseeview.enableTouchpadGestures(
                _config.settings.other.enableTouchpadGestures); // 啟用觸控板手勢

            // -----------

            baseWindow.setZoomFactor(_config.settings["theme"]["zoomFactor"]); // 視窗縮放
            cssRoot.style.setProperty("--svgWeight", _config.settings["theme"]["svgWeight"]); // 圖示粗細

            // document.body.style.fontWeight = config.settings["theme"]["fontWeight"]; // 文字粗細
            const fontWeight = Number.parseInt(_config.settings["theme"]["fontWeight"]);
            const fontWeightBole = Number.parseInt(_config.settings["theme"]["fontWeight"]) + 200;
            cssRoot.style.setProperty("--fontWeight", fontWeight.toString()); // 文字粗細(一般)
            cssRoot.style.setProperty("--fontWeightBold", fontWeightBole.toString()); // 文字粗細(粗體)

            // -----------

            _mainToolbar.setEnabled(_config.settings.layout.mainToolbarEnabled); // 工具列
            _mainToolbar.applyCustomization(_config.settings.toolbarCustomization); // 工具列與標題列項目

            _mainFileList.setEnabled(_config.settings.layout.fileListEnabled); // 檔案預覽視窗
            _mainFileList.setShowNo(_config.settings.layout.fileListShowNo);
            _mainFileList.setShowName(_config.settings.layout.fileListShowName);
            if (isStart) { _mainFileList.setItemWidth(_config.settings.layout.fileListShowWidth); }

            _mainDirList.setEnabled(_config.settings.layout.dirListEnabled); // 資料夾預覽視窗
            _mainDirList.setShowNo(_config.settings.layout.dirListShowNo);
            _mainDirList.setShowName(_config.settings.layout.dirListShowName);
            _mainDirList.setImgNumber(_config.settings.layout.dirListImgNumber);
            if (isStart) { _mainDirList.setItemWidth(_config.settings.layout.dirListShowWidth); }

            _informationPanel.setEnabled(_config.settings.layout.mainExifEnabled); // 詳細資料視窗
            if (isStart) { _informationPanel.setItemWidth(_config.settings.layout.mainExifShowWidth); }
            cssRoot.style.setProperty("--mainExifMaxLine", _config.settings.layout.mainExifMaxLine + ""); // 顯示的最大行數(1~1000)
            _informationPanel.setHorizontal(_config.settings.layout.mainExifHorizontal); // 寬度足夠時，橫向排列
            _informationPanel.setRelatedFilesEnabled(_config.settings.layout.relatedFilesEnabled); // 顯示相關檔案
            _informationPanel.setMapProvider(_config.settings.layout.mainExifMapProvider); // GPS 地圖來源

            // -----------

            // 大型切換按鈕
            _largeBtn.setShowType(_config.settings.layout.largeBtn);
            const largeBtnSize = _config.settings.layout.largeBtnSize;
            cssRoot.style.setProperty("--largeBtnSize", `${Number.isFinite(largeBtnSize) ? Math.max(50, Math.min(9999, Math.floor(largeBtnSize))) : 60}px`);

            // -----------

            // 大量瀏覽模式一頁顯示的圖片數量
            _bulkView.setImgMaxCount(_config.settings.bulkView.imgMaxCount);

            // -----------

            // 圖片面積大於這個數值的平方，就禁用高品質縮放
            let imageArea = Number(_config.settings.advanced.highQualityLimit);
            if (imageArea == -1) { imageArea = 999999; }
            imageArea = imageArea * imageArea;
            _fileShow.tiefseeview.setEventHighQualityLimit(() => { return imageArea; })

            // 銳化圖片
            _fileShow.tiefseeview.setSharpenValue(_config.settings.image.sharpenValue);

            // -----------

            // 套用顏色
            cssRoot.style.setProperty("--window-border-radius", _config.settings.theme["--window-border-radius"] + "px");
            initColor("--color-window-background", true);
            initColor("--color-window-border", true);
            initColor("--color-white");
            initColor("--color-black");
            initColor("--color-blue");
            const isDarkBackground = Lib.isDarkBackground(_config.settings.theme["--color-window-background"]);
            cssRoot.style.setProperty("--button-hover-bg", `var(--color-white${isDarkBackground ? 10 : 5})`);
            cssRoot.style.setProperty("--button-selected-bg", `var(--color-white${isDarkBackground ? 15 : 10})`);
            cssRoot.style.setProperty("--button-pressed-bg", `var(--color-white${isDarkBackground ? 20 : 15})`);
            cssRoot.style.setProperty("--filled-button-bg", `var(--color-white${isDarkBackground ? 20 : 10})`);
            cssRoot.style.setProperty("--filled-button-hover-bg", `var(--color-white${isDarkBackground ? 25 : 15})`);
            cssRoot.style.setProperty("--filled-button-pressed-bg", `var(--color-white${isDarkBackground ? 30 : 20})`);
            // initColor("--color-grey");
            function initColor(name: string, opacity: boolean = false) {
                // @ts-ignore
                const c = _config.settings.theme[name];

                if (opacity) {
                    cssRoot.style.setProperty(name, `rgba(${c.r}, ${c.g}, ${c.b}, ${c.a} )`);
                } else {
                    for (let i = 1; i < 9; i++) {
                        cssRoot.style.setProperty(name + `${i}0`, `rgba(${c.r}, ${c.g}, ${c.b}, ${(i / 10)} )`)
                    }
                    cssRoot.style.setProperty(name + `5`, `rgba(${c.r}, ${c.g}, ${c.b}, 0.05 )`);
                    cssRoot.style.setProperty(name + `15`, `rgba(${c.r}, ${c.g}, ${c.b}, 0.15 )`);
                    cssRoot.style.setProperty(name + `25`, `rgba(${c.r}, ${c.g}, ${c.b}, 0.25 )`);
                    cssRoot.style.setProperty(name, `rgba(${c.r}, ${c.g}, ${c.b}, 1 )`);
                }
            }

            _fileShow.iframes.setTheme();

            // ---------------

            // 設定顯示面板的順序
            const dirPanel = document.querySelector(".main-L") as HTMLElement;
            const filePanel = document.querySelector(".main-L2") as HTMLElement;
            const imagePanel = document.querySelector(".main-V") as HTMLElement;
            const infoPanel = document.querySelector(".main-R") as HTMLElement;
            let dirPanelOrder = _config.settings.layout.dirPanelOrder;
            let filePanelOrder = _config.settings.layout.filePanelOrder;
            let imagePanelOrder = _config.settings.layout.imagePanelOrder;
            let infoPanelOrder = _config.settings.layout.infoPanelOrder;
            // 如果有重複或缺漏，就初始化設定值
            const arOrder = [dirPanelOrder, filePanelOrder, imagePanelOrder, infoPanelOrder];
            if ((arOrder.includes(0) && arOrder.includes(1) &&
                arOrder.includes(2) && arOrder.includes(3)) === false) {
                dirPanelOrder = 0;
                filePanelOrder = 1;
                imagePanelOrder = 2;
                infoPanelOrder = 3;
            }
            dirPanel.style.order = dirPanelOrder.toString();
            filePanel.style.order = filePanelOrder.toString();
            imagePanel.style.order = imagePanelOrder.toString();
            infoPanel.style.order = infoPanelOrder.toString();
            dirPanel.dataset.panelSide = dirPanelOrder > imagePanelOrder ? "right" : "left";
            filePanel.dataset.panelSide = filePanelOrder > imagePanelOrder ? "right" : "left";
            updatePanelDividers();
            // 更新拖曳條的位置
            _mainFileList.dragbar.setType((filePanelOrder > imagePanelOrder) ? "left" : "right");
            _mainDirList.dragbar.setType((dirPanelOrder > imagePanelOrder) ? "left" : "right");
            _informationPanel.dragbar.setType((infoPanelOrder > imagePanelOrder) ? "left" : "right");
        }

        /**
         * 儲存 setting.json
         */
        async function saveSetting() {

            // 視窗目前的狀態
            _config.settings.position.left = baseWindow.left;
            _config.settings.position.top = baseWindow.top;
            // config.settings.position.width = baseWindow.width;
            // config.settings.position.height = baseWindow.height;
            _config.settings.position.windowState = baseWindow.windowState;

            // 儲存 setting.json
            let s = JSON.stringify(_config.settings, null, "\t");
            let path = await WV_Window.GetAppDataPath(); // 程式的暫存資料夾
            path = Lib.combine([path, "Setting.json"]);
            await WV_File.SetText(path, s);
        }

    }
}
