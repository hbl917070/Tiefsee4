import { MainWindow } from "./MainWindow";
import { Iframes } from "./Iframes";
import { Tiefseeview, TiefseeviewAlignType, TiefseeviewUrlImageSource, TiefseeviewZoomType } from "../Tiefseeview";
import { GroupType } from "../Config";
import { ToolbarInfoName, toolbarInfoKeys } from "../Toolbar/ToolbarDefinitions";
import { WebAPI } from "../WebAPI";
import { Lib } from "../Lib";
import { VideoToolbar } from "./VideoToolbar";
import { TiefseeviewWebGPUUnsupportedError } from "../Tiefseeview/TiefseeviewLanczosRenderer";
import { isRenderDiagnosticsEnabled } from "../Tiefseeview/TiefseeviewDiagnostics";
import type { BulkViewStartupPreview } from "./BulkView";
import { isSameFileRef } from "../Archive/ArchiveTypes";

export class FileShow {

    public openImage;
    /** 直接顯示不需 materialize 的 archive 通用 icon，但沿用 entry metadata。 */
    public openIconImage;
    /** 直接顯示固定錯誤圖片，不經過檔案類型與檔案 icon 判斷。 */
    public openErrorImage;
    public openVideo;
    public openPdf;
    public openTxt;
    public openWelcome;
    public openNone;
    public openBulkView;
    public getIsLoaded;
    public getGroupType;
    public videoToolbar;
    public cancelPendingLoad: () => void;

    public tiefseeview;
    public dom_imgview;

    public iframes;

