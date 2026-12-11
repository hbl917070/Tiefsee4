import { expect, it } from "vitest";
import { getComfyui } from "../../ts/MainWindow/AiParsingUtility/GetComfyui";

// 布林開關必須依實際狀態追蹤，反轉節點則先反轉輸入。
it.each([true, false])("依 LCBooleanFlip 狀態選擇提示詞 %s", (state) => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 0] } },
        "2": { class_type: "LCBooleanSwitch", inputs: { state: ["3", 0], on_true: ["4", 0], on_false: ["5", 0] } },
        "3": { class_type: "LCBooleanFlip", inputs: { boolean: state } },
        "4": { class_type: "CLIPTextEncode", inputs: { text: "true branch" } },
        "5": { class_type: "CLIPTextEncode", inputs: { text: "false branch" } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Prompt", text: state ? "false branch" : "true branch" }]);
});

// 多個輸入連線可能在執行時回傳 null；靜態資料不能推測選中的分支。
it("只在 LCAnySwitch 有唯一候選時追蹤輸入", () => {
    const graph: any = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 0] } },
        "2": { class_type: "LCAnySwitch", inputs: { inputcount: 2, any_02: ["3", 0] } },
        "3": { class_type: "CLIPTextEncode", inputs: { text: "selected" } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Prompt", text: "selected" }]);
    graph["2"].inputs.any_01 = ["4", 0];
    graph["4"] = { class_type: "CLIPTextEncode", inputs: { text: "other" } };
    expect(getComfyui(JSON.stringify(graph))).toEqual([]);
});
