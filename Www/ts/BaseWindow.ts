import { Lib } from "./Lib";
import { Throttle } from "./Throttle";

declare global {

    var chrome: any;
    var WV_Window: WV_Window;
    var WV_Directory: WV_Directory;
    var WV_File: WV_File;
    var WV_Path: WV_Path;
    var WV_System: WV_System;
    var WV_RunApp: WV_RunApp;
    var WV_Image: WV_Image;
    var WV_Favorites: WV_Favorites;
    var WindowBridge: WV_Window;
    var DirectoryBridge: WV_Directory;
    var FileBridge: WV_File;
    var PathBridge: WV_Path;
    var SystemBridge: WV_System;
    var RunAppBridge: WV_RunApp;
    var ImageBridge: WV_Image;

    var PORT: string;
    var APIURL: string;

    var _dropPath: string[] | undefined;

    /** 網頁的縮放比例，預設值 1.0 */
    var zoomFactor: number;

    var baseWindow: BaseWindow;
}

const WV2 = chrome.webview.hostObjects;
window.WV_Window = WV2.WV_Window;
window.WV_Directory = WV2.WV_Directory;
window.WV_File = WV2.WV_File;
window.WV_Path = WV2.WV_Path;
window.WV_System = WV2.WV_System;
window.WV_RunApp = WV2.WV_RunApp;
window.WV_Image = WV2.WV_Image;
window.WV_Favorites = WV2.WV_Favorites;
window.WindowBridge = WV2.WindowBridge;
window.DirectoryBridge = WV2.DirectoryBridge;
window.FileBridge = WV2.FileBridge;
window.PathBridge = WV2.PathBridge;
window.SystemBridge = WV2.SystemBridge;
window.RunAppBridge = WV2.RunAppBridge;
window.ImageBridge = WV2.ImageBridge;
window.PORT = location.hash.replace("#", "");
window.APIURL = "http://127.0.0.1:" + PORT; // api 網址

window._dropPath = undefined;


class BaseWindow {

    public domWindow: HTMLDivElement;
    public btnNormal: HTMLDivElement;
    public btnMinimized: HTMLDivElement;
    public btnMaximized: HTMLDivElement;
    public btnClose: HTMLDivElement;
    public domTitlebarText: HTMLDivElement;

    public appInfo: AppInfo = undefined as any;

    public topMost: boolean = false;
    public left: number = 0;
    public top: number = 0;
    public width: number = 0;
    public height: number = 0;
    public zoomFactor: number = 1;

    public windowState: ("Maximized" | "Minimized" | "Normal") = "Normal";

    public closingEvents: (() => void)[] = []; // 關閉視窗時執行的 function
    public sizeChangeEvents: (() => void)[] = []; // sizeChange 時執行的 function
    public fileWatcherEvents: ((data: FileWatcherData[]) => void)[] = []; // 檔案發生變化時時執行的 function
    public touchDrop = new TouchDrop(this);
    /** 原生 WebView2 bounds 改變時重新計算邊緣內縮。 */
    public onWebViewPixelSizeChanged: () => void = () => { };

    public get windowId(): string {
        if (this.appInfo?.windowId) {
            return this.appInfo.windowId;
        }
        throw new Error("windowId 尚未初始化。");
    }

