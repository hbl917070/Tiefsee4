import { describe, expect, it } from "vitest";
import { getComfyui } from "../../ts/MainWindow/AiParsingUtility/GetComfyui";

describe("getComfyui：採樣節點的完整連線", () => {
    // 自訂採樣器的步數、排程器和降噪強度位於 BasicScheduler。
    it("讀取 SamplerCustom 與 BasicScheduler 的採樣設定", () => {
        const graph = {
            "1": { class_type: "SamplerCustom", inputs: { model: ["2", 0], positive: ["3", 0], negative: ["4", 0], sampler: ["5", 0], sigmas: ["6", 0], latent_image: ["7", 0], cfg: 4, noise_seed: 123 } },
            "2": { class_type: "UNETLoader", inputs: { unet_name: "model" } },
            "3": { class_type: "CLIPTextEncode", inputs: { text: "garden" } },
            "4": { class_type: "CLIPTextEncode", inputs: { text: "blur" } },
            "5": { class_type: "KSamplerSelect", inputs: { sampler_name: "euler" } },
            "6": { class_type: "BasicScheduler", inputs: { scheduler: "normal", steps: 8, denoise: 0.75 } },
            "7": { class_type: "EmptyLatentImage", inputs: { width: 512, height: 768 } },
        };
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([
            { title: "Prompt", text: "garden" }, { title: "Negative prompt", text: "blur" },
            { title: "Steps", text: "8" }, { title: "Sampler", text: "euler" }, { title: "Scheduler", text: "normal" },
            { title: "CFG", text: "4" }, { title: "Seed", text: "123" }, { title: "Size", text: "512 x 768" },
            { title: "Model", text: "model" }, { title: "Denoise", text: "0.75" },
        ]);
    });

    // 關閉 add_noise 時該節點不使用 noise_seed。
    it("不顯示 SamplerCustom 停用的噪聲種子", () => {
        const graph = { "1": { class_type: "SamplerCustom", inputs: { add_noise: false, noise_seed: 42, cfg: 4 } } };
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "CFG", text: "4" }]);
    });
    // 依實際生成圖片的連線結構，區分主模型及 refiner 的提示詞與模型。
    it("分別讀取 MaskDetailerPipe 的主 pipe 與 refiner pipe", () => {
        const graph = {
            "1": { class_type: "MaskDetailerPipe", inputs: { basic_pipe: ["2", 0], refiner_basic_pipe_opt: ["3", 0], refiner_ratio: 0.5, steps: 8 } },
            "2": { class_type: "ToBasicPipe", inputs: { model: ["4", 0], positive: ["6", 0], negative: ["7", 0] } },
            "3": { class_type: "ToBasicPipe", inputs: { model: ["5", 0], positive: ["8", 0], negative: ["9", 0] } },
            "4": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: "base.safetensors" } },
            "5": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: "refiner.safetensors" } },
            "6": { class_type: "CLIPTextEncode", inputs: { text: "garden" } },
            "7": { class_type: "CLIPTextEncode", inputs: { text: "blur" } },
            "8": { class_type: "CLIPTextEncode", inputs: { text: "detailed leaves" } },
            "9": { class_type: "CLIPTextEncode", inputs: { text: "distorted" } },
        };
        expect(getComfyui(JSON.stringify(graph))).toEqual([{ nodeTitle: "MaskDetailerPipe", sort: 9994, data: [
            { title: "Prompt", text: "garden" }, { title: "Negative prompt", text: "blur" },
            { title: "Steps", text: "8" }, { title: "Model", text: "base.safetensors" },
            { title: "Refiner prompt", text: "detailed leaves" }, { title: "Refiner negative prompt", text: "distorted" },
            { title: "Refiner model", text: "refiner.safetensors" }, { title: "Refiner ratio", text: "0.5" },
        ] }]);
    });

    // 即使兩階段使用相同提示詞，仍需保留 refiner 欄位以標示其設定。
    it("保留與主 pipe 相同的 refiner 提示詞", () => {
        const graph = {
            "1": { class_type: "MaskDetailerPipe", inputs: { basic_pipe: ["2", 0], refiner_basic_pipe_opt: ["2", 0], refiner_ratio: 0 } },
            "2": { class_type: "ToBasicPipe", inputs: { positive: ["3", 0], negative: ["4", 0] } },
            "3": { class_type: "CLIPTextEncode", inputs: { text: "garden" } },
            "4": { class_type: "CLIPTextEncode", inputs: { text: "blur" } },
        };
        const data = getComfyui(JSON.stringify(graph))[0].data;
        expect(data).toContainEqual({ title: "Prompt", text: "garden" });
        expect(data).toContainEqual({ title: "Refiner prompt", text: "garden" });
        expect(data).toContainEqual({ title: "Refiner negative prompt", text: "blur" });
        expect(data).toContainEqual({ title: "Refiner ratio", text: "0" });
        expect(data.some(item => item.title === "Refiner model")).toBe(false);
    });

    // 無法確定 pipe 的輸出語意或連線端口時，不應猜測 refiner 資料。
    it.each([
        [{ class_type: "UnknownPipe", inputs: { positive: ["3", 0], model: ["3", 0] } }, 0],
        [{ class_type: "ToBasicPipe", inputs: { positive: ["3", 0], model: ["3", 0] } }, 1],
    ])("忽略未知 refiner pipe 或不支援的輸出端口 %#", (pipe, port) => {
        const graph = {
            "1": { class_type: "MaskDetailerPipe", inputs: { refiner_basic_pipe_opt: ["2", port], refiner_ratio: 0.5, steps: 8 } },
            "2": pipe,
            "3": { class_type: "CLIPTextEncode", inputs: { text: "garden" } },
        };
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Steps", text: "8" }]);
    });

    // 經過 switch 時，只能讀取選中的 refiner pipe。
    it("追蹤切換節點選中的 refiner pipe", () => {
        const graph = {
            "1": { class_type: "MaskDetailerPipe", inputs: { refiner_basic_pipe_opt: ["2", 0], refiner_ratio: 0.5 } },
            "2": { class_type: "ComfySwitchNode", inputs: { switch: true, on_true: ["3", 0], on_false: ["4", 0] } },
            "3": { class_type: "ToBasicPipe", inputs: { positive: ["5", 0] } },
            "4": { class_type: "ToBasicPipe", inputs: { positive: ["6", 0] } },
            "5": { class_type: "CLIPTextEncode", inputs: { text: "selected" } },
            "6": { class_type: "CLIPTextEncode", inputs: { text: "ignored" } },
        };
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([
            { title: "Refiner prompt", text: "selected" }, { title: "Refiner ratio", text: "0.5" },
        ]);
    });

    // 遮罩重繪節點的提示詞、模型與 VAE 來自 pipe，採樣設定來自節點本身。
    it("讀取 MaskDetailerPipe 的 pipe 與採樣參數", () => {
        const graph = {
            "1": { class_type: "MaskDetailerPipe", inputs: { basic_pipe: ["2", 0], refiner_ratio: 0.2, seed: 7, steps: 20, cfg: 4.5, sampler_name: "euler", scheduler: "normal", denoise: 0.8 } },
            "2": { class_type: "ToBasicPipe", inputs: { model: ["3", 0], vae: ["4", 0], positive: ["5", 0], negative: ["6", 0] } },
            "3": { class_type: "UNETLoader", inputs: { unet_name: "model.safetensors" } },
            "4": { class_type: "VAELoader", inputs: { vae_name: "vae.safetensors" } },
            "5": { class_type: "CLIPTextEncode", inputs: { text: "garden" } },
            "6": { class_type: "CLIPTextEncode", inputs: { text: "blur" } },
        };
        expect(getComfyui(JSON.stringify(graph))).toEqual([{ nodeTitle: "MaskDetailerPipe", sort: 9994, data: [
            { title: "Prompt", text: "garden" }, { title: "Negative prompt", text: "blur" },
            { title: "Steps", text: "20" }, { title: "Sampler", text: "euler" }, { title: "Scheduler", text: "normal" },
            { title: "CFG", text: "4.5" }, { title: "Seed", text: "7" }, { title: "Model", text: "model.safetensors" },
            { title: "Denoise", text: "0.8" }, { title: "VAE", text: "vae.safetensors" },
        ] }]);
    });

    // 依實際 BasicPipe 樣本的連線形狀，驗證正負提示詞、模型、VAE 與採樣參數。
    it("從 ImpactKSamplerBasicPipe 的 basic_pipe 讀取各欄位", () => {
        const graph = {
            "1": { class_type: "ImpactKSamplerBasicPipe", inputs: { seed: 7, steps: 20, cfg: 5, sampler_name: "euler", scheduler: "normal", denoise: 0.5, basic_pipe: ["2", 0] } },
            "2": { class_type: "ToBasicPipe", inputs: { model: ["3", 0], vae: ["4", 0], positive: ["5", 0], negative: ["6", 0] } },
            "3": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: "model.safetensors" } },
            "4": { class_type: "VAELoader", inputs: { vae_name: "vae.safetensors" } },
            "5": { class_type: "CLIPTextEncode", inputs: { text: "garden" } },
            "6": { class_type: "CLIPTextEncode", inputs: { text: "blur" } },
        };
        expect(getComfyui(JSON.stringify(graph))).toEqual([{ nodeTitle: "ImpactKSamplerBasicPipe", sort: 9994, data: [
            { title: "Prompt", text: "garden" }, { title: "Negative prompt", text: "blur" },
            { title: "Steps", text: "20" }, { title: "Sampler", text: "euler" }, { title: "Scheduler", text: "normal" },
            { title: "CFG", text: "5" }, { title: "Seed", text: "7" }, { title: "Model", text: "model.safetensors" },
            { title: "Denoise", text: "0.5" }, { title: "VAE", text: "vae.safetensors" },
        ] }]);
    });

    // Wan 樣本使用兩組模型連線，應各自讀取而非共用同一個模型。
    it("分別讀取 WanMoeKSampler 的高低噪模型及正負提示詞", () => {
        const graph = {
            "1": { class_type: "WanMoeKSampler", inputs: { positive: ["2", 0], negative: ["3", 0], model_high_noise: ["4", 0], model_low_noise: ["5", 0], steps: 20, sampler_name: "euler", scheduler: "normal", cfg_high_noise: 4, cfg_low_noise: 2, seed: 7, denoise: 0.8 } },
            "2": { class_type: "CLIPTextEncode", inputs: { text: "garden" } },
            "3": { class_type: "CLIPTextEncode", inputs: { text: "blur" } },
            "4": { class_type: "UnetLoaderGGUF", inputs: { unet_name: "high.gguf" } },
            "5": { class_type: "UnetLoaderGGUF", inputs: { unet_name: "low.gguf" } },
        };
        expect(getComfyui(JSON.stringify(graph))).toEqual([{ nodeTitle: "WanMoeKSampler", sort: 9994, data: [
            { title: "Prompt", text: "garden" }, { title: "Negative prompt", text: "blur" },
            { title: "Steps", text: "20" }, { title: "Sampler", text: "euler" }, { title: "Scheduler", text: "normal" },
            { title: "CFG High", text: "4" }, { title: "CFG Low", text: "2" }, { title: "Seed", text: "7" },
            { title: "Model High", text: "high.gguf" }, { title: "Model Low", text: "low.gguf" }, { title: "Denoise", text: "0.8" },
        ] }]);
    });

    // Lumina 樣本的正向提示詞有額外文字節點，負向文字與模型則位於其他輸入。
    it("解析 LuminaT2ISampler 的提示詞與模型連線", () => {
        const graph = {
            "1": { class_type: "LuminaT2ISampler", inputs: { lumina_embeds: ["2", 0], lumina_model: ["3", 0], seed: 7, steps: 20, cfg: 4 } },
            "2": { class_type: "LuminaGemmaTextEncode", inputs: { prompt: ["4", 0], n_prompt: "blur" } },
            "3": { class_type: "DownloadAndLoadLuminaModel", inputs: { model: "example" } },
            "4": { class_type: "PrimitiveStringMultiline", inputs: { value: "garden" } },
        };
        expect(getComfyui(JSON.stringify(graph))).toEqual([{ nodeTitle: "LuminaT2ISampler", sort: 9994, data: [
            { title: "Prompt", text: "garden" }, { title: "Negative prompt", text: "blur" },
            { title: "Steps", text: "20" }, { title: "CFG", text: "4" }, { title: "Seed", text: "7" }, { title: "Model", text: "example" },
        ] }]);
    });

    // easy fullkSampler 的 pipe 與 model 可同時連到同一個 loader 的不同輸出。
    it("解析 easy fullkSampler 與 loader 的多輸出連線", () => {
        const graph = {
            "1": { class_type: "easy fullkSampler", inputs: { pipe: ["2", 0], model: ["2", 1], steps: 20, sampler_name: "euler", scheduler: "normal", cfg: 4, seed: 7, denoise: 1 } },
            "2": { class_type: "easy fullLoader", inputs: { ckpt_name: "model", positive: "garden", negative: "blur" } },
        };
        expect(getComfyui(JSON.stringify(graph))).toEqual([{ nodeTitle: "easy fullkSampler", sort: 9994, data: [
            { title: "Prompt", text: "garden" }, { title: "Negative prompt", text: "blur" },
            { title: "Steps", text: "20" }, { title: "Sampler", text: "euler" }, { title: "Scheduler", text: "normal" },
            { title: "CFG", text: "4" }, { title: "Seed", text: "7" }, { title: "Model", text: "model" }, { title: "Denoise", text: "1" },
        ] }]);
    });

    // 各專用節點應沿其指定輸入取得提示詞與模型，不能只驗證數字參數。
    it.each([
        ["FluxSampler", { conditioning: ["2", 0], model: ["3", 0] }, [{ title: "Prompt", text: "garden" }, { title: "Model", text: "example" }]],
        ["FluxSamplerParams+", { conditioning: ["2", 0], model: ["3", 0] }, [{ title: "Prompt", text: "garden" }, { title: "Model", text: "example" }]],
        ["XlabsSampler", { conditioning: ["2", 0], model: ["3", 0] }, [{ title: "Prompt", text: "garden" }, { title: "Model", text: "example" }]],
        ["StabilityAPI_SD3", { prompt: ["2", 0], n_prompt: ["4", 0], model: "example" }, [{ title: "Prompt", text: "garden" }, { title: "Negative prompt", text: "blur" }, { title: "Model", text: "example" }]],
        ["ControlNetApplySD3", { lumina_embeds: ["5", 0], lumina_model: ["3", 0] }, [{ title: "Prompt", text: "garden" }, { title: "Negative prompt", text: "blur" }, { title: "Model", text: "example" }]],
        ["ImpactKSamplerAdvancedBasicPipe", { basic_pipe: ["5", 0], vae: ["6", 0] }, [{ title: "Prompt", text: "garden" }, { title: "Model", text: "example" }, { title: "VAE", text: "vae" }]],
        ["KSampler (Efficient) 💬ED", { context: ["5", 0] }, [{ title: "Prompt", text: "garden" }, { title: "Negative prompt", text: "blur" }, { title: "Seed", text: "7" }, { title: "Model", text: "example" }]],
    ])("讀取 %s 的提示詞及模型連線", (classType, inputs, data) => {
        const graph = {
            "1": { class_type: classType, inputs },
            "2": { class_type: "CLIPTextEncode", inputs: { text: "garden" } },
            "3": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: "example" } },
            "4": { class_type: "CLIPTextEncode", inputs: { text: "blur" } },
            "5": { class_type: "Pipe", inputs: { positive: ["2", 0], negative: ["4", 0], model: ["3", 0], seed: 7 } },
            "6": { class_type: "VAELoader", inputs: { vae_name: "vae" } },
        };
        expect(getComfyui(JSON.stringify(graph))).toEqual([{ nodeTitle: classType, sort: 9994, data }]);
    });
});
