import { expect, it } from "vitest";
import { getComfyui } from "../../ts/MainWindow/AiParsingUtility/GetComfyui";

// 兩種編碼節點的第一個輸出保留文字，負向文字不應受到欄位名稱限制。
it.each(["LCPromptToConditioning", "LCPromptToConditioningZero"])("讀取 %s 第一個輸出的負向提示詞", (type) => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { negative: ["2", 0] } },
        "2": { class_type: type, inputs: { string: ["3", 0] } },
        "3": { class_type: "LCNegative", inputs: { negative: "blur" } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Negative prompt", text: "blur" }]);
});

// 第二個輸出已歸零，不可顯示原始文字作為提示詞。
it("不把 LCPromptToConditioningZero 的歸零輸出當成提示詞", () => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { negative: ["2", 1], steps: 8 } },
        "2": { class_type: "LCPromptToConditioningZero", inputs: { string: "sun" } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Steps", text: "8" }]);
});
