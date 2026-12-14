/// <reference path="../../ts/d/NetAPI.d.ts" />
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { InformationPanelLora } from "../../ts/MainWindow/InformationPanel/InformationPanelLora";
import { Lib } from "../../ts/Lib";
import { WebAPI } from "../../ts/WebAPI";

const targets: any[] = [];
import * as InformationPanelItem from "../../ts/MainWindow/InformationPanel/InformationPanelItem";

beforeEach(() => {
    vi.spyOn(InformationPanelItem, "getItemDom").mockImplementation(() => {
        const target: any = { name: "", setAttribute() {}, getAttribute() { return this.name; }, addEventListener(_event: string, callback: () => Promise<void>) { this.click = callback; } };
        targets.push(target);
        return { querySelectorAll: () => [target] } as any;
    });
});

function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>(done => { resolve = done; });
    return { promise, resolve };
}
function element() {
    const attrs: Record<string, string> = {};
    return {
        style: {} as Record<string, string>, dataset: {} as Record<string, string>, children: [] as any[],
        classList: { remove() {}, add() {} },
        set innerHTML(_value: string) { this.children.length = 0; },
        appendChild(child: any) { this.children.push(child); }, replaceChildren() { this.children.length = 0; },
        listeners: {} as Record<string, () => void>,
        addEventListener(name: string, callback: () => void) { this.listeners[name] = callback; },
        setAttribute(name: string, value: string) { attrs[name] = value; },
        getAttribute(name: string) { return attrs[name] ?? null; },
    };
}
afterEach(() => { targets.length = 0; vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("切換 LoRA 後不以較晚返回的 JSON 覆蓋目前預覽", async () => {
    const img = element(), info = element(), other = element();
    const menu: any = { querySelector: (selector: string) => selector === ".js-img" ? img : selector === ".js-info" ? info : other };
    vi.stubGlobal("document", { querySelector: (selector: string) => selector === "#menu-lora" ? menu : { querySelector: () => other }, createElement: () => element() });
    vi.spyOn(Lib, "isTxtSelect").mockReturnValue(false);
    vi.spyOn(Lib, "addEventDblclick").mockImplementation(() => {});
    vi.spyOn(Lib, "newDom").mockImplementation(() => {
        const title = { innerHTML: "" }, text = { innerHTML: "" };
        return { querySelector: (selector: string) => selector === ".loraBox-title" ? title : text, title, text } as any;
    });
    vi.spyOn(WebAPI.Img, "fileIcon").mockReturnValue("preview");
    vi.spyOn(WebAPI, "getA1111LoraResource").mockImplementation(async (_paths: string[], names: string[]) => ({ [names[0]]: [`${names[0]}.json`] } as any));
    const oldJson = deferred<string>();
    vi.spyOn(WebAPI, "getText").mockImplementation((path: string) => path === "old.json" ? oldJson.promise : Promise.resolve('{"name":"new"}'));
    const mainWindow = { config: { settings: { layout: { a1111Models: "models" } } }, menu: { openAtButton() {} }, i18n: { t: () => "" }, imageRequestLimiter: { addRequest() {} } } as any;
    const lora = new InformationPanelLora(mainWindow, { appendChild() {} } as any);
    lora.render("舊", "old", false);
    lora.render("新", "new", false);
    targets[0].name = "old";
    targets[1].name = "new";
    const oldClick = targets[0].click();
    await vi.waitFor(() => expect(WebAPI.getText).toHaveBeenCalledWith("old.json"));
    await targets[1].click();
    oldJson.resolve('{"name":"old"}');
    await oldClick;
    expect(info.children.map(item => item.text.innerHTML)).toEqual(["new"]);

    const previewImage = img.children[0];
    lora.invalidate();
    previewImage.listeners.load();
    previewImage.listeners.error();
    expect(img.style.backgroundImage).toBe("");
    expect(img.children).toEqual([previewImage]);
});
