import { describe, expect, it } from "vitest";
import { getComfyui } from "../../ts/MainWindow/AiParsingUtility/GetComfyui";

// 參考 latent 只添加圖像條件，文字應沿 conditioning 來源追蹤。
it("沿 ReferenceLatent 的 conditioning 讀取提示詞", () => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 0] } },
        "2": { class_type: "ReferenceLatent", inputs: { conditioning: ["3", 0], latent: ["4", 0] } },
        "3": { class_type: "CLIPTextEncode", inputs: { text: "garden" } },
        "4": { class_type: "Unknown", inputs: { prompt: "unrelated" } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Prompt", text: "garden" }]);
});

// 缺少 conditioning 時，不得把參考 latent 上游的文字當成提示詞。
it("不從 ReferenceLatent 的圖片來源猜測提示詞", () => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 0], steps: 4 } },
        "2": { class_type: "ReferenceLatent", inputs: { latent: ["3", 0] } },
        "3": { class_type: "Unknown", inputs: { prompt: "unrelated" } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Steps", text: "4" }]);
});

// Z-Image Omni 的文字與參考圖片分開，不能用圖片來源替代缺失的 prompt。
it("讀取 TextEncodeZImageOmni 的編輯指令", () => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 0] } },
        "2": { class_type: "TextEncodeZImageOmni", inputs: { prompt: ["3", 0], image1: ["4", 0] } },
        "3": { class_type: "PrimitiveString", inputs: { value: "change the color" } },
        "4": { class_type: "Unknown", inputs: { prompt: "unrelated" } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Prompt", text: "change the color" }]);
});

// MOSS 編輯節點的指令可連接字串；參考圖上的文字不可當成指令。
it("讀取 TextEncodeMOSSImageEdit 的編輯指令", () => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 0] } },
        "2": { class_type: "TextEncodeMOSSImageEdit", inputs: { prompt: ["3", 0], "images.image_0": ["4", 0] } },
        "3": { class_type: "PrimitiveString", inputs: { value: "change the color" } },
        "4": { class_type: "Unknown", inputs: { prompt: "unrelated" } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Prompt", text: "change the color" }]);
});

// Qwen 圖像編輯節點只應讀取 prompt，包含直接輸入與連接文字的情況。
it.each(["TextEncodeQwenImageEdit", "TextEncodeQwenImageEditPlus"])("讀取 %s 的編輯指令", classType => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 0] } },
        "2": { class_type: classType, inputs: { prompt: ["3", 0], image1: ["4", 0] } },
        "3": { class_type: "PrimitiveString", inputs: { value: "make the sky blue" } },
        "4": { class_type: "Unknown", inputs: { prompt: "unrelated" } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Prompt", text: "make the sky blue" }]);
});

// 缺少編輯指令時不得借用參考圖片節點的文字。
it.each(["TextEncodeQwenImageEdit", "TextEncodeQwenImageEditPlus"])("不猜測 %s 缺失的編輯指令", classType => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 0], steps: 4 } },
        "2": { class_type: classType, inputs: { image1: ["3", 0] } },
        "3": { class_type: "Unknown", inputs: { prompt: "unrelated" } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Steps", text: "4" }]);
});

// FLUX 3 的提示詞與框選資料分開顯示，保留 obj_N 對照。
it("還原 Flux3LayoutPrompt 的區域提示詞", () => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 0] } },
        "2": { class_type: "CLIPTextEncode", inputs: { text: ["3", 0] } },
        "3": { class_type: "Flux3LayoutPrompt", inputs: { prompt: "a red apple on a table", element: ["4", 2] } },
        "4": { class_type: "CreateBoundingBoxes", inputs: { width: 512, height: 512, editor_state: [{ x: 64, y: 96, width: 320, height: 320, metadata: { type: "obj", desc: "red apple" } }] } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Prompt", text: "a red apple on a table", regionLayout: {
        width: 512, height: 512, regions: [{ x: 64, y: 96, width: 320, height: 320, type: "object", reference: "obj_1", description: "red apple" }],
    } }]);
});

