import { describe, expect, it } from "vitest";
import { AiParsingUtility } from "../ts/MainWindow/AiParsingUtility/AiParsingUtility";

describe("AiParsingUtility.getNovelai", () => {
    // 舊版樣本沒有 prompt、尺寸等欄位：已知欄位依指定順序排列，其餘保留原順序。
    it("依指定順序排列舊版中繼資料欄位", () => {
        const input = '{"steps":28,"sampler":"sample","seed":123,"strength":0.7,"noise":0.2,"scale":5,"uc":"blur"}';
        expect(AiParsingUtility.getNovelai(input)).toEqual([
            { title: "uc", text: "blur" },
            { title: "steps", text: "28" },
            { title: "sampler", text: "sample" },
            { title: "seed", text: "123" },
            { title: "strength", text: "0.7" },
            { title: "noise", text: "0.2" },
            { title: "scale", text: "5" },
        ]);
    });

    // 新版樣本依固定優先順序顯示所有指定欄位，即使原始 JSON 的順序不同。
    it("將指定欄位依優先順序排在其他欄位前", () => {
        const input = '{"scale":5,"height":1024,"request_type":"generate","seed":42,"uc":"blur","width":768,"cfg_rescale":0,"sampler":"sample","steps":28,"prompt":"a quiet garden","noise_schedule":"native"}';
        expect(AiParsingUtility.getNovelai(input)).toEqual([
            { title: "prompt", text: "a quiet garden" },
            { title: "uc", text: "blur" },
            { title: "steps", text: "28" },
            { title: "sampler", text: "sample" },
            { title: "cfg_rescale", text: "0" },
            { title: "seed", text: "42" },
            { title: "width", text: "768" },
            { title: "height", text: "1024" },
            { title: "request_type", text: "generate" },
            { title: "scale", text: "5" },
            { title: "noise_schedule", text: "native" },
        ]);
    });

    // 布林、數字與 null 保留現有字串化結果；空字串則省略。
    it("格式化基本值並略過空字串", () => {
        const input = '{"prompt":"  blue sky  ","uc":"","seed":0,"enabled":false,"disabled":true,"weight":0.5,"controlnet_model":null}';
        expect(AiParsingUtility.getNovelai(input)).toEqual([
            { title: "prompt", text: "blue sky" },
            { title: "seed", text: "0" },
            { title: "enabled", text: "false" },
            { title: "disabled", text: "true" },
            { title: "weight", text: "0.5" },
            { title: "controlnet_model", text: "null" },
        ]);
    });

    // 參考圖片中的陣列，以及其他巢狀物件，應格式化成可顯示的 JSON。
    it("格式化陣列與巢狀物件", () => {
        const input = '{"reference_strength_multiple":[0.5,0.8],"settings":{"enabled":true,"values":[1,2]},"prompt":"a cat"}';
        expect(AiParsingUtility.getNovelai(input)).toEqual([
            { title: "prompt", text: "a cat" },
            { title: "reference_strength_multiple", text: '[\n  0.5,\n  0.8\n]' },
            { title: "settings", text: '{\n  "enabled": true,\n  "values": [\n    1,\n    2\n  ]\n}' },
        ]);
    });

    // 沒有任何欄位時回傳空陣列，不應建立預設項目。
    it("空物件不產生欄位", () => {
        expect(AiParsingUtility.getNovelai("{}")).toEqual([]);
    });

    // 空字串與格式錯誤的 JSON 均應安全地回傳空陣列。
    it.each(["", "not json", '{"prompt":'])("無效 JSON 不產生欄位：%s", (input) => {
        expect(AiParsingUtility.getNovelai(input)).toEqual([]);
    });
});
