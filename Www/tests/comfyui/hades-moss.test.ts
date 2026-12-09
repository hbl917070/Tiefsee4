import { describe, expect, it } from "vitest";
import { getComfyui } from "../../ts/MainWindow/AiParsingUtility/GetComfyui";

describe("getComfyui：HaDeS MOSS 節點", () => {
    // 依樣本連線解析原始提示詞、模型、尺寸及 Turbo 實際覆寫的採樣設定。
    it("解析 MOSS 採樣器與啟用的 Turbo", () => {
        const graph = {
            "1": { class_type: "HaDeSMossLoader", inputs: { unet_name: "model.safetensors" } },
            "2": { class_type: "HaDeSMossLatent", inputs: { aspect_ratio: "3:4", megapixels: 1, custom_width: 1024, custom_height: 1024, seed: 42 } },
            "3": { class_type: "HaDeSMossPromptEnhancer", inputs: { mode: "as written", idea: "a garden", style: "Cosplay photograph", negative: "" } },
            "4": { class_type: "HaDeSMossTurbo", inputs: { lora_name: "turbo.safetensors", strength: 1, enabled: true, steps: 8, cfg: 1, sampler_name: "sa_solver", scheduler: "simple" } },
            "5": { class_type: "HaDeSMossKSampler", inputs: { model: ["6", 0], latent_image: ["2", 0], seed: ["2", 4], positive: ["3", 0], negative: ["3", 1], turbo: ["4", 0], steps: 25, cfg: 2.5, sampler_name: "euler", scheduler: "beta", denoise: 1 } },
            "6": { class_type: "ModelAttentionBackend", inputs: { model: ["7", 0] } },
            "7": { class_type: "ModelSamplingAuraFlow", inputs: { model: ["1", 0] } },
        };
        expect(getComfyui(JSON.stringify(graph))).toEqual([
            { nodeTitle: "HaDeSMossKSampler", sort: 10000, data: [
                { title: "Prompt idea", text: "a garden" }, { title: "Style", text: "Cosplay photograph" },
                { title: "Negative prompt", text: "nsfw, worst quality, bad anatomy, watermark, jpeg artifact" },
                { title: "Steps", text: "8" }, { title: "Sampler", text: "sa_solver" }, { title: "Scheduler", text: "simple" },
                { title: "CFG", text: "1" }, { title: "Seed", text: "42" }, { title: "Size", text: "880 x 1184" },
                { title: "Model", text: "model.safetensors" }, { title: "Denoise", text: "1" },
            ] },
            { nodeTitle: "LoRA", sort: 20000, data: [{ title: "turbo.safetensors", text: "Strength: 1" }] },
        ]);
    });

    // 比例直接從字串計算，新增比例不需修改節點清單。
    it("解析其他有效比例", () => {
        const graph = {
            "1": { class_type: "HaDeSMossKSampler", inputs: { latent_image: ["2", 0] } },
            "2": { class_type: "HaDeSMossLatent", inputs: { aspect_ratio: "5:4", megapixels: 1 } },
        };
        expect(getComfyui(JSON.stringify(graph))[0].data).toContainEqual({ title: "Size", text: "1152 x 912" });
    });

    // 無效比例不可產生猜測尺寸或將物件繼承屬性當成比例。
    it.each(["0:4", "3:0", "3:4:5", "3:four", "constructor", "__proto__"])("略過無效比例 %s", (ratio) => {
        const graph = {
            "1": { class_type: "HaDeSMossKSampler", inputs: { latent_image: ["2", 0], steps: 8 } },
            "2": { class_type: "HaDeSMossLatent", inputs: { aspect_ratio: ratio, megapixels: 1 } },
        };
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Steps", text: "8" }]);
    });

    // 自訂尺寸仍按上游 Python 的偶數捨入方式對齊 16 像素。
    it("將自訂尺寸的中間值對齊至偶數倍格線", () => {
        const graph = {
            "1": { class_type: "HaDeSMossKSampler", inputs: { latent_image: ["2", 0] } },
            "2": { class_type: "HaDeSMossLatent", inputs: { aspect_ratio: "custom", custom_width: 264, custom_height: 280 } },
        };
        expect(getComfyui(JSON.stringify(graph))[0].data).toContainEqual({ title: "Size", text: "256 x 288" });
    });

    // Turbo 關閉或強度為零時，不得使用其採樣設定或顯示其 LoRA。
    it.each([{ enabled: false, strength: 1 }, { enabled: true, strength: 0 }])("略過停用或零強度的 Turbo", (state) => {
        const graph = {
            "1": { class_type: "HaDeSMossKSampler", inputs: { steps: 25, turbo: ["2", 0] } },
            "2": { class_type: "HaDeSMossTurbo", inputs: { ...state, lora_name: "turbo", steps: 8 } },
        };
        expect(getComfyui(JSON.stringify(graph))).toEqual([{ nodeTitle: "HaDeSMossKSampler", sort: 10000, data: [{ title: "Steps", text: "25" }] }]);
    });

    // 生成模式的 idea 明確標示為輸入；不相連的 Turbo 不代表已套用。
    it("標示生成模式的輸入並略過未連接的 Turbo", () => {
        const graph = {
            "1": { class_type: "HaDeSMossKSampler", inputs: { positive: ["2", 0], steps: 25 } },
            "2": { class_type: "HaDeSMossPromptEnhancer", inputs: { mode: "caption", idea: "a garden" } },
            "3": { class_type: "HaDeSMossTurbo", inputs: { lora_name: "unused", strength: 1 } },
        };
        expect(getComfyui(JSON.stringify(graph))).toEqual([{ nodeTitle: "HaDeSMossKSampler", sort: 10000, data: [{ title: "Prompt idea", text: "a garden" }, { title: "Steps", text: "25" }] }]);
    });

    // 隨機或未來新增的風格均顯示原始輸入與風格，不推測實際生成的文字。
    it.each(["random", "new style"])("顯示風格 %s 的原始提示詞", (style) => {
        const graph = {
            "1": { class_type: "HaDeSMossKSampler", inputs: { positive: ["2", 0] } },
            "2": { class_type: "HaDeSMossPromptEnhancer", inputs: { mode: "as written", idea: "a garden", style } },
        };
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Prompt idea", text: "a garden" }, { title: "Style", text: style }]);
    });

    // 無風格的 as written 直接輸出原始文字作為實際提示詞。
    it("顯示未套風格的原樣提示詞", () => {
        const graph = {
            "1": { class_type: "HaDeSMossKSampler", inputs: { positive: ["2", 0] } },
            "2": { class_type: "HaDeSMossPromptEnhancer", inputs: { mode: "as written", idea: "a garden", style: "off" } },
        };
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Prompt", text: "a garden" }]);
    });

    // Turbo 欄位可由基本值節點連接，關閉時使用採樣器自身參數。
    it("讀取 Turbo 連接的啟用狀態及採樣參數", () => {
        const graph = {
            "1": { class_type: "HaDeSMossKSampler", inputs: { turbo: ["2", 0], steps: 25 } },
            "2": { class_type: "HaDeSMossTurbo", inputs: { enabled: ["3", 0], strength: ["4", 0], steps: ["5", 0], lora_name: "turbo" } },
            "3": { class_type: "PrimitiveBoolean", inputs: { value: true } },
            "4": { class_type: "PrimitiveFloat", inputs: { value: 0.8 } },
            "5": { class_type: "PrimitiveInt", inputs: { value: 8 } },
        };
        expect(getComfyui(JSON.stringify(graph))).toEqual([
            { nodeTitle: "HaDeSMossKSampler", sort: 10000, data: [{ title: "Steps", text: "8" }] },
            { nodeTitle: "LoRA", sort: 20000, data: [{ title: "turbo", text: "Strength: 0.8" }] },
        ]);
        graph["3"].inputs.value = false;
        expect(getComfyui(JSON.stringify(graph))).toEqual([{ nodeTitle: "HaDeSMossKSampler", sort: 10000, data: [{ title: "Steps", text: "25" }] }]);
    });

    // 無法解析的啟用狀態不應猜測 Turbo 或採樣器的採樣參數。
    it("不猜測來源未知的 Turbo 啟用狀態", () => {
        const graph = {
            "1": { class_type: "HaDeSMossKSampler", inputs: { turbo: ["2", 0], steps: 25, denoise: 1 } },
            "2": { class_type: "HaDeSMossTurbo", inputs: { enabled: ["3", 0], strength: 1, lora_name: "turbo", steps: 8 } },
            "3": { class_type: "UnknownBoolean", inputs: { value: true } },
        };
        expect(getComfyui(JSON.stringify(graph))).toEqual([{ nodeTitle: "HaDeSMossKSampler", sort: 10000, data: [{ title: "Denoise", text: "1" }] }]);
    });
});