// FLUX 3 不使用調色盤，但文字區域和提示詞引用必須保留。
it("保留 FLUX 3 區域引用與文字，不顯示未使用的調色盤", () => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 0] } },
        "2": { class_type: "CLIPTextEncode", inputs: { text: ["3", 0] } },
        "3": { class_type: "Flux3LayoutPrompt", inputs: { prompt: "a sign <obj_1>", element: ["4", 2] } },
        "4": { class_type: "CreateBoundingBoxes", inputs: { width: 1000, height: 500, editor_state: [
            { x: 10, y: 20, width: 200, height: 100, metadata: { type: "text", text: "HELLO", desc: "sign", palette: ["#3366CC"] } },
        ] } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Prompt", text: "a sign <obj_1>", regionLayout: {
        width: 1000, height: 500, regions: [{ x: 10, y: 20, width: 200, height: 100, type: "text", reference: "obj_1", description: "sign", text: "HELLO" }],
    } }]);
});

// 未設定區域時，節點原樣輸出提示詞，無須顯示空畫布。
it("FLUX 3 沒有區域時只顯示提示詞", () => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 0] } },
        "2": { class_type: "Flux3LayoutPrompt", inputs: { prompt: "garden", element: ["3", 2] } },
        "3": { class_type: "CreateBoundingBoxes", inputs: { width: 512, height: 512, editor_state: [] } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Prompt", text: "garden" }]);
});

// 兩個文字輸入只有一個有內容時，可明確追蹤到版面節點。
it.each(["clip_l", "t5xxl"])("追蹤 CLIPTextEncodeFlux 的 %s 版面提示詞", field => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 0] } },
        "2": { class_type: "CLIPTextEncodeFlux", inputs: { clip_l: "", t5xxl: "", [field]: ["3", 0] } },
        "3": { class_type: "Flux3LayoutPrompt", inputs: { prompt: "garden", element: ["4", 2] } },
        "4": { class_type: "CreateBoundingBoxes", inputs: { width: 512, height: 512, editor_state: [
            { x: 64, y: 96, width: 320, height: 320, metadata: { desc: "tree" } },
        ] } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data[0]).toMatchObject({ title: "Prompt", text: "garden", regionLayout: { width: 512, height: 512 } });
});

// 兩個文字輸入不同時，必須保留兩組文字，不能只顯示其中一個版面。
it("CLIPTextEncodeFlux 具有不同文字時不猜測單一版面", () => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 0] } },
        "2": { class_type: "CLIPTextEncodeFlux", inputs: { clip_l: "different", t5xxl: ["3", 0] } },
        "3": { class_type: "Flux3LayoutPrompt", inputs: { prompt: "garden", element: ["4", 2] } },
        "4": { class_type: "CreateBoundingBoxes", inputs: { width: 512, height: 512, editor_state: [
            { x: 64, y: 96, width: 320, height: 320, metadata: { desc: "tree" } },
        ] } },
    };
    const item = getComfyui(JSON.stringify(graph))[0].data[0];
    expect(item.text).toContain("clip_l: different");
    expect(item.text).toContain("t5xxl: garden");
    expect(item.regionLayout).toBeUndefined();
});

// 同一版面同時連接兩個輸入，仍只顯示一個畫布。
it("CLIPTextEncodeFlux 兩個輸入共用版面時顯示畫布", () => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 0] } },
        "2": { class_type: "CLIPTextEncodeFlux", inputs: { clip_l: ["3", 0], t5xxl: ["3", 0] } },
        "3": { class_type: "Flux3LayoutPrompt", inputs: { prompt: "garden", element: ["4", 2] } },
        "4": { class_type: "CreateBoundingBoxes", inputs: { width: 512, height: 512, editor_state: [
            { x: 64, y: 96, width: 320, height: 320, metadata: { desc: "tree" } },
        ] } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data[0]).toMatchObject({ text: "garden", regionLayout: { width: 512, height: 512 } });
});

// 兩個輸出文字相同但編輯器畫布不同時，不應任選其中一個畫布。
it("CLIPTextEncodeFlux 兩個不同畫布產生相同文字時不猜測", () => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 0] } },
        "2": { class_type: "CLIPTextEncodeFlux", inputs: { clip_l: ["3", 0], t5xxl: ["4", 0] } },
        "3": { class_type: "Flux3LayoutPrompt", inputs: { prompt: "garden", element: ["5", 2] } },
        "4": { class_type: "Flux3LayoutPrompt", inputs: { prompt: "garden", element: ["6", 2] } },
        "5": { class_type: "CreateBoundingBoxes", inputs: { width: 512, height: 512, editor_state: [
            { x: 128, y: 128, width: 256, height: 256, metadata: { desc: "tree" } },
        ] } },
        "6": { class_type: "CreateBoundingBoxes", inputs: { width: 1024, height: 1024, editor_state: [
            { x: 256, y: 256, width: 512, height: 512, metadata: { desc: "tree" } },
        ] } },
    };
    const item = getComfyui(JSON.stringify(graph))[0].data[0];
    expect(item.text).toContain('garden [{"id": "obj_1"');
    expect(item.regionLayout).toBeUndefined();
});

