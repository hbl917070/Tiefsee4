import { describe, expect, it } from "vitest";
import { getComfyui } from "../../ts/MainWindow/AiParsingUtility/GetComfyui";

describe("getComfyui：LoraManager 觸發詞", () => {
    // 樣本以兩層原生字串節點合併啟用的觸發詞和直接輸入的提示詞。
    it("依分組狀態串接觸發詞與提示詞", () => {
        const graph = {
            "1": { class_type: "KSampler", inputs: { positive: ["2", 0] } },
            "2": { class_type: "StringConcatenate", inputs: { string_a: ["3", 0], string_b: ["4", 0], delimiter: ", " } },
            "3": { class_type: "TriggerWord Toggle (LoraManager)", inputs: { group_mode: true, allow_strength_adjustment: false, orinalMessage: "alpha, beta, gamma", toggle_trigger_words: { __value__: [
                { text: "alpha, beta", active: true, items: [{ text: "alpha", active: true }, { text: "beta", active: false }] },
                { text: "gamma", active: false, items: [{ text: "gamma", active: true }] },
            ] } } },
            "4": { class_type: "StringConcatenate", inputs: { string_b: "a garden", delimiter: ", ", string_a: "blue sky" } },
        };
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Prompt", text: "alpha, blue sky, a garden" }]);
    });

    // 非分組模式保留順序、啟用狀態及權重；同時支援 JSON 字串格式。
    it("解析非分組觸發詞及權重", () => {
        const graph = {
            "1": { class_type: "KSampler", inputs: { positive: ["2", 0] } },
            "2": { class_type: "TriggerWord Toggle (LoraManager)", inputs: { group_mode: false, allow_strength_adjustment: true, toggle_trigger_words: JSON.stringify([
                { text: "(alpha:1.25)", active: true }, { text: "beta", active: true, strength: 0.8 }, { text: "off", active: false },
            ]) } },
        };
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Prompt", text: "(alpha:1.25), (beta:0.80)" }]);
    });

    // 外部明確提供不同觸發詞時，上游節點會使用新值而非舊開關狀態。
    it("使用已改變的直接觸發詞輸入", () => {
        const graph = {
            "1": { class_type: "KSampler", inputs: { positive: ["2", 0] } },
            "2": { class_type: "TriggerWord Toggle (LoraManager)", inputs: { orinalMessage: "alpha", trigger_words: "beta", toggle_trigger_words: [{ text: "alpha", active: true }] } },
        };
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Prompt", text: "beta" }]);
    });

    // 可還原的文字節點會覆寫舊觸發詞；連線也可能通過 Switch。
    it("讀取連接的文字節點並覆寫舊觸發詞", () => {
        const graph = {
            "1": { class_type: "KSampler", inputs: { positive: ["2", 0] } },
            "2": { class_type: "TriggerWord Toggle (LoraManager)", inputs: { orinalMessage: "alpha", trigger_words: ["3", 0], toggle_trigger_words: [{ text: "alpha", active: true }] } },
            "3": { class_type: "ComfySwitchNode", inputs: { switch: true, on_true: ["4", 0], on_false: "unused" } },
            "4": { class_type: "PrimitiveStringMultiline", inputs: { value: "beta" } },
        };
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Prompt", text: "beta" }]);
    });

    // 空字串仍是有效輸入，分隔符不能因任一邊為空而被略過。
    it("保留空文字的分隔符", () => {
        const graph = {
            "1": { class_type: "KSampler", inputs: { positive: ["2", 0] } },
            "2": { class_type: "StringConcatenate", inputs: { string_a: "", string_b: "sky", delimiter: ", " } },
        };
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Prompt", text: ", sky" }]);
    });
});