    constructor() {

        const _domWindow = document.querySelector(".window") as HTMLDivElement;
        const _btnNormal = document.querySelector(".titlebar-toolbar-normal") as HTMLDivElement;
        const _btnMinimized = document.querySelector(".titlebar-toolbar-minimized") as HTMLDivElement;
        const _btnMaximized = document.querySelector(".titlebar-toolbar-maximized") as HTMLDivElement;
        const _btnClose = document.querySelector(".titlebar-toolbar-close") as HTMLDivElement;
        const _domTitlebarText = document.querySelector(".titlebar-text") as HTMLDivElement;

        this.domWindow = _domWindow;
        this.btnNormal = _btnNormal;
        this.btnMinimized = _btnMinimized;
        this.btnMaximized = _btnMaximized;
        this.btnClose = _btnClose;
        this.domTitlebarText = _domTitlebarText;

        // 比對原生 WebView2 與網頁的實體尺寸，分別計算右邊和下邊的內縮。
        let resolutionQuery: MediaQueryList | undefined;
        let revision = 0;
        let timer: number | undefined;
        let inFlight = false;
        let disposed = false;
        const updatePhysicalInset = () => {
            if (disposed) { return; }
            const request = ++revision;
            window.clearTimeout(timer);
            // 最小化時原生 client 縮成圖示尺寸，不能拿來計算 WebView 的裁切。
            // 遞增 revision 也會讓最小化前尚未完成的讀取結果失效。
            if (this.windowState === "Minimized") { return; }
            const dpr = window.devicePixelRatio || 1;
            // 等待原生尺寸穩定期間採用保守值；這仍不是所有環境的保證。
            const fallbackPixels = 1 + Math.ceil(dpr);
            _domWindow.style.setProperty("--window-physical-inset-x", `${fallbackPixels / dpr}px`);
            _domWindow.style.setProperty("--window-physical-inset-y", `${fallbackPixels / dpr}px`);
            const readSize = async (attempt: number) => {
                if (disposed || request !== revision) { return; }
                if (inFlight) { return; }
                inFlight = true;
                let retry = false;
                try {
                    const before = document.body.getBoundingClientRect();
                    const native: { width: number; height: number; rightClip: number; bottomClip: number; dpi: number } = JSON.parse(await WV_Window.GetWebViewPixelSize());
                    const after = document.body.getBoundingClientRect();
                    if (disposed || request !== revision) { return; }
                    if (dpr !== window.devicePixelRatio || before.width !== after.width || before.height !== after.height) {
                        retry = true;
                        return;
                    }
                    // 圓角視窗的 100% 特例依螢幕 DPI 判斷，不受網頁縮放影響。
                    _domWindow.toggleAttribute("data-screen-dpi-100", native.dpi === 96);
                    const extraX = Math.round(after.width * dpr) - native.width;
                    const extraY = Math.round(after.height * dpr) - native.height;
                    // 表面超出控制項的部分及控制項超出窗體 client 的部分分開計算。
                    // 基本 1px 是既有對齊／系統邊框的保守補償，不是所有環境的保證。
                    if (native.width > 0 && extraX >= 0 && extraX < native.width && native.rightClip >= 0 && native.rightClip <= native.width) {
                        _domWindow.style.setProperty("--window-physical-inset-x", `${(Math.max(1, native.rightClip) + extraX) / dpr}px`);
                    } else {
                        retry = true;
                    }
                    if (native.height > 0 && extraY >= 0 && extraY < native.height && native.bottomClip >= 0 && native.bottomClip <= native.height) {
                        _domWindow.style.setProperty("--window-physical-inset-y", `${(Math.max(1, native.bottomClip) + extraY) / dpr}px`);
                    } else {
                        retry = true;
                    }
                } catch (error) {
                    console.warn("Unable to calculate window inset", error);
                    retry = true;
                } finally {
                    inFlight = false;
                    if (!disposed && request !== revision) {
                        updatePhysicalInset();
                    } else if (!disposed && retry && attempt < 2) {
                        timer = window.setTimeout(() => { void readSize(attempt + 1); }, 200 * (attempt + 1));
                    }
                }
            };
            timer = window.setTimeout(() => { void readSize(0); }, 80);
        };
        const updateResolution = () => {
            resolutionQuery?.removeEventListener("change", updateResolution);
            resolutionQuery = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
            resolutionQuery.addEventListener("change", updateResolution);
            updatePhysicalInset();
        };
        this.onWebViewPixelSizeChanged = updatePhysicalInset;
        window.addEventListener("resize", updatePhysicalInset);
        window.addEventListener("pagehide", (event) => {
            if (event.persisted) { return; }
            disposed = true;
            window.clearTimeout(timer);
            resolutionQuery?.removeEventListener("change", updateResolution);
        });
        updateResolution();

        (async () => {
            // 判斷目前的狀態是視窗化還是最大化
            this.windowState = await WV_Window.WindowState;
            this.updateWindowState();
        })()

        _btnNormal?.addEventListener("click", async e => {
            this.normal();
        });
        _btnMinimized?.addEventListener("click", async e => {
            this.minimized();
        });
        _btnMaximized?.addEventListener("click", async e => {
            this.maximized();
        });
        _btnClose?.addEventListener("click", async e => {
            this.close();
        });

        // double click 最大化或視窗化
        Lib.addEventDblclick(_domTitlebarText, async () => { // 標題列
            const WindowState = this.windowState;
            if (WindowState === "Maximized") {
                this.normal();
            } else {
                setTimeout(() => {
                    this.maximized();
                }, 50);
            }
        });

        // 禁止頁面縮放
        _domWindow.addEventListener("wheel", (e: WheelEvent) => {
            if (e.ctrlKey === true) {
                e.preventDefault();
            }
        }, true);
        _domWindow.addEventListener("touchstart", (e) => {
            if (e.touches.length > 1) { // 多指
                e.preventDefault();
            }
        }, false);

        // 註冊視窗邊框拖曳
        windowBorder(<HTMLDivElement>document.querySelector(".window-CT"), "CT"); // 上
        windowBorder(<HTMLDivElement>document.querySelector(".window-RC"), "RC"); // 右
        windowBorder(<HTMLDivElement>document.querySelector(".window-CB"), "CB"); // 下
        windowBorder(<HTMLDivElement>document.querySelector(".window-LC"), "LC"); // 左
        windowBorder(<HTMLDivElement>document.querySelector(".window-LT"), "LT"); // 左上
        windowBorder(<HTMLDivElement>document.querySelector(".window-RT"), "RT"); // 右上
        windowBorder(<HTMLDivElement>document.querySelector(".window-LB"), "LB"); // 左下
        windowBorder(<HTMLDivElement>document.querySelector(".window-RB"), "RB"); // 右下
        // windowBorder(<HTMLDivElement>document.querySelector(".window-titlebar .titlebar-text"), "move");


        function windowBorder(dom: HTMLDivElement, type: ("CT" | "RC" | "CB" | "LC" | "LT" | "RT" | "LB" | "RB" | "move")) {
            dom.addEventListener("mousedown", async (e) => {
                if (e.button === 0) { // 滑鼠左鍵
                    await WV_Window.WindowDrag(type);
                }
            });

            dom.addEventListener("touchstart", async (e) => {
                // await WV_Window.WindowDrag(_type);
                // window.chrome.webview.hostObjects.sync.WV_Window.WindowDrag(_type);
                // e.preventDefault();
                // e.stopPropagation();
            });
            dom.addEventListener("touchstart", async (e) => {
                baseWindow.touchDrop.start(dom, e, type);
            });
        }
    }

