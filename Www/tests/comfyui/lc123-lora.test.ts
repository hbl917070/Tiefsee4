import { expect, it } from "vitest";
import { getComfyui } from "../../ts/MainWindow/AiParsingUtility/GetComfyui";

// 節點會忽略停用、零強度與空名稱；single 節點只使用第一列。
it("解析 LC LoRA 多列和單列節點的有效項目", () => {
    const rows = [
        { on: true, lora: "a.safetensors", strength: 0.45 },
        { on: false, lora: "off.safetensors", strength: 1 },
        { on: true, lora: "zero.safetensors", strength: 0 },
        { on: true, lora: "b.safetensors", strength: 1 },
    ];
    const graph = {
        "1": { class_type: "LCLoraLoader", inputs: { lora_rows: JSON.stringify(rows) } },
        "2": { class_type: "LCLoraLoaderSingle", inputs: { lora_rows: JSON.stringify([{ on: true, lora: "single.safetensors", strength: 0.8 }, ...rows]) } },
    };
    const data = getComfyui(JSON.stringify(graph)).find(x => x.nodeTitle === "LoRA")!.data;
    expect(data.map(x => x.title)).toEqual(["a.safetensors", "b.safetensors", "single.safetensors"]);
    expect(data[0].text).toContain("0.45");
    expect(data[2].text).toContain("Model Strength");
});

// 無效 JSON 不得阻止其他節點解析。
it("忽略格式錯誤的 LC LoRA 資料", () => {
    const graph = { "1": { class_type: "LCLoraLoader", inputs: { lora_rows: "{" } }, "2": { class_type: "KSampler", inputs: { steps: 5 } } };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Steps", text: "5" }]);
});
