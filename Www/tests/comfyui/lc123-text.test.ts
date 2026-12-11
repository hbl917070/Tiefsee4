import { expect, it } from "vitest";
import { getComfyui } from "../../ts/MainWindow/AiParsingUtility/GetComfyui";

// LC Join Strings 依輸入編號串接非空文字並解碼分隔符。
it("依序串接 LCJoinStrings 的文字並解碼分隔符", () => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 0] } },
        "2": { class_type: "LCJoinStrings", inputs: { inputcount: 3, delimiter: "\\n", string_3: ["4", 0], string_1: ["3", 0], string_2: "" } },
        "3": { class_type: "LCPositive", inputs: { positive: "first" } },
        "4": { class_type: "LCPositive", inputs: { positive: "second" } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Prompt", text: "first\nsecond" }]);
});

// 視覺模型的輸入是生成指令，並非執行後產生的提示詞。
it("不把 LCVisionCaption 的指令誤認為生成結果", () => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 0], steps: 8 } },
        "2": { class_type: "LCJoinStrings", inputs: { inputcount: 2, delimiter: " ", string_1: "known", string_2: ["3", 0] } },
        "3": { class_type: "LCVisionCaption", inputs: { prompt: "describe the image" } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Steps", text: "8" }]);
});

// 純文字依順序刪除且 count 分別套用於每個尋找字串。
it("解析 LCTextRemove 的純文字移除與空白整理", () => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 0] } },
        "2": { class_type: "LCTextRemove", inputs: { text: "red cat red dog\n  blue cat", entrycount: 2, use_regex: false, count: 1, find_1: "red", find_2: "cat" } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Prompt", text: "red dog\nblue cat" }]);
});

// Python 正規式無法安全且完整地交給 JS 執行，不顯示未處理的文字。
it("不猜測 LCTextRemove 的正規式結果", () => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 0], steps: 8 } },
        "2": { class_type: "LCTextRemove", inputs: { text: "a cat", entrycount: 1, use_regex: true, count: 0, find_1: ".*" } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Steps", text: "8" }]);
});
