import { TiefseeviewDomMediaRenderer } from "./TiefseeviewDomMediaRenderer";
import type { TiefseeviewZoomType } from "../Tiefseeview";

export interface TiefseeviewScaleImage {
    scale: number;
    url: string;
}

export type TiefseeviewScaleImageItem = TiefseeviewScaleImage;

export interface TiefseeviewMediaLoaderOptions {
    domImg: HTMLImageElement;
    domBigimgCanvas: HTMLCanvasElement;
    domVideo: HTMLVideoElement;
    mediaRenderer: TiefseeviewDomMediaRenderer;
    getUrl: () => string;
    setUrl: (url: string) => void;
    setOriginalSize: (width: number, height: number) => void;
    setVideoDuration: (duration: number) => void;
    setDisplaySizeInitialized: (value: boolean) => void;
    getErrorUrl: () => string;
    getZoomFullWidth: (type: TiefseeviewZoomType, value: number) => number;
    getRenderScale: (width: number) => number;
    setDataSize: (width: number) => void;
    urlToCanvas: (url: string) => HTMLCanvasElement;
    resetBigimgCache: () => void;
    resetDrawImage: () => void;
    setTempCanvas: (canvas: HTMLCanvasElement) => void;
    setScaleImageCanvas: (scale: number, canvas: HTMLCanvasElement) => void;
    resetScaleImageCache: (initialScale: number) => void;
    clipFull: () => void;
}

/** 載入 DOM 圖片、舊 Canvas 大圖與原生影片，保留原有載入順序。 */
export class TiefseeviewMediaLoader {
    private static readonly videoLoadTimeoutMs = 15_000;
    private tempImg?: HTMLImageElement;
    private scaleImages: TiefseeviewScaleImage[] = [];
    private pendingVideoLoadCancel: (() => void) | null = null;
    private imageLoadRevision = 0;
    private readonly pendingImageLoads = new Set<() => void>();

    constructor(private readonly options: TiefseeviewMediaLoaderOptions) { }

    /** 立即解除舊圖片的等待，並使其後續工作失效。 */
    public cancelImageLoads(): void {
        this.imageLoadRevision++;
        for (const cancel of this.pendingImageLoads) cancel();
        this.pendingImageLoads.clear();
    }

    public getScaleImageItem(scale: number): TiefseeviewScaleImageItem {
        let ret = this.scaleImages[0]!;
        for (let i = this.scaleImages.length - 1; i >= 0; i--) {
            const item = this.scaleImages[i];
            if (item.scale >= scale) {
                ret = item;
                break;
            }
        }
        return ret;
    }

    public async preloadImg(url: string, isInitSize: undefined | boolean = true): Promise<boolean> {
        const revision = this.imageLoadRevision;
        const img = document.createElement("img");
        img.fetchPriority = "high";
        const loaded = await new Promise<boolean>(resolve => {
            const finish = (result: boolean) => {
                img.onload = null;
                img.onerror = null;
                this.pendingImageLoads.delete(cancel);
                resolve(result);
            };
            const cancel = () => { finish(false); img.removeAttribute("src"); };
            this.pendingImageLoads.add(cancel);
            img.onload = () => finish(true);
            img.onerror = () => finish(false);
            img.src = url;
        });
        if (revision !== this.imageLoadRevision) return false;
        if (isInitSize) this.options.setOriginalSize(loaded ? img.naturalWidth : 1, loaded ? img.naturalHeight : 1);
        this.tempImg = img;
        return loaded;
    }

    public async loadNone(): Promise<boolean | undefined> {
        return this.loadBigimg("data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7");
    }

    /** 換來源時取消尚未完成的影片載入，並卸載舊影片以免它稍後開始播放。 */
    public cancelVideoLoad(): void {
        const video = this.options.domVideo;
        this.pendingVideoLoadCancel?.();
        this.pendingVideoLoadCancel = null;
        video.onloadedmetadata = null;
        video.pause();
        if (video.hasAttribute("src")) {
            video.removeAttribute("src");
            video.load();
        }
    }

