import { expect, it } from "vitest";
import { getComfyui } from "../../ts/MainWindow/AiParsingUtility/GetComfyui";

// 手動選取的檔名可讀取；Recommended 是依環境挑選，不能誤顯示模型類型。
it.each([["models/example.safetensors", "models/example.safetensors"], ["★ Recommended", undefined], ["⬇ Download: example.safetensors", undefined]])("正確判斷 LCOptimizer 模型選擇 %s", (model, expected) => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { model: ["2", 0], steps: 8 } },
        "2": { class_type: "LCOptimizer", inputs: { base_model: "MOSS Image (SFT)", model_file: model } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data.find(x => x.title === "Model")?.text).toBe(expected);
});
