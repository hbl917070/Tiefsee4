import { expect, it } from "vitest";
import { getComfyui } from "../../ts/MainWindow/AiParsingUtility/GetComfyui";

// 採樣設定的每個輸出端口對應不同欄位，不能以節點內的相似名稱猜測。
it("依輸出端口讀取 LCSeed 與 LCSamplerConfigureSimple", () => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { seed: ["2", 0], steps: ["3", 0], cfg: ["3", 1], denoise: ["3", 2], sampler_name: ["3", 3], scheduler: ["3", 4] } },
        "2": { class_type: "LCSeed", inputs: { base_seed: 12345 } },
        "3": { class_type: "LCSamplerConfigureSimple", inputs: { total_steps: 25, cfg: 2.5, denoise: 0.93, sampler_name: "er_sde", scheduler: "simple", detailer_steps: 8 } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([
        { title: "Steps", text: "25" }, { title: "Sampler", text: "er_sde" }, { title: "Scheduler", text: "simple" },
        { title: "CFG", text: "2.5" }, { title: "Seed", text: "12345" }, { title: "Denoise", text: "0.93" },
    ]);
});

// 未知端口或隨機種子設定不代表實際執行使用的數值。
it("不猜測 LC 採樣設定的錯誤端口與隨機種子", () => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { seed: ["2", 0], steps: ["3", 5] } },
        "2": { class_type: "LCSeed", inputs: { base_seed: -1 } },
        "3": { class_type: "LCSamplerConfigureSimple", inputs: { total_steps: 25, detailer_steps: 8 } },
    };
    expect(getComfyui(JSON.stringify(graph))).toEqual([]);
});
