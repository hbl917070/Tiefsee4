import { describe, expect, it } from "vitest";
import { AiParsingUtility } from "../ts/MainWindow/AiParsingUtility/AiParsingUtility";

describe("AiParsingUtility.getNormalJson", () => {
    // 依 Fooocus 圖片的欄位與型別建立安全樣本，驗證原始順序及各種值的顯示方式。
    it("解析依 Fooocus 圖片結構改寫的安全資料", () => {
        const input = '{"prompt":"a quiet garden","negative_prompt":"blur","style":"example","seed":123,"width":768,"height":1024,"sampler":"sample","steps":25,"cfg":5,"w1":0.5,"img2img":false,"denoise":null,"revision_images":[],"software":"Fooocus"}';
        expect(AiParsingUtility.getNormalJson(input)).toEqual([
            { title: "prompt", text: "a quiet garden" },
            { title: "negative_prompt", text: "blur" },
            { title: "style", text: "example" },
            { title: "seed", text: "123" },
            { title: "width", text: "768" },
            { title: "height", text: "1024" },
            { title: "sampler", text: "sample" },
            { title: "steps", text: "25" },
            { title: "cfg", text: "5" },
            { title: "w1", text: "0.5" },
            { title: "img2img", text: "false" },
            { title: "denoise", text: "null" },
            { title: "revision_images", text: "[]" },
            { title: "software", text: "Fooocus" },
        ]);
    });

    // 巢狀物件與陣列應轉成縮排 JSON，而非輸出 [object Object]。
    it("格式化巢狀物件與陣列", () => {
        const input = '{"model":{"name":"example","options":{"enabled":true}},"values":[1,{"name":"test"}]}';
        expect(AiParsingUtility.getNormalJson(input)).toEqual([
            { title: "model", text: '{\n  "name": "example",\n  "options": {\n    "enabled": true\n  }\n}' },
            { title: "values", text: '[\n  1,\n  {\n    "name": "test"\n  }\n]' },
        ]);
    });

    // 空字串會略過；0、false 保留，文字的前後空白則會修剪。
    it("略過空字串並保留零與 false", () => {
        expect(AiParsingUtility.getNormalJson('{"empty":"","text":"  hello  ","zero":0,"flag":false}')).toEqual([
            { title: "text", text: "hello" },
            { title: "zero", text: "0" },
            { title: "flag", text: "false" },
        ]);
    });

    // StableSwarmUI 呼叫端會傳入已解析的物件，仍應依相同規則格式化。
    it("接受已解析的物件", () => {
        const input = { prompt: "a cat", seed: 7, options: { enabled: true } };
        expect(AiParsingUtility.getNormalJson(input as unknown as string)).toEqual([
            { title: "prompt", text: "a cat" },
            { title: "seed", text: "7" },
            { title: "options", text: '{\n  "enabled": true\n}' },
        ]);
    });

    // 空物件沒有可顯示欄位；空字串和格式錯誤的 JSON 回傳空陣列。
    it.each(["{}", "", "not json", '{"seed":'])("空物件或無效 JSON 不產生欄位：%s", (input) => {
        expect(AiParsingUtility.getNormalJson(input)).toEqual([]);
    });
});
