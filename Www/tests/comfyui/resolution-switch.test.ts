import { describe, expect, it } from "vitest";
import { getComfyui } from "../../ts/MainWindow/AiParsingUtility/GetComfyui";

// Qwen 2.1 的第三個輸出是 latent；無參考圖時解析其解析度或零值預設。
it.each([[512, "512 x 512"], [0, "1024 x 1024"]])("讀取 Qwen 2.1 文生圖尺寸 %s", (resolution, expected) => {
    const graph = {
        "1": { class_type: "SamplerCustomAdvanced", inputs: { latent_image: ["2", 2] } },
        "2": { class_type: "TextEncodeQwenImage21", inputs: { resolution } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Size", text: expected }]);
});

// 參考圖的寬高與 resolution 共同決定 latent 尺寸。
it("依 Qwen 2.1 已知參考圖比例計算尺寸", () => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { latent_image: ["2", 2] } },
        "2": { class_type: "TextEncodeQwenImage21", inputs: { resolution: 512, "images.image_1": ["3", 0] } },
        "3": { class_type: "EmptyImage", inputs: { width: 768, height: 512 } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Size", text: "640 x 416" }]);
});

// 讀不到參考圖尺寸時不能改用 resolution 猜成正方形。
it("不猜測 Qwen 2.1 未知參考圖尺寸", () => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { latent_image: ["2", 2], steps: 8 } },
        "2": { class_type: "TextEncodeQwenImage21", inputs: { resolution: 512, "images.image_1": ["3", 0] } },
        "3": { class_type: "LoadImage", inputs: { image: "input.png" } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Steps", text: "8" }]);
});

// 多個參考圖按插槽數字排序；resolution 為零時使用第一張圖的尺寸並四捨五入至 32。
it("使用 Qwen 2.1 數字順序第一張參考圖", () => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { latent_image: ["2", 2] } },
        "2": { class_type: "TextEncodeQwenImage21", inputs: { resolution: 0, "images.image_10": ["4", 0], "images.image_2": ["3", 0] } },
        "3": { class_type: "EmptyImage", inputs: { width: 528, height: 560 } },
        "4": { class_type: "EmptyImage", inputs: { width: 1024, height: 768 } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Size", text: "512 x 576" }]);
});

// 第 0 和第 1 個輸出是 conditioning，不能當作 latent 尺寸來源。
it("忽略 Qwen 2.1 非 latent 輸出的尺寸", () => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { latent_image: ["2", 0], steps: 8 } },
        "2": { class_type: "TextEncodeQwenImage21", inputs: { resolution: 512 } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Steps", text: "8" }]);
});

