import { describe, expect, it } from "vitest";
import { getComfyui } from "../../ts/MainWindow/AiParsingUtility/GetComfyui";

describe("getComfyui：StringFormat", () => {
    // 對照真實工作流：兩個提示詞連接至格式節點，再送入文字編碼器。
    it("依範本順序串接各個連線的文字", () => {
        const graph = {
            "1": { class_type: "KSamplerAdvanced", inputs: { positive: ["2", 0] } },
            "2": { class_type: "CLIPTextEncode", inputs: { text: ["3", 0] } },
            "3": { class_type: "StringFormat", inputs: { f_string: "{a}\n{b}", "values.a": ["4", 0], "values.b": ["5", 0] } },
            "4": { class_type: "CR Prompt Text", inputs: { prompt: "a quiet forest" } },
            "5": { class_type: "CR Prompt Text", inputs: { prompt: "soft sunlight" } },
        };
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Prompt", text: "a quiet forest\nsoft sunlight" }]);
    });

    // 大括號跳脫只處理範本，代入的文字不可再被解析。
    it("支援跳脫大括號、重複變數與重排順序", () => {
        const graph = {
            "1": { class_type: "KSampler", inputs: { positive: ["2", 0] } },
            "2": { class_type: "StringFormat", inputs: { f_string: "{{{b}}}: {a} / {b}", "values.a": "{b}", "values.b": "cat" } },
        };
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Prompt", text: "{cat}: {b} / cat" }]);
    });

    // 未引用的輸入不會影響結果；空字串是有效值。
    it("允許空文字並忽略範本未使用的輸入", () => {
        const graph = {
            "1": { class_type: "KSampler", inputs: { positive: ["2", 0] } },
            "2": { class_type: "StringFormat", inputs: { f_string: "before{a}after", "values.a": "", "values.b": ["missing", 0] } },
        };
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Prompt", text: "beforeafter" }]);
    });

    // 範本可由另一個字串節點提供，並用於負向提示詞。
    it("讀取連線的範本並組合負向提示詞", () => {
        const graph = {
            "1": { class_type: "KSampler", inputs: { negative: ["2", 0] } },
            "2": { class_type: "StringFormat", inputs: { f_string: ["3", 0], "values.a": ["4", 0] } },
            "3": { class_type: "PrimitiveString", inputs: { value: "avoid {a}" } },
            "4": { class_type: "PrimitiveString", inputs: { value: "blur" } },
        };
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Negative prompt", text: "avoid blur" }]);
    });

    // 格式錯誤、缺值或 Python 特有的格式選項不可誤顯示成最終提示詞。
    it.each(["{missing}", "{a!r}", "{a:>10}", "{a.x}", "{a[0]}", "{a", "a}", "{}"])("不猜測無法還原的範本 %s", (template) => {
        const graph = {
            "1": { class_type: "KSampler", inputs: { positive: ["2", 0], steps: 5 } },
            "2": { class_type: "StringFormat", inputs: { f_string: template, "values.a": "cat" } },
        };
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Steps", text: "5" }]);
    });

    // 未知的動態來源不能用其輸入或範本代替實際執行結果。
    it("缺少變數或動態文字時不顯示不完整結果", () => {
        const graph = {
            "1": { class_type: "KSampler", inputs: { positive: ["2", 0], steps: 5 } },
            "2": { class_type: "StringFormat", inputs: { f_string: "{a} {b}", "values.a": "cat", "values.b": ["3", 0] } },
            "3": { class_type: "LCVisionCaption", inputs: { prompt: "describe the image" } },
        };
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Steps", text: "5" }]);
    });

    // 未提供插槽或傳入非文字值時，不應推測 Python 的輸出。
    it.each([undefined, 42, true])("不猜測缺失或非文字的插槽值 %s", (value) => {
        const graph = {
            "1": { class_type: "KSampler", inputs: { positive: ["2", 0], steps: 5 } },
            "2": { class_type: "StringFormat", inputs: { f_string: "{a}", "values.a": value } },
        };
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Steps", text: "5" }]);
    });

    // 巢狀格式節點可重用，但循環連線不應造成無限遞迴。
    it("處理巢狀節點並拒絕循環連線", () => {
        const graph: Record<string, { class_type: string; inputs: Record<string, unknown> }> = {
            "1": { class_type: "KSampler", inputs: { positive: ["2", 0], steps: 5 } },
            "2": { class_type: "StringFormat", inputs: { f_string: "{a} {a}", "values.a": ["3", 0] } },
            "3": { class_type: "StringFormat", inputs: { f_string: "[{b}]", "values.b": "cat" } },
        };
        expect(getComfyui(JSON.stringify(graph))[0].data[0]).toEqual({ title: "Prompt", text: "[cat] [cat]" });
        graph["3"].inputs["values.b"] = ["2", 0];
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Steps", text: "5" }]);
    });

    // StringFormat 只有一個輸出，無效端口不能讀取第一個輸出的文字。
    it("忽略無效的輸出端口", () => {
        const graph = {
            "1": { class_type: "KSampler", inputs: { positive: ["2", 1], steps: 5 } },
            "2": { class_type: "StringFormat", inputs: { f_string: "cat" } },
        };
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Steps", text: "5" }]);
    });

    // 大量重複插值不可讓 metadata 無限制放大 UI 記憶體使用量。
    it("拒絕過大的格式化輸出", () => {
        const graph = {
            "1": { class_type: "KSampler", inputs: { positive: ["2", 0], steps: 5 } },
            "2": { class_type: "StringFormat", inputs: { f_string: "{a}{a}", "values.a": "x".repeat(300000) } },
        };
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Steps", text: "5" }]);
    });
});