// MOSS 的總體描述與版面資訊分別回傳，讓介面顯示可閱讀的提示詞和畫布。
it("還原 MOSSImageLayoutPrompt 的區域提示詞", () => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 0] } },
        "2": { class_type: "CLIPTextEncode", inputs: { text: ["3", 0] } },
        "3": { class_type: "MOSSImageLayoutPrompt", inputs: { prompt: "a red apple on a wooden table", element: ["4", 2], width: 512, height: 512, character_boxes: "" } },
        "4": { class_type: "CreateBoundingBoxes", inputs: { width: 512, height: 512, editor_state: [{ x: 64, y: 96, width: 320, height: 320, metadata: { type: "obj", desc: "red apple" } }] } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Prompt", text: "a red apple on a wooden table", regionLayout: {
        width: 512, height: 512, regions: [{ x: 64, y: 96, width: 320, height: 320, type: "object", description: "red apple" }],
    } }]);
});

// 編輯器和 MOSS 輸出尺寸不同時，畫布應還原使用者實際看到的比例與座標。
it("使用邊界框編輯器的原始尺寸與座標顯示版面", () => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 0] } },
        "2": { class_type: "MOSSImageLayoutPrompt", inputs: { prompt: "garden", element: ["3", 2], width: 512, height: 512 } },
        "3": { class_type: "CreateBoundingBoxes", inputs: { width: 1000, height: 500, editor_state: [
            { x: 100.5, y: 50.5, width: 300, height: 200, metadata: { desc: "tree" } },
        ] } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Prompt", text: "garden", regionLayout: {
        width: 1000, height: 500, regions: [{ x: 100.5, y: 50.5, width: 300, height: 200, type: "object", description: "tree" }],
    } }]);
});

// 沒有連接的相同 JSON 文字不應妨礙辨識實際的 MOSS 節點。
it("不因未連接節點中的相同文字而丟失版面", () => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 0] } },
        "2": { class_type: "MOSSImageLayoutPrompt", inputs: { prompt: "garden", element: ["3", 2], width: 1000, height: 1000 } },
        "3": { class_type: "CreateBoundingBoxes", inputs: { width: 1000, height: 1000, editor_state: [
            { x: 100, y: 200, width: 300, height: 400, metadata: { desc: "tree" } },
        ] } },
        "4": { class_type: "PrimitiveString", inputs: { value: '{"summary":{"caption":"garden"},"items":[{"label":"object","caption":"tree","bbox":[-300,-400,100,-100]}],"bbox_coord_space":"abs_centralized","bbox_format":"yxyx"}' } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data[0]).toMatchObject({ title: "Prompt", text: "garden", regionLayout: { width: 1000, height: 1000 } });
});

// 進階採樣器的提示詞經由 CFGGuider 連接，仍須追蹤實際來源。
it("沿 CFGGuider 追蹤 MOSS 版面來源", () => {
    const graph = {
        "1": { class_type: "SamplerCustomAdvanced", inputs: { guider: ["2", 0] } },
        "2": { class_type: "CFGGuider", inputs: { positive: ["3", 0] } },
        "3": { class_type: "CLIPTextEncode", inputs: { text: ["4", 0] } },
        "4": { class_type: "MOSSImageLayoutPrompt", inputs: { prompt: "garden", element: ["5", 2], width: 512, height: 512 } },
        "5": { class_type: "CreateBoundingBoxes", inputs: { width: 512, height: 512, editor_state: [
            { x: 64, y: 96, width: 320, height: 320, metadata: { desc: "tree" } },
        ] } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data[0]).toMatchObject({ title: "Prompt", text: "garden", regionLayout: { width: 512, height: 512 } });
});

// 經過文字串接後不應將整段結果當作單一版面配置。
it("文字串接後保留輸出文字而不猜測版面", () => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 0] } },
        "2": { class_type: "Multi Text Merge", inputs: { s1: ["3", 0], s2: "suffix", delimiter: " " } },
        "3": { class_type: "MOSSImageLayoutPrompt", inputs: { prompt: "garden", element: ["4", 2], width: 512, height: 512 } },
        "4": { class_type: "CreateBoundingBoxes", inputs: { width: 512, height: 512, editor_state: [
            { x: 64, y: 96, width: 320, height: 320, metadata: { desc: "tree" } },
        ] } },
    };
    const prompt = getComfyui(JSON.stringify(graph))[0].data[0];
    expect(prompt.text).toContain('"caption":"garden"');
    expect(prompt.text).toContain("suffix");
    expect(prompt.regionLayout).toBeUndefined();
});

