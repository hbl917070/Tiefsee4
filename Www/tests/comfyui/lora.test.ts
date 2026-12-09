import { describe, expect, it } from "vitest";
import { getComfyui } from "../../ts/MainWindow/AiParsingUtility/GetComfyui";

describe("getComfyui：LoRA 節點", () => {
    // 一般 LoRA 節點應顯示非零權重，並去除浮點運算造成的多餘位數。
    it("格式化一般 LoRA 權重", () => {
        const graph = { "1": { class_type: "LoraLoader", inputs: { lora_name: "example.safetensors", strength_model: 0.1 + 0.2, strength_clip: 0 } } };
        expect(getComfyui(JSON.stringify(graph))).toEqual([{ nodeTitle: "LoRA", sort: 10000, data: [{ title: "example.safetensors", text: "Model Strength: 0.3" }] }]);
    });

    // LoRA Stacker 的 simple 模式共用模型與 CLIP 權重；None 與全零項目略過。
    it("解析 LoRA Stacker 並忽略停用項目", () => {
        const graph = { "1": { class_type: "LoRA Stacker", inputs: { input_mode: "simple", lora_count: 3, lora_name_1: "style", lora_wt_1: 0.75, lora_name_2: "None", lora_wt_2: 1, lora_name_3: "zero", lora_wt_3: 0 } } };
        expect(getComfyui(JSON.stringify(graph))).toEqual([{ nodeTitle: "LoRA", sort: 10000, data: [{ title: "style", text: "Model Strength: 0.75,\nClip Strength: 0.75" }] }]);
    });

    // CR Stack 只顯示開關啟用的項目，並保留個別的模型與 CLIP 權重。
    it("解析 CR LoRA Stack 開關", () => {
        const graph = { "1": { class_type: "CR LoRA Stack", inputs: { switch_1: "Off", lora_name_1: "off", model_weight_1: 1, clip_weight_1: 1, switch_2: "On", lora_name_2: "style", model_weight_2: 0.8, clip_weight_2: 0.6 } } };
        expect(getComfyui(JSON.stringify(graph))).toEqual([{ nodeTitle: "LoRA", sort: 10000, data: [{ title: "style", text: "Model Strength: 0.8,\nClip Strength: 0.6" }] }]);
    });

    // Power LoRA 只顯示啟用的項目；測試同時包含物件形式的節點標頭。
    it("解析 rgthree Power LoRA 的啟用狀態", () => {
        const graph = { "1": { class_type: "Power Lora Loader (rgthree)", inputs: { PowerLoraLoaderHeaderWidget: {}, lora_1: { on: true, lora: "style", strength: 0.7 }, lora_2: { on: false, lora: "off", strength: 1 }, lora_3: { on: "true", lora: "None", strength: 1 } } } };
        expect(getComfyui(JSON.stringify(graph))).toEqual([{ nodeTitle: "LoRA", sort: 10000, data: [{ title: "style", text: "Strength: 0.7" }] }]);
    });

    // LoraManager 從 __value__ 陣列挑出 active 項目並保留兩種權重。
    it("解析 LoraManager 的啟用項目", () => {
        const graph = { "1": { class_type: "Lora Loader (LoraManager)", inputs: { loras: { __value__: [{ name: "style", active: true, strength: 0.5, clipStrength: 0.8 }, { name: "off", active: false, strength: 1, clipStrength: 1 }] } } } };
        expect(getComfyui(JSON.stringify(graph))).toEqual([{ nodeTitle: "LoRA", sort: 10000, data: [{ title: "style", text: "Strength: 0.5,\nClip Strength: 0.8" }] }]);
    });

    // 圖片中 LoraManager 直接儲存陣列及字串權重，停用項目不應顯示。
    it("解析 LoraManager 的陣列格式及預設 CLIP 權重", () => {
        const graph = { "1": { class_type: "Lora Loader (LoraManager)", inputs: { loras: [
            { name: "portrait", active: true, strength: "0.80", clipStrength: "0.80" },
            { name: "detail", active: true, strength: "0.50" },
            { name: "disabled", active: false, strength: "1.00", clipStrength: "1.00" },
            null,
        ] } } };
        expect(getComfyui(JSON.stringify(graph))).toEqual([{ nodeTitle: "LoRA", sort: 10000, data: [
            { title: "portrait", text: "Strength: 0.80,\nClip Strength: 0.80" },
            { title: "detail", text: "Strength: 0.50,\nClip Strength: 0.50" },
        ] }]);
    });

    // easy loraStack 明確關閉時不輸出，即使節點仍保留已設定的 LoRA。
    it("略過已關閉的 easy loraStack", () => {
        const graph = { "1": { class_type: "easy loraStack", inputs: { toggle: false, lora_1_name: "style", lora_1_strength: 1, lora_1_model_strength: 1, lora_1_clip_strength: 1 } } };
        expect(getComfyui(JSON.stringify(graph))).toEqual([]);
    });

    // easy loraStack 啟用時，讀取強度與模型、CLIP 權重。
    it("解析啟用的 easy loraStack", () => {
        const graph = { "1": { class_type: "easy loraStack", inputs: { toggle: true, lora_1_name: "style", lora_1_strength: 0.7, lora_1_model_strength: 0.8, lora_1_clip_strength: 0.9 } } };
        expect(getComfyui(JSON.stringify(graph))).toEqual([{ nodeTitle: "LoRA", sort: 10000, data: [{ title: "style", text: "Strength: 0.7,\nModel Strength: 0.8,\nClip Strength: 0.9" }] }]);
    });

    // rgthree 堆疊節點略過 None 與零強度，顯示其他 LoRA。
    it("解析 rgthree LoRA 堆疊", () => {
        const graph = { "1": { class_type: "Lora Loader Stack (rgthree)", inputs: { lora_01: "style", strength_01: 0.7, lora_02: "None", strength_02: 1, lora_03: "zero", strength_03: 0 } } };
        expect(getComfyui(JSON.stringify(graph))).toEqual([{ nodeTitle: "LoRA", sort: 10000, data: [{ title: "style", text: "Strength: 0.7" }] }]);
    });

    // Stacker 的進階模式分別讀取模型及 CLIP 權重。
    it("解析 LoRA Stacker 進階模式", () => {
        const graph = { "1": { class_type: "LoRA Stacker", inputs: { input_mode: "advanced", lora_count: 1, lora_name_1: "style", model_str_1: 0.7, clip_str_1: 0.4 } } };
        expect(getComfyui(JSON.stringify(graph))).toEqual([{ nodeTitle: "LoRA", sort: 10000, data: [{ title: "style", text: "Model Strength: 0.7,\nClip Strength: 0.4" }] }]);
    });
});
