import { TiefseeviewAlignType, TiefseeviewZoomType } from "../Tiefseeview";
import { calculateZoomFullWidth } from "./TiefseeviewZoomController";
import { TiefseeviewPositionController } from "./TiefseeviewPositionController";
import type { BulkViewStartupPreview } from "../MainWindow/BulkView";

/** 用獨立 DOM 和既有定位控制器呈現已複製的縮圖，不改變正式 renderer。 */
export class TiefseeviewStartupPreview {
    private readonly overlay: HTMLDivElement;
    private readonly container: HTMLDivElement;
    private readonly data: HTMLDivElement;
    private readonly position: TiefseeviewPositionController;
    private readonly observer: ResizeObserver;
    private readonly onResize = () => this.layout();
    private disposed = false;

    constructor(private readonly root: HTMLDivElement, private readonly viewport: HTMLDivElement,
        private readonly preview: BulkViewStartupPreview, private readonly dpi: () => number,
        private readonly margins: () => { top: number; left: number; bottom: number; right: number },
        private readonly zoom: TiefseeviewZoomType, private readonly zoomValue: number,
        private readonly align: TiefseeviewAlignType, private readonly fractional: boolean) {
        this.overlay = document.createElement("div");
        this.overlay.className = "tiefseeview-startup-preview";
        this.overlay.setAttribute("aria-hidden", "true");
        this.container = document.createElement("div");
        this.container.className = "tiefseeview-container";
        this.data = document.createElement("div");
        this.data.className = "tiefseeview-data";
        this.data.append(preview.canvas);
        this.container.append(this.data);
        this.overlay.append(this.container);
        for (const type of ["pointerdown", "pointerup", "pointermove", "mousedown", "mouseup", "click", "dblclick", "wheel", "touchstart", "touchmove", "touchend", "contextmenu"]) {
            this.overlay.addEventListener(type, event => { event.stopPropagation(); event.preventDefault(); }, { passive: false });
        }
        const number = (value: string | number) => Number.parseFloat(String(value)) || 0;
        const scroll = { update() {} };
        this.position = new TiefseeviewPositionController({
            viewport, container: this.container, data: this.data, scrollX: scroll, scrollY: scroll,
            alignTypes: TiefseeviewAlignType, getMargins: margins,
            getHasOverflowX: () => this.container.offsetWidth + margins().left + margins().right > viewport.offsetWidth,
            getHasOverflowY: () => this.container.offsetHeight + margins().top + margins().bottom > viewport.offsetHeight,
            toNumber: number, onChangeXY() {}, draw() {},
        });
        this.observer = new ResizeObserver(() => this.layout());
        try {
            root.append(this.overlay);
            root.classList.add("has-startup-preview");
            this.observer.observe(viewport);
            window.addEventListener("resize", this.onResize);
            this.layout();
        } catch (error) {
            this.dispose();
            throw error;
        }
    }

    private layout(): void {
        if (this.disposed || this.viewport.offsetWidth === 0 || this.viewport.offsetHeight === 0) return;
        const width = calculateZoomFullWidth({ zoomTypes: TiefseeviewZoomType, margins: this.margins(),
            dpiZoom: this.dpi(), originalWidth: this.preview.width, originalHeight: this.preview.height,
            deg: 0, viewportWidth: this.viewport.offsetWidth, viewportHeight: this.viewport.offsetHeight,
            toNumber: value => Number(value),
        }, this.zoom, this.zoomValue);
        const height = width * this.preview.height / this.preview.width;
        if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return;
        const w = this.fractional ? width : Math.floor(width);
        const h = this.fractional ? height : Math.floor(height);
        this.data.style.width = `${w}px`;
        this.data.style.height = `${h}px`;
        this.preview.canvas.style.width = `${w}px`;
        this.preview.canvas.style.height = `${h}px`;
        this.container.style.left = "0px";
        this.container.style.top = "0px";
        void this.position.initPoint(false);
        this.position.setAlign(this.align);
    }

    public dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.observer.disconnect();
        window.removeEventListener("resize", this.onResize);
        this.overlay.remove();
        this.root.classList.remove("has-startup-preview");
        this.preview.canvas.width = 1;
        this.preview.canvas.height = 1;
    }
}
