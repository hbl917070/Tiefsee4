import { describe, expect, it } from "vitest";
import { getComfyui } from "../../ts/MainWindow/AiParsingUtility/GetComfyui";

describe("getComfyui：排序與去重", () => {
    // 同類採樣節點按提示詞長度排序；相同的連續提示詞只在第一個節點輸出。
    it("對多個採樣節點排序並省略重複提示詞", () => {
        const graph = {
            "1": { class_type: "KSamplerAdvanced", inputs: { positive: ["11", 0], negative: ["14", 0], steps: 10 } },
            "2": { class_type: "KSamplerAdvanced", inputs: { positive: ["12", 0], negative: ["14", 0], steps: 20 } },
            "3": { class_type: "KSamplerAdvanced", inputs: { positive: ["13", 0], negative: ["14", 0], steps: 30 } },
            "11": { class_type: "Text", inputs: { text: "short" } },
            "12": { class_type: "Text", inputs: { text: "a longer prompt" } },
            "13": { class_type: "Text", inputs: { text: "a longer prompt" } },
            "14": { class_type: "Text", inputs: { text: "blur" } },
        };
        expect(getComfyui(JSON.stringify(graph))).toEqual([
            { nodeTitle: "KSamplerAdvanced", sort: 9985, data: [{ title: "Prompt", text: "a longer prompt" }, { title: "Steps", text: "20" }] },
            { nodeTitle: "KSamplerAdvanced", sort: 9995, data: [{ title: "Prompt", text: "short" }, { title: "Negative prompt", text: "blur" }, { title: "Steps", text: "10" }] },
            { nodeTitle: "KSamplerAdvanced", sort: 10000, data: [{ title: "Steps", text: "30" }] },
        ]);
    });

    // 全部輸出欄位都因重複而被省略的節點，不應留下空白群組。
    it("省略去重後沒有任何資料的節點", () => {
        const graph = {
            "1": { class_type: "KSampler", inputs: { positive: ["3", 0] } },
            "2": { class_type: "KSampler", inputs: { positive: ["3", 0] } },
            "3": { class_type: "Text", inputs: { text: "sky" } },
        };
        expect(getComfyui(JSON.stringify(graph))).toEqual([{ nodeTitle: "KSampler", sort: 9997, data: [{ title: "Prompt", text: "sky" }] }]);
    });

    // 目前去重比較前一次的提示詞；A、B、A 的第三個 A 仍會輸出。
    it("保留非連續重複的提示詞", () => {
        const graph = {
            "1": { class_type: "KSampler", inputs: { positive: ["4", 0], steps: 1 } },
            "2": { class_type: "KSampler", inputs: { positive: ["5", 0], steps: 2 } },
            "3": { class_type: "KSampler", inputs: { positive: ["4", 0], steps: 3 } },
            "4": { class_type: "Text", inputs: { text: "A" } },
            "5": { class_type: "Text", inputs: { text: "B" } },
        };
        expect(getComfyui(JSON.stringify(graph))).toEqual([
            { nodeTitle: "KSampler", sort: 9999, data: [{ title: "Prompt", text: "A" }, { title: "Steps", text: "1" }] },
            { nodeTitle: "KSampler", sort: 9999, data: [{ title: "Prompt", text: "B" }, { title: "Steps", text: "2" }] },
            { nodeTitle: "KSampler", sort: 9999, data: [{ title: "Prompt", text: "A" }, { title: "Steps", text: "3" }] },
        ]);
    });

    // 類別順序由解析器遍歷規則決定，不因 JSON 節點 ID 或提示詞長度而跨類別移動。
    it("維持不同採樣類別的群組順序", () => {
        const graph = {
            "1": { class_type: "KSamplerAdvanced", inputs: { positive: ["4", 0] } },
            "2": { class_type: "KSampler", inputs: { positive: ["3", 0] } },
            "3": { class_type: "Text", inputs: { text: "short" } },
            "4": { class_type: "Text", inputs: { text: "longer prompt" } },
        };
        expect(getComfyui(JSON.stringify(graph))).toEqual([
            { nodeTitle: "KSampler", sort: 9995, data: [{ title: "Prompt", text: "short" }] },
            { nodeTitle: "KSamplerAdvanced", sort: 19987, data: [{ title: "Prompt", text: "longer prompt" }] },
        ]);
    });
});
