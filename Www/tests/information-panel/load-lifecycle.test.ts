/// <reference path="../../ts/d/NetAPI.d.ts" />

import { describe, expect, it } from "vitest";
import { InformationPanelLoadLifecycle } from "../../ts/MainWindow/InformationPanel/InformationPanelLoadLifecycle";

const file = (path: string) => ({ FullPath: path } as FileInfo2);
function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>(done => { resolve = done; });
    return { promise, resolve };
}

describe("詳細資料面板：載入生命週期", () => {
    it("切換檔案後不採用較晚返回的舊資料", async () => {
        const lifecycle = new InformationPanelLoadLifecycle();
        let currentPath = "A";
        const first = lifecycle.begin(file("A"), "info", false, () => currentPath);
        const request = deferred<string>();
        const rendered: string[] = [];
        const pending = request.promise.then(value => { if (first.isCurrent()) rendered.push(value); });
        currentPath = "B";
        const second = lifecycle.begin(file("B"), "info", false, () => currentPath);
        if (second.isCurrent()) rendered.push(second.file.FullPath);
        request.resolve("A");
        await pending;
        expect(rendered).toEqual(["B"]);
    });

    it("切換頁籤、關閉面板或重載同一檔案時使舊載入失效", () => {
        const lifecycle = new InformationPanelLoadLifecycle();
        const info = lifecycle.begin(file("A"), "info", false, () => "A");
        const related = lifecycle.begin(file("A"), "related", false, () => "A");
        expect(info.isCurrent()).toBe(false);
        expect(related.isCurrent()).toBe(true);
        const reload = lifecycle.begin(file("A"), "related", false, () => "A");
        expect(related.isCurrent()).toBe(false);
        lifecycle.invalidate();
        expect(reload.isCurrent()).toBe(false);
    });

    it("壓縮檔路徑不一致時仍允許載入並淘汰舊工作", () => {
        const lifecycle = new InformationPanelLoadLifecycle();
        const archive = lifecycle.begin(file("materialized"), "info", true, () => "logical");
        expect(archive.isCurrent()).toBe(true);
        lifecycle.begin(file("next"), "info", true, () => "logical");
        expect(archive.isCurrent()).toBe(false);
        const normal = lifecycle.begin(file("materialized"), "info", false, () => "logical");
        expect(normal.isCurrent()).toBe(false);
    });
});