    public static init() {
        window.baseWindow = new BaseWindow();
    }

    /**
     * 取得拖曳進來的檔案路徑
     */
    public async getDropPath() {

        // 觸發拖曳檔案後，C#會修改全域變數 _dropPath
        let dropPath: string[] | undefined = undefined;
        for (let i = 0; i < 100; i++) {
            if (_dropPath !== undefined) {
                dropPath = _dropPath;
                break;
            }
            await Lib.sleep(10);
        }
        _dropPath = undefined;
        return dropPath;
    }

    /**
     * 設定視窗標題
     * @param text 視窗標題文字
     * @param title 標題列的 title 屬性文字
     * @param parts 標題列的額外部分，包括 context 和 name
     */
    public async setTitle(text: string, title?: string, parts?: { context: string; name: string }) {
        WV_Window.Text = text;
        if (typeof title !== "string" || title === "") {
            title = "";
        }
        const name = document.createElement("span");
        name.className = "titlebar-name";
        name.textContent = parts?.name ?? text;
        this.domTitlebarText.replaceChildren();
        this.domTitlebarText.title = title;
        this.domTitlebarText.setAttribute("aria-label", parts ? `${parts.context} ${parts.name}` : text);
        if (parts) {
            const context = document.createElement("span");
            context.className = "titlebar-context";
            context.textContent = parts.context;
            const separator = document.createElement("span");
            separator.className = "titlebar-separator";
            separator.setAttribute("aria-hidden", "true");
            this.domTitlebarText.append(context, separator);
        }
        this.domTitlebarText.append(name);
    }

    /**
     * 關閉視窗
     */
    public async close() {
        let isClose = true;
        for (let i = 0; i < this.closingEvents.length; i++) {
            let val: any = await this.closingEvents[i]();
            if (val === false) { isClose = false; }
        }
        if (isClose) { // 只要其中一個 closingEvents return false，就不關閉視窗
            WV_Window.Close();
        }
    }

    /**
     * 設定縮放倍率，預設 1.0
     */
    public setZoomFactor(d: number) {
        this.zoomFactor = d;
        WV_Window.SetZoomFactor(d);
        window.zoomFactor = d;
    }

    /** 最大化 */
    public maximized() {
        WV_Window.WindowState = "Maximized";
        this.updateWindowState();
    }