// 若區域來自未知上游節點，不能把局部重建的文字當成最終提示詞。
it("不猜測 MOSS layout 的未知區域", () => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 0], steps: 4 } },
        "2": { class_type: "MOSSImageLayoutPrompt", inputs: { prompt: "garden", element: ["3", 0], width: 512, height: 512 } },
        "3": { class_type: "Unknown", inputs: {} },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Steps", text: "4" }]);
});

// 文字框、人物框及調色盤皆影響 MOSS 輸出，且字元標記是由一開始的索引決定。
it("還原 MOSS layout 的文字框、人物框與調色盤", () => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 0] } },
        "2": { class_type: "MOSSImageLayoutPrompt", inputs: { prompt: "  poster  ", element: ["3", 2], width: 1000, height: 1000, character_boxes: "2" } },
        "3": { class_type: "CreateBoundingBoxes", inputs: { width: 1000, height: 1000, editor_state: [
            { x: 100, y: 200, width: 300, height: 400, metadata: { type: "text", text: "HELLO", desc: "title", palette: ["#aabbcc"] } },
            { x: 500, y: 500, width: 100, height: 100, metadata: { desc: "person" } },
        ] } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Prompt", text: "poster", regionLayout: {
        width: 1000, height: 1000, regions: [
            { x: 100, y: 200, width: 300, height: 400, type: "text", description: "title", text: "HELLO", colors: ["#AABBCC"] },
            { x: 500, y: 500, width: 100, height: 100, type: "character", description: "person" },
        ],
    } }]);
});

// MOSS 色彩及深度控制會分別輸出正負 conditioning，交叉連線時仍須依端口追蹤。
it("依 MOSSImageControl 的輸出端口讀取提示詞", () => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 1], negative: ["2", 0] } },
        "2": { class_type: "MOSSImageControl", inputs: { positive: ["3", 0], negative: ["4", 0] } },
        "3": { class_type: "CLIPTextEncode", inputs: { text: "red apple" } },
        "4": { class_type: "CLIPTextEncode", inputs: { text: "blur" } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([
        { title: "Prompt", text: "blur" }, { title: "Negative prompt", text: "red apple" },
    ]);
});

// 單行與多行基本文字節點都可連到提示詞編碼器。
it.each(["PrimitiveString", "PrimitiveStringMultiline"])("讀取 %s 連接的提示詞", classType => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 0] } },
        "2": { class_type: "CLIPTextEncode", inputs: { text: ["3", 0] } },
        "3": { class_type: classType, inputs: { value: "sunflower" } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Prompt", text: "sunflower" }]);
});

// 文字生成節點的輸入只是指令，不是執行後產生的提示詞。
it.each(["TextGenerate", "TextGenerateV2"])("不將 %s 的輸入誤認為生成結果", classType => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 0], steps: 8 } },
        "2": { class_type: "CLIPTextEncode", inputs: { text: ["3", 0] } },
        "3": { class_type: classType, inputs: { prompt: "describe a garden" } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Steps", text: "8" }]);
});