    constructor(M: MainWindow) {

        const _domImgview = document.querySelector("#mView-tiefseeview") as HTMLDivElement;
        const _domMotionPhotoToggle = document.querySelector(".video-toolbar-motion-photo") as HTMLButtonElement;
        const _domVideoToolbar = document.querySelector("#video-toolbar") as HTMLElement;
        const _tiefseeview: Tiefseeview = new Tiefseeview(_domImgview);
        const _domVideo = _tiefseeview.domTiefseeview.querySelector(".view-video") as HTMLVideoElement;
        const _videoToolbar = new VideoToolbar(M);
        const _iframes = new Iframes(M);
        var _isLoaded = true;
        let viewLoadRevision = 0;
        /** 目前顯示的類型 */
        var _groupType = GroupType.none;
        let _motionPhotoFileInfo: FileInfo2 | null = null;
        let activeVideoErrorRevision: number | null = null;

        _domVideo.addEventListener("error", () => {
            if (_groupType !== GroupType.video || activeVideoErrorRevision !== viewLoadRevision) return;
            const error = _domVideo.error;
            console.warn("Video playback failed", { code: error?.code, message: error?.message });
            const videoDuration = _domVideo.duration;
            activeVideoErrorRevision = null;
            _isLoaded = false;
            _videoToolbar.setVisible(false);
            M.msgbox.show({ txt: M.i18n.t("msg.videoPlaybackFailed") });
            if (_motionPhotoFileInfo !== null) {
                void openImage(_motionPhotoFileInfo);
            } else {
                void openVideoPlaybackError(videoDuration);
            }
        });

        _domMotionPhotoToggle.addEventListener("click", (event) => {
            event.stopPropagation();
            if (_motionPhotoFileInfo == null) return;
            if (_groupType === GroupType.video) {
                openImage(_motionPhotoFileInfo);
            } else {
                openVideo(_motionPhotoFileInfo);
            }
        });

        function updateMotionPhotoToggle(fileInfo2: FileInfo2, isVideo: boolean) {
            const hasMotionPhoto = fileInfo2?.IsMotionPhoto === true;
            _domMotionPhotoToggle.setAttribute("visible", hasMotionPhoto ? "true" : "false");
            _domMotionPhotoToggle.setAttribute("i18n", isVideo ? "motionPhoto.still" : "motionPhoto.dynamic");
            _domMotionPhotoToggle.title = M.i18n.t(isVideo ? "motionPhoto.showImage" : "motionPhoto.showVideo");
            _domMotionPhotoToggle.setAttribute("aria-label", _domMotionPhotoToggle.title);
            (_domMotionPhotoToggle.querySelector(".video-toolbar-motion-photo-label") as HTMLElement).textContent = M.i18n.t(isVideo ? "motionPhoto.still" : "motionPhoto.dynamic");
            _domMotionPhotoToggle.dataset.mode = isVideo ? "video" : "image";
            _domVideoToolbar.setAttribute("motion-photo-only", hasMotionPhoto && !isVideo ? "true" : "false");
        }

        this.openImage = openImage;
        this.openIconImage = openIconImage;
        this.openErrorImage = openErrorImage;
        this.openVideo = openVideo;
        this.openPdf = openPdf;
        this.openTxt = openTxt;
        this.openWelcome = openWelcome;
        this.openNone = openNone;
        this.openBulkView = openBulkView;
        this.getIsLoaded = getIsLoaded;
        this.getGroupType = getGroupType;
        this.videoToolbar = _videoToolbar;

        this.dom_imgview = _domImgview;
        this.tiefseeview = _tiefseeview;

        this.iframes = _iframes;

        /** 
         * 取得 目前顯示的類型
         */
        function getGroupType() { return _groupType }

        /** 無法取得時間時顯示破折號。 */
        function formatLastWriteTime(timeUtc: number): string {
            if (Number.isFinite(timeUtc) === false || timeUtc <= 0) {
                return "—";
            }
            return new Date(timeUtc).format("yyyy-MM-dd<br>hh:mm:ss");
        }

        /** 目前的頁面轉場；新切換會立即取消舊動畫。 */
        let activePageTransition: ViewTransition | undefined;
        const skippedPageTransitions = new WeakSet<ViewTransition>();
        function skipActivePageTransition() {
            if (activePageTransition) {
                skippedPageTransitions.add(activePageTransition);
                activePageTransition.skipTransition();
            }
        }
        // 新檔案的 metadata 仍在讀取時，舊 viewer 請求就必須立即失效。
        this.cancelPendingLoad = () => {
            ++viewLoadRevision;
            _isLoaded = false;
            _tiefseeview.cancelPendingImageLoads();
            _tiefseeview.clearStartupPreview();
            _tiefseeview.setLoading(false);
            skipActivePageTransition();
        };

        /** 切換顯示類型，回傳本次載入版本；若被新請求取代則回傳 null。 */
        async function setShowType(groupType: string, preview: BulkViewStartupPreview | null = null): Promise<number | null> {
            // 在等待轉場前就使舊載入失效；版本屬於本次請求，不能在 await 後重新讀取。
            const request = ++viewLoadRevision;
            _tiefseeview.cancelPendingImageLoads();
            _tiefseeview.clearStartupPreview();
            skipActivePageTransition();
            const apply = async () => {
                applyShowType(groupType);
                if (groupType === GroupType.bulkView) {
                    await M.bulkView.load2();
                }
                if (preview && preview.path === M.fileLoad.getFilePath() &&
                    isSameFileRef(preview.fileRef, M.fileLoad.getCurrentFileRef())) {
                    let zoom = (<any>TiefseeviewZoomType)[M.config.settings.image.tiefseeviewZoomType];
                    let align = (<any>TiefseeviewAlignType)[M.config.settings.image.tiefseeviewAlignType];
                    if (zoom === undefined) zoom = TiefseeviewZoomType.fitWindowOrImageOriginal;
                    if (align === undefined) align = TiefseeviewAlignType.center;
                    _tiefseeview.showStartupPreview(preview, zoom, M.config.settings.image.tiefseeviewZoomValue,
                        align, M.config.settings.image.tiefseeviewRenderer === "webgl");
                    _tiefseeview.setLoading(true, 200);
                }
            };
            const shouldAnimate = groupType !== _groupType &&
                (groupType === GroupType.bulkView || _groupType === GroupType.bulkView) &&
                groupType !== GroupType.none && groupType !== GroupType.welcome &&
                !window.matchMedia("(prefers-reduced-motion: reduce)").matches &&
                typeof document.startViewTransition === "function";
            if (!shouldAnimate) {
                await apply();
                return request === viewLoadRevision ? request : null;
            }

            document.documentElement.dataset.bulkTransition = groupType === GroupType.bulkView ? "forward" : "back";
            let transition: ViewTransition;
            try {
                transition = document.startViewTransition(() => {
                    if (request === viewLoadRevision) { return apply(); }
                });
            } catch (error) {
                // 無法啟動轉場時仍立即切換，不影響載入。
                delete document.documentElement.dataset.bulkTransition;
                console.warn("無法啟動大量瀏覽轉場", error);
                if (request !== viewLoadRevision) return null;
                await apply();
                return request === viewLoadRevision ? request : null;
            }
            activePageTransition = transition;
            // ready 會在動畫啟動前被跳過時 reject；其他錯誤仍應保留診斷資訊。
            transition.ready.catch(error => {
                if (skippedPageTransitions.has(transition) && error?.name === "AbortError") return;
                console.error("大量瀏覽轉場無法開始", error);
            });
            transition.finished.catch(() => {}).finally(() => {
                if (activePageTransition === transition) {
                    activePageTransition = undefined;
                    delete document.documentElement.dataset.bulkTransition;
                }
            });
            // 更新回呼的錯誤交給呼叫端處理，避免在部分切換後再次套用狀態。
            await transition.updateCallbackDone;
            return request === viewLoadRevision ? request : null;
        }

        function applyShowType(groupType: string) {

            const previousGroupType = _groupType;
            _groupType = groupType;

            if (groupType !== GroupType.video) {
                activeVideoErrorRevision = null;
            }
            if (groupType !== GroupType.img && groupType !== GroupType.video) {
                _motionPhotoFileInfo = null;
                _domMotionPhotoToggle.setAttribute("visible", "false");
            }

            document.body.setAttribute("showType", groupType); // 搭配CSS，用於顯示或隱藏某些選項

            const arToolbarGroup = document.querySelectorAll(".main-toolbar-group");
            for (let i = 0; i < arToolbarGroup.length; i++) {
                const item = arToolbarGroup[i];
                item.setAttribute("active", "");
            }

            if (groupType === GroupType.none || groupType === GroupType.welcome) {
                M.mainFileList.setHide(true); // 暫時隱藏 檔案預覽視窗
                M.mainDirList.setHide(true); // 暫時隱藏 資料夾預覽視窗
                M.informationPanel.setHide(true); // 暫時隱藏 詳細資料視窗
                M.largeBtn.setHide(true); // 暫時隱藏 大型切換按鈕
            } else if (groupType === GroupType.img || groupType === GroupType.imgs || groupType === GroupType.video) {
                M.mainFileList.setHide(false); // 解除隱藏 檔案預覽視窗
                M.mainDirList.setHide(false); // 解除隱藏 資料夾預覽視窗
                M.informationPanel.setHide(false); // 解除隱藏 詳細資料視窗
                M.largeBtn.setHide(false); // 解除隱藏 大型切換按鈕
            } else if (groupType === GroupType.bulkView) {
                M.mainFileList.setHide(true); // 暫時隱藏 檔案預覽視窗
                M.mainDirList.setHide(false); // 解除隱藏 資料夾預覽視窗
                M.informationPanel.setHide(true); // 暫時隱藏 詳細資料視窗
                M.largeBtn.setHide(true); // 暫時隱藏 大型切換按鈕
            } else {
                M.mainFileList.setHide(false); // 解除隱藏 檔案預覽視窗
                M.mainDirList.setHide(false); // 解除隱藏 資料夾預覽視窗
                M.informationPanel.setHide(false); // 解除隱藏 詳細資料視窗
                M.largeBtn.setHide(true); // 暫時隱藏 大型切換按鈕
            }


            if (groupType === GroupType.none) {
                setShowToolbar(GroupType.none); // 更換工具列
            }

            if (groupType === GroupType.welcome) {
                setShowToolbar(GroupType.welcome);
                _iframes.welcomeview.visible(true);
            } else {
                _iframes.welcomeview.visible(false);
            }
            
            if (previousGroupType === GroupType.video && groupType !== GroupType.video) {
                _videoToolbar.setVisible(false);
            }

            if (groupType === GroupType.img || groupType === GroupType.video) {
                setShowToolbar(GroupType.img);
                _domImgview.style.display = "block";
            } else {
                _domImgview.style.display = "none";
                _tiefseeview.loadNone();
            }

            if (groupType === GroupType.bulkView) {
                setShowToolbar(GroupType.bulkView);
                M.bulkView.visible(true);
            } else {
                M.bulkView.visible(false);
            }

            if (groupType === GroupType.imgs) {
            }

            if (groupType === GroupType.txt) {
                setShowToolbar(GroupType.txt);
                _iframes.textView.visible(true);
            } else {
                _iframes.textView.visible(false);
                _iframes.textView.loadNone();
            }

            if (groupType === GroupType.monacoEditor) {
                setShowToolbar(GroupType.txt);
                _iframes.monacoEditor.visible(true);
            } else {
                _iframes.monacoEditor.visible(false);
                _iframes.monacoEditor.loadNone();
            }

            if (groupType === GroupType.pdf) {
                setShowToolbar(GroupType.pdf);
                _iframes.pdfview.visible(true);
            } else {
                _iframes.pdfview.visible(false);
            }

            if (groupType === GroupType.office) {
                setShowToolbar(GroupType.pdf);
                _iframes.pdfTronWebviewer.visible(true);
            } else {
                _iframes.pdfTronWebviewer.loadNone();
                _iframes.pdfTronWebviewer.visible(false);
            }

            if (groupType === GroupType.md) {
                setShowToolbar(GroupType.txt);
                _iframes.cherryMarkdown.visible(true);
            } else {
                _iframes.cherryMarkdown.visible(false);
                _iframes.cherryMarkdown.loadNone();
            }

            if (groupType === GroupType.bulkView && previousGroupType !== GroupType.bulkView) {
                // 從 iframe 編輯器切換時，將鍵盤焦點交回大量瀏覽。
                M.bulkView.setFocus();
            }

        }

        /**
         * 
         * @param type 
         * @returns 
         */
        function getToolbarDom(type: string): HTMLElement | null {
            return M.domToolbar.querySelector(`.main-toolbar-group[data-name="${type}"]`);
        }

        function getToolbarItemDom(type: string, name: ToolbarInfoName): HTMLElement | null {
            const selector = `[data-name="${name}"]`;
            return getToolbarDom(type)?.querySelector<HTMLElement>(selector)
                || document.querySelector<HTMLElement>(`.titlebar-custom-group[data-name="${type}"] > ${selector}`);
        }

        function setToolbarInfoContent(dom: HTMLElement, regularHtml: string) {
            dom.dataset.regularHtml = regularHtml;
            if (dom.classList.contains("titlebar-custom-item")) {
                const lineSeparator = dom.getAttribute("data-name") === toolbarInfoKeys.infoSize ? "×" : " ";
                dom.innerHTML = regularHtml.replace(/<br\s*\/?\s*>/gi, lineSeparator);
            } else {
                dom.innerHTML = regularHtml;
            }
        }

        function updateFileToolbarInfo(group: string, file: FileInfo2) {
            // The extension may come from an archive entry name, so it is not HTML.
            const type = Lib.escape(Lib.getFileType(file).toLocaleUpperCase());
            const size = Lib.getFileLength(file.Lenght);
            const writeTime = formatLastWriteTime(file.LastWriteTimeUtc);
            const creationTime = formatLastWriteTime(file.CreationTimeUtc);
            const values = {
                [toolbarInfoKeys.infoType]: type, [toolbarInfoKeys.infoFileSize]: size, [toolbarInfoKeys.infoTypeSize]: `${type}<br>${size}`,
                [toolbarInfoKeys.infoWriteTime]: writeTime, [toolbarInfoKeys.infoWriteDate]: writeTime.split("<br>")[0],
                [toolbarInfoKeys.infoCreationTime]: creationTime, [toolbarInfoKeys.infoCreationDate]: creationTime.split("<br>")[0],
            };
            for (const name of Object.keys(values) as (keyof typeof values)[]) {
                const value = values[name];
                const dom = getToolbarItemDom(group, name);
                if (dom !== null) { setToolbarInfoContent(dom, value); }
            }
        }

        function clearFileToolbarInfo(group: string) {
            for (const name of [toolbarInfoKeys.infoType, toolbarInfoKeys.infoFileSize, toolbarInfoKeys.infoTypeSize, toolbarInfoKeys.infoWriteTime, toolbarInfoKeys.infoWriteDate, toolbarInfoKeys.infoCreationTime, toolbarInfoKeys.infoCreationDate]) {
                const dom = getToolbarItemDom(group, name);
                if (dom !== null) { setToolbarInfoContent(dom, ""); }
            }
        }

        /**
         * 更換工具列
         * @param type 
         */
        function setShowToolbar(type: string) {
            let arToolbarGroup = document.querySelectorAll(".main-toolbar-group");
            for (let i = 0; i < arToolbarGroup.length; i++) {
                const item = arToolbarGroup[i];
                item.setAttribute("active", "");
            }

            getToolbarDom(type)?.setAttribute("active", "true"); // 更換工具列
            M.mainToolbar.setActiveType(type); // 同步標題列中依類型自訂的按鈕
        }

        /**
         * 
         */
        function getIsLoaded() {
            return _isLoaded;
        }

        /**
         * 載入圖片
         */
        async function openImage(fileInfo2: FileInfo2) {

            _isLoaded = false;
            _videoToolbar.setVisible(false);
            _motionPhotoFileInfo = fileInfo2?.IsMotionPhoto === true ? fileInfo2 : null;
            updateMotionPhotoToggle(fileInfo2, false);
            const preview = _groupType === GroupType.bulkView
                ? M.bulkView.captureStartupPreview(M.fileLoad.getFilePath(), fileInfo2) : null;
            const requestRevision = await setShowType(GroupType.img, preview);
            if (requestRevision === null || requestRevision !== viewLoadRevision) return;
            let imgurl = fileInfo2.Path; // 圖片網址

            _tiefseeview.setLoading(true, 200);

            const renderer = M.config.settings.image.tiefseeviewRenderer;
            const imgData = await M.script.img.getImgData(fileInfo2, renderer === "webgl" ? "webgl" : "canvas");
            if (requestRevision !== viewLoadRevision) return;
            const width = imgData.width;
            const height = imgData.height;
            const arUrl = imgData.arUrl;
            const isAnimation = imgData.isAnimation;
            const isFail = imgData.isFail;
            if (preview && (isAnimation || isFail || width !== preview.width || height !== preview.height)) {
                _tiefseeview.clearStartupPreview();
            }

            // 如果圖片載入失敗，就接著判斷是否為文字檔
            if (isFail) {
                const isBinary = await WebAPI.isBinary(fileInfo2);
                if (requestRevision !== viewLoadRevision) return;
                if (isBinary === false) {
                    await openTxt(fileInfo2);
                    return;
                }
            }

            if (isAnimation) { // 判斷是否為動圖

                imgurl = await WebAPI.Img.getUrl("web", fileInfo2); // 取得圖片網址並且預載入
                if (requestRevision !== viewLoadRevision) return;
                await _tiefseeview.loadImg(imgurl); // 使用<img>渲染

            } else {

                // 縮放方式與對齊方式
                let zoomVal = M.config.settings.image.tiefseeviewZoomValue;
                let zoomType = (<any>TiefseeviewZoomType)[M.config.settings.image.tiefseeviewZoomType];
                if (zoomType === undefined) { zoomType = TiefseeviewZoomType.fitWindowOrImageOriginal; }

                const loadCanvasImage = async (canvasData = imgData) => {
                    if (canvasData.arUrl.length === 1) {
                        await _tiefseeview.loadBigimg(canvasData.arUrl[0].url);
                    } else {
                        await _tiefseeview.loadBigimgscale(canvasData.arUrl, canvasData.width, canvasData.height, zoomType, zoomVal);
                    }
                };

                if (renderer === "webgl") {
                    const vipsType = imgData.vipsType;
                    const getTileUrl = vipsType === undefined
                        ? undefined
                        : (tile: Parameters<typeof WebAPI.Img.vipsTile>[0]) => WebAPI.Img.vipsTile(tile, fileInfo2, imgData.fileType, vipsType);
                    const sourceLevels = [
                        ...arUrl,
                        ...imgData.tileOnlyScales.map(scale => ({ scale }))
                    ];
                    const imageSource = new TiefseeviewUrlImageSource(width, height, sourceLevels, getTileUrl);
                    if (isRenderDiagnosticsEnabled()) console.info("[Tiefseeview Renderer] 使用 WebGL", {
                        width,
                        height,
                        levelScales: sourceLevels.map(item => item.scale),
                        supportsRegionalRequests: imageSource.supportsRegionalRequests
                    });
                    try {
                        await _tiefseeview.loadWebGLImage(imageSource, zoomType, zoomVal);
                    } catch (error) {
                        imageSource.dispose();
                        if (requestRevision !== viewLoadRevision) return;
                        console.warn("WebGL 靜態圖片 Renderer 初始化失敗，改用 Canvas。", error);
                        const webgpuUnsupported = error instanceof TiefseeviewWebGPUUnsupportedError;
                        if (webgpuUnsupported) {
                            M.config.settings.image.tiefseeviewRenderer = "canvas";
                            try {
                                await M.saveSetting();
                            } catch (saveError) {
                                console.warn("無法儲存 WebGL 自動回退設定。", saveError);
                            }
                        }
                        const canvasData = await M.script.img.getImgData(fileInfo2, "canvas");
                        if (requestRevision !== viewLoadRevision) return;
                        await loadCanvasImage(canvasData);
                        if (webgpuUnsupported) {
                            M.msgbox.show({ txt: M.i18n.t("sw.performance.webglRendererFallback") });
                        }
                    }
                } else {
                    if (isRenderDiagnosticsEnabled()) console.info("[Tiefseeview Renderer] 使用 Canvas", {
                        width,
                        height,
                        levelScales: arUrl.map(item => item.scale)
                    });
                    await loadCanvasImage();
                }
            }

            if (requestRevision !== viewLoadRevision) return;
            await initTiefseeview(fileInfo2, () => requestRevision === viewLoadRevision);
            if (requestRevision !== viewLoadRevision) return;
            _videoToolbar.setVisible(_motionPhotoFileInfo !== null);
            _isLoaded = true;
        }

        /**
         * 顯示 archive 高風險 entry 的通用 icon。
         * icon URL 不代表已解壓的 entry；工具列與其他 metadata 仍使用原始 entry 的 FileInfo2。
         */
        async function openIconImage(
            iconUrl: string,
            fileInfo2: FileInfo2,
            isCurrent?: () => boolean,
        ) {
            _isLoaded = false;
            const requestRevision = await setShowType(GroupType.img);
            if (requestRevision === null || requestRevision !== viewLoadRevision) return;
            _tiefseeview.setLoading(true, 200);
            await _tiefseeview.loadImg(iconUrl);
            if (requestRevision !== viewLoadRevision || (isCurrent !== undefined && isCurrent() === false)) return;
            await initTiefseeview(fileInfo2, () => requestRevision === viewLoadRevision && (isCurrent === undefined || isCurrent()));
            if (requestRevision !== viewLoadRevision || (isCurrent !== undefined && isCurrent() === false)) return;
            _isLoaded = true;
        }

        /**
         * 顯示檔案載入失敗時使用的固定錯誤圖片，可供一般檔案與 archive entry 共用。
         *
         * 這裡不能呼叫 openImage，因為 openImage 會依傳入的 FileInfo2
         * 取得原始檔案的內容或 icon；錯誤 fallback 透過 Tiefseeview 內建入口顯示，
         * 並且不把錯誤圖片尺寸或格式當成來源檔案資訊。
         */
        async function openErrorImage(displayFileInfo2?: FileInfo2) {
            _isLoaded = false;
            const requestRevision = await setShowType(GroupType.img);
            if (requestRevision === null || requestRevision !== viewLoadRevision) return;
            _tiefseeview.setLoading(true, 200);
            await _tiefseeview.showError(() => requestRevision === viewLoadRevision);
            if (requestRevision !== viewLoadRevision) return;
            await initErrorTiefseeview(displayFileInfo2, () => requestRevision === viewLoadRevision);
            if (requestRevision !== viewLoadRevision) return;
            _isLoaded = true;
        }

        /** 播放期間解碼失敗時只替換畫面，保留已更新的檔案與尺寸資訊。 */
        async function openVideoPlaybackError(duration: number) {
            _isLoaded = false;
            const requestRevision = await setShowType(GroupType.img);
            if (requestRevision === null || requestRevision !== viewLoadRevision) return;
            _tiefseeview.setLoading(true, 200);
            await _tiefseeview.showError(() => requestRevision === viewLoadRevision);
            if (requestRevision !== viewLoadRevision) return;
            if (await initTiefseeviewDisplay(() => requestRevision === viewLoadRevision) === false) return;
            _isLoaded = true;
            if (Number.isFinite(duration) && duration > 0) {
                M.informationPanel.updateVideoDuration(duration);
            }
        }

        /**
         * 載入影片
         */
        async function openVideo(fileInfo2: FileInfo2, signal?: AbortSignal) {

            _isLoaded = false;
            activeVideoErrorRevision = null;
            _videoToolbar.setVisible(false);
            _motionPhotoFileInfo = fileInfo2?.IsMotionPhoto === true ? fileInfo2 : null;
            updateMotionPhotoToggle(fileInfo2, true);
            const path = fileInfo2.Path;
            const requestRevision = await setShowType(GroupType.video);
            if (requestRevision === null || requestRevision !== viewLoadRevision) return;

            let imgurl: string; // 圖片網址
            if (M.fileLoad.getGroupType() === GroupType.unknown) { // 如果是未知的類型
                imgurl = await WV_Image.GetFileIcon(path, 256); // 取得檔案總管的圖示
            } else if (fileInfo2.IsMotionPhoto === true) {
                imgurl = WebAPI.getMotionPhotoVideo(path);
            } else {
                imgurl = await WebAPI.getVideo(path);
            }

            // 取得影片 URL 期間可能已放開空白鍵；過期工作不可再建立 video source。
            if (signal?.aborted || requestRevision !== viewLoadRevision) return;
            _tiefseeview.setLoading(true, 200);
            const isVideoLoaded = await _tiefseeview.loadVideo(imgurl, signal);
            if (signal?.aborted || requestRevision !== viewLoadRevision) return;
            if (isVideoLoaded === true) {
                activeVideoErrorRevision = requestRevision;
            }

            if (isVideoLoaded !== true) {
                M.msgbox.show({ txt: M.i18n.t("msg.videoPlaybackFailed") });
            }

            if (isVideoLoaded !== true && _motionPhotoFileInfo !== null) {
                // WebView2 不支援影片編碼時回到靜態照片，保留再次切換的入口。
                await openImage(_motionPhotoFileInfo);
                return;
            }

            if (isVideoLoaded === true) {
                await initTiefseeview(fileInfo2, () => requestRevision === viewLoadRevision);
            } else {
                await initErrorTiefseeview(fileInfo2, () => requestRevision === viewLoadRevision);
            }
            if (requestRevision !== viewLoadRevision) return;
            _videoToolbar.setVisible(isVideoLoaded === true);
            _isLoaded = true;
        }

        /**
         * 
         */
        async function initTiefseeview(fileInfo2: FileInfo2, isCurrent: () => boolean = () => true) {
            if (await initTiefseeviewDisplay(isCurrent) === false) return;

            const domSize = getToolbarItemDom(GroupType.img, toolbarInfoKeys.infoSize);
            if (domSize !== null) {
                setToolbarInfoContent(domSize, `${_tiefseeview.getOriginalWidth()}<br>${_tiefseeview.getOriginalHeight()}`);
            }
            updateFileToolbarInfo(GroupType.img, fileInfo2);
        }

        async function initErrorTiefseeview(fileInfo2?: FileInfo2, isCurrent: () => boolean = () => true) {
            if (await initTiefseeviewDisplay(isCurrent) === false) return;

            const domSize = getToolbarItemDom(GroupType.img, toolbarInfoKeys.infoSize);
            if (domSize !== null) { setToolbarInfoContent(domSize, "—"); }
            if (fileInfo2 !== undefined) {
                updateFileToolbarInfo(GroupType.img, fileInfo2);
            } else {
                clearFileToolbarInfo(GroupType.img);
            }
        }

        async function initTiefseeviewDisplay(isCurrent: () => boolean = () => true): Promise<boolean> {
            await _tiefseeview.transformRefresh(false); // 初始化 旋轉、鏡像
            if (isCurrent() === false) return false;
            _tiefseeview.setEventChangeZoom(((ratio: number) => {
                const txt = (ratio * 100).toFixed(0) + "%"

                const domBtnScale = getToolbarItemDom(GroupType.img, toolbarInfoKeys.infoZoomRatio)?.querySelector(`[data-name="btnScale"]`); // 工具列或標題列
                if (domBtnScale != null) { domBtnScale.innerHTML = txt; }

                M.mainMenu.updateRightMenuImageZoomRatioTxt(txt); // 更新 右鍵選單的圖片縮放比例
            }))

            // 縮放方式與對齊方式
            let zoomType: TiefseeviewZoomType = (<any>TiefseeviewZoomType)[M.config.settings.image.tiefseeviewZoomType];
            let zoomVal: number = M.config.settings.image.tiefseeviewZoomValue;
            let alignType: TiefseeviewAlignType = (<any>TiefseeviewAlignType)[M.config.settings.image.tiefseeviewAlignType];
            if (zoomType === undefined) { zoomType = TiefseeviewZoomType.fitWindowOrImageOriginal; }
            if (alignType === undefined) { alignType = TiefseeviewAlignType.center; }
            _tiefseeview.zoomFull(zoomType, zoomVal);
            _tiefseeview.setAlign(alignType);
            if (!_tiefseeview.finishStartupPreview()) {
                _tiefseeview.setLoading(false);
                _tiefseeview.showWebGLImage();
            }
            return true;
        }

        /**
         * pdf 或 ai
         */
        async function openPdf(fileInfo2: FileInfo2) {

            const path = fileInfo2.Path;

            const fileType = Lib.getFileType(fileInfo2); // 取得檔案類型
            let configItem = M.config.getAllowFileTypeItem(GroupType.pdf, fileType); // ex. { ext:"psd", type:"magick" }
            if (configItem == undefined) {
                configItem = { ext: "", type: "pdf" }
            }
            const configType = configItem.type;

            if (configType == "pdf") {
                const requestRevision = await setShowType(GroupType.pdf);
                if (requestRevision === null || requestRevision !== viewLoadRevision) return;
                _iframes.pdfview.loadFile(fileInfo2);
            }

            if (configType == "PDFTronWebviewer") {
                const requestRevision = await setShowType(GroupType.office);
                if (requestRevision === null || requestRevision !== viewLoadRevision) return;
                _iframes.setTheme();
                await _iframes.pdfTronWebviewer.loadFile(path);
            }

            updateFileToolbarInfo(GroupType.pdf, fileInfo2);
        }

        /**
         * 純文字
         */
        async function openTxt(fileInfo2: FileInfo2) {

            const path = fileInfo2.Path;

            const fileType = Lib.getFileType(fileInfo2); // 取得檔案類型
            let configItem = M.config.getAllowFileTypeItem(GroupType.txt, fileType); // ex. { ext:"psd", type:"magick" }
            if (configItem == undefined) {
                configItem = { ext: "", type: "auto" }
            }
            const configType = configItem.type;

            const txt = await WebAPI.getText(path);

            if (configType === "md") {

                const requestRevision = await setShowType(GroupType.md);
                if (requestRevision === null || requestRevision !== viewLoadRevision) return;
                _iframes.setTheme();
                let dir = Lib.getDirectoryName(path) as string;
                await _iframes.cherryMarkdown.setReadonly(M.getIsQuickLook());
                await _iframes.cherryMarkdown.loadFile(txt, dir);

            } else if (baseWindow.appInfo.plugin.MonacoEditor) {

                const requestRevision = await setShowType(GroupType.monacoEditor);
                if (requestRevision === null || requestRevision !== viewLoadRevision) return;
                _iframes.setTheme();
                if (configType == "auto") {
                    await _iframes.monacoEditor.loadFile(txt, path);
                } else {
                    await _iframes.monacoEditor.loadText(txt, configType);
                }
                await _iframes.monacoEditor.setReadonly(M.getIsQuickLook());

            } else {

                const requestRevision = await setShowType(GroupType.txt);
                if (requestRevision === null || requestRevision !== viewLoadRevision) return;
                _iframes.setTheme();
                _iframes.textView.setReadonly(M.getIsQuickLook());
                _iframes.textView.loadText(txt);
            }

            updateFileToolbarInfo(GroupType.txt, fileInfo2);
        }

        /**
         * 起始畫面
         */
        async function openWelcome() {
            baseWindow.setTitle("Tiefsee 4");
            M.fileLoad.setGroupType(GroupType.welcome);
            M.fileLoad.stopFileWatcher();
            const requestRevision = await setShowType(GroupType.welcome);
            if (requestRevision === null || requestRevision !== viewLoadRevision) return;
        }

        /**
         * 不顯示任何東西
         */
        function openNone() {
            baseWindow.setTitle("Tiefsee 4");
            M.fileLoad.setGroupType(GroupType.none);
            void setShowType(GroupType.none); // 改變顯示類型
            // CSS 隱藏影片不會停止播放；清空來源以暫停並釋放影片資源。
            _tiefseeview.clearSource();
            M.fileLoad.stopFileWatcher();

            _tiefseeview.zoomFull(TiefseeviewZoomType.imageOriginal);
            for (const name of [toolbarInfoKeys.infoSize, toolbarInfoKeys.infoType, toolbarInfoKeys.infoFileSize, toolbarInfoKeys.infoTypeSize, toolbarInfoKeys.infoWriteTime, toolbarInfoKeys.infoWriteDate, toolbarInfoKeys.infoCreationTime, toolbarInfoKeys.infoCreationDate]) {
                const dom = getToolbarItemDom(GroupType.img, name);
                if (dom !== null) { setToolbarInfoContent(dom, ""); }
            }
        }

        /**
         * 大量瀏覽模式
         */
        async function openBulkView() {

            const requestRevision = await setShowType(GroupType.bulkView);
            if (requestRevision === null || requestRevision !== viewLoadRevision) return;

            // archive mode 顯示目前預覽 entry 的日期；一般模式顯示目前資料夾日期。
            let timeUtc = 0;
            if (M.fileLoad.getIsArchiveMode()) {
                timeUtc = await M.fileLoad.getArchiveLastWriteTimeUtc();
            } else {
                let dir = M.fileLoad.getDirPath();
                let fileInfo2 = await WebAPI.getFileInfo2(dir);
                timeUtc = fileInfo2.LastWriteTimeUtc;
            }
            if (requestRevision !== viewLoadRevision || !M.fileLoad.getIsBulkView()) return;
            let dom_writeTime = getToolbarItemDom(GroupType.bulkView, toolbarInfoKeys.infoWriteTime);
            if (dom_writeTime != null) {
                let time = formatLastWriteTime(timeUtc);
                setToolbarInfoContent(dom_writeTime, time);
            }
        }

    }
}