    public async loadVideo(url: string, signal?: AbortSignal): Promise<boolean | undefined> {
        if (signal?.aborted) return;
        this.cancelVideoLoad();
        const video = this.options.domVideo;
        this.options.setUrl(url);
        video.onloadedmetadata = () => {
            // metadata 可能在放開空白鍵後才到；已取消的工作不得呼叫 play()。
            if (signal?.aborted !== true && video.videoWidth > 0 && video.videoHeight > 0) {
                void video.play().catch(() => { });
            }
        };

        const loaded = await new Promise<boolean | undefined>(resolve => {
            let isSettled = false;
            let timeoutId: number | null = null;
            let cancelLoad: () => void;
            let onAbort: (() => void) | null = null;
            const clearEvent = () => {
                video.removeEventListener("loadeddata", onLoadedData);
                video.removeEventListener("error", onError);
                if (onAbort !== null) signal?.removeEventListener("abort", onAbort);
                if (timeoutId !== null) {
                    window.clearTimeout(timeoutId);
                    timeoutId = null;
                }
            };
            const finish = (result: boolean | undefined) => {
                if (isSettled) return;
                isSettled = true;
                clearEvent();
                if (this.pendingVideoLoadCancel === cancelLoad) {
                    this.pendingVideoLoadCancel = null;
                }
                resolve(result);
            };
            cancelLoad = () => finish(undefined);
            // cancelVideoLoad 同時結束等待、暫停影片並移除來源。
            onAbort = () => this.cancelVideoLoad();
            const onLoadedData = () => {
                // 音訊軌可能可播放，但若沒有成功辨識出影像軌，影片區會是黑畫面。
                const hasVideoFrame = video.videoWidth > 0 && video.videoHeight > 0;
                if (hasVideoFrame === false) {
                    const error = video.error;
                    console.warn("Video loaded without a decoded video frame", {
                        width: video.videoWidth,
                        height: video.videoHeight,
                        code: error?.code,
                        message: error?.message,
                    });
                }
                finish(hasVideoFrame);
            };
            const onError = () => {
                const error = video.error;
                console.warn("Video loading failed", { code: error?.code, message: error?.message });
                finish(false);
            };
            this.pendingVideoLoadCancel = cancelLoad;
            signal?.addEventListener("abort", onAbort, { once: true });
            video.addEventListener("loadeddata", onLoadedData, { once: true });
            video.addEventListener("error", onError, { once: true });
            timeoutId = window.setTimeout(() => {
                console.warn("Video loading timed out");
                finish(false);
            }, TiefseeviewMediaLoader.videoLoadTimeoutMs);
            video.src = url;
        });

        if (loaded === undefined || this.options.getUrl() !== url) return;
        if (loaded) {
            this.options.mediaRenderer.setDataType("video");
            this.options.setOriginalSize(video.videoWidth, video.videoHeight);
            this.options.setVideoDuration(isNaN(video.duration) ? -1 : video.duration);
            this.options.clipFull();
            return true;
        }

        video.pause();
        video.removeAttribute("src");
        video.load();
        this.options.setVideoDuration(-1);
        this.options.setOriginalSize(1, 1);
        await this.showError(() => this.options.getUrl() === url);
        return false;
    }

    public async loadImg(url: string): Promise<boolean> {
        const revision = this.imageLoadRevision;
        this.cancelVideoLoad();
        this.options.setUrl(url);
        const loaded = await this.preloadImg(url);
        if (revision !== this.imageLoadRevision) return false;
        this.options.mediaRenderer.setDataType("img");
        if (loaded === false) {
            await this.showError(() => this.options.getUrl() === url);
            return false;
        }

        const context = this.options.domBigimgCanvas.getContext("2d") as CanvasRenderingContext2D;
        context.clearRect(0, 0, this.options.domBigimgCanvas.width, this.options.domBigimgCanvas.height);
        this.options.domImg.src = url;
        this.options.clipFull();
        return true;
    }

    /** 顯示內建錯誤圖並使用錯誤圖的顯示尺寸，不改動來源 URL。 */
    public async showError(isCurrent: () => boolean = () => true): Promise<void> {
        const revision = this.imageLoadRevision;
        const errorUrl = this.options.getErrorUrl();
        await this.preloadImg(errorUrl, false);
        if (revision !== this.imageLoadRevision || isCurrent() === false) return;
        const errorImage = this.tempImg;
        if (errorImage !== undefined && errorImage.naturalWidth > 0 && errorImage.naturalHeight > 0) {
            this.options.setOriginalSize(errorImage.naturalWidth, errorImage.naturalHeight);
        }
        this.options.mediaRenderer.setDataType("img");
        this.options.domImg.src = errorUrl;
        this.options.clipFull();
    }

    public async loadBigimg(url: string): Promise<boolean> {
        const revision = this.imageLoadRevision;
        this.cancelVideoLoad();
        this.options.setUrl(url);
        this.options.setDisplaySizeInitialized(false);
        const loaded = await this.preloadImg(url);
        if (revision !== this.imageLoadRevision) return false;
        this.options.mediaRenderer.setDataType("bigimg");
        if (loaded === false) {
            await this.showError(() => this.options.getUrl() === url);
            return false;
        }

        this.options.resetBigimgCache();
        this.options.resetDrawImage();
        this.options.domImg.src = url;
        this.options.setTempCanvas(this.options.urlToCanvas(url));
        this.options.clipFull();
        return true;
    }

    public async loadBigimgscale(
        images: TiefseeviewScaleImage[],
        width: number,
        height: number,
        zoomType: TiefseeviewZoomType,
        zoomValue: number
    ): Promise<boolean> {
        const revision = this.imageLoadRevision;
        this.cancelVideoLoad();
        this.options.setOriginalSize(width, height);
        this.scaleImages = images;
        const url = images[0].url;
        this.options.setUrl(url);
        this.options.setDisplaySizeInitialized(false);

        const zoomWidth = this.options.getZoomFullWidth(zoomType, zoomValue);
        const scale = this.options.getRenderScale(zoomWidth);
        const imageItem = this.getScaleImageItem(scale);
        this.options.mediaRenderer.setDataType("bigimgscale");
        const loaded = await this.preloadImg(imageItem.url, false);
        if (revision !== this.imageLoadRevision) return false;
        if (loaded === false) {
            await this.showError(() => this.options.getUrl() === url);
            return false;
        }

        this.options.resetScaleImageCache(imageItem.scale);
        this.options.setScaleImageCanvas(imageItem.scale, this.options.urlToCanvas(imageItem.url));
        this.options.setDataSize(zoomWidth);
        this.options.resetDrawImage();
        this.options.clipFull();
        return true;
    }
}
