import { describe, expect, it } from "vitest";
import { getComfyui } from "../../ts/MainWindow/AiParsingUtility/GetComfyui";
import multiSampler from "./fixtures/multi-sampler.json";

describe("getComfyui：多節點工作流", () => {
    // 依多個 KSamplerAdvanced 樣本的連線形狀，檢查完整回傳順序、去重、尺寸及 LoRA。
    it("解析含兩個採樣器及共用模型的工作流", () => {
        expect(getComfyui(JSON.stringify(multiSampler))).toEqual([
            { nodeTitle: "KSamplerAdvanced", sort: 9977, data: [
                { title: "Prompt", text: "blue sky above a garden" }, { title: "Steps", text: "10" },
                { title: "Sampler", text: "euler" }, { title: "Scheduler", text: "normal" },
                { title: "CFG", text: "4" }, { title: "Seed", text: "8" }, { title: "Size", text: "768 x 1024" }, { title: "Model", text: "model.safetensors" },
            ] },
            { nodeTitle: "KSamplerAdvanced", sort: 9997, data: [
                { title: "Prompt", text: "sky" }, { title: "Negative prompt", text: "blur" }, { title: "Steps", text: "20" },
                { title: "Sampler", text: "euler" }, { title: "Scheduler", text: "normal" },
                { title: "CFG", text: "5" }, { title: "Seed", text: "7" }, { title: "Size", text: "768 x 1024" }, { title: "Model", text: "model.safetensors" },
            ] },
            { nodeTitle: "LoRA", sort: 20000, data: [{ title: "example.safetensors", text: "Model Strength: 0.8,\nClip Strength: 0.5" }] },
        ]);
    });
});