    /** 最小化 */
    public minimized() {
        WV_Window.WindowState = "Minimized";
    }

    /** 視窗化 */
    public normal() {
        WV_Window.WindowState = "Normal";
        this.updateWindowState();
    }

    private _isInitWindowAttribute = false; // 避免重複套用視窗效果
    /**  套用 套用視窗效果  */
    public async setWindowAttribute(type: string) {
        if (this._isInitWindowAttribute) { return; }

        if (baseWindow.appInfo.isWin11) {

            if (type === "none") {
                await WV_Window.WindowRoundedCorners(false);
                this.domWindow?.classList.remove("windowRoundedCorners");
            }
            else {
                await WV_Window.WindowRoundedCorners(true);
                this.domWindow?.classList.add("windowRoundedCorners");
            }

            await WV_Window.WindowStyle(type);

        } else {
            await WV_Window.WindowStyle(type);
            this._isInitWindowAttribute = true;
        }

    }

    /** 視窗化或最大化時，標題列右邊的按鈕 */
    private updateWindowState() {
        // 最小化不是新的版面狀態，保留還原前的最大化樣式。
        if (this.windowState === "Minimized") { return; }
        if (this.windowState === "Maximized") {
            this.domWindow?.classList.add("maximized");
            this.btnNormal.style.display = "flex";
            this.btnMaximized.style.display = "none";
        } else {
            this.domWindow?.classList.remove("maximized");
            this.btnNormal.style.display = "none";
            this.btnMaximized.style.display = "flex";
        }
    }

    /**
     * 由C#主動呼叫。建立視窗時，必須覆寫此函數
     * @param jsonTxt 
     */
    public onCreate(json: AppInfo) {
        this.appInfo = json;
        WV_Window.ShowWindow(); //顯示視窗 
    }

    /**
     * 由C#主動呼叫。視窗改變大小時
     */
    public async onSizeChanged(left: number, top: number, width: number, height: number, windowState: ("Maximized" | "Minimized" | "Normal")) {
        this.left = left;
        this.top = top;
        this.width = width;
        this.height = height;
        this.windowState = windowState;

        this.onWebViewPixelSizeChanged();
        this.updateWindowState();

        for (let i = 0; i < this.sizeChangeEvents.length; i++) {
            await this.sizeChangeEvents[i]();
        }
    }

    /**
     * 由C#主動呼叫。視窗移動
     */
    public onMove(left: number, top: number, width: number, height: number, windowState: ("Maximized" | "Minimized" | "Normal")) {
        this.left = left;
        this.top = top;
        this.width = width;
        this.height = height;
        this.windowState = windowState;
    }

    /**
     * 由C#主動呼叫。檔案發生變化時
     */
    public async onFileWatcher(arData: FileWatcherData[]) {
        for (let i = 0; i < this.fileWatcherEvents.length; i++) {
            const newArDate = arData.map(a => { return { ...a } }); // 複製一個新的陣列(避免被修改)
            await this.fileWatcherEvents[i](newArDate);
        }
    }

    /**
     * 由C#主動呼叫。按下右鍵時。必要時覆寫此函數
     */
    public onRightClick(x: number, y: number) {
        //console.log(x, y);
    }

    /**
     * 由C#主動呼叫。wewbview2新建視窗時呼叫。必要時覆寫此函數
     * @param url 
     */
    public onNewWindowRequested(url: string) {
        console.log("onNewWindowRequested：" + url)
    }

    /*public VisibleChanged() {
        console.log("VisibleChanged");
    }
    public FormClosing() {
         console.log("FormClosing");
    }*/
}

/**
 * 讓觸控也能拖曳視窗
 */
class TouchDrop {

    public start;

