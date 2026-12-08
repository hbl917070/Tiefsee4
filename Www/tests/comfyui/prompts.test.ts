import { describe, expect, it } from "vitest";
import { getComfyui } from "../../ts/MainWindow/AiParsingUtility/GetComfyui";

type Node = { class_type: string; inputs: Record<string, unknown> };
function parsePrompt(nodes: Record<string, Node>, positive: string, negative?: string) {
    return getComfyui(JSON.stringify({
        ...nodes,
        "900": { class_type: "KSampler", inputs: { positive: [positive, 0], ...(negative ? { negative: [negative, 0] } : {}) } },
    }));
}

describe("getComfyui：提示詞節點", () => {
    // 遞迴追蹤編碼節點及 PrimitiveStringMultiline，並忽略未連接的同類節點。
    it("追蹤多層提示詞連線", () => {
        expect(parsePrompt({
            "1": { class_type: "CLIPTextEncode", inputs: { text: ["2", 0] } },
            "2": { class_type: "PrimitiveStringMultiline", inputs: { value: "safe prompt" } },
            "3": { class_type: "PrimitiveStringMultiline", inputs: { value: "unconnected" } },
        }, "1")).toEqual([{ nodeTitle: "KSampler", sort: 9989, data: [{ title: "Prompt", text: "safe prompt" }] }]);
    });

    // 每種串接節點沿輸入連線按節點的規則合併文字，並可接在採樣節點上。
    it.each([
        ["Text Concatenate (JPS)", { text1: ["1", 0], text2: ["2", 0] }, "ab"],
        ["Multi Text Merge", { s1: ["1", 0], s2: ["2", 0] }, "ab"],
        ["JoinStrings", { string1: ["1", 0], string2: ["2", 0] }, "ab"],
        ["CR Text Concatenate", { text1: ["1", 0], text2: ["2", 0] }, "ab"],
        ["Text Concatenate", { text_a: ["1", 0], text_b: ["2", 0], delimiter: ", " }, "a, b"],
        ["ConditioningConcat", { conditioning_to: ["1", 0], conditioning_from: ["2", 0] }, "ab"],
        ["JoinStringMulti", { string_1: ["1", 0], string_2: ["2", 0] }, "ab"],
        ["StringConcatenate", { string_a: ["1", 0], string_b: ["2", 0] }, "ab"],
    ])("合併 %s 的已連接輸入", (classType, inputs, expected) => {
        const result = parsePrompt({
            "1": { class_type: "Text", inputs: { text: "a" } },
            "2": { class_type: "Text", inputs: { text: "b" } },
            "3": { class_type: classType, inputs },
        }, "3");
        expect(result).toEqual([{ nodeTitle: "KSampler", sort: 10000 - expected.length, data: [{ title: "Prompt", text: expected }] }]);
    });

    // 實際樣本的 Multi Text Merge 設定空白分隔符，且有連到採樣節點。
    it("Multi Text Merge 使用設定的分隔符", () => {
        expect(parsePrompt({
            "1": { class_type: "Text", inputs: { text: "blue" } },
            "2": { class_type: "Text", inputs: { text: "sky" } },
            "3": { class_type: "Multi Text Merge", inputs: { delimiter: " ", s1: ["1", 0], s2: ["2", 0] } },
        }, "3")).toEqual([{ nodeTitle: "KSampler", sort: 9992, data: [{ title: "Prompt", text: "blue sky" }] }]);
    });

    // 上游節點固定按 s1～s6 而非 JSON 欄位順序串接，並忽略空值和未提供的輸入。
    it("Multi Text Merge 依輸入編號排序並略過空值", () => {
        expect(parsePrompt({
            "1": { class_type: "Text", inputs: { text: "first" } },
            "2": { class_type: "Text", inputs: { text: "" } },
            "3": { class_type: "Multi Text Merge", inputs: { s6: "last", s3: ["2", 0], s2: "middle", s1: ["1", 0], s7: "ignored", delimiter: ", " } },
        }, "3")).toEqual([{ nodeTitle: "KSampler", sort: 9981, data: [{ title: "Prompt", text: "first, middle, last" }] }]);
    });

    // 分隔符可由上游文字節點提供；字面上的反斜線 n 依上游規則轉為換行。
    it("Multi Text Merge 解析連線分隔符與跳脫換行", () => {
        expect(parsePrompt({
            "1": { class_type: "PrimitiveStringMultiline", inputs: { value: "\\n" } },
            "2": { class_type: "Multi Text Merge", inputs: { delimiter: ["1", 0], s1: "blue", s2: "sky" } },
        }, "2")).toEqual([{ nodeTitle: "KSampler", sort: 9992, data: [{ title: "Prompt", text: "blue\nsky" }] }]);
    });

    // 分隔符明確設為空字串時直接串接；未連接的文字不應混入。
    it("Multi Text Merge 支援空分隔符並忽略無關節點", () => {
        expect(parsePrompt({
            "1": { class_type: "Text", inputs: { text: "unconnected" } },
            "2": { class_type: "Multi Text Merge", inputs: { delimiter: "", s1: "blue", s2: "sky" } },
        }, "2")).toEqual([{ nodeTitle: "KSampler", sort: 9993, data: [{ title: "Prompt", text: "bluesky" }] }]);
    });

    // Switch 的布林值可由節點連接提供，應只讀取被選取的分支。
    it.each([[true, "on"], [false, "off"]])("選擇 Switch 的 %s 分支", (value, expected) => {
        expect(parsePrompt({
            "1": { class_type: "ComfySwitchNode", inputs: { switch: ["4", 0], on_true: ["2", 0], on_false: ["3", 0] } },
            "2": { class_type: "Text", inputs: { text: "on" } },
            "3": { class_type: "Text", inputs: { text: "off" } },
            "4": { class_type: "PrimitiveBoolean", inputs: { value } },
        }, "1")).toEqual([{ nodeTitle: "KSampler", sort: 10000 - expected.length, data: [{ title: "Prompt", text: expected }] }]);
    });

    // ConditioningZeroOut 會清空負向提示詞，而非沿未使用的輸入尋找文字。
    it("清空 ZeroOut 負向提示詞", () => {
        expect(parsePrompt({
            "1": { class_type: "Text", inputs: { text: "sky" } },
            "2": { class_type: "ConditioningZeroOut", inputs: { conditioning: ["3", 0] } },
            "3": { class_type: "Text", inputs: { text: "blur" } },
        }, "1", "2")).toEqual([{ nodeTitle: "KSampler", sort: 9997, data: [{ title: "Prompt", text: "sky" }] }]);
    });

    // 連線指向不存在的節點時不應取用圖中其他無關文字。
    it("忽略缺失的提示詞連線", () => {
        expect(parsePrompt({ "1": { class_type: "Text", inputs: { text: "unconnected" } } }, "missing")).toEqual([]);
    });

    // 同一節點有多個可匹配文字欄位時，使用指定 key 的優先順序，而非輸入順序。
    it("依搜尋欄位優先順序解析且不區分大小寫", () => {
        expect(parsePrompt({ "1": { class_type: "Text", inputs: { text: "lower priority", PoSiTiVe: "preferred" } } }, "1"))
            .toEqual([{ nodeTitle: "KSampler", sort: 9991, data: [{ title: "Prompt", text: "preferred" }] }]);
    });

    // 沒有完全匹配的欄位時可從含 text 的欄位取得字串。
    it("以模糊欄位名稱取得提示詞", () => {
        expect(parsePrompt({ "1": { class_type: "Text", inputs: { custom_text_content: "sky" } } }, "1"))
            .toEqual([{ nodeTitle: "KSampler", sort: 9997, data: [{ title: "Prompt", text: "sky" }] }]);
    });

    // 直接填入或連接的字串布林值都應選取對應分支，不可把 false 字串當作 true。
    it.each([["true", "on"], [" FALSE ", "off"]])("解析字串 Switch %s", (value, expected) => {
        expect(parsePrompt({ "1": { class_type: "ComfySwitchNode", inputs: { switch: value, on_true: "on", on_false: "off" } } }, "1"))
            .toEqual([{ nodeTitle: "KSampler", sort: 10000 - expected.length, data: [{ title: "Prompt", text: expected }] }]);
    });

    // Switch 無法判斷分支時不取用任一分支，避免顯示錯誤的提示詞。
    it("忽略無法判斷的 Switch", () => {
        expect(parsePrompt({ "1": { class_type: "ComfySwitchNode", inputs: { switch: "unknown", on_true: "on", on_false: "off" } } }, "1")).toEqual([]);
    });

    // Ollama 節點優先讀 system，缺少 system 才使用 prompt。
    it.each([
        [{ system: "system text", prompt: "prompt text" }, "system text"],
        [{ prompt: "prompt text" }, "prompt text"],
    ])("解析 OllamaGenerateV2 文字", (inputs, expected) => {
        expect(parsePrompt({ "1": { class_type: "OllamaGenerateV2", inputs } }, "1"))
            .toEqual([{ nodeTitle: "KSampler", sort: 10000 - expected.length, data: [{ title: "Prompt", text: expected }] }]);
    });
});
