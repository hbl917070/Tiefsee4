/// <reference path="../../ts/d/NetAPI.d.ts" />
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InformationPanelLoadLifecycle } from "../../ts/MainWindow/InformationPanel/InformationPanelLoadLifecycle";
import { InformationPanelInfo } from "../../ts/MainWindow/InformationPanel/InformationPanelInfo";
import { InformationPanelRelated } from "../../ts/MainWindow/InformationPanel/InformationPanelRelated";
import { WebAPI } from "../../ts/WebAPI";

import * as InformationPanelItem from "../../ts/MainWindow/InformationPanel/InformationPanelItem";
import { RelatedFileItem } from "../../ts/MainWindow/InformationPanel/RelatedFileItem";

beforeEach(() => {
    vi.spyOn(InformationPanelItem, "getItemDom").mockImplementation((_window, data) => ({ textContent: `${data.name}: ${data.value}` } as any));
    vi.spyOn(RelatedFileItem.prototype, "create").mockImplementation(async (path, text) => ({ path, textContent: text, getAttribute: () => path } as any));
    vi.spyOn(RelatedFileItem.prototype, "queueImage").mockImplementation(() => {});
});

function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>(done => { resolve = done; });
    return { promise, resolve };
}
function fakeContainer() {
    const children: any[] = [];
    return {
        children,
        set innerHTML(_html: string) { children.length = 0; },
        appendChild(element: any) { children.push(element); return element; },
        querySelectorAll(selector: string) { return selector === ".mainExifRelatedBox" ? children.filter(x => x.path) : []; },
        querySelector(selector: string) {
            if (selector.includes(".mainExifRelatedBox")) return children.find(x => x.path) ?? null;
            return null;
        },
    };
}
const file = (path: string) => ({ FullPath: path, Type: "file" } as FileInfo2);
const mainWindow = {
    config: { settings: { advanced: { exifReadMaxLength: 1000 }, layout: { civitaiResourcesEnabled: false } }, exif: { whitelist: ["Title"] } },
    fileShow: { getGroupType: () => "image" },
    i18n: { t: (key: string) => key },
} as any;

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("詳細資料面板：非同步整合", () => {
    it("切換檔案後不顯示較晚返回的舊 EXIF 資料", async () => {
        const oldResponse = deferred<any>();
        vi.spyOn(WebAPI, "getExif").mockImplementation((info: FileInfo2) => info.FullPath === "A" ? oldResponse.promise : Promise.resolve({ code: "1", data: [{ group: "", name: "Title", value: "new" }] } as any));
        const container = fakeContainer();
        const panel = new InformationPanelInfo(mainWindow, container as any, () => 1, { invalidate() {} } as any);
        const lifecycle = new InformationPanelLoadLifecycle();
        let path = "A";
        const oldLoad = panel.loadInfo(lifecycle.begin(file("A"), "info", false, () => path));
        path = "B";
        await panel.loadInfo(lifecycle.begin(file("B"), "info", false, () => path));
        oldResponse.resolve({ code: "1", data: [{ group: "", name: "Title", value: "old" }] });
        await oldLoad;
        expect(container.children.map(x => x.textContent)).toEqual(["exif.name.Title: new"]);
    });

    it("清單載入期間已刪除的相關檔案不會重新顯示", async () => {
        const list = deferred<any[]>();
        vi.spyOn(WebAPI, "getRelatedFileList").mockReturnValue(list.promise as any);
        const container = fakeContainer();
        const panel = new InformationPanelRelated(mainWindow, container as any, () => 1);
        const lifecycle = new InformationPanelLoadLifecycle();
        const pending = panel.loadRelated(lifecycle.begin(file("C:\\sample.jpg"), "related", false, () => "C:\\sample.jpg"));
        await panel.updateFileWatcher({ ChangeType: "deleted", FullPath: "C:\\sample.txt", OldFullPath: "" } as FileWatcherData);
        list.resolve([{ path: "C:\\sample.txt", text: "obsolete" }]);
        // 此測試只驗證已刪除的項目，不建立空狀態 DOM。
        vi.spyOn(panel as any, "getRelatedBtnAdd").mockResolvedValue({ textContent: "new" });
        await pending;
        expect(container.children.some(x => x.textContent === "obsolete")).toBe(false);
    });

    it("清單載入期間僅變更大小寫的重新命名會保留新項目", async () => {
        const list = deferred<any[]>();
        vi.spyOn(WebAPI, "getRelatedFileList").mockReturnValue(list.promise as any);
        vi.stubGlobal("WV_File", { GetText: vi.fn().mockResolvedValue("最新內容") });
        const container = fakeContainer();
        const panel = new InformationPanelRelated(mainWindow, container as any, () => 1);
        const lifecycle = new InformationPanelLoadLifecycle();
        const pending = panel.loadRelated(lifecycle.begin(file("C:\\sample.jpg"), "related", false, () => "C:\\sample.jpg"));
        await panel.updateFileWatcher({ ChangeType: "renamed", OldFullPath: "C:\\sample.txt", FullPath: "C:\\Sample.txt" } as FileWatcherData);
        list.resolve([{ path: "C:\\sample.txt", text: "舊內容" }]);
        vi.spyOn(panel as any, "getRelatedBtnAdd").mockResolvedValue({ textContent: "新增" });
        await pending;
        expect(container.children.map(item => ({ path: item.path, text: item.textContent }))).toEqual([
            { path: "C:\\Sample.txt", text: "最新內容" },
        ]);
    });


    it("區分大小寫的相關檔案可共存，刪除一筆不影響另一筆", async () => {
        const list = deferred<any[]>();
        vi.spyOn(WebAPI, "getRelatedFileList").mockReturnValue(list.promise as any);
        const container = fakeContainer();
        const panel = new InformationPanelRelated(mainWindow, container as any, () => 1);
        const lifecycle = new InformationPanelLoadLifecycle();
        const pending = panel.loadRelated(lifecycle.begin(file("C:\\sample.jpg"), "related", false, () => "C:\\sample.jpg"));
        await panel.updateFileWatcher({ ChangeType: "deleted", FullPath: "C:\\sample.txt", OldFullPath: "" } as FileWatcherData);
        list.resolve([
            { path: "C:\\sample.txt", text: "已刪除" },
            { path: "C:\\Sample.txt", text: "應保留" },
        ]);
        vi.spyOn(panel as any, "getRelatedBtnAdd").mockResolvedValue({ textContent: "新增" });
        await pending;
        expect(container.children.map(item => ({ path: item.path, text: item.textContent }))).toEqual([
            { path: "C:\\Sample.txt", text: "應保留" },
        ]);
    });

    it("同時載入僅大小寫不同的兩個相關檔案", async () => {
        vi.spyOn(WebAPI, "getRelatedFileList").mockResolvedValue([
            { path: "C:\\sample.txt", text: "第一筆" },
            { path: "C:\\Sample.txt", text: "第二筆" },
        ] as any);
        const container = fakeContainer();
        const panel = new InformationPanelRelated(mainWindow, container as any, () => 1);
        const lifecycle = new InformationPanelLoadLifecycle();
        await panel.loadRelated(lifecycle.begin(file("C:\\sample.jpg"), "related", false, () => "C:\\sample.jpg"));
        expect(container.children.map(item => item.textContent)).toEqual(["第一筆", "第二筆"]);
    });

});
