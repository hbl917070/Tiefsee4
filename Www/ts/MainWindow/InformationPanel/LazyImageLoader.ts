import { MainWindow } from "../MainWindow";

/** 延遲載入可見的預覽圖；切換資訊頁時可一次清除。 */
export class LazyImageLoader {
    private observer: IntersectionObserver | null = null;
    private pending = new Map<Element, { image: HTMLImageElement; url: string }>();

    constructor(private readonly mainWindow: MainWindow) { }

    observe(target: Element, image: HTMLImageElement, url: string): void {
        this.pending.set(target, { image, url });
        if (this.observer === null) {
            this.observer = new IntersectionObserver(entries => {
                for (const entry of entries) {
                    if (entry.intersectionRatio <= 0) continue;
                    const request = this.pending.get(entry.target);
                    if (request === undefined) continue;
                    this.unobserve(entry.target);
                    this.mainWindow.imageRequestLimiter.addRequest(request.image, request.url);
                }
            }, { threshold: 0.1 });
        }
        this.observer.observe(target);
    }

    unobserve(target: Element): void {
        this.pending.delete(target);
        this.observer?.unobserve(target);
    }

    clear(): void {
        this.observer?.disconnect();
        this.observer = null;
        this.pending.clear();
    }
}