    constructor(baseWindow: BaseWindow) {
        this.start = start;

        let _tempTouchX = 0; // 觸控的坐標
        let _tempTouchY = 0;
        let _tempTouchWindowX = 0; // 視窗的坐標
        let _tempTouchWindowY = 0;
        let _tempTouchWindowW = 0; // 視窗的size
        let _tempTouchWindowH = 0;
        let _tempStart = false; // 是否開始執行了

        const _touchMoveThrottle = new Throttle(20); // 節流

        /**
         * 
         * @param dom 
         */
        function start(dom: HTMLElement, e: TouchEvent, type: ("CT" | "RC" | "CB" | "LC" | "LT" | "RT" | "LB" | "RB" | "move")) {

            touchstart(e);
            // _dom.addEventListener("touchstart", touchstart);

            async function touchstart(e: TouchEvent) {
                // e.preventDefault();
                // e.stopPropagation();

                if (baseWindow.windowState !== "Normal") { return; } // 不是視窗化的話
                if (e.changedTouches.length !== 1) { // 觸控點不是一個的話
                    end();
                    return;
                }

                dom.addEventListener("touchmove", touchmove);
                dom.addEventListener("touchend", touchend);

                _tempTouchX = e.changedTouches[0].screenX;
                _tempTouchY = e.changedTouches[0].screenY;
                _tempTouchWindowX = baseWindow.left;
                _tempTouchWindowY = baseWindow.top;
                _tempTouchWindowW = baseWindow.width;
                _tempTouchWindowH = baseWindow.height;
                _tempStart = true;
            }

            async function touchmove(e: TouchEvent) {
                if (_tempStart !== true) { return; }
                if (e.changedTouches.length !== 1) { // 觸控點不是一個的話
                    end();
                    return;
                }

                let x = e.changedTouches[0].screenX - _tempTouchX;
                let y = e.changedTouches[0].screenY - _tempTouchY;

                _touchMoveThrottle.run = async () => {

                    if (type === "move") {
                        await WV_Window.SetPosition(_tempTouchWindowX + x, _tempTouchWindowY + y)
                        _tempTouchWindowX = _tempTouchWindowX + x;
                        _tempTouchWindowY = _tempTouchWindowY + y;
                    }
                    else if (type === "RB") { // 右下
                        await WV_Window.SetSize(_tempTouchWindowW + x, _tempTouchWindowH + y);
                    }
                    else if (type === "CB") { // 下
                        await WV_Window.SetSize(_tempTouchWindowW, _tempTouchWindowH + y);
                    }
                    else if (type === "RC") { // 右
                        await WV_Window.SetSize(_tempTouchWindowW + x, _tempTouchWindowH);
                    }
                    else if (type === "CT") { // 上
                        await WV_Window.SetSize(_tempTouchWindowW, _tempTouchWindowH - y);
                        await WV_Window.SetPosition(_tempTouchWindowX, _tempTouchWindowY + y);
                        _tempTouchWindowY = _tempTouchWindowY + y;
                        _tempTouchWindowH = _tempTouchWindowH - y;
                    }
                    else if (type === "LC") { // 左
                        await WV_Window.SetSize(_tempTouchWindowW - x, _tempTouchWindowH);
                        await WV_Window.SetPosition(_tempTouchWindowX + x, _tempTouchWindowY);
                        _tempTouchWindowX = _tempTouchWindowX + x;
                        _tempTouchWindowW = _tempTouchWindowW - x;
                    }
                    else if (type === "LT") { // 左上
                        await WV_Window.SetSize(_tempTouchWindowW - x, _tempTouchWindowH - y);
                        await WV_Window.SetPosition(_tempTouchWindowX + x, _tempTouchWindowY + y);
                        _tempTouchWindowX = _tempTouchWindowX + x;
                        _tempTouchWindowY = _tempTouchWindowY + y;
                        _tempTouchWindowW = _tempTouchWindowW - x;
                        _tempTouchWindowH = _tempTouchWindowH - y;
                    }
                    else if (type === "LB") { // 左下
                        await WV_Window.SetSize(_tempTouchWindowW - x, _tempTouchWindowH + y);
                        await WV_Window.SetPosition(_tempTouchWindowX + x, _tempTouchWindowY);
                        _tempTouchWindowX = _tempTouchWindowX + x;
                        _tempTouchWindowW = _tempTouchWindowW - x;
                    }
                    else if (type === "RT") { // 右上
                        await WV_Window.SetSize(_tempTouchWindowW + x, _tempTouchWindowH - y);
                        await WV_Window.SetPosition(_tempTouchWindowX, _tempTouchWindowY + y);
                        _tempTouchWindowY = _tempTouchWindowY + y;
                        _tempTouchWindowH = _tempTouchWindowH - y;
                    }

                }
            }

            async function touchend(e: TouchEvent) {
                end();
            }

            // 結束拖曳，並釋放註冊的事件
            function end() {
                _tempStart = false;
                dom.removeEventListener("touchmove", touchmove);
                dom.removeEventListener("touchend", touchend);
            }
        }
    }

}


export { BaseWindow };
