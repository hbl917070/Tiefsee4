import { describe, expect, it } from "vitest";
import { getComfyui } from "../../ts/MainWindow/AiParsingUtility/GetComfyui";

// Flux2Scheduler 沒有 scheduler 字串；應顯示實際節點名稱及其步數。
it("讀取 Flux2Scheduler 的排程方式與步數", () => {
    const graph = {
        "1": { class_type: "SamplerCustomAdvanced", inputs: { sigmas: ["2", 0] } },
        "2": { class_type: "Flux2Scheduler", inputs: { steps: ["3", 0], width: 512, height: 768 } },
        "3": { class_type: "PrimitiveInt", inputs: { value: 4 } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([
        { title: "Steps", text: "4" }, { title: "Scheduler", text: "Flux2Scheduler" },
    ]);
});

describe("getComfyui：採樣節點", () => {
    // LC 採樣節點即使沒有相容模式必要欄位，仍應按已知採樣節點處理。
    it("解析 LCSpeedBoostKSampler 的提示詞與參數", () => {
        const graph = {
            "1": { class_type: "LCSpeedBoostKSampler", inputs: { positive: ["2", 0], steps: 12, seed: 42, sampler_name: "euler", scheduler: "simple" } },
            "2": { class_type: "CLIPTextEncode", inputs: { text: "a garden" } },
        };
        expect(getComfyui(JSON.stringify(graph))[0]).toEqual({ nodeTitle: "LCSpeedBoostKSampler", sort: 9992, data: [
            { title: "Prompt", text: "a garden" }, { title: "Steps", text: "12" },
            { title: "Sampler", text: "euler" }, { title: "Scheduler", text: "simple" }, { title: "Seed", text: "42" },
        ] });
    });

    // 自訂 sampler 會取代下拉選單，無法判斷時不可顯示被覆寫的名稱。
    it("LCSpeedBoostKSampler 不顯示被連線覆寫的採樣器名稱", () => {
        const graph = { "1": { class_type: "LCSpeedBoostKSampler", inputs: { steps: 8, sampler_name: "euler", sampler: ["2", 0] } }, "2": { class_type: "UnknownSampler", inputs: {} } };
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Steps", text: "8" }]);
    });
    // 基本採樣節點沿實際連線取得提示詞、模型與尺寸；未連接的文字不可混入。
    it("解析 KSampler 的連線及基本參數", () => {
        const graph = {
            "1": { class_type: "KSampler", inputs: { positive: ["2", 0], negative: ["3", 0], model: ["4", 0], latent_image: ["5", 0], steps: 20, sampler_name: "euler", scheduler: "normal", cfg: 7, seed: 42, denoise: 1 } },
            "2": { class_type: "CLIPTextEncode", inputs: { text: "a garden" } },
            "3": { class_type: "CLIPTextEncode", inputs: { text: "blur" } },
            "4": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: "example.safetensors" } },
            "5": { class_type: "EmptyLatentImage", inputs: { width: 768, height: 1024 } },
            "6": { class_type: "CLIPTextEncode", inputs: { text: "unconnected" } },
        };
        expect(getComfyui(JSON.stringify(graph))).toEqual([{ nodeTitle: "KSampler", sort: 9992, data: [
            { title: "Prompt", text: "a garden" }, { title: "Negative prompt", text: "blur" },
            { title: "Steps", text: "20" }, { title: "Sampler", text: "euler" },
            { title: "Scheduler", text: "normal" }, { title: "CFG", text: "7" },
            { title: "Seed", text: "42" }, { title: "Size", text: "768 x 1024" },
            { title: "Model", text: "example.safetensors" }, { title: "Denoise", text: "1" },
        ] }]);
    });

    // 各標準採樣節點共用解析規則，也支援 noise_seed 和字串尺寸。
    it.each(["KSamplerAdvanced", "FaceDetailer", "UltimateSDUpscale", "KSampler (Efficient)", "KSampler Adv. (Efficient)", "KSampler SDXL (Eff.)"])("解析標準節點 %s", (classType) => {
        const graph = {
            "1": { class_type: classType, inputs: { positive: ["2", 0], latent_image: ["3", 0], noise_seed: 9, steps: 12 } },
            "2": { class_type: "CLIPTextEncode", inputs: { text: "sky" } },
            "3": { class_type: "Size", inputs: { size_selected: "512 x 768" } },
        };
        expect(getComfyui(JSON.stringify(graph))).toEqual([{ nodeTitle: classType, sort: 9997, data: [
            { title: "Prompt", text: "sky" }, { title: "Steps", text: "12" },
            { title: "Seed", text: "9" }, { title: "Size", text: "512 x 768" },
        ] }]);
    });

    // 未列入標準清單的節點有 model、cfg、positive 時，透過相容模式解析。
    it("以相容模式解析具必要輸入的未知採樣節點", () => {
        const graph = {
            "1": { class_type: "CustomSampler", inputs: { model: ["3", 0], cfg: 5, positive: ["2", 0], steps: 8 } },
            "2": { class_type: "CLIPTextEncode", inputs: { text: "sun" } },
            "3": { class_type: "Loader", inputs: { ckpt_name: "model" } },
        };
        expect(getComfyui(JSON.stringify(graph))).toEqual([{ nodeTitle: "CustomSampler", sort: 9997, data: [
            { title: "Prompt", text: "sun" }, { title: "Steps", text: "8" }, { title: "CFG", text: "5" }, { title: "Model", text: "model" },
        ] }]);
    });

    // 只有節點存在並不足夠：缺少相容模式必要欄位時不應誤認為採樣節點。
    it("不解析缺少相容模式必要輸入的未知節點", () => {
        expect(getComfyui(JSON.stringify({ "1": { class_type: "Unknown", inputs: { cfg: 5, positive: ["2", 0] } }, "2": { class_type: "Text", inputs: { text: "sun" } } }))).toEqual([]);
    });

    // SamplerCustomAdvanced 的參數分散在多個連接節點，須逐一沿對應連線讀取。
    // BasicGuider 僅有一組 conditioning，不應將其誤顯示為負向提示詞。
    it("不把 BasicGuider 的正向提示詞當成負向提示詞", () => {
        const graph = {
            "1": { class_type: "SamplerCustomAdvanced", inputs: { guider: ["2", 0] } },
            "2": { class_type: "BasicGuider", inputs: { conditioning: ["3", 0] } },
            "3": { class_type: "CLIPTextEncode", inputs: { text: "sunflower" } },
        };
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Prompt", text: "sunflower" }]);
    });

    // 實際流程的 latent 輸入提供尺寸，與 guider 的提示詞來源分開。
    it("從 SamplerCustomAdvanced 的 latent 讀取尺寸", () => {
        const graph = {
            "1": { class_type: "SamplerCustomAdvanced", inputs: { guider: ["2", 0], latent_image: ["4", 0] } },
            "2": { class_type: "BasicGuider", inputs: { conditioning: ["3", 0] } },
            "3": { class_type: "CLIPTextEncode", inputs: { text: "sunflower" } },
            "4": { class_type: "EmptyLatentImage", inputs: { width: 512, height: 768 } },
        };
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([
            { title: "Prompt", text: "sunflower" }, { title: "Size", text: "512 x 768" },
        ]);
    });

    // CFGGuider 的正負條件與 CFG 應從各自的輸入讀取。
    it("讀取 CFGGuider 的正負提示詞與 CFG", () => {
        const graph = {
            "1": { class_type: "SamplerCustomAdvanced", inputs: { guider: ["2", 0] } },
            "2": { class_type: "CFGGuider", inputs: { positive: ["3", 0], negative: ["4", 0], cfg: 4.5 } },
            "3": { class_type: "CLIPTextEncode", inputs: { text: "garden" } },
            "4": { class_type: "CLIPTextEncode", inputs: { text: "blur" } },
        };
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([
            { title: "Prompt", text: "garden" }, { title: "Negative prompt", text: "blur" }, { title: "CFG", text: "4.5" },
        ]);
    });

    // DualCFGGuider 使用兩組正向條件與獨立的 CFG 權重。
    it("讀取 DualCFGGuider 的三組條件與設定", () => {
        const graph = {
            "1": { class_type: "SamplerCustomAdvanced", inputs: { guider: ["2", 0] } },
            "2": { class_type: "DualCFGGuider", inputs: { cond1: ["3", 0], cond2: ["4", 0], negative: ["5", 0], cfg_conds: 4, cfg_cond2_negative: 3, style: "regular" } },
            "3": { class_type: "CLIPTextEncode", inputs: { text: "garden" } },
            "4": { class_type: "CLIPTextEncode", inputs: { text: "sunlight" } },
            "5": { class_type: "CLIPTextEncode", inputs: { text: "blur" } },
        };
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([
            { title: "Prompt", text: "garden" }, { title: "Prompt 2", text: "sunlight" }, { title: "Negative prompt", text: "blur" },
            { title: "CFG conditions", text: "4" }, { title: "CFG condition 2 negative", text: "3" }, { title: "CFG style", text: "regular" },
        ]);
    });

    it("解析 SamplerCustomAdvanced 的分離輸入", () => {
        const graph = {
            "1": { class_type: "SamplerCustomAdvanced", inputs: { guider: ["2", 0], sigmas: ["3", 0], sampler: ["4", 0], noise: ["5", 0] } },
            "2": { class_type: "Guider", inputs: { positive: ["6", 0], negative: ["7", 0], model: ["8", 0], guidance: 3 } },
            "3": { class_type: "Scheduler", inputs: { steps: 20, scheduler: "normal" } },
            "4": { class_type: "SamplerSelect", inputs: { sampler_name: "euler" } },
            "5": { class_type: "Noise", inputs: { noise_seed: 123 } },
            "6": { class_type: "Text", inputs: { text: "sky" } },
            "7": { class_type: "Text", inputs: { text: "blur" } },
            "8": { class_type: "Loader", inputs: { ckpt_name: "model" } },
        };
        expect(getComfyui(JSON.stringify(graph))).toEqual([{ nodeTitle: "SamplerCustomAdvanced", sort: 9997, data: [
            { title: "Prompt", text: "sky" }, { title: "Negative prompt", text: "blur" },
            { title: "Steps", text: "20" }, { title: "Sampler", text: "euler" },
            { title: "Scheduler", text: "normal" }, { title: "Seed", text: "123" },
            { title: "Model", text: "model" }, { title: "Guidance", text: "3" },
        ] }]);
    });

    // seed 透過多個節點連接時，應沿對應輸入遞迴到數字值。
    it("遞迴取得 seed", () => {
        const graph = {
            "1": { class_type: "KSampler", inputs: { seed: ["2", 0] } },
            "2": { class_type: "Relay", inputs: { seed: ["3", 0] } },
            "3": { class_type: "Number", inputs: { seed: 123 } },
        };
        expect(getComfyui(JSON.stringify(graph))).toEqual([{ nodeTitle: "KSampler", sort: 10000, data: [{ title: "Seed", text: "123" }] }]);
    });

    // 內建基本數值節點可分別連接種子、步數、CFG 與降噪強度。
    it("讀取 KSampler 連接的 PrimitiveInt 與 PrimitiveFloat", () => {
        const graph = {
            "1": { class_type: "KSampler", inputs: { seed: ["2", 0], steps: ["3", 0], cfg: ["4", 0], denoise: ["5", 0] } },
            "2": { class_type: "PrimitiveInt", inputs: { value: 12345 } },
            "3": { class_type: "PrimitiveInt", inputs: { value: 4 } },
            "4": { class_type: "PrimitiveFloat", inputs: { value: 4.5 } },
            "5": { class_type: "PrimitiveFloat", inputs: { value: 0.8 } },
        };
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([
            { title: "Steps", text: "4" }, { title: "CFG", text: "4.5" },
            { title: "Seed", text: "12345" }, { title: "Denoise", text: "0.8" },
        ]);
    });

    // 實際尺寸樣本的寬與高連到同一個尺寸選擇器的不同輸出，應沿連線讀取選擇的尺寸。
    it("透過 latent 尺寸節點追蹤尺寸選擇器", () => {
        const graph = {
            "1": { class_type: "KSampler", inputs: { latent_image: ["2", 0] } },
            "2": { class_type: "EmptyLatentImage", inputs: { width: ["3", 0], height: ["3", 1] } },
            "3": { class_type: "CascadeResolutions", inputs: { size_selected: "1024x1024 (1:1) - Square Large" } },
        };
        expect(getComfyui(JSON.stringify(graph))).toEqual([{ nodeTitle: "KSampler", sort: 10000, data: [{ title: "Size", text: "1024x1024 (1:1) - Square Large" }] }]);
    });

    // 寬高由 PrimitiveInt 提供時，需分別沿連線讀取。
    it("讀取 latent 寬高連接的 PrimitiveInt", () => {
        const graph = {
            "1": { class_type: "KSampler", inputs: { latent_image: ["2", 0] } },
            "2": { class_type: "EmptyLatentImage", inputs: { width: ["3", 0], height: ["4", 0] } },
            "3": { class_type: "PrimitiveInt", inputs: { value: 512 } },
            "4": { class_type: "PrimitiveInt", inputs: { value: 768 } },
        };
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Size", text: "512 x 768" }]);
    });

    // 內建空 latent 經過 LatentUpscaleBy 後，尺寸依 latent 像素倍數計算。
    it("讀取 LatentUpscaleBy 放大後的尺寸", () => {
        const graph = {
            "1": { class_type: "KSampler", inputs: { latent_image: ["2", 0] } },
            "2": { class_type: "LatentUpscaleBy", inputs: { samples: ["3", 0], scale_by: 1.5 } },
            "3": { class_type: "EmptyLatentImage", inputs: { width: 512, height: 768 } },
        };
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Size", text: "768 x 1152" }]);
    });

    // VAE 可能裁切輸入；只標示已知的輸入圖片尺寸，不冒稱 latent 尺寸。
    it("將 VAEEncode 上游尺寸標示為輸入圖片尺寸", () => {
        const graph = {
            "1": { class_type: "KSampler", inputs: { latent_image: ["2", 0] } },
            "2": { class_type: "VAEEncode", inputs: { pixels: ["3", 0] } },
            "3": { class_type: "EmptyImage", inputs: { width: 513, height: 769 } },
        };
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Input image size", text: "513 x 769" }]);
    });

    // 不完整的尺寸節點不應借用工作流中其他未連接節點的寬高。
    it("不從無關尺寸節點補齊缺失欄位", () => {
        const graph = {
            "1": { class_type: "KSampler", inputs: { latent_image: ["2", 0], steps: 20 } },
            "2": { class_type: "EmptyLatentImage", inputs: { width: 512 } },
            "3": { class_type: "EmptyLatentImage", inputs: { width: 768, height: 1024 } },
        };
        expect(getComfyui(JSON.stringify(graph))).toEqual([{ nodeTitle: "KSampler", sort: 10000, data: [{ title: "Steps", text: "20" }] }]);
    });

    // 雙 CLIP 載入器即使沒有採樣節點，也有專屬輸出群組。
    it("解析 DualCLIPLoader", () => {
        const graph = { "1": { class_type: "DualCLIPLoader", inputs: { clip_name1: "clip-a", clip_name2: "clip-b" } } };
        expect(getComfyui(JSON.stringify(graph))).toEqual([{ nodeTitle: "DualCLIPLoader", sort: 10000, data: [{ title: "Clip name 1", text: "clip-a" }, { title: "Clip name 2", text: "clip-b" }] }]);
    });

    // easy preSampling 從連線讀取步數、採樣器、排程、CFG 和 seed。
    it("解析 easy preSampling 的連線參數", () => {
        const graph = {
            "1": { class_type: "easy preSampling", inputs: { steps: ["2", 0], sampler_name: ["3", 0], scheduler: ["4", 0], cfg: ["5", 0], seed: ["6", 0], denoise: 0.5 } },
            "2": { class_type: "Primitive", inputs: { steps: 20 } },
            "3": { class_type: "Primitive", inputs: { sampler_name: "euler" } },
            "4": { class_type: "Primitive", inputs: { scheduler: "normal" } },
            "5": { class_type: "Primitive", inputs: { cfg: 5 } },
            "6": { class_type: "Primitive", inputs: { seed: 7 } },
        };
        expect(getComfyui(JSON.stringify(graph))).toEqual([{ nodeTitle: "easy preSampling", sort: 10000, data: [
            { title: "Steps", text: "20" }, { title: "Sampler", text: "euler" }, { title: "Scheduler", text: "normal" },
            { title: "CFG", text: "5" }, { title: "Seed", text: "7" }, { title: "Denoise", text: "0.5" },
        ] }]);
    });

    // 各專用採樣節點使用自己的欄位名稱，確保其處理分支實際產生結果。
    it.each([
        ["ControlNetApplySD3", { steps: 20, cfg: 5, seed: 7 }, [{ title: "Steps", text: "20" }, { title: "CFG", text: "5" }, { title: "Seed", text: "7" }]],
        ["StabilityAPI_SD3", { seed: 7, model: "example" }, [{ title: "Seed", text: "7" }, { title: "Model", text: "example" }]],
        ["FluxSamplerParams+", { steps: 20, sampler: "euler", seed: 7 }, [{ title: "Steps", text: "20" }, { title: "Sampler", text: "euler" }, { title: "Seed", text: "7" }]],
        ["FluxSampler", { steps: 20, guidance: 3 }, [{ title: "Steps", text: "20" }, { title: "Guidance", text: "3" }]],
        ["XlabsSampler", { steps: 20, timestep_to_start_cfg: 4, seed: 7 }, [{ title: "Steps", text: "20" }, { title: "CFG", text: "4" }, { title: "Seed", text: "7" }]],
        ["ImpactKSamplerAdvancedBasicPipe", { steps: 20, start_at_step: 2, end_at_step: 15, noise_seed: 7 }, [{ title: "Steps", text: "20" }, { title: "Start at step", text: "2" }, { title: "End at step", text: "15" }, { title: "Seed", text: "7" }]],
        ["ImpactKSamplerBasicPipe", { steps: 20, seed: 7, denoise: 0.5 }, [{ title: "Steps", text: "20" }, { title: "Seed", text: "7" }, { title: "Denoise", text: "0.5" }]],
        ["LuminaT2ISampler", { steps: 20, cfg: 5, seed: 7 }, [{ title: "Steps", text: "20" }, { title: "CFG", text: "5" }, { title: "Seed", text: "7" }]],
        ["easy fullkSampler", { steps: 20, sampler_name: "euler", seed: 7 }, [{ title: "Steps", text: "20" }, { title: "Sampler", text: "euler" }, { title: "Seed", text: "7" }]],
        ["WanMoeKSampler", { steps: 20, cfg_high_noise: 4, cfg_low_noise: 2, seed: 7 }, [{ title: "Steps", text: "20" }, { title: "CFG High", text: "4" }, { title: "CFG Low", text: "2" }, { title: "Seed", text: "7" }]],
        ["KSampler (Efficient) 💬ED", { steps: 20, cfg: 5 }, [{ title: "Steps", text: "20" }, { title: "CFG", text: "5" }]],
    ])("解析專用節點 %s 的基本欄位", (classType, inputs, data) => {
        expect(getComfyui(JSON.stringify({ "1": { class_type: classType, inputs } }))).toEqual([{ nodeTitle: classType, sort: 10000, data }]);
    });
});