// Qwen Image 2.1 將正負 conditioning 與 latent 分別輸出，不能以輸入欄位名稱猜測端口。
it("依 TextEncodeQwenImage21 的輸出端口讀取正負提示詞", () => {
    const graph = {
        "1": { class_type: "SamplerCustomAdvanced", inputs: { guider: ["2", 0] } },
        "2": { class_type: "CFGGuider", inputs: { positive: ["3", 0], negative: ["3", 1], cfg: 2 } },
        "3": { class_type: "TextEncodeQwenImage21", inputs: { prompt: "red apple", negative_prompt: "blur", resolution: 512 } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([
        { title: "Prompt", text: "red apple" }, { title: "Negative prompt", text: "blur" }, { title: "CFG", text: "2" },
    ]);
});

// Qwen 文字可由基本字串節點連接，不能將資料節點的其他欄位當成提示詞。
it("追蹤 Qwen Image 2.1 連接的提示詞", () => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 0], negative: ["2", 1] } },
        "2": { class_type: "TextEncodeQwenImage21", inputs: { prompt: ["3", 0], negative_prompt: ["4", 0] } },
        "3": { class_type: "PrimitiveString", inputs: { value: "garden" } },
        "4": { class_type: "PrimitiveStringMultiline", inputs: { value: "blur" } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([
        { title: "Prompt", text: "garden" }, { title: "Negative prompt", text: "blur" },
    ]);
});

// 字串 layout 的輸出不能因相容追蹤而被誤認為模型名稱。
it.each(["MOSSImageLayoutPrompt", "Flux3LayoutPrompt"])("不把 %s 提示詞當成模型名稱", classType => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { model: ["2", 0], steps: 4 } },
        "2": { class_type: classType, inputs: { prompt: "garden", element: ["3", 2], width: 512, height: 512 } },
        "3": { class_type: "CreateBoundingBoxes", inputs: { width: 512, height: 512, editor_state: [] } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Steps", text: "4" }]);
});

// 輸出接線交叉時應顯示實際連接的內容；latent 端口不可當成提示詞。
it.each([[1, 0, "blur", "red apple"], [2, 1, undefined, "blur"]])("處理 Qwen Image 2.1 輸出端口 %#", (positive, negative, expectedPositive, expectedNegative) => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", positive], negative: ["2", negative] } },
        "2": { class_type: "TextEncodeQwenImage21", inputs: { prompt: "red apple", negative_prompt: "blur" } },
    };
    const data = getComfyui(JSON.stringify(graph))[0]?.data ?? [];
    expect(data.find(item => item.title === "Prompt")?.text).toBe(expectedPositive);
    expect(data.find(item => item.title === "Negative prompt")?.text).toBe(expectedNegative);
});

// 內建 ConditioningCombine 將兩組 conditioning 都傳給採樣器。
it("依輸入順序顯示 ConditioningCombine 的兩組提示詞", () => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 0] } },
        "2": { class_type: "ConditioningCombine", inputs: { conditioning_2: ["4", 0], conditioning_1: ["3", 0] } },
        "3": { class_type: "CLIPTextEncode", inputs: { text: "apple" } },
        "4": { class_type: "CLIPTextEncode", inputs: { text: "leaves" } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Prompt", text: "apple\nleaves" }]);
});

// conditioning_to 在前、conditioning_from 在後，不能受 JSON 屬性順序影響。
it("依節點定義順序追蹤 ConditioningConcat", () => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 0] } },
        "2": { class_type: "ConditioningConcat", inputs: { conditioning_from: ["4", 0], conditioning_to: ["3", 0] } },
        "3": { class_type: "CLIPTextEncode", inputs: { text: "apple" } },
        "4": { class_type: "CLIPTextEncode", inputs: { text: "leaves" } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Prompt", text: "appleleaves" }]);
});

// ConditioningAverage 混合編碼結果，必須保留兩個來源與各自權重。
it("顯示 ConditioningAverage 的來源及權重", () => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 0] } },
        "2": { class_type: "ConditioningAverage", inputs: { conditioning_to: ["3", 0], conditioning_from: ["4", 0], conditioning_to_strength: 0.4 } },
        "3": { class_type: "CLIPTextEncode", inputs: { text: "apple" } },
        "4": { class_type: "CLIPTextEncode", inputs: { text: "leaves" } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([
        { title: "Prompt", text: "conditioning_to (0.4): apple\nconditioning_from (0.6): leaves" },
    ]);
});

