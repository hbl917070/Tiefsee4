import { describe, expect, it } from "vitest";
import { AiParsingUtility } from "../ts/MainWindow/AiParsingUtility/AiParsingUtility";

describe("AiParsingUtility.getA1111", () => {
    // 以去識別化的 WebUI 圖片參數驗證完整欄位順序與內容。
    it("解析依 WebUI 圖片結構改寫的安全資料", () => {
        const metadata = [
            "a quiet landscape, blue sky",
            "Negative prompt: blurry, low quality",
            'Steps: 24, Sampler: Euler, Schedule type: Simple, CFG scale: 4, Shift: 3, Seed: 12345, Size: 768x1024, Model: example, Model hash: abc123, Module 1: example-a, Module 2: example-b, RNG: CPU, Lora hashes: "style-a: 1234, style-b: 5678", Emphasis: No norm, Beta schedule alpha: 0.6, Beta schedule beta: 0.6, Version: example',
        ].join("\n");

        expect(AiParsingUtility.getA1111(metadata)).toEqual([
            { title: "Prompt", text: "a quiet landscape, blue sky" },
            { title: "Negative prompt", text: "blurry, low quality" },
            { title: "Steps", text: "24" },
            { title: "Sampler", text: "Euler" },
            { title: "Schedule type", text: "Simple" },
            { title: "CFG scale", text: "4" },
            { title: "Shift", text: "3" },
            { title: "Seed", text: "12345" },
            { title: "Size", text: "768x1024" },
            { title: "Model", text: "example" },
            { title: "Model hash", text: "abc123" },
            { title: "Module 1", text: "example-a" },
            { title: "Module 2", text: "example-b" },
            { title: "RNG", text: "CPU" },
            { title: "Lora hashes", text: "style-a: 1234, \nstyle-b: 5678" },
            { title: "Emphasis", text: "No norm" },
            { title: "Beta schedule alpha", text: "0.6" },
            { title: "Beta schedule beta", text: "0.6" },
            { title: "Version", text: "example" },
        ]);
    });

    // 沒有正向與負向提示詞時，仍可從 Steps 開始解析。
    it("解析缺少正負提示詞的參數", () => {
        expect(AiParsingUtility.getA1111("Steps: 20, Seed: 0")).toEqual([
            { title: "Steps", text: "20" },
            { title: "Seed", text: "0" },
        ]);
    });

    // 引號內的逗號不分割欄位，跳脫引號應還原成一般引號。
    it("保留引號內逗號並還原跳脫引號", () => {
        const input = String.raw`Steps: 20, Detail: "blue sky, \"bright\" clouds", Seed: 7`;
        expect(AiParsingUtility.getA1111(input)).toEqual([
            { title: "Steps", text: "20" },
            { title: "Detail", text: 'blue sky, "bright" clouds' },
            { title: "Seed", text: "7" },
        ]);
    });

    // 空字串不應產生空白欄位。
    it("空輸入不產生欄位", () => {
        expect(AiParsingUtility.getA1111("")).toEqual([]);
    });

    // 僅有負向提示詞時不應誤加正向提示詞，且仍能解析後續參數。
    it("解析沒有正向提示詞的負向提示詞", () => {
        expect(AiParsingUtility.getA1111("Negative prompt: blur, noise\nSteps: 12, Seed: 9")).toEqual([
            { title: "Negative prompt", text: "blur, noise" },
            { title: "Steps", text: "12" },
            { title: "Seed", text: "9" },
        ]);
    });

    // 舊版換行後的 Template 與 Negative Template 是獨立區段，不屬於 Steps。
    it("解析舊版 Template 區段", () => {
        expect(AiParsingUtility.getA1111("landscape\nNegative prompt: blur\nSteps: 20, Seed: 1\nTemplate: scenic {prompt}\nNegative Template: avoid {negative}")).toEqual([
            { title: "Prompt", text: "landscape" },
            { title: "Negative prompt", text: "blur" },
            { title: "Steps", text: "20" },
            { title: "Seed", text: "1" },
            { title: "\nTemplate", text: "scenic {prompt}" },
            { title: "\nNegative Template", text: "avoid {negative}" },
        ]);
    });

    // 新版同一行的 Template 與 Negative Template 視為一般參數。
    it("解析行內 Template 參數", () => {
        expect(AiParsingUtility.getA1111('Steps: 20, Template: "a, {prompt}", Negative Template: "bad, {negative}", Seed: 1')).toEqual([
            { title: "Steps", text: "20" },
            { title: "Template", text: "a, {prompt}" },
            { title: "Negative Template", text: "bad, {negative}" },
            { title: "Seed", text: "1" },
        ]);
    });

    // 巢狀大括號與中括號內的逗號不切開欄位，後續一般欄位仍可解析。
    it("保留巢狀大括號及中括號內的逗號", () => {
        expect(AiParsingUtility.getA1111("Steps: 20, Data: {outer: [a, {inner: [b, c]}], other: d}, List: [one, {two: [three, four]}], Seed: 7")).toEqual([
            { title: "Steps", text: "20" },
            { title: "Data", text: "{outer: [a, {inner: [b, c]}], other: d}" },
            { title: "List", text: "[one, {two: [three, four]}]" },
            { title: "Seed", text: "7" },
        ]);
    });

    // 合法 JSON 包含巢狀陣列與逗號時，應完整解析並格式化，不影響後續欄位。
    it("格式化巢狀 JSON 並保留後續參數", () => {
        expect(AiParsingUtility.getA1111('Steps: 20, Civitai resources: [{"type":"lora","ids":[1,2]}], Seed: 7')).toEqual([
            { title: "Steps", text: "20" },
            { title: "Civitai resources", text: '[{"type": "lora",\n"ids": [1,\n2]}]' },
            { title: "Seed", text: "7" },
        ]);
    });

    // JSON 字串中的逗號與成對括號是內容，不能切開 JSON 或後續欄位。
    it("保留 JSON 字串中的標點符號", () => {
        expect(AiParsingUtility.getA1111('Steps: 20, Data: {"text":"a, [b]", "items":["x,y", "z"]}, Seed: 7')).toEqual([
            { title: "Steps", text: "20" },
            { title: "Data", text: '{"text": "a, [b]",\n"items": ["x,y",\n"z"]}' },
            { title: "Seed", text: "7" },
        ]);
    });

    // 已知限制：引號內未配對的括號應當作文字，但目前會干擾後續參數切割。
    it.fails("保留引號內未配對的括號及後續欄位", () => {
        expect(AiParsingUtility.getA1111('Steps: 20, Detail: "open [", Seed: 7')).toEqual([
            { title: "Steps", text: "20" },
            { title: "Detail", text: "open [" },
            { title: "Seed", text: "7" },
        ]);
    });

    // 空的參數值不應輸出，但其後的非空值仍應保留。
    it("略過空參數並保留後續欄位", () => {
        expect(AiParsingUtility.getA1111('Steps: 20, Empty: , Quoted empty: "", Seed: 7')).toEqual([
            { title: "Steps", text: "20" },
            { title: "Seed", text: "7" },
        ]);
    });

    // 引號內的跳脫換行應還原，而值內的冒號不應被誤認成新欄位。
    it("還原引號內換行並保留值中的冒號", () => {
        expect(AiParsingUtility.getA1111(String.raw`Steps: 20, Detail: "first: line\nsecond: line", Seed: 7`)).toEqual([
            { title: "Steps", text: "20" },
            { title: "Detail", text: "first: line\nsecond: line" },
            { title: "Seed", text: "7" },
        ]);
    });

    // ControlNet 各編號欄位內，只有最外層的逗號應轉成換行。
    it.each(["ControlNet", "ControlNet 0", "ControlNet 1", "ControlNet 2"])("格式化 %s 並保留巢狀值", (title) => {
        const input = `Steps: 20, ${title}: "Module: canny, Resize Mode: (a, b), Thresholds: [1, 2], Options: {x: 1, y: 2}", Seed: 7`;
        expect(AiParsingUtility.getA1111(input)).toEqual([
            { title: "Steps", text: "20" },
            { title, text: "Module: canny, \nResize Mode: (a, b), \nThresholds: [1, 2], \nOptions: {x: 1, y: 2}" },
            { title: "Seed", text: "7" },
        ]);
    });

    // 非 JSON 的 Tiled Diffusion 參數應保留整組大括號，並在各項目間換行。
    it("格式化舊版 Tiled Diffusion 參數", () => {
        expect(AiParsingUtility.getA1111("Steps: 20, Tiled Diffusion: {'Method': 'MultiDiffusion', 'Tile width': 96}, Seed: 7")).toEqual([
            { title: "Steps", text: "20" },
            { title: "Tiled Diffusion", text: "{'Method': 'MultiDiffusion', \n'Tile width': 96}" },
            { title: "Seed", text: "7" },
        ]);
    });

    // LoRA 與 TI 雜湊列表中的逗號應轉成換行，且不影響後面的欄位。
    it.each(["Lora hashes", "TI hashes"])("格式化 %s", (title) => {
        expect(AiParsingUtility.getA1111(`Steps: 20, ${title}: "one: abc, two: def", Seed: 7`)).toEqual([
            { title: "Steps", text: "20" },
            { title, text: "one: abc, \ntwo: def" },
            { title: "Seed", text: "7" },
        ]);
    });
});
