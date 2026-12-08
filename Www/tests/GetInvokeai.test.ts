import { describe, expect, it } from "vitest";
import { AiParsingUtility } from "../ts/MainWindow/AiParsingUtility/AiParsingUtility";

describe("AiParsingUtility.getInvokeai", () => {
    // 參考 InvokeAI 5.3.1 樣本的欄位結構，驗證欄位順序、數字與巢狀資料格式。
    it("解析依 InvokeAI 5.3.1 圖片結構改寫的安全資料", () => {
        const input = '{"generation_mode":"txt2img","positive_prompt":"a quiet garden","width":768,"height":1024,"seed":123,"steps":25,"model":{"name":"example"},"loras":[{"name":"example-lora","weight":0.5}],"vae":{"name":"example-vae"},"guidance":3,"t5_encoder":{"name":"example-t5"},"clip_embed_model":{"name":"example-clip"},"canvas_v2_metadata":{},"app_version":"5.3.1"}';
        expect(AiParsingUtility.getInvokeai(input)).toEqual([
            { title: "generation_mode", text: "txt2img" },
            { title: "positive_prompt", text: "a quiet garden" },
            { title: "width", text: "768" },
            { title: "height", text: "1024" },
            { title: "seed", text: "123" },
            { title: "steps", text: "25" },
            { title: "model", text: '{\n  "name": "example"\n}' },
            { title: "loras", text: '[\n  {\n    "name": "example-lora",\n    "weight": 0.5\n  }\n]' },
            { title: "vae", text: '{\n  "name": "example-vae"\n}' },
            { title: "guidance", text: "3" },
            { title: "t5_encoder", text: '{\n  "name": "example-t5"\n}' },
            { title: "clip_embed_model", text: '{\n  "name": "example-clip"\n}' },
            { title: "canvas_v2_metadata", text: "{}" },
            { title: "app_version", text: "5.3.1" },
        ]);
    });

    // 舊版 image 節點應展開指定欄位，並放在一般欄位之後。
    it("擷取舊版 image 物件的欄位", () => {
        const input = '{"model":"example","image":{"prompt":[{"prompt":"a cat"}],"seed":0,"steps":20,"cfg_scale":7.5,"sampler":"sample"},"version":"old"}';
        expect(AiParsingUtility.getInvokeai(input)).toEqual([
            { title: "model", text: "example" },
            { title: "version", text: "old" },
            { title: "Prompt", text: "a cat" },
            { title: "Seed", text: "0" },
            { title: "Steps", text: "20" },
            { title: "CFG", text: "7.5" },
            { title: "Sampler", text: "sample" },
        ]);
    });

    // 多張圖片只擷取第一張，且圖片內只取第一組提示詞。
    it("只擷取第一張圖片及第一組提示詞", () => {
        const input = '{"images":[{"prompt":[{"prompt":"first"},{"prompt":"second prompt"}],"seed":1,"steps":10,"cfg_scale":4,"sampler":"first sampler"},{"prompt":[{"prompt":"second image"}],"seed":2}],"version":"old"}';
        expect(AiParsingUtility.getInvokeai(input)).toEqual([
            { title: "version", text: "old" },
            { title: "Prompt", text: "first" },
            { title: "Seed", text: "1" },
            { title: "Steps", text: "10" },
            { title: "CFG", text: "4" },
            { title: "Sampler", text: "first sampler" },
        ]);
    });

    // 空圖片陣列依一般物件欄位格式化，不應建立圖片摘要。
    it("保留空的 images 陣列", () => {
        expect(AiParsingUtility.getInvokeai('{"images":[],"seed":3}')).toEqual([
            { title: "images", text: "[]" },
            { title: "seed", text: "3" },
        ]);
    });

    // 一般欄位保留 0、false 與 null 的顯示結果，略過空字串並修剪文字。
    it("格式化基本值並略過空字串", () => {
        expect(AiParsingUtility.getInvokeai('{"text":"  hello  ","empty":"","count":0,"enabled":false,"value":null}')).toEqual([
            { title: "text", text: "hello" },
            { title: "count", text: "0" },
            { title: "enabled", text: "false" },
            { title: "value", text: "null" },
        ]);
    });

    // 空物件沒有欄位；空字串或格式錯誤的 JSON 則應安全回傳空陣列。
    it.each(["{}", "", "not json", '{"image":'])("空物件或無效 JSON 不產生欄位：%s", (input) => {
        expect(AiParsingUtility.getInvokeai(input)).toEqual([]);
    });
});
