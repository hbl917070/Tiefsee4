/// <reference path="../../ts/d/NetAPI.d.ts" />
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CivitaiResources } from "../../ts/MainWindow/InformationPanel/InformationPanelCivitai";
import { Lib } from "../../ts/Lib";

import * as InformationPanelItem from "../../ts/MainWindow/InformationPanel/InformationPanelItem";

beforeEach(() => {
    vi.spyOn(InformationPanelItem, "getItemDom").mockImplementation(() => ({
        value: { innerHTML: "Loading" }, parentNode: null, querySelector() { return this.value; },
    } as any));
});

function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>(done => { resolve = done; });
    return { promise, resolve };
}

afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe("Civitai 資源：請求生命週期", () => {
    it("離開資訊頁後不以過期回應更新錯誤或快取", async () => {
        vi.useFakeTimers();
        const request = deferred<any>();
        const send = vi.spyOn(Lib, "sendGet").mockReturnValue(request.promise as any);
        const saveData = vi.fn();
        const mainWindow = {
            config: { settings: { layout: { civitaiResourcesEnabled: true, civitaiResourcesDomain: "example.invalid" } } },
            db: { getData: vi.fn().mockResolvedValue(undefined), saveData },
        } as any;
        const content = {
            children: [] as any[],
            appendChild(item: any) { this.children.push(item); item.parentNode = this; },
        };
        const collapse = { create: vi.fn().mockResolvedValue({ domBox: {}, domContent: content }) };
        const container = { appendChild: vi.fn() };
        const component = new CivitaiResources(mainWindow, container as any, {} as any, collapse as any);
        let current = true;
        await component.load({ civitaiResources: undefined, lorahashes: undefined, hashes: undefined, tiHashes: undefined, modelHash: "abcdef1234" }, () => current);
        await vi.advanceTimersByTimeAsync(1);
        expect(send).toHaveBeenCalledOnce();
        current = false;
        request.resolve({ error: "Model not found" });
        await vi.runAllTimersAsync();
        expect(content.children[0].value.innerHTML).toBe("Loading");
        expect(saveData).not.toHaveBeenCalled();
    });

    it("資源請求失敗或回應缺少圖片資料時移除空的資源區塊", async () => {
        vi.useFakeTimers();
        vi.spyOn(Lib, "sendGet").mockImplementation(async (_type, url) => url.endsWith("bbb") ? { modelId: 1, model: { name: "invalid" } } : { error: "Model not found" });
        const originalFormat = Object.getOwnPropertyDescriptor(Date.prototype, "format");
        Object.defineProperty(Date.prototype, "format", { configurable: true, value: () => "2026-01-01 00:00:00" });
        try {
            const mainWindow = {
                config: { settings: { layout: { civitaiResourcesEnabled: true, civitaiResourcesDomain: "example.invalid" } } },
                db: { getData: vi.fn().mockResolvedValue(undefined), saveData: vi.fn() },
            } as any;
            const content = {
                children: [] as any[],
                appendChild(item: any) { this.children.push(item); item.parentNode = this; },
                removeChild(item: any) { this.children.splice(this.children.indexOf(item), 1); item.parentNode = null; },
            };
            const section: any = { parentNode: null };
            const container = {
                children: [] as any[],
                appendChild(item: any) { this.children.push(item); item.parentNode = this; },
                removeChild(item: any) { this.children.splice(this.children.indexOf(item), 1); item.parentNode = null; },
            };
            const collapse = { create: vi.fn().mockResolvedValue({ domBox: section, domContent: content }) };
            const component = new CivitaiResources(mainWindow, container as any, {} as any, collapse as any);
            await component.load({ civitaiResources: '[{"hash":"aaa"},{"hash":"bbb"}]', lorahashes: undefined, hashes: undefined, tiHashes: undefined, modelHash: undefined }, () => true);
            expect(container.children).toHaveLength(1);
            await vi.runAllTimersAsync();
            expect(container.children).toHaveLength(0);
        } finally {
            if (originalFormat) Object.defineProperty(Date.prototype, "format", originalFormat);
            else delete (Date.prototype as any).format;
        }
    });

});
