import { describe, expect, it } from "vitest";
import { getComfyui } from "../../ts/MainWindow/AiParsingUtility/GetComfyui";

describe("getComfyui：Switch 的 LoRA 分支", () => {
    // 切換模型時，只排除未選中的分支，連接的布林值也要生效。
    it.each([[false, "left"], [true, "right"]])("只顯示 Switch 為 %s 時選中的 LoRA", (selected, expected) => {
        const graph = {
            "1": { class_type: "KSampler", inputs: { model: ["2", 0], steps: 8 } },
            "2": { class_type: "ComfySwitchNode", inputs: { switch: ["5", 0], on_false: ["3", 0], on_true: ["4", 0] } },
            "3": { class_type: "LoraLoaderModelOnly", inputs: { lora_name: "left", strength_model: 1 } },
            "4": { class_type: "LoraLoaderModelOnly", inputs: { lora_name: "right", strength_model: 1 } },
            "5": { class_type: "PrimitiveBoolean", inputs: { value: selected } },
        };
        expect(getComfyui(JSON.stringify(graph)).find(x => x.nodeTitle === "LoRA")?.data).toEqual([{ title: expected, text: "Model Strength: 1" }]);
    });

    // 選中與未選中路徑共享的上游 LoRA 仍有作用，不可因為出現在未選分支而刪除。
    it("保留兩個分支共用的上游 LoRA", () => {
        const graph = {
            "1": { class_type: "KSampler", inputs: { model: ["2", 0] } },
            "2": { class_type: "ComfySwitchNode", inputs: { switch: false, on_false: ["3", 0], on_true: ["4", 0] } },
            "3": { class_type: "LoraLoaderModelOnly", inputs: { lora_name: "active", strength_model: 1, model: ["5", 0] } },
            "4": { class_type: "LoraLoaderModelOnly", inputs: { lora_name: "inactive", strength_model: 1, model: ["5", 0] } },
            "5": { class_type: "LoraLoaderModelOnly", inputs: { lora_name: "shared", strength_model: 1 } },
        };
        expect(getComfyui(JSON.stringify(graph)).find(x => x.nodeTitle === "LoRA")?.data.map(x => x.title)).toEqual(["active", "shared"]);
    });

    // 未選中的節點若也被另一採樣節點使用，仍應保留。
    it("保留其他採樣節點使用的 LoRA", () => {
        const graph = {
            "1": { class_type: "KSampler", inputs: { model: ["2", 0] } },
            "2": { class_type: "ComfySwitchNode", inputs: { switch: false, on_false: ["3", 0], on_true: ["4", 0] } },
            "3": { class_type: "LoraLoaderModelOnly", inputs: { lora_name: "first", strength_model: 1 } },
            "4": { class_type: "LoraLoaderModelOnly", inputs: { lora_name: "second", strength_model: 1 } },
            "5": { class_type: "KSampler", inputs: { model: ["4", 0] } },
        };
        expect(getComfyui(JSON.stringify(graph)).find(x => x.nodeTitle === "LoRA")?.data.map(x => x.title)).toEqual(["first", "second"]);
    });

    // 開關狀態無法判斷時不能猜測哪一側停用。
    it("保留無法判斷狀態的兩個分支", () => {
        const graph = {
            "1": { class_type: "ComfySwitchNode", inputs: { switch: ["4", 0], on_false: ["2", 0], on_true: ["3", 0] } },
            "2": { class_type: "LoraLoaderModelOnly", inputs: { lora_name: "left", strength_model: 1 } },
            "3": { class_type: "LoraLoaderModelOnly", inputs: { lora_name: "right", strength_model: 1 } },
            "4": { class_type: "Unknown", inputs: {} },
        };
        expect(getComfyui(JSON.stringify(graph)).find(x => x.nodeTitle === "LoRA")?.data.map(x => x.title)).toEqual(["left", "right"]);
    });

    // 巢狀開關均需判斷；與未選分支有共同來源的有效節點仍應保留。
    it("處理巢狀 Switch 並保留共用節點", () => {
        const graph = {
            "1": { class_type: "KSampler", inputs: { model: ["2", 0] } },
            "2": { class_type: "ComfySwitchNode", inputs: { switch: true, on_false: ["3", 0], on_true: ["4", 0] } },
            "3": { class_type: "LoraLoaderModelOnly", inputs: { lora_name: "outer off", strength_model: 1, model: ["7", 0] } },
            "4": { class_type: "ComfySwitchNode", inputs: { switch: false, on_false: ["5", 0], on_true: ["6", 0] } },
            "5": { class_type: "LoraLoaderModelOnly", inputs: { lora_name: "selected", strength_model: 1, model: ["7", 0] } },
            "6": { class_type: "LoraLoaderModelOnly", inputs: { lora_name: "inner off", strength_model: 1 } },
            "7": { class_type: "LoraLoaderModelOnly", inputs: { lora_name: "shared", strength_model: 1 } },
        };
        expect(getComfyui(JSON.stringify(graph)).find(x => x.nodeTitle === "LoRA")?.data.map(x => x.title)).toEqual(["selected", "shared"]);
    });

    // 未與 Switch 連接的獨立 LoRA 保持既有行為，不因這次修改被篩除。
    it("保留與 Switch 無關的獨立 LoRA", () => {
        const graph = {
            "1": { class_type: "ComfySwitchNode", inputs: { switch: false, on_false: ["2", 0], on_true: ["3", 0] } },
            "2": { class_type: "LoraLoaderModelOnly", inputs: { lora_name: "selected", strength_model: 1 } },
            "3": { class_type: "LoraLoaderModelOnly", inputs: { lora_name: "off", strength_model: 1 } },
            "4": { class_type: "LoraLoaderModelOnly", inputs: { lora_name: "independent", strength_model: 1 } },
        };
        expect(getComfyui(JSON.stringify(graph)).find(x => x.nodeTitle === "LoRA")?.data.map(x => x.title)).toEqual(["selected", "independent"]);
    });
});
