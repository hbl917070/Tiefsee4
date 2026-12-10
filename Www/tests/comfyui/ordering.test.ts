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

    // 非連續出現的正向及負向提示詞也要分別去重，其他參數仍保留。
    it("省略非連續重複的提示詞", () => {
        const graph = {
            "1": { class_type: "KSampler", inputs: { positive: ["4", 0], negative: ["5", 0], steps: 1 } },
            "2": { class_type: "KSampler", inputs: { positive: ["5", 0], negative: ["4", 0], steps: 2 } },
            "3": { class_type: "KSampler", inputs: { positive: ["4", 0], negative: ["5", 0], steps: 3 } },
            "4": { class_type: "Text", inputs: { text: "A" } },
            "5": { class_type: "Text", inputs: { text: "B" } },
        };
        expect(getComfyui(JSON.stringify(graph))).toEqual([
            { nodeTitle: "KSampler", sort: 9999, data: [{ title: "Prompt", text: "A" }, { title: "Negative prompt", text: "B" }, { title: "Steps", text: "1" }] },
            { nodeTitle: "KSampler", sort: 9999, data: [{ title: "Prompt", text: "B" }, { title: "Negative prompt", text: "A" }, { title: "Steps", text: "2" }] },
            { nodeTitle: "KSampler", sort: 10000, data: [{ title: "Steps", text: "3" }] },
        ]);
    });

    // 已知及相容模式採樣節點先取得提示詞，後處理的細節修復與放大節點保留其他參數。
    it("優先顯示採樣節點的提示詞", () => {
        const graph = {
            "1": { class_type: "FaceDetailer", inputs: { positive: ["6", 0], steps: 1 } },
            "2": { class_type: "UltimateSDUpscale", inputs: { positive: ["7", 0], steps: 2 } },
            "3": { class_type: "KSampler (Efficient)", inputs: { positive: ["6", 0], steps: 3 } },
            "4": { class_type: "CustomSampler", inputs: { positive: ["7", 0], model: ["8", 0], cfg: 5, steps: 4 } },
            "6": { class_type: "Text", inputs: { text: "sky" } },
            "7": { class_type: "Text", inputs: { text: "garden" } },
            "8": { class_type: "Loader", inputs: { ckpt_name: "model" } },
        };
        const result = getComfyui(JSON.stringify(graph));
        expect(result.map(item => item.nodeTitle)).toEqual(["KSampler (Efficient)", "CustomSampler", "FaceDetailer", "UltimateSDUpscale"]);
        expect(result.map(item => item.data)).toEqual([
            [{ title: "Prompt", text: "sky" }, { title: "Steps", text: "3" }],
            [{ title: "Prompt", text: "garden" }, { title: "Steps", text: "4" }, { title: "CFG", text: "5" }, { title: "Model", text: "model" }],
            [{ title: "Steps", text: "1" }],
            [{ title: "Steps", text: "2" }],
        ]);
    });

    // 遮罩重繪即使排在 JSON 前面，也不應搶走一般採樣節點的重複提示詞。
    it("先處理採樣節點，再處理 MaskDetailerPipe", () => {
        const graph = {
            "1": { class_type: "MaskDetailerPipe", inputs: { basic_pipe: ["3", 0], steps: 12 } },
            "2": { class_type: "KSampler", inputs: { positive: ["4", 0], negative: ["5", 0], steps: 20 } },
            "3": { class_type: "ToBasicPipe", inputs: { positive: ["4", 0], negative: ["5", 0] } },
            "4": { class_type: "Text", inputs: { text: "garden" } },
            "5": { class_type: "Text", inputs: { text: "blur" } },
        };
        const result = getComfyui(JSON.stringify(graph));
        expect(result.map(item => item.nodeTitle)).toEqual(["KSampler", "MaskDetailerPipe"]);
        expect(result.map(item => item.data)).toEqual([
            [{ title: "Prompt", text: "garden" }, { title: "Negative prompt", text: "blur" }, { title: "Steps", text: "20" }],
            [{ title: "Steps", text: "12" }],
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
