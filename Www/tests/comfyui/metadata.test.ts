import { describe, expect, it } from "vitest";
import { getComfyui } from "../../ts/MainWindow/AiParsingUtility/GetComfyui";

describe("getComfyui：特殊中繼資料", () => {
    // extraMetadata 是 JSON 字串，應取出指定欄位並轉成獨立群組。
    it("解析 extraMetadata", () => {
        const graph = { extraMetadata: JSON.stringify({ prompt: "sky", negativePrompt: "blur", steps: 20, sampler: "euler", cfgScale: 5, seed: 7 }) };
        expect(getComfyui(JSON.stringify(graph))).toEqual([{ nodeTitle: "extraMetadata", sort: 9997, data: [
            { title: "Prompt", text: "sky" }, { title: "Negative prompt", text: "blur" },
            { title: "Steps", text: "20" }, { title: "Sampler", text: "euler" },
            { title: "CFG", text: "5" }, { title: "Seed", text: "7" },
        ] }]);
    });

    // 特殊欄位內容損壞時仍應繼續解析其他有效節點。
    it("略過無效 extraMetadata 並解析其他節點", () => {
        const graph = { extraMetadata: "not json", "1": { class_type: "KSampler", inputs: { steps: 20 } } };
        expect(getComfyui(JSON.stringify(graph))).toEqual([{ nodeTitle: "KSampler", sort: 10000, data: [{ title: "Steps", text: "20" }] }]);
    });

    // 樣本中的 NaN 不是合法 JSON；解析前應處理有空格及無空格的欄位值。
    it.each(['"value":NaN', '"value": NaN', '"value":[NaN,2]', '"value": [NaN,2]'])("接受含 NaN 的節點輸入 %s", (fragment) => {
        const input = `{"1":{"class_type":"KSampler","inputs":{"steps":20,${fragment}}}}`;
        expect(getComfyui(input)).toEqual([{ nodeTitle: "KSampler", sort: 10000, data: [{ title: "Steps", text: "20" }] }]);
    });

    // 非 JSON 或空工作流不應輸出任何節點。
    it.each(["", "not json", "{}"])("處理空或無效工作流 %s", (input) => {
        expect(getComfyui(input)).toEqual([]);
    });
});