// 加權混合的來源可能來自 ControlNet 的不同輸出端口。
it("追蹤 ConditioningAverage 輸入的 ControlNet 輸出端口", () => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 0] } },
        "2": { class_type: "ConditioningAverage", inputs: { conditioning_to: ["3", 1], conditioning_from: ["3", 0], conditioning_to_strength: 0.5 } },
        "3": { class_type: "ControlNetApplyAdvanced", inputs: { positive: ["4", 0], negative: ["5", 0] } },
        "4": { class_type: "CLIPTextEncode", inputs: { text: "apple" } },
        "5": { class_type: "CLIPTextEncode", inputs: { text: "blur" } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([
        { title: "Prompt", text: "conditioning_to (0.5): blur\nconditioning_from (0.5): apple" },
    ]);
});

// SDXL 的兩個編碼器各有文字，不能只顯示 global 部分。
it("顯示 CLIPTextEncodeSDXL 不同的 global 與 local 文字", () => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 0] } },
        "2": { class_type: "CLIPTextEncodeSDXL", inputs: { text_g: "apple", text_l: "leaves" } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Prompt", text: "text_g: apple\ntext_l: leaves" }]);
});

// 兩種文字相同時只顯示一次，連線文字與直接文字皆可使用。
it("合併 CLIPTextEncodeSDXL 相同的文字", () => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 0] } },
        "2": { class_type: "CLIPTextEncodeSDXL", inputs: { text_g: ["3", 0], text_l: "apple" } },
        "3": { class_type: "PrimitiveStringMultiline", inputs: { value: "apple" } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Prompt", text: "apple" }]);
});

// Flux 的 CLIP 與 T5 可使用不同文字，兩者都影響 conditioning。
it("顯示 CLIPTextEncodeFlux 的兩組不同文字", () => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 0] } },
        "2": { class_type: "CLIPTextEncodeFlux", inputs: { clip_l: "apple", t5xxl: "green leaves" } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Prompt", text: "clip_l: apple\nt5xxl: green leaves" }]);
});

// SD3 三個編碼器的文字可以不同，需保留各自來源。
it("顯示 CLIPTextEncodeSD3 的不同文字", () => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 0] } },
        "2": { class_type: "CLIPTextEncodeSD3", inputs: { clip_l: "apple", clip_g: "table", t5xxl: "sunlight" } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Prompt", text: "clip_l: apple\nclip_g: table\nt5xxl: sunlight" }]);
});

// ImpactWildcardProcessor 對純文字直接輸出，但執行時仍可能展開 wildcard。
it.each([
    ["apple on a table", "apple on a table"],
    ["{apple|orange}", undefined],
    ["__fruit__", undefined],
    ["apple\n# comment\nleaves", undefined],
])("安全處理 ImpactWildcardProcessor 輸入 %#", (input, expected) => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 0] } },
        "2": { class_type: "ImpactWildcardProcessor", inputs: { populated_text: input, mode: "fixed", seed: 123 } },
    };
    const result = getComfyui(JSON.stringify(graph));
    expect(result[0]?.data.find(item => item.title === "Prompt")?.text).toBe(expected);
});

// ImpactWildcardEncode 的 conditioning 輸出為 2，含未展開語法時不猜測最終結果。
it.each([
    ["apple on a table", "apple on a table"],
    ["{apple|orange}", undefined],
    ["<lora:example:1> apple", undefined],
])("安全處理 ImpactWildcardEncode conditioning %#", (input, expected) => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 2] } },
        "2": { class_type: "ImpactWildcardEncode", inputs: { populated_text: input, mode: "fixed", seed: 123 } },
    };
    const result = getComfyui(JSON.stringify(graph));
    expect(result[0]?.data.find(item => item.title === "Prompt")?.text).toBe(expected);
});

// ControlNet 兩個輸出分別沿正、負輸入追蹤，即使接線交叉也不可只看欄位名稱。
it("依 ControlNetApplyAdvanced 的輸出端口讀取 conditioning", () => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 1], negative: ["2", 0] } },
        "2": { class_type: "ControlNetApplyAdvanced", inputs: { positive: ["3", 0], negative: ["4", 0] } },
        "3": { class_type: "CLIPTextEncode", inputs: { text: "apple" } },
        "4": { class_type: "CLIPTextEncode", inputs: { text: "blur" } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([
        { title: "Prompt", text: "blur" }, { title: "Negative prompt", text: "apple" },
    ]);
});