describe("getComfyui：解析尺寸與 Switch", () => {
    // 依樣本的寬、高輸出端口追蹤 ResolutionSelector，不從無關節點取尺寸。
    it("計算 ResolutionSelector 連接的 latent 尺寸", () => {
        const graph = {
            "1": { class_type: "KSampler", inputs: { latent_image: ["2", 0] } },
            "2": { class_type: "EmptyFlux2LatentImage", inputs: { width: ["3", 0], height: ["3", 1] } },
            "3": { class_type: "ResolutionSelector", inputs: { aspect_ratio: "3:4 (Portrait Standard)", megapixels: 2, multiple: 16 } },
        };
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Size", text: "1248 x 1680" }]);
    });

    // 兩個輸出端口要各自解析，即使使用相同節點並交換寬高。
    it("依輸出端口讀取寬高", () => {
        const graph = {
            "1": { class_type: "KSampler", inputs: { latent_image: ["2", 0] } },
            "2": { class_type: "EmptyLatentImage", inputs: { width: ["3", 1], height: ["3", 0] } },
            "3": { class_type: "ResolutionSelector", inputs: { aspect_ratio: "3:4 (Portrait Standard)", megapixels: 2, multiple: 16 } },
        };
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Size", text: "1680 x 1248" }]);
    });

    // 比例無效或輸出端口不存在時，不可顯示猜測值。
    it.each([
        [{ aspect_ratio: "0:4", megapixels: 1, multiple: 16 }, 0],
        [{ aspect_ratio: "3:4 (Portrait Standard)", megapixels: 1, multiple: 0 }, 0],
        [{ aspect_ratio: "3:4 (Portrait Standard)", megapixels: 1, multiple: 16 }, 2],
    ])("忽略無效尺寸設定及輸出端口", (params, port) => {
        const graph = {
            "1": { class_type: "KSampler", inputs: { latent_image: ["2", 0], steps: 8 } },
            "2": { class_type: "EmptyLatentImage", inputs: { width: ["3", port], height: ["3", 1] } },
            "3": { class_type: "ResolutionSelector", inputs: params },
        };
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Steps", text: "8" }]);
    });

    // Switch 可以選擇整個 latent；不能讀取未選中的尺寸。
    it.each([[false, "512 x 768"], [true, "1024 x 1024"]])("讀取 Switch 的 %s latent 分支", (selected, size) => {
        const graph = {
            "1": { class_type: "KSampler", inputs: { latent_image: ["2", 0] } },
            "2": { class_type: "ComfySwitchNode", inputs: { switch: selected, on_false: ["3", 0], on_true: ["4", 0] } },
            "3": { class_type: "EmptyLatentImage", inputs: { width: 512, height: 768 } },
            "4": { class_type: "EmptyLatentImage", inputs: { width: 1024, height: 1024 } },
        };
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Size", text: size }]);
    });

    // Switch 狀態未知時不得使用另一個尺寸來源。
    it("不猜測尺寸 Switch 的未知分支", () => {
        const graph = {
            "1": { class_type: "KSampler", inputs: { latent_image: ["2", 0], steps: 8 } },
            "2": { class_type: "EmptyLatentImage", inputs: { width: ["3", 0], height: 768 } },
            "3": { class_type: "ComfySwitchNode", inputs: { switch: "unknown", on_false: 512, on_true: 1024 } },
        };
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Steps", text: "8" }]);
    });

    // 多層 Switch 及布林 Switch 共用相同的選支規則，並保留尺寸節點的輸出端口。
    it("追蹤巢狀 Switch 與選中的尺寸輸出", () => {
        const graph = {
            "1": { class_type: "KSampler", inputs: { latent_image: ["2", 0] } },
            "2": { class_type: "EmptyLatentImage", inputs: { width: ["3", 0], height: ["6", 1] } },
            "3": { class_type: "ComfySwitchNode", inputs: { switch: ["4", 0], on_true: ["5", 0], on_false: 320 } },
            "4": { class_type: "ComfySwitchNode", inputs: { switch: false, on_false: true, on_true: false } },
            "5": { class_type: "ComfySwitchNode", inputs: { switch: true, on_true: ["6", 0], on_false: 640 } },
            "6": { class_type: "ResolutionSelector", inputs: { aspect_ratio: "3:4 (Portrait Standard)", megapixels: 2, multiple: 16 } },
        };
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Size", text: "1248 x 1680" }]);
    });

    // 開關循環參照時停止追蹤，不能使解析器無限遞迴。
    it("安全略過循環連線的 Switch", () => {
        const graph = {
            "1": { class_type: "KSampler", inputs: { positive: ["2", 0], steps: 8 } },
            "2": { class_type: "ComfySwitchNode", inputs: { switch: true, on_true: ["3", 0] } },
            "3": { class_type: "ComfySwitchNode", inputs: { switch: true, on_true: ["2", 0] } },
        };
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Steps", text: "8" }]);
    });

    // MOSS 的 Turbo 和基本值也須使用共用 Switch 判斷。
    it("透過 Switch 選擇 Turbo 及其強度", () => {
        const graph = {
            "1": { class_type: "HaDeSMossKSampler", inputs: { turbo: ["2", 0], steps: 25 } },
            "2": { class_type: "ComfySwitchNode", inputs: { switch: true, on_true: ["3", 0] } },
            "3": { class_type: "HaDeSMossTurbo", inputs: { enabled: true, strength: ["4", 0], lora_name: "turbo", steps: 8 } },
            "4": { class_type: "ComfySwitchNode", inputs: { switch: false, on_false: ["5", 0], on_true: 0 } },
            "5": { class_type: "PrimitiveFloat", inputs: { value: 0.8 } },
        };
        expect(getComfyui(JSON.stringify(graph))).toEqual([
            { nodeTitle: "HaDeSMossKSampler", sort: 10000, data: [{ title: "Steps", text: "8" }] },
            { nodeTitle: "LoRA", sort: 20000, data: [{ title: "turbo", text: "Strength: 0.8" }] },
        ]);
    });

    // 樣本的文字與模型開關彼此獨立，各自只能追蹤選定分支。
    it("分別依 Switch 選擇提示詞與模型", () => {
        const graph = {
            "1": { class_type: "KSampler", inputs: { positive: ["2", 0], model: ["6", 0] } },
            "2": { class_type: "CLIPTextEncode", inputs: { text: ["3", 0] } },
            "3": { class_type: "ComfySwitchNode", inputs: { switch: false, on_false: ["4", 0], on_true: ["5", 0] } },
            "4": { class_type: "PrimitiveStringMultiline", inputs: { value: "a garden" } },
            "5": { class_type: "TextGenerate", inputs: { prompt: ["4", 0] } },
            "6": { class_type: "ComfySwitchNode", inputs: { switch: true, on_false: ["7", 0], on_true: ["8", 0] } },
            "7": { class_type: "UNETLoader", inputs: { unet_name: "unused.safetensors" } },
            "8": { class_type: "UNETLoader", inputs: { unet_name: "chosen.safetensors" } },
        };
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Prompt", text: "a garden" }, { title: "Model", text: "chosen.safetensors" }]);
        graph["3"].inputs.switch = true;
        expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Model", text: "chosen.safetensors" }]);
    });
});