// guider 的 conditioning 也可連到多層 ControlNet，其每層輸出端口都要保留。
it("追蹤 guider 連接的巢狀 ControlNet 輸出端口", () => {
    const graph = {
        "1": { class_type: "SamplerCustomAdvanced", inputs: { guider: ["2", 0] } },
        "2": { class_type: "CFGGuider", inputs: { positive: ["3", 1], negative: ["3", 0] } },
        "3": { class_type: "ControlNetApplyAdvanced", inputs: { positive: ["4", 1], negative: ["4", 0] } },
        "4": { class_type: "ControlNetApplyAdvanced", inputs: { positive: ["5", 0], negative: ["6", 0] } },
        "5": { class_type: "CLIPTextEncode", inputs: { text: "apple" } },
        "6": { class_type: "CLIPTextEncode", inputs: { text: "blur" } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([
        { title: "Prompt", text: "apple" }, { title: "Negative prompt", text: "blur" },
    ]);
});

// conditioning 串接的輸入也可能接到 ControlNet 的負向輸出。
it("追蹤 ConditioningCombine 輸入的 ControlNet 輸出端口", () => {
    const graph = {
        "1": { class_type: "KSampler", inputs: { positive: ["2", 0] } },
        "2": { class_type: "ConditioningCombine", inputs: { conditioning_1: ["3", 1], conditioning_2: ["6", 0] } },
        "3": { class_type: "ControlNetApplyAdvanced", inputs: { positive: ["4", 0], negative: ["5", 0] } },
        "4": { class_type: "CLIPTextEncode", inputs: { text: "apple" } },
        "5": { class_type: "CLIPTextEncode", inputs: { text: "blur" } },
        "6": { class_type: "CLIPTextEncode", inputs: { text: "leaves" } },
    };
    expect(getComfyui(JSON.stringify(graph))[0].data).toEqual([{ title: "Prompt", text: "blur\nleaves" }]);
});

type Node = { class_type: string; inputs: Record<string, unknown> };
function parsePrompt(nodes: Record<string, Node>, positive: string, negative?: string) {
    return getComfyui(JSON.stringify({
        ...nodes,
        "900": { class_type: "KSampler", inputs: { positive: [positive, 0], ...(negative ? { negative: [negative, 0] } : {}) } },
    }));
}

describe("getComfyui：提示詞節點", () => {
    // Any Switch 僅有一條輸入時可跨越多層串接節點，且保留空字串。
    it("解析 Any Switch 與巢狀文字串接", () => {
        expect(parsePrompt({
            "1": { class_type: "StringConcatenate", inputs: { string_a: ["2", 0], string_b: "!", delimiter: "" } },
            "2": { class_type: "Any Switch (rgthree)", inputs: { any_02: ["3", 0] } },
            "3": { class_type: "StringFunction|pysssss", inputs: { action: "append", tidy_tags: "no", text_a: "blue ", text_b: "sky", text_c: ["4", 0] } },
            "4": { class_type: "StringConcatenate", inputs: { string_a: "", string_b: " today", delimiter: "" } },
        }, "1")).toEqual([{ nodeTitle: "KSampler", sort: 9985, data: [{ title: "Prompt", text: "blue sky today!" }] }]);
    });

    // 多條輸入可能在執行時變為 null，不能把第一條連線當作一定有效。
    it("不猜測 Any Switch 多條輸入的結果", () => {
        expect(parsePrompt({ "1": { class_type: "Any Switch (rgthree)", inputs: { any_01: ["2", 0], any_02: ["3", 0] } },
            "2": { class_type: "Text", inputs: { text: "first" } }, "3": { class_type: "Text", inputs: { text: "second" } } }, "1")).toEqual([]);
    });

    // 整理標籤時依節點規則加入逗號並清理多餘空白與逗號。
    it("依 StringFunction 的整理選項串接文字", () => {
        expect(parsePrompt({ "1": { class_type: "StringFunction|pysssss", inputs: { action: "append", tidy_tags: "yes", text_a: " blue  sky,", text_b: "forest ", text_c: "" } } }, "1"))
            .toEqual([{ nodeTitle: "KSampler", sort: 9984, data: [{ title: "Prompt", text: "blue sky, forest" }] }]);
    });

    // 未支援的替換模式與未知上游結果不可落入模糊欄位匹配。
    it("不猜測無法還原的文字替換結果", () => {
        expect(parsePrompt({ "1": { class_type: "StringFunction|pysssss", inputs: { action: "replace", tidy_tags: "no", text_a: "original", text_b: "old", text_c: "new" } } }, "1")).toEqual([]);
        expect(parsePrompt({ "1": { class_type: "RegexReplace", inputs: { string: "original", regex_pattern: "(x+)+", replace: "y" } } }, "1")).toEqual([]);
    });

    // 支援樣本的結尾錨點與正向後顧，並串接到外層文字節點。
    it("解析巢狀 RegexReplace 的 Python 結尾錨點", () => {
        expect(parsePrompt({
            "1": { class_type: "StringConcatenate", inputs: { string_a: "prefix ", string_b: ["2", 0], delimiter: "" } },
            "2": { class_type: "RegexReplace", inputs: { string: "hello", regex_pattern: "(?<=[^\\s.!?])\\s*\\Z", replace: ". " } },
        }, "1")).toEqual([{ nodeTitle: "KSampler", sort: 9987, data: [{ title: "Prompt", text: "prefix hello." }] }]);
    });

    // 替換次數、大小寫及直接替換文字應遵循節點選項，美元符號不是 JS 替換語法。
    it("依設定處理 RegexReplace 的次數及大小寫", () => {
        expect(parsePrompt({ "1": { class_type: "RegexReplace", inputs: { string: "A a a", regex_pattern: "a", replace: "$&", count: 2, case_insensitive: true } } }, "1"))
            .toEqual([{ nodeTitle: "KSampler", sort: 9993, data: [{ title: "Prompt", text: "$& $& a" }] }]);
    });

    // 空字串不是未知結果；不支援的替換參照及無效表達式則不可猜測。
    it("保留空的替換結果並略過無法處理的表達式", () => {
        expect(parsePrompt({ "1": { class_type: "StringConcatenate", inputs: { string_a: "ok", string_b: ["2", 0], delimiter: "" } },
            "2": { class_type: "RegexReplace", inputs: { string: "", regex_pattern: "(?<=[^\\s.!?])\\s*\\Z", replace: ". " } } }, "1"))
            .toEqual([{ nodeTitle: "KSampler", sort: 9998, data: [{ title: "Prompt", text: "ok" }] }]);
        expect(parsePrompt({ "1": { class_type: "RegexReplace", inputs: { string: "a", regex_pattern: "(", replace: "b" } } }, "1")).toEqual([]);
        expect(parsePrompt({ "1": { class_type: "RegexReplace", inputs: { string: "a", regex_pattern: "(a)", replace: "\\1" } } }, "1")).toEqual([]);
    });

    // 惡意圖片不能透過單次超長替換文字或大量匹配產生過大的字串。
    it("限制 RegexReplace 的替換文字及輸出大小", () => {
        expect(parsePrompt({ "1": { class_type: "RegexReplace", inputs: { string: "a", regex_pattern: "a", replace: "x".repeat(4097) } } }, "1")).toEqual([]);
        expect(parsePrompt({ "1": { class_type: "RegexReplace", inputs: { string: "a".repeat(600), regex_pattern: "a", replace: "x".repeat(1000) } } }, "1")).toEqual([]);
        expect(parsePrompt({ "1": { class_type: "RegexReplace", inputs: { string: "aa", regex_pattern: "a", replace: "x".repeat(1000) } } }, "1")[0].data[0].text.length).toBe(2000);
    });

    // 無量詞的簡單替換可處理長文字；可能反覆掃描的量詞及超長輸入仍有上限。
    it("依表達式複雜度限制 RegexReplace 輸入長度", () => {
        const longText = "a".repeat(100000);
        expect(parsePrompt({ "1": { class_type: "RegexReplace", inputs: { string: longText, regex_pattern: "b", replace: "x" } } }, "1")[0].data[0].text).toBe(longText);
        const boundaryText = "a".repeat(30000);
        expect(parsePrompt({ "1": { class_type: "RegexReplace", inputs: { string: boundaryText, regex_pattern: "b+", replace: "x" } } }, "1")[0].data[0].text).toBe(boundaryText);
        expect(parsePrompt({ "1": { class_type: "RegexReplace", inputs: { string: "a".repeat(30001), regex_pattern: "a*[bc]", replace: "x" } } }, "1")).toEqual([]);
        expect(parsePrompt({ "1": { class_type: "RegexReplace", inputs: { string: "a".repeat(262145), regex_pattern: "b", replace: "x" } } }, "1")).toEqual([]);
    });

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
