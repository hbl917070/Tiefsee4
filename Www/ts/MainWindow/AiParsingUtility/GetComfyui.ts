import { Lib } from "../../Lib";
import type { AiRegionLayout } from "../AiRegion";

/**
 * ComfyUI (找到起始節點後，以遞迴方式找出相關節點)
 */
export function getComfyui(jsonStr: string) {

    const _promptBaseKeys = ["positive", "text_positive", "CLIPTextEncode", "populated_text", "text", "text_g", "conditioning", "prompt", "string", "t5xxl", "Prompt T5 XXL", "text_b", "base_ctx", "text_pos_g", "file_path", "any"];
    const _negativePromptBaseKeys = ["negative", "text_negative", "CLIPTextEncode", "populated_text", "text", "conditioning", "prompt", "string", "t5xxl", "n_prompt", "base_ctx", "text_neg_g", "file_path", "any",];
    const _stepsBaseKeys = ["steps"];
    const _samplerBaseKeys = ["sampler_name", "sampler"];
    const _schedulerBaseKeys = ["scheduler"];
    const _cfgBaseKeys = ["cfg"];
    const _seedBaseKeys = ["seed", "noise_seed"];
    const _modelBaseKeys = ["ckpt_name", "model", "base_ckpt_name", "unet_name"];
    const _vaeBaseKeys = ["vae_name", "vae"];
    const _denoiseBaseKeys = ["denoise"];
    const _guidanceBaseKeys = ["guidance"];

    let _json: any;

    if (typeof jsonStr == "string") {
        try {
            // 將 NaN 轉成 null
            jsonStr = jsonStr
                .replace(/":[ ]?NaN/g, `": null`)
                .replace(/":[ ]?\[NaN/g, `": [null`);
            _json = JSON.parse(jsonStr);
        } catch (e) {
            return [];
        }
    } else {
        _json = jsonStr;
    }

    const _retData: { nodeTitle: string, sort: number, data: { title: string, text: string, regionLayout?: AiRegionLayout }[] }[] = [];
    const _layouts = new Map<string, { output: string, prompt: string, layout: AiRegionLayout }>();
    const _arKey = Object.keys(_json);

    const _prompts = new Set<string>();
    const _negativePrompts = new Set<string>();
    // 防止格式節點透過其他文字節點間接循環引用。
    const _activeStringFormats = new Set<string>();

    function retPush(nodeTitle: string, data: { title: string, text: string | undefined, layoutSource?: unknown }[]) {

        if (data.length === 0) { return; }

        let ar: { title: string, text: string, regionLayout?: AiRegionLayout }[] = [];
        for (let i = 0; i < data.length; i++) {
            const item = data[i];
            let text = item.text;
            let title = item.title;

            if (text === undefined || text === null || text === "") { continue; }

            // 正向與負向提示詞分別去重，保留先處理的節點。
            const prompts = title === "Prompt" ? _prompts : title === "Negative prompt" ? _negativePrompts : undefined;
            if (prompts) {
                if (prompts.has(text)) { continue; }
                prompts.add(text);
            }

            const layout = (title === "Prompt" || title === "Negative prompt") ? getDirectLayout(item.layoutSource, text) : undefined;
            ar.push({
                title: title,
                text: layout ? layout.prompt : text.toString().trim(),
                ...(layout ? { regionLayout: layout.layout } : {})
            });
        }

        if (ar.length !== 0) {
            _retData.push({
                nodeTitle: nodeTitle,
                sort: 0,
                data: ar,
            });
        }
    }

    /**
     * 取得 Key (陣列的第一個元素，例如 ["6", 0] => "6")
     */
    function getItemKey(item: any) {
        if (item === undefined) { return undefined; }
        if (Array.isArray(item) === false) { return undefined; }
        if (item.length === 0) { return undefined; }
        return item[0];
    }

    /** 解析 Switch 所選的連線或直接值，保留選中連線的輸出端口。 */
    function resolveSwitch(value: any, seen = new Set<string>()): any {
        while (Array.isArray(value)) {
            const key = getItemKey(value);
            const node = _json[key];
            if (node?.class_type === "StringFormat" && value[1] !== 0) { return undefined; }
            if (!["ComfySwitchNode", "Any Switch (rgthree)", "LCBooleanSwitch", "LCAnySwitch"].includes(node?.class_type)) { return value; }
            if (value[1] !== 0 || seen.has(key)) { return undefined; }
            seen.add(key);
            if (node.class_type === "LCAnySwitch") {
                const count = node.inputs?.inputcount;
                if (!Number.isInteger(count) || count < 2 || count > 20) { return undefined; }
                const candidates = Array.from({ length: count }, (_, i) => node.inputs?.[`any_${String(i + 1).padStart(2, "0")}`]).filter(v => v != null);
                // 連線的執行結果可能為 null，因此多個候選時無法靜態決定。
                if (candidates.length !== 1) { return undefined; }
                value = candidates[0];
                continue;
            }
            if (node.class_type === "Any Switch (rgthree)") {
                // 多個連線的實際值可能為 null 或空 context，無法只憑連線決定輸出。
                const candidates = Object.entries(node.inputs ?? {})
                    .filter(([name, input]) => name.startsWith("any_") && input != null);
                if (candidates.length !== 1) { return undefined; }
                value = candidates[0][1];
                continue;
            }
            const selected = getBooleanValue(node.inputs?.[node.class_type === "LCBooleanSwitch" ? "state" : "switch"], seen);
            if (selected === undefined) { return undefined; }
            value = selected ? node.inputs?.on_true : node.inputs?.on_false;
        }
        return value;
    }

    /**
     * 取得布林值輸入。ComfySwitchNode 的 switch 通常會連到 PrimitiveBoolean 的 value。
     */
    function getBooleanValue(value: any, seen = new Set<string>()): boolean | undefined {
        value = resolveSwitch(value, seen);
        if (typeof value === "boolean") { return value; }

        if (typeof value === "string") {
            const normalized = value.trim().toLowerCase();
            if (normalized === "true") { return true; }
            if (normalized === "false") { return false; }
            return undefined;
        }

        const key = getItemKey(value);
        if (key === undefined) { return undefined; }
        if (seen.has(key)) { return undefined; }
        seen.add(key);

        const obj = _json[key];
        if (value[1] !== 0) { return undefined; }
        if (obj?.class_type === "LCBooleanFlip") {
            const boolean = getBooleanValue(obj.inputs?.boolean, seen);
            return boolean === undefined ? undefined : !boolean;
        }
        return getBooleanValue(obj?.inputs?.value, seen);
    }

    /**
     * 檢查值是否為字串或數字 (用於避免回傳 array 或 object)
     */
    function getStringValue(value: any) {
        if (value === undefined) { return undefined; }
        const type = typeof value;
        if (type !== "string" && type !== "number") { return undefined; }
        return toFixedPrecision(value).toString();
    }

    /**
     * 去除浮點數多餘的位數 (避免出現 1.2000000000000002)
     */
    function toFixedPrecision(val: number) {
        if (typeof val === "number") {
            return Number(val.toFixed(12));
        }
        return val;
    }

    /**
     * 取得值或 Key
     * @param inputs 
     * @param searchKeys 
     * @param allowNumber 
     * @returns 
     */
    function getValue(inputs: any, searchKeys: string[], allowNumber = false) {

        if (inputs === undefined) { return undefined; }

        let key = undefined;
        for (let i = 0; i < searchKeys.length; i++) {
            let text = inputs[searchKeys[i]];
            if (text !== undefined) {
                const type = typeof text;
                if (type === "string" || type === "number") {
                    return toFixedPrecision(text).toString();
                }
                else if (Array.isArray(text) && text.length > 0) {
                    const link = resolveSwitch(text);
                    const source = _json[getItemKey(link)];
                    if (Array.isArray(link) && source?.class_type === "LCSeed") {
                        return link[1] === 0 && searchKeys.includes("seed") && source.inputs?.base_seed >= 0
                            ? getStringValue(source.inputs.base_seed) : undefined;
                    }
                    if (Array.isArray(link) && source?.class_type === "LCSamplerConfigureSimple") {
                        const fields = ["total_steps", "cfg", "denoise", "sampler_name", "scheduler", "detailer_steps"];
                        const field = fields[link[1]];
                        const expected = ["steps", "cfg", "denoise", "sampler_name", "scheduler", undefined][link[1]];
                        return field && expected && searchKeys.includes(expected) ? getStringValue(source.inputs?.[field]) : undefined;
                    }
                    if (key === undefined) {
                        key = text[0];
                    }
                }
            }
        }

        if (key === undefined) { return undefined; }

        return getPrompt(key, searchKeys, allowNumber);
    }

    /**
     * 取得第一個可匹配的 Key 
     * 例如 {A:[3,0], B:[5,0]}
     * 當 key 為 ["B", "A"]，返回 B 的 Key => 5
     * 當 key 為 ["C"]，匹配不到，返回第一個 Key => 3
     */
    function getUnknownLink(inputs: any, searchKeys: string[]) {
        if (inputs === undefined) { return undefined; }
        const keys = Object.keys(inputs);
        if (keys.length === 0) { return undefined; }

        // 無視大小寫
        let index = keys
            .findIndex(k => searchKeys.some(s => k.toLowerCase() === s.toLowerCase()));
        if (index === -1) { index = 0; }
        return inputs[keys[index]];
    }

    function getUnknownKey(inputs: any, searchKeys: string[]) {
        return getItemKey(getUnknownLink(inputs, searchKeys));
    }

    /** 依已知雙輸出控制節點的端口追蹤原本的 conditioning。 */
    function getConditioningPrompt(value: any, searchKeys: string[], allowNumber = false): string | undefined {
        const seen = new Set<string>();
        while (Array.isArray(value)) {
            value = resolveSwitch(value, seen);
            if (!Array.isArray(value)) { break; }
            const key = getItemKey(value);
            const node = _json[key];
            if (node?.class_type === "LCPromptToConditioning" || node?.class_type === "LCPromptToConditioningZero") {
                // 第二個輸出是歸零後的 conditioning，不包含原始提示詞。
                if (value[1] !== 0 || seen.has(key)) { return undefined; }
                seen.add(key);
                value = node.inputs?.string;
                continue;
            }
            if (node?.class_type === "TextEncodeQwenImage21") {
                if (!searchKeys.includes("prompt")) { return undefined; }
                if (seen.has(key) || (value[1] !== 0 && value[1] !== 1)) { return undefined; }
                seen.add(key);
                value = value[1] === 0 ? node.inputs?.prompt : node.inputs?.negative_prompt;
                if (typeof value === "string") { return value; }
                continue;
            }
            if ((node?.class_type === "TextEncodeQwenImageEdit" || node?.class_type === "TextEncodeQwenImageEditPlus") && value[1] !== 0) { return undefined; }
            if (node?.class_type === "TextEncodeMOSSImageEdit" && value[1] !== 0) { return undefined; }
            if (node?.class_type === "TextEncodeZImageOmni" && value[1] !== 0) { return undefined; }
            if (node?.class_type === "ReferenceLatent" && value[1] !== 0) { return undefined; }
            if (node?.class_type === "ImpactWildcardEncode" && (value[1] === 2 || value[1] === 3)) {
                return getImpactWildcardText(node.inputs, searchKeys, allowNumber, true);
            }
            if (node?.class_type !== "ControlNetApplyAdvanced" && node?.class_type !== "MOSSImageControl") { return getPrompt(key, searchKeys, allowNumber); }
            if (seen.has(key) || (value[1] !== 0 && value[1] !== 1)) { return undefined; }
            seen.add(key);
            value = value[1] === 0 ? node.inputs?.positive : node.inputs?.negative;
        }
        return typeof value === "string" || (allowNumber && typeof value === "number") ? value.toString() : undefined;
    }

    function getImpactWildcardText(inputs: any, searchKeys: string[], allowNumber: boolean, hasLoras = false): string | undefined {
        const value = inputs?.populated_text;
        const text = typeof value === "string" ? value : getPrompt(getItemKey(value), [...searchKeys, "value"], allowNumber);
        // 執行時仍會展開 wildcard 和註解；無法重現其結果時不猜測。
        if (text === undefined || text.includes("{") || text.includes("__") || /^\s*#/m.test(text)
            || (hasLoras && /<lora:/i.test(text))) { return undefined; }
        return text;
    }

    /** 只還原直接使用編輯器狀態的 CreateBoundingBoxes，未知上游資料不猜測。 */
    function getLayoutElements(link: any): { width: number, height: number, elements: { type: string, bbox: number[], sourceBbox: number[], text: string, desc: string, color_palette: string[] }[] } | undefined {
        link = resolveSwitch(link);
        const node = _json[getItemKey(link)];
        if (!Array.isArray(link) || link[1] !== 2 || node?.class_type !== "CreateBoundingBoxes") { return undefined; }
        const inputs = node.inputs;
        if (!inputs || inputs.bboxes !== undefined) { return undefined; }
        const width = getMossValue(inputs.width);
        const height = getMossValue(inputs.height);
        const boxes = inputs.editor_state?.__value__ ?? inputs.editor_state;
        if (typeof width !== "number" || !Number.isFinite(width) || width <= 0 || typeof height !== "number" || !Number.isFinite(height) || height <= 0 || !Array.isArray(boxes)) { return undefined; }
        const grid = (v: number) => {
            const scaled = v * 1000;
            const floor = Math.floor(scaled);
            return Math.max(0, Math.min(1000, scaled - floor === 0.5 ? floor + floor % 2 : Math.round(scaled)));
        };
        const elements: { type: string, bbox: number[], sourceBbox: number[], text: string, desc: string, color_palette: string[] }[] = [];
        for (const box of boxes) {
            if (!box || typeof box !== "object" || Array.isArray(box)) { return undefined; }
            const coords = [box.x ?? 0, box.y ?? 0, box.width ?? 0, box.height ?? 0];
            if (coords.some(v => typeof v !== "number" || !Number.isFinite(v))) { return undefined; }
            const [x, y, w, h] = coords;
            const meta = box.metadata ?? {};
            if (typeof meta !== "object" || Array.isArray(meta)) { return undefined; }
            const desc = meta.desc ?? "";
            const text = meta.text ?? "";
            const palette = meta.palette ?? [];
            if (typeof desc !== "string" || typeof text !== "string" || !Array.isArray(palette)) { return undefined; }
            const x1 = grid(x / width), x2 = grid((x / width) + (w / width));
            const y1 = grid(y / height), y2 = grid((y / height) + (h / height));
            const clamp = (value: number, max: number) => Math.max(0, Math.min(max, value));
            const sx1 = clamp(x, width), sx2 = clamp(x + w, width), sy1 = clamp(y, height), sy2 = clamp(y + h, height);
            elements.push({ type: meta.type === "text" ? "text" : "obj", bbox: [Math.min(y1, y2), Math.min(x1, x2), Math.max(y1, y2), Math.max(x1, x2)],
                sourceBbox: [Math.min(sy1, sy2), Math.min(sx1, sx2), Math.max(sy1, sy2), Math.max(sx1, sx2)], text, desc,
                color_palette: palette.filter((v: any) => typeof v === "string" && v).map((v: string) => v.toUpperCase()).slice(0, 5) });
        }
        return { width, height, elements };
    }

    /**
     * 取得提示詞
     * @param key 目標節點的 key
     * @param searchKeys 以遞迴尋找這些 key，直到找到為止
     * @param allowNumber 是否允許數字 (例如 seed)
     * @returns 
     */
    function getPrompt(key: string, searchKeys: string[], allowNumber = false): string | undefined {
        if (key === undefined) { return undefined; }
        const resolved = resolveSwitch([key, 0]);
        if (!Array.isArray(resolved)) {
            if (typeof resolved === "string" || (allowNumber && typeof resolved === "number")) { return resolved.toString(); }
            return undefined;
        }
        key = getItemKey(resolved);
        const obj = _json[key];
        if (obj === undefined) { return undefined; }
        const inputs = obj.inputs;
        if (inputs === undefined) { return undefined; }

        if (obj.class_type === "LCOptimizer") {
            // Recommended 由執行環境決定；base_model 是模型類型，不是實際檔名。
            if (!searchKeys.includes("model")) { return undefined; }
            const name = inputs.model_file;
            return typeof name === "string" && !name.startsWith("⬇") && /\.(safetensors|ckpt|pt|pth|gguf|sft|bin)$/i.test(name) ? name : undefined;
        }

        if (obj.class_type === "TextEncodeQwenImageEdit" || obj.class_type === "TextEncodeQwenImageEditPlus") {
            if (!searchKeys.includes("prompt") || getItemKey(inputs.prompt) === key) { return undefined; }
            return getConditioningPrompt(inputs.prompt, searchKeys, allowNumber);
        }
        if (obj.class_type === "TextEncodeMOSSImageEdit") {
            if (!searchKeys.includes("prompt") || getItemKey(inputs.prompt) === key) { return undefined; }
            return getConditioningPrompt(inputs.prompt, searchKeys, allowNumber);
        }
        if (obj.class_type === "TextEncodeZImageOmni") {
            if (!searchKeys.includes("prompt") || getItemKey(inputs.prompt) === key) { return undefined; }
            return getConditioningPrompt(inputs.prompt, searchKeys, allowNumber);
        }
        if (obj.class_type === "ReferenceLatent") {
            if (!searchKeys.includes("prompt") || getItemKey(inputs.conditioning) === key) { return undefined; }
            return getConditioningPrompt(inputs.conditioning, searchKeys, allowNumber);
        }
        // FLUX 2 排程器沒有 scheduler 欄位，節點本身即代表排程方式。
        if (obj.class_type === "Flux2Scheduler" && searchKeys.includes("scheduler")) {
            return "Flux2Scheduler";
        }

        if (allowNumber && (obj.class_type === "PrimitiveInt" || obj.class_type === "PrimitiveFloat")) {
            return typeof inputs.value === "number" ? getStringValue(inputs.value) : undefined;
        }

        // 內建文字節點的內容直接存放在 value；其他節點不可一律套用此規則。
        if (obj.class_type === "PrimitiveString" || obj.class_type === "PrimitiveStringMultiline") {
            if (typeof inputs.value === "string") { return inputs.value; }

            const valueKey = getItemKey(inputs.value);
            if (valueKey === undefined || valueKey === key) { return undefined; }
            return getPrompt(valueKey, [...searchKeys, "value"], allowNumber);
        }

        if (obj.class_type === "CLIPTextEncodeSDXL") {
            const read = (value: any): string | undefined => typeof value === "string"
                ? value : getPrompt(getItemKey(value), [...searchKeys, "value"], allowNumber);
            const global = read(inputs.text_g);
            const local = read(inputs.text_l);
            if (global === undefined || local === undefined) { return undefined; }
            if (global === local) { return global; }
            return `text_g: ${global}\ntext_l: ${local}`;
        }

        if (obj.class_type === "CLIPTextEncodeFlux") {
            const read = (value: any): string | undefined => typeof value === "string"
                ? value : getPrompt(getItemKey(value), [...searchKeys, "value"], allowNumber);
            const clip = inputs.clip_l === undefined ? "" : read(inputs.clip_l);
            const t5 = inputs.t5xxl === undefined ? "" : read(inputs.t5xxl);
            if (clip === undefined || t5 === undefined) { return undefined; }
            if (!clip || clip === t5) { return t5; }
            if (!t5) { return clip; }
            return `clip_l: ${clip}\nt5xxl: ${t5}`;
        }

        if (obj.class_type === "CLIPTextEncodeSD3") {
            const fields = ["clip_l", "clip_g", "t5xxl"];
            const values: { key: string, text: string }[] = [];
            for (const field of fields) {
                const value = inputs[field];
                if (value === undefined) { continue; }
                const text = typeof value === "string" ? value : getPrompt(getItemKey(value), [...searchKeys, "value"], allowNumber);
                if (text === undefined) { return undefined; }
                if (text !== "") { values.push({ key: field, text }); }
            }
            if (values.length === 0) { return ""; }
            if (values.every(value => value.text === values[0].text)) { return values[0].text; }
            return values.map(value => `${value.key}: ${value.text}`).join("\n");
        }

        if (obj.class_type === "ImpactWildcardProcessor") {
            return getImpactWildcardText(inputs, searchKeys, allowNumber);
        }

        if (obj.class_type === "MOSSImageLayoutPrompt") {
            if (!searchKeys.includes("prompt")) { return undefined; }
            const prompt = getConditioningPrompt(inputs.prompt, searchKeys, allowNumber);
            const source = getLayoutElements(inputs.element);
            const width = getMossValue(inputs.width), height = getMossValue(inputs.height);
            const characters = inputs.character_boxes ?? "";
            if (prompt === undefined || source === undefined || typeof width !== "number" || !Number.isSafeInteger(width) || width <= 0
                || typeof height !== "number" || !Number.isSafeInteger(height) || height <= 0 || typeof characters !== "string") { return undefined; }
            const elements = source.elements;
            if (elements.length === 0) { return prompt; }
            const selected = new Set((characters.match(/\d+/g) ?? []).map(Number));
            const items = elements.map((element, i) => {
                const label = element.type === "text" ? "text" : selected.has(i + 1) ? "character" : "object";
                const item: any = { label, caption: element.desc };
                if (label === "text") { item.text = element.text; }
                if (element.color_palette.length) { item.palette = element.color_palette; }
                const [y0, x0, y1, x1] = element.bbox;
                const pixel = (v: number, size: number) => Number((v * size / 1000).toFixed(9));
                item.bbox = [Math.floor(pixel(y0, height)) - Math.floor(height / 2), Math.floor(pixel(x0, width)) - Math.floor(width / 2),
                    Math.ceil(pixel(y1, height)) - Math.floor(height / 2), Math.ceil(pixel(x1, width)) - Math.floor(width / 2)];
                return item;
            });
            const output = JSON.stringify({ summary: { caption: prompt.trim() }, items, bbox_coord_space: "abs_centralized", bbox_format: "yxyx" });
            const resolvedLayout: { output: string, prompt: string, layout: AiRegionLayout } = {
                output,
                prompt: prompt.trim(),
                layout: { width: source.width, height: source.height, regions: items.map((item, i) => {
                    const [y0, x0, y1, x1] = elements[i].sourceBbox;
                    return { x: x0, y: y0, width: x1 - x0, height: y1 - y0,
                        type: item.label, description: item.caption, ...(item.text ? { text: item.text } : {}),
                        ...(item.palette?.length ? { colors: item.palette } : {}) };
                }) }
            };
            _layouts.set(key, resolvedLayout);
            return output;
        }

        if (obj.class_type === "Flux3LayoutPrompt") {
            if (!searchKeys.includes("prompt")) { return undefined; }
            const prompt = getConditioningPrompt(inputs.prompt, searchKeys, allowNumber);
            const source = getLayoutElements(inputs.element);
            if (prompt === undefined || source === undefined) { return undefined; }
            const elements = source.elements;
            if (elements.length === 0) { return prompt; }
            const rows = elements.map((element, i) => {
                const desc = element.type === "text" && element.text ? `${element.desc} "${element.text}"`.trim() : element.desc;
                return `{"id": ${JSON.stringify(`obj_${i + 1}`)}, "bbox": [${element.bbox.join(", ")}], "desc": ${JSON.stringify(desc)}}`;
            });
            const output = `${prompt.trimEnd()} [${rows.join(", ")}]`;
            _layouts.set(key, {
                output, prompt: prompt.trimEnd(),
                layout: { width: source.width, height: source.height, regions: elements.map((element, i) => {
                    const [y0, x0, y1, x1] = element.sourceBbox;
                    return { x: x0, y: y0, width: x1 - x0, height: y1 - y0,
                        type: element.type === "text" ? "text" : "object", reference: `obj_${i + 1}`,
                        description: element.desc, ...(element.type === "text" && element.text ? { text: element.text } : {}) };
                }) }
            });
            return output;
        }

        // 處理需要串接字串的節點
        if (obj.class_type === "StringFormat") {
            if (_activeStringFormats.has(key)) { return undefined; }
            _activeStringFormats.add(key);
            try {
                const template = getConditioningPrompt(inputs.f_string, [...searchKeys, "value"]);
                if (template === undefined) { return undefined; }
                const parts: string[] = [];
                const values = new Map<string, string>();
                // 限制重複插值造成的展開，避免惡意 metadata 讓 UI 消耗過多記憶體。
                const maxOutputLength = 524288;
                let outputLength = 0;
                const append = (part: string) => {
                    outputLength += part.length;
                    if (outputLength > maxOutputLength) { return false; }
                    parts.push(part);
                    return true;
                };
                for (let i = 0; i < template.length;) {
                    const ch = template[i];
                    if (ch !== "{" && ch !== "}") { if (!append(ch)) { return undefined; } i++; continue; }
                    if (template[i + 1] === ch) { if (!append(ch)) { return undefined; } i += 2; continue; }
                    if (ch === "}") { return undefined; }
                    const end = template.indexOf("}", i + 1);
                    if (end < 0) { return undefined; }
                    const name = template.slice(i + 1, end);
                    // 僅還原 ComfyUI 已知的文字插槽；Python 格式規格及屬性存取不猜測。
                    if (!/^[a-z]$/.test(name)) { return undefined; }
                    let value = values.get(name);
                    if (value === undefined) {
                        value = getConditioningPrompt(inputs[`values.${name}`], [...searchKeys, "value"]);
                        if (value === undefined) { return undefined; }
                        values.set(name, value);
                    }
                    if (!append(value)) { return undefined; }
                    i = end + 1;
                }
                return parts.join("");
            } finally {
                _activeStringFormats.delete(key);
            }
        }
        else if (obj.class_type === "Text Concatenate (JPS)") {
            return getConcatenatedPrompts("text", key, searchKeys);
        }
        else if (obj.class_type === "LCJoinStrings") {
            if (!Number.isInteger(inputs.inputcount) || inputs.inputcount < 2 || inputs.inputcount > 32 || typeof inputs.delimiter !== "string") { return undefined; }
            const delimiter = inputs.delimiter.replace(/\\([nrt\\])/g, (_: string, ch: string) => ({ n: "\n", r: "\r", t: "\t", "\\": "\\" }[ch]!));
            const parts: string[] = [];
            for (let i = 1; i <= inputs.inputcount; i++) {
                const value = inputs[`string_${i}`];
                if (value == null) { continue; }
                if (getItemKey(value) === key) { return undefined; }
                const text = getConditioningPrompt(value, [...searchKeys, "value"]);
                if (text === undefined) { return undefined; }
                if (text !== "") { parts.push(text); }
            }
            return parts.join(delimiter);
        }
        else if (obj.class_type === "LCTextRemove") {
            // Python 正規式不在 UI 執行緒重現；只處理確定的純文字替換。
            if (inputs.use_regex !== false || !Number.isInteger(inputs.entrycount) || inputs.entrycount < 1 || inputs.entrycount > 20
                || !Number.isInteger(inputs.count) || inputs.count < 0 || getItemKey(inputs.text) === key) { return undefined; }
            let text = getConditioningPrompt(inputs.text, [...searchKeys, "value"]);
            if (text === undefined) { return undefined; }
            for (let i = 1; i <= inputs.entrycount; i++) {
                const find = inputs[`find_${i}`] ?? "";
                if (typeof find !== "string") { return undefined; }
                if (!find.trim()) { continue; }
                if (inputs.count === 0) { text = text.split(find).join(""); continue; }
                let start = 0;
                for (let n = 0; n < inputs.count; n++) {
                    const index = text.indexOf(find, start);
                    if (index < 0) { break; }
                    text = text.slice(0, index) + text.slice(index + find.length);
                    start = index;
                }
            }
            return text.replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").trim();
        }
        else if (obj.class_type === "Multi Text Merge") {
            // Hakkun 的 MultiTextMerge 固定依 s1～s6 排序，並將分隔符中的反斜線 n 轉成換行。
            const delimiterKey = getItemKey(inputs.delimiter);
            const delimiter = typeof inputs.delimiter === "string"
                ? inputs.delimiter
                : delimiterKey === key ? undefined : getPrompt(delimiterKey, ["value", "text", "string"]);
            return getConcatenatedPrompts(
                ["s1", "s2", "s3", "s4", "s5", "s6"], key, searchKeys,
                (delimiter ?? "").replace(/\\n/g, "\n"),
                { orderedKeys: true, literalValues: true }
            );
        }
        else if (obj.class_type === "JoinStrings") {
            return getConcatenatedPrompts("string", key, searchKeys);
        }
        else if (obj.class_type === "CR Text Concatenate") {
            return getConcatenatedPrompts("text", key, searchKeys);
        }
        else if (obj.class_type === "Text Concatenate") {
            return getConcatenatedPrompts(
                Array.from({ length: 26 }, (_, i) => `text_${String.fromCharCode(97 + i)}`), // text_a, text_b, text_c...
                key,
                searchKeys,
                inputs.delimiter
            );
        }
        else if (obj.class_type === "ConditioningConcat") {
            return getConcatenatedPrompts(["conditioning_to", "conditioning_from"], key, searchKeys, "", { orderedKeys: true });
        }
        else if (obj.class_type === "ConditioningCombine") {
            // 兩組 conditioning 分開保留，不能丟棄第二組。
            return getConcatenatedPrompts(["conditioning_1", "conditioning_2"], key, searchKeys, "\n", { orderedKeys: true });
        }
        else if (obj.class_type === "ConditioningAverage") {
            // 這是編碼結果的加權混合，顯示來源及權重，避免當成可還原的文字。
            const to = getConditioningPrompt(inputs.conditioning_to, searchKeys, allowNumber);
            const from = getConditioningPrompt(inputs.conditioning_from, searchKeys, allowNumber);
            const weight = typeof inputs.conditioning_to_strength === "number" ? inputs.conditioning_to_strength : undefined;
            if (to === undefined || from === undefined || weight === undefined || !Number.isFinite(weight) || weight < 0 || weight > 1) { return undefined; }
            return `conditioning_to (${getStringValue(weight)}): ${to}\nconditioning_from (${getStringValue(1 - weight)}): ${from}`;
        }
        else if (obj.class_type === "JoinStringMulti") {
            return getConcatenatedPrompts("string_", key, searchKeys);
        }
        else if (obj.class_type === "StringConcatenate") {
            const readText = (value: any) => {
                if (typeof value === "string") { return value; }
                const target = getItemKey(value);
                return target === key ? undefined : getPrompt(target, [...searchKeys, "value"]);
            };
            const a = readText(inputs.string_a);
            const b = readText(inputs.string_b);
            const delimiter = readText(inputs.delimiter ?? "");
            if (a === undefined || b === undefined || delimiter === undefined) { return undefined; }
            return [a, b].join(delimiter);
        }
        else if (obj.class_type === "StringFunction|pysssss") {
            // replace 可包含 Python 正規表示式，無法直接用 JavaScript 重現。
            if (inputs.action !== "append" || !["yes", "no"].includes(inputs.tidy_tags)) { return undefined; }
            const parts: string[] = [];
            for (const field of ["text_a", "text_b", "text_c"]) {
                const value = inputs[field] ?? "";
                const target = getItemKey(value);
                const text = typeof value === "string" ? value
                    : target === key ? undefined : getPrompt(target, [...searchKeys, "value"]);
                if (text === undefined) { return undefined; }
                if (text !== "") { parts.push(text); }
            }
            let text = parts.join(inputs.tidy_tags === "yes" ? ", " : "");
            if (inputs.tidy_tags === "yes") {
                text = text.replace(/\s{2,}/g, " ").replace(/ ,/g, ",").replace(/,{2,}/g, ",").trim();
            }
            return text;
        }
        // 僅處理簡單的 Python regex；複雜表達式不可在 UI 執行緒無限制運算。
        else if (obj.class_type === "RegexReplace") {
            const readText = (value: any) => {
                if (typeof value === "string") { return value; }
                const target = getItemKey(value);
                return target === key ? undefined : getPrompt(target, [...searchKeys, "value"]);
            };
            const text = readText(inputs.string);
            const pattern = readText(inputs.regex_pattern);
            const replacement = readText(inputs.replace);
            const count = inputs.count ?? 0;
            if (text === undefined || pattern === undefined || replacement === undefined
                || text.length > 262144 || pattern.length > 256 || replacement.length > 4096 || replacement.includes("\\")
                || !Number.isInteger(count) || count < 0 || count > 100) { return undefined; }
            for (const flag of [inputs.case_insensitive, inputs.multiline, inputs.dotall]) {
                if (flag !== undefined && typeof flag !== "boolean") { return undefined; }
            }

            // 不支援分支、重複量詞、反向參照或群組量詞，避免複雜回溯。
            let source = "", inClass = false, quantifiers = 0, previous = "";
            for (let i = 0; i < pattern.length; i++) {
                const c = pattern[i];
                if (c === "\\") {
                    const next = pattern[++i];
                    if (next === undefined || /[0-9]/.test(next)) { return undefined; }
                    if (!inClass && next === "Z") { source += "(?![\\s\\S])"; }
                    else if (/[A-Za-z]/.test(next) && !"dDsSwWbBfnrtv".includes(next)) { return undefined; }
                    else { source += "\\" + next; }
                    previous = "atom";
                    continue;
                }
                if (inClass) {
                    source += c;
                    if (c === "]") { inClass = false; previous = "atom"; }
                    continue;
                }
                if (c === "[") { inClass = true; source += c; continue; }
                if (c === "|" || c === "{" || c === "}") { return undefined; }
                if (c === "(") {
                    const group = pattern.slice(i).match(/^\(\?(?:[:=!]|<[=!])/);
                    if (pattern[i + 1] === "?" && !group) { return undefined; }
                    if (group) { source += group[0]; i += group[0].length - 1; }
                    else { source += c; }
                    previous = "open";
                    continue;
                }
                if (c === "*" || c === "+" || c === "?") {
                    if (previous !== "atom" || ++quantifiers > 1) { return undefined; }
                    source += c; previous = "quantifier"; continue;
                }
                source += c;
                previous = c === ")" ? "close" : c === "^" || c === "$" ? "anchor" : "atom";
            }
            // 未錨定的單一量詞也可能反覆掃描整段文字，長文字僅允許無量詞表達式。
            if (inClass || (quantifiers > 0 && text.length > 30000)) { return undefined; }
            try {
                const flags = "gu" + (inputs.case_insensitive !== false ? "i" : "")
                    + (inputs.multiline === true ? "m" : "") + (inputs.dotall === true ? "s" : "");
                let replaced = 0;
                // replace 會先累積所有片段，必須在建立過大的結果前停止。
                let resultSize = text.length;
                return text.replace(new RegExp(source, flags), match => {
                    if (count !== 0 && replaced >= count) { return match; }
                    replaced++;
                    resultSize += replacement.length - match.length;
                    if (resultSize > 524288) { throw new Error("RegexReplace output too large"); }
                    return replacement;
                });
            } catch { return undefined; }
        }

        // LoraManager 儲存了可供顯示的觸發詞及各項開關狀態。
        else if (obj.class_type === "TriggerWord Toggle (LoraManager)") {
            const unwrap = (value: any) => value && typeof value === "object" && !Array.isArray(value) && "__value__" in value ? value.__value__ : value;
            const original = unwrap(inputs.orinalMessage);
            let text = typeof original === "string" ? original : "";
            let override = unwrap(inputs.trigger_words);
            if (Array.isArray(override)) {
                const link = resolveSwitch(override);
                const node = _json[getItemKey(link)];
                if (Array.isArray(link) && link[1] === 0 && ["PrimitiveString", "PrimitiveStringMultiline"].includes(node?.class_type)) {
                    override = node.inputs?.value;
                } else { override = typeof link === "string" ? link : undefined; }
            }
            const words = (value: string) => new Set(value.split(/,+/).map(word => word.trim()).filter(Boolean));
            if (typeof override === "string" && override) {
                const a = words(override), b = words(text);
                if (a.size !== b.size || [...a].some(word => !b.has(word))) { return override; }
            }
            let items = unwrap(inputs.toggle_trigger_words);
            if (!items || (Array.isArray(items) && items.length === 0)) { return text; }
            if (typeof items === "string") {
                try { items = JSON.parse(items); } catch { return text; }
            }
            if (!Array.isArray(items)) {
                return text.split(inputs.group_mode ? /,{2,}/ : /,/).map(part => part.trim()).filter(Boolean).join(", ");
            }
            const parse = (item: any) => {
                let value = typeof item?.text === "string" ? item.text.trim() : "";
                let strength = item?.strength;
                const match = /^\((.+):([\d.]+)\)$/.exec(value);
                if (match) { value = match[1].trim(); if (strength == null) { strength = Number(match[2]); } }
                return { text: value, active: !!item?.active, strength };
            };
            const format = (value: string, strength: any) => inputs.allow_strength_adjustment && typeof strength === "number" && Number.isFinite(strength)
                ? `(${value}:${strength.toFixed(2)})` : value;
            const grouped = !!inputs.group_mode && items.some((item: any) => Array.isArray(item?.items));
            const values: string[] = [];
            for (const item of items) {
                const parsed = parse(item);
                if (!parsed.active || !parsed.text) { continue; }
                if (grouped && Array.isArray(item.items)) {
                    const children = item.items.map(parse).filter((child: any) => child.active && child.text).map((child: any) => child.text);
                    if (children.length === 0) { continue; }
                    values.push(format(children.join(", "), parsed.strength));
                } else if (inputs.group_mode && !inputs.allow_strength_adjustment && !grouped) {
                    values.push(item.text.trim());
                } else { values.push(format(parsed.text, parsed.strength)); }
            }
            return values.join(", ");
        }

        // 通常用於將 負面提示詞 清空
        else if (obj.class_type === "ConditioningZeroOut") {
            return "";
        }

        // 文字生成節點的執行結果無法由輸入文字還原。
        else if (obj.class_type === "TextGenerate" || obj.class_type === "TextGenerateV2" || obj.class_type === "LCVisionCaption") {
            return undefined;
        }

        // 需要單獨處理的節點
        else if (obj.class_type === "OllamaGenerateV2") {
            return inputs.system || inputs.prompt;
        }

        let text;
        const arKey = Object.keys(inputs);

        // 是字串且 key 完全匹配
        for (let i = 0; i < searchKeys.length; i++) {
            const key = searchKeys[i];
            for (let j = 0; j < arKey.length; j++) {
                // 無視大小寫
                if (arKey[j].toLowerCase() === key.toLowerCase()) {
                    text = inputs[arKey[j]];
                    if (typeof text === "string") {
                        return text.toString();
                    }
                    if (allowNumber && typeof text === "number") {
                        return toFixedPrecision(text).toString();
                    }
                }
            }
        }

        // 尋找是否有可以繼續遞迴的節點
        const newLink = getUnknownLink(inputs, searchKeys);
        const newKey = getItemKey(newLink);
        if (newKey !== undefined && newKey !== key) {
            return getConditioningPrompt(newLink, searchKeys, allowNumber)
        }

        // 是字串且命中模糊匹配，例如 text 可以匹配 text_g | text_l
        for (let i = 0; i < searchKeys.length; i++) {
            const key = searchKeys[i];
            for (let j = 0; j < arKey.length; j++) {
                // 無視大小寫
                if (arKey[j].toLowerCase().includes(key.toLowerCase())) {
                    text = inputs[arKey[j]];
                    if (typeof text === "string" || (allowNumber && typeof text === "number")) {
                        return text.toString();
                    }
                }
            }
        }

        return undefined;
    }

    /**
     * 取得 寬度與高度
     */
    function getSize(key: string, seen = new Set<string>()): string | undefined {
        if (key === undefined) { return undefined; }
        key = getItemKey(resolveSwitch([key, 0]));
        if (key === undefined) { return undefined; }
        if (seen.has(key)) { return undefined; }
        seen.add(key);
        let obj = _json[key];
        if (obj === undefined) { return undefined; }
        let inputs = obj.inputs;
        if (inputs === undefined) { return undefined; }

        if (obj.class_type === "LatentUpscaleBy") {
            // EmptyLatentImage 的像素尺寸對應八倍 latent 尺寸；其他 latent 格式不猜測。
            const source = resolveSwitch(inputs.samples);
            const sourceNode = _json[getItemKey(source)];
            const scale = inputs.scale_by;
            if (!Array.isArray(source) || source[1] !== 0 || sourceNode?.class_type !== "EmptyLatentImage"
                || typeof scale !== "number" || !Number.isFinite(scale) || scale <= 0) { return undefined; }
            const size = getSize(getItemKey(source), seen);
            const match = typeof size === "string" ? /^(\d+) x (\d+)$/.exec(size) : null;
            if (!match) { return undefined; }
            const dimensions = [Number(match[1]), Number(match[2])];
            if (dimensions.some(n => !Number.isSafeInteger(n) || n <= 0 || n % 8 !== 0)) { return undefined; }
            const resize = (n: number) => {
                const units = n / 8 * scale;
                const floor = Math.floor(units);
                return (units - floor === 0.5 ? floor + floor % 2 : Math.round(units)) * 8;
            };
            const [width, height] = dimensions.map(resize);
            return Number.isSafeInteger(width) && Number.isSafeInteger(height) && width > 0 && height > 0 ? `${width} x ${height}` : undefined;
        }

        if (obj.class_type === "HaDeSMossLatent") {
            // Python 的 round 在恰好一半時採偶數捨入。
            const snap16 = (n: number) => {
                const value = n / 16;
                const floor = Math.floor(value);
                return Math.max(16, (value - floor === 0.5 ? floor + floor % 2 : Math.round(value)) * 16);
            };
            if (inputs.aspect_ratio === "custom") {
                if (typeof inputs.custom_width !== "number" || typeof inputs.custom_height !== "number") { return undefined; }
                return `${snap16(inputs.custom_width)} x ${snap16(inputs.custom_height)}`;
            }
            if (Array.isArray(inputs.custom_width) || Array.isArray(inputs.custom_height)) { return undefined; }
            const match = typeof inputs.aspect_ratio === "string" ? /^(\d+):(\d+)$/.exec(inputs.aspect_ratio) : null;
            if (!match || typeof inputs.megapixels !== "number" || !Number.isFinite(inputs.megapixels) || inputs.megapixels <= 0) { return undefined; }
            const widthRatio = Number(match[1]);
            const heightRatio = Number(match[2]);
            if (!Number.isSafeInteger(widthRatio) || !Number.isSafeInteger(heightRatio) || widthRatio <= 0 || heightRatio <= 0) { return undefined; }
            const unit = Math.sqrt(inputs.megapixels * 1024 * 1024 / (widthRatio * heightRatio));
            return `${snap16(widthRatio * unit)} x ${snap16(heightRatio * unit)}`;
        }

        if (typeof inputs.size_selected === "string") {
            return inputs.size_selected;
        }

        let width = inputs.width || inputs.empty_latent_width;
        let height = inputs.height || inputs.empty_latent_height;
        if (width === undefined || height === undefined) { return undefined; }

        // ResolutionSelector 的兩個輸出分別代表寬與高，須保留連線的輸出端口。
        function resolveDimension(value: any, visited = new Set<string>()): number | string | undefined {
            value = resolveSwitch(value, visited);
            if (typeof value === "number" || typeof value === "string") { return value; }
            const nodeKey = getItemKey(value);
            if (typeof nodeKey !== "string" || visited.has(nodeKey)) { return undefined; }
            visited.add(nodeKey);
            const node = _json[nodeKey];
            if (node?.class_type === "PrimitiveInt" && value[1] === 0) {
                return Number.isSafeInteger(node.inputs?.value) && node.inputs.value > 0 ? node.inputs.value : undefined;
            }
            if (node?.class_type !== "ResolutionSelector" || (value[1] !== 0 && value[1] !== 1)) { return undefined; }
            const params = node.inputs;
            const ratio = typeof params?.aspect_ratio === "string" ? /^(\d+):(\d+)(?:\s+\([^)]*\))?$/.exec(params.aspect_ratio) : null;
            const mp = params?.megapixels;
            const multiple = params?.multiple;
            if (!ratio || typeof mp !== "number" || !Number.isFinite(mp) || mp <= 0 || !Number.isSafeInteger(multiple) || multiple <= 0) { return undefined; }
            const rw = Number(ratio[1]);
            const rh = Number(ratio[2]);
            if (!Number.isSafeInteger(rw) || !Number.isSafeInteger(rh) || rw <= 0 || rh <= 0) { return undefined; }
            const scale = Math.sqrt(mp * 1024 * 1024 / (rw * rh));
            const units = (value[1] === 0 ? rw : rh) * scale / multiple;
            const floor = Math.floor(units);
            return (units - floor === 0.5 ? floor + floor % 2 : Math.round(units)) * multiple;
        }
        const resolvedWidth = resolveDimension(width);
        const resolvedHeight = resolveDimension(height);
        if (resolvedWidth !== undefined && resolvedHeight !== undefined) { return `${resolvedWidth} x ${resolvedHeight}`; }

        // 已知解析不了的連線不能顯示成節點 ID，也不可改讀未選取的分支。
        if ([width, height].some(value => {
            const node = _json[getItemKey(value)];
            return node?.class_type === "ResolutionSelector" || node?.class_type === "ComfySwitchNode";
        })) { return undefined; }

        // 如果沒有找到，則取得新的 key 來遞迴
        let newKey = getUnknownKey(inputs, []);
        if (newKey !== undefined) {
            return getSize(newKey, seen)
        }

        return undefined;
    }

    /** 依已知 latent 輸出端口取得尺寸；圖片來源未知時不猜測。 */
    function getLatentSize(link: any): string | undefined {
        link = resolveSwitch(link);
        if (!Array.isArray(link)) { return undefined; }
        const node = _json[getItemKey(link)];
        if (node?.class_type !== "TextEncodeQwenImage21") { return getSize(getItemKey(link)); }
        if (link[1] !== 2 || !node.inputs) { return undefined; }
        const inputs = node.inputs;
        const resolution = getMossValue(inputs.resolution);
        if (typeof resolution !== "number" || !Number.isSafeInteger(resolution) || resolution < 0 || resolution > 4096) { return undefined; }
        // Autogrow 的輸入依數字順序處理，第一張參考圖決定 latent 大小。
        if (inputs.images !== undefined && inputs.images !== null) { return undefined; }
        const imageKeys = Object.keys(inputs).filter(k => /^images\.image_\d+$/.test(k)).sort((a, b) => Number(a.slice(13)) - Number(b.slice(13)));
        if (imageKeys.length === 0) {
            const size = Math.floor((resolution || 1024) / 16) * 16;
            return size > 0 ? `${size} x ${size}` : undefined;
        }
        const image = resolveSwitch(inputs[imageKeys[0]]);
        const source = _json[getItemKey(image)];
        if (!Array.isArray(image) || image[1] !== 0 || source?.class_type !== "EmptyImage") { return undefined; }
        const width = getMossValue(source.inputs?.width), height = getMossValue(source.inputs?.height);
        if (typeof width !== "number" || !Number.isSafeInteger(width) || width <= 0 || typeof height !== "number" || !Number.isSafeInteger(height) || height <= 0) { return undefined; }
        const roundEven = (n: number) => {
            const floor = Math.floor(n);
            return n - floor === 0.5 ? floor + floor % 2 : Math.round(n);
        };
        const ratio = width / height;
        const w = Math.max(32, roundEven((resolution ? Math.sqrt(resolution * resolution * ratio) : width) / 32) * 32);
        const h = Math.max(32, roundEven((resolution ? Math.sqrt(resolution * resolution / ratio) : height) / 32) * 32);
        return Number.isSafeInteger(w) && Number.isSafeInteger(h) ? `${w} x ${h}` : undefined;
    }

    /** VAE 編碼輸入圖片的尺寸，不推定 VAE 的裁切或 latent 尺寸。 */
    function getVaeInputSize(latent: any): string | undefined {
        const encoded = resolveSwitch(latent);
        const node = _json[getItemKey(encoded)];
        if (!Array.isArray(encoded) || encoded[1] !== 0 || !["VAEEncode", "VAEEncodeTiled"].includes(node?.class_type)) { return undefined; }
        const image = resolveSwitch(node.inputs?.pixels);
        if (!Array.isArray(image) || image[1] !== 0 || _json[getItemKey(image)]?.class_type !== "EmptyImage") { return undefined; }
        return getSize(getItemKey(image));
    }

    /**
     * 取得需要串接字串的節點 。例如將 s1 s2 s3... 串接起來
     */
    function getConcatenatedPrompts(
        inputPrefix: string | string[], key: string, searchKeys: string[], delimiter = "",
        options: { orderedKeys?: boolean, literalValues?: boolean } = {}
    ) {
        if (key === undefined) { return undefined; }
        const obj = _json[key];
        if (obj === undefined) { return undefined; }
        const inputs = obj.inputs;
        if (inputs === undefined) { return undefined; }

        let result: string[] = [];
        let inputKeys: string[];

        // 動態判斷需要處理的 keys
        if (typeof inputPrefix === "string")
            inputKeys = Object.keys(inputs)
                .filter(k => k.match(new RegExp(`^${inputPrefix}\\d+$`)));
        else if (options.orderedKeys)
            inputKeys = inputPrefix.filter(k => Object.prototype.hasOwnProperty.call(inputs, k));
        else
            inputKeys = Object.keys(inputs)
                .filter(k => inputPrefix.some(p => k == p));

        for (const inputKey of inputKeys) {
            const value = inputs[inputKey];
            const currentKey = getItemKey(value);

            // 避免循環參考
            if (currentKey === key) { continue; }

            const prompt = options.literalValues && typeof value === "string"
                ? value
                : getConditioningPrompt(value, [...searchKeys, "value"]);
            if (typeof prompt === "string" && prompt !== "") {
                result.push(prompt);
            }
        }

        return result.join(delimiter);
    }

    /** Only follow nodes whose output is known to pass one prompt through unchanged. */
    function getDirectLayout(source: unknown, text: string, seen = new Set<string>()): { output: string, prompt: string, layout: AiRegionLayout } | undefined {
        let value: any = source;
        while (Array.isArray(value)) {
            value = resolveSwitch(value, seen);
            if (!Array.isArray(value)) { return undefined; }
            const key = getItemKey(value);
            if (typeof key !== "string" || seen.has(key)) { return undefined; }
            seen.add(key);
            const node = _json[key];
            if (!node?.inputs) { return undefined; }
            if (["MOSSImageLayoutPrompt", "Flux3LayoutPrompt"].includes(node.class_type) && value[1] === 0) {
                const result = _layouts.get(key);
                return result?.output === text ? result : undefined;
            }
            if (node.class_type === "CLIPTextEncode" && value[1] === 0) { value = node.inputs.text; }
            else if (node.class_type === "CLIPTextEncodeFlux" && value[1] === 0) {
                const fields = [node.inputs.clip_l, node.inputs.t5xxl];
                const resolved = fields.map(field => field === undefined ? "" : typeof field === "string"
                    ? field : getPrompt(getItemKey(field), [..._promptBaseKeys, "value"]));
                if (resolved.some(result => result === undefined || (result !== "" && result !== text))) { return undefined; }
                const matches = fields.map(field => getDirectLayout(field, text, new Set(seen))).filter(result => result !== undefined);
                if (matches.length === 0 || matches.some(result => JSON.stringify(result.layout) !== JSON.stringify(matches[0].layout))) { return undefined; }
                return matches[0];
            }
            else if (node.class_type === "ReferenceLatent" && value[1] === 0) { value = node.inputs.conditioning; }
            else if (["ControlNetApplyAdvanced", "MOSSImageControl"].includes(node.class_type) && (value[1] === 0 || value[1] === 1)) {
                value = value[1] === 0 ? node.inputs.positive : node.inputs.negative;
            } else { return undefined; }
        }
        return undefined;
    }

    /**
     * 遍歷所有節點
     */
    function foreachNode(func: (item: any, intputs: any, classType: string, nodeKey: string) => void) {
        for (let i = 0; i < _arKey.length; i++) {
            const item = _json[_arKey[i]];
            const intputs = item["inputs"];
            if (intputs === undefined) { continue; }
            const classType = item["class_type"];
            if (typeof classType !== "string") { continue; }

            func(item, intputs, classType, _arKey[i]);
        }
    }

    // extraMetadata
    if (_json.extraMetadata !== undefined) {
        try {
            const json = JSON.parse(_json.extraMetadata);
            if (json !== undefined) {
                const prompt = json.prompt;
                const promptNegative = json.negativePrompt;
                const steps = json.steps;
                const sampler = json.sampler;
                const cfg = json.cfgScale;
                const seed = json.seed;

                retPush("extraMetadata", [
                    { title: "Prompt", text: prompt },
                    { title: "Negative prompt", text: promptNegative },
                    { title: "Steps", text: steps },
                    { title: "Sampler", text: sampler },
                    { title: "CFG", text: cfg },
                    { title: "Seed", text: seed },
                ]);
            }
        }
        catch (e) {
        }
    }

    // ControlNetApplySD3
    foreachNode((item, inputs, classType) => {
        if (classType === "ControlNetApplySD3") {
            const prompt = getPrompt(getItemKey(inputs.lumina_embeds), _promptBaseKeys);
            const promptNegative = getPrompt(getItemKey(inputs.lumina_embeds), _negativePromptBaseKeys);
            const steps = getStringValue(inputs.steps);
            const cfg = getStringValue(inputs.cfg);
            const seed = getStringValue(inputs.seed);
            const model = getPrompt(getItemKey(inputs.lumina_model), _modelBaseKeys);

            retPush(classType, [
                { title: "Prompt", text: prompt },
                { title: "Negative prompt", text: promptNegative },
                { title: "Steps", text: steps },
                { title: "CFG", text: cfg },
                { title: "Seed", text: seed },
                { title: "Model", text: model },
            ]);
        }
    });

    // StabilityAPI_SD3
    foreachNode((item, inputs, classType) => {
        if (classType === "StabilityAPI_SD3") {
            const prompt = getPrompt(getItemKey(inputs.prompt), _promptBaseKeys);
            const promptNegative = getPrompt(getItemKey(inputs.n_prompt), _negativePromptBaseKeys);
            const seed = getStringValue(inputs.seed);
            const model = getStringValue(inputs.model);

            retPush(classType, [
                { title: "Prompt", text: prompt },
                { title: "Negative prompt", text: promptNegative },
                { title: "Seed", text: seed },
                { title: "Model", text: model },
            ]);
        }
    });

    // easy preSampling
    foreachNode((item, inputs, classType) => {
        if (classType === "easy preSampling") {
            const prompt = getPrompt(getItemKey(inputs.pipe), _promptBaseKeys);
            const steps = getPrompt(getItemKey(inputs.steps), [..._stepsBaseKeys, "Pass_1_steps"], true);
            const sampler = getPrompt(getItemKey(inputs.sampler_name), _samplerBaseKeys);
            const scheduler = getPrompt(getItemKey(inputs.scheduler), [..._schedulerBaseKeys, "text"]);
            const cfg = getPrompt(getItemKey(inputs.cfg), [..._cfgBaseKeys, "Pass_1_CFG"], true);
            const seed = getPrompt(getItemKey(inputs.seed), _seedBaseKeys, true);
            const model = getPrompt(getItemKey(inputs.pipe), _modelBaseKeys);
            const denoise = inputs.denoise;
            const vae = getPrompt(getItemKey(inputs.pipe), _vaeBaseKeys);

            retPush(classType, [
                { title: "Prompt", text: prompt },
                { title: "Steps", text: steps },
                { title: "Sampler", text: sampler },
                { title: "Scheduler", text: scheduler },
                { title: "CFG", text: cfg },
                { title: "Seed", text: seed },
                { title: "Model", text: model },
                { title: "Denoise", text: denoise },
                { title: "VAE", text: vae },
            ]);
        }
    });

    // SamplerCustomAdvanced
    foreachNode((item, inputs, classType) => {
        if (classType === "SamplerCustomAdvanced") {
            // BasicGuider 只有正向 conditioning，不能透過相容模式推測負向提示詞。
            const guider = _json[getItemKey(resolveSwitch(inputs.guider))];
            const cfgGuider = guider?.class_type === "CFGGuider" ? guider.inputs : undefined;
            const dualGuider = guider?.class_type === "DualCFGGuider" ? guider.inputs : undefined;
            const prompt = dualGuider ? getConditioningPrompt(dualGuider.cond1, _promptBaseKeys) : cfgGuider
                ? getConditioningPrompt(cfgGuider.positive, _promptBaseKeys) : getPrompt(getItemKey(inputs.guider), _promptBaseKeys);
            const negative = guider?.class_type === "BasicGuider" ? undefined : dualGuider
                ? getConditioningPrompt(dualGuider.negative, _negativePromptBaseKeys) : cfgGuider
                    ? getConditioningPrompt(cfgGuider.negative, _negativePromptBaseKeys) : getPrompt(getItemKey(inputs.guider), _negativePromptBaseKeys);
            const steps = getPrompt(getItemKey(inputs.sigmas), _stepsBaseKeys, true);
            const sampler = getPrompt(getItemKey(inputs.sampler), _samplerBaseKeys);
            const scheduler = getPrompt(getItemKey(inputs.sigmas), _schedulerBaseKeys);
            const seed = getPrompt(getItemKey(inputs.noise), _seedBaseKeys, true);
            const size = getLatentSize(inputs.latent_image);
            const model = getPrompt(getItemKey(inputs.guider), _modelBaseKeys);
            const guidance = getPrompt(getItemKey(inputs.guider), [..._guidanceBaseKeys, "conditioning"], true);

            retPush(classType, [
                { title: "Prompt", text: prompt, layoutSource: dualGuider?.cond1 ?? cfgGuider?.positive ?? (guider?.class_type === "BasicGuider" ? guider.inputs?.conditioning : undefined) },
                { title: "Prompt 2", text: getConditioningPrompt(dualGuider?.cond2, _promptBaseKeys) },
                { title: "Negative prompt", text: negative, layoutSource: dualGuider?.negative ?? cfgGuider?.negative },
                { title: "Steps", text: steps },
                { title: "Sampler", text: sampler },
                { title: "Scheduler", text: scheduler },
                { title: "CFG", text: getValue(cfgGuider, _cfgBaseKeys, true) },
                { title: "CFG conditions", text: getValue(dualGuider, ["cfg_conds"], true) },
                { title: "CFG condition 2 negative", text: getValue(dualGuider, ["cfg_cond2_negative"], true) },
                { title: "CFG style", text: getStringValue(dualGuider?.style) },
                { title: "Seed", text: seed },
                { title: "Size", text: size },
                { title: "Input image size", text: getVaeInputSize(inputs.latent_image) },
                { title: "Model", text: model },
                { title: "Guidance", text: guidance },
            ]);
        }
    });

    // FluxSamplerParams+
    foreachNode((item, inputs, classType) => {
        if (classType === "FluxSamplerParams+" || classType === "FluxSampler") {
            const prompt = getPrompt(getItemKey(inputs.conditioning), _promptBaseKeys);
            const steps = getStringValue(inputs.steps);
            const sampler = getStringValue(inputs.sampler);
            const scheduler = getStringValue(inputs.scheduler);
            const seed = getStringValue(inputs.seed);
            const model = getPrompt(getItemKey(inputs.model), _modelBaseKeys);
            const denoise = getStringValue(inputs.denoise);
            const guidance = getStringValue(inputs.guidance);

            retPush(classType, [
                { title: "Prompt", text: prompt },
                { title: "Steps", text: steps },
                { title: "Sampler", text: sampler },
                { title: "Scheduler", text: scheduler },
                { title: "Seed", text: seed },
                { title: "Model", text: model },
                { title: "Denoise", text: denoise },
                { title: "Guidance", text: guidance },
            ]);
        }
    });

    // XlabsSampler
    foreachNode((item, inputs, classType) => {
        if (classType === "XlabsSampler") {
            const prompt = getPrompt(getItemKey(inputs.conditioning), _promptBaseKeys);
            const steps = getStringValue(inputs.steps);
            const cfg = getStringValue(inputs.timestep_to_start_cfg);
            const seed = getValue(inputs, _seedBaseKeys, true);
            const model = getPrompt(getItemKey(inputs.model), [..._modelBaseKeys, "conditioning"]);
            const denoise = getStringValue(inputs.denoise_strength);
            const guidance = getPrompt(getItemKey(inputs.neg_conditioning), _guidanceBaseKeys, true);

            retPush(classType, [
                { title: "Prompt", text: prompt },
                { title: "Steps", text: steps },
                { title: "CFG", text: cfg },
                { title: "Seed", text: seed },
                { title: "Model", text: model },
                { title: "Denoise", text: denoise },
                { title: "Guidance", text: guidance },
            ]);
        }
    });

    // ImpactKSamplerAdvancedBasicPipe
    foreachNode((item, inputs, classType) => {
        if (classType === "ImpactKSamplerAdvancedBasicPipe") {
            const prompt = getPrompt(getItemKey(inputs.basic_pipe), _promptBaseKeys);
            const steps = getStringValue(inputs.steps);
            const startAtStep = getStringValue(inputs.start_at_step);
            const endAtStep = getStringValue(inputs.end_at_step);
            const sampler = getStringValue(inputs.sampler_name);
            const scheduler = getStringValue(inputs.scheduler);
            const cfg = getStringValue(inputs.cfg);
            const seed = getStringValue(inputs.noise_seed);
            const model = getPrompt(getItemKey(inputs.basic_pipe), [..._modelBaseKeys, "conditioning"]);
            const denoise = getStringValue(inputs.denoise_strength);
            const guidance = getPrompt(getItemKey(inputs.basic_pipe), [..._guidanceBaseKeys, "positive"], true);
            const vae = getPrompt(getItemKey(inputs.vae), _vaeBaseKeys);

            retPush(classType, [
                { title: "Prompt", text: prompt },
                { title: "Steps", text: steps },
                { title: "Start at step", text: startAtStep },
                { title: "End at step", text: endAtStep },
                { title: "Sampler", text: sampler },
                { title: "Scheduler", text: scheduler },
                { title: "CFG", text: cfg },
                { title: "Seed", text: seed },
                { title: "Model", text: model },
                { title: "Denoise", text: denoise },
                { title: "Guidance", text: guidance },
                { title: "VAE", text: vae },
            ]);
        }
    });

    // ImpactKSamplerBasicPipe
    foreachNode((item, inputs, classType) => {
        if (classType === "ImpactKSamplerBasicPipe") {
            const prompt = getPrompt(getItemKey(inputs.basic_pipe), _promptBaseKeys);
            const promptNegative = getPrompt(getItemKey(inputs.basic_pipe), _negativePromptBaseKeys);
            const steps = getStringValue(inputs.steps);
            const sampler = getStringValue(inputs.sampler_name);
            const scheduler = getStringValue(inputs.scheduler);
            const cfg = getStringValue(inputs.cfg);
            const seed = getStringValue(inputs.seed);
            const model = getPrompt(getItemKey(inputs.basic_pipe), _modelBaseKeys);
            const denoise = getStringValue(inputs.denoise);
            const vae = getPrompt(getItemKey(inputs.basic_pipe), _vaeBaseKeys);

            retPush(classType, [
                { title: "Prompt", text: prompt },
                { title: "Negative prompt", text: promptNegative },
                { title: "Steps", text: steps },
                { title: "Sampler", text: sampler },
                { title: "Scheduler", text: scheduler },
                { title: "CFG", text: cfg },
                { title: "Seed", text: seed },
                { title: "Model", text: model },
                { title: "Denoise", text: denoise },
                { title: "VAE", text: vae },
            ]);
        }
    });

    // LuminaT2ISampler
    foreachNode((item, inputs, classType) => {
        if (classType === "LuminaT2ISampler") {
            const prompt = getPrompt(getItemKey(inputs.lumina_embeds), _promptBaseKeys);
            const promptNegative = getPrompt(getItemKey(inputs.lumina_embeds), _negativePromptBaseKeys);
            const steps = getValue(inputs, [..._stepsBaseKeys, "base_ctx", "int"], true);
            const cfg = getStringValue(inputs.cfg);
            const seed = getValue(inputs, [..._seedBaseKeys, "base_ctx"], true);
            const model = getPrompt(getItemKey(inputs.lumina_model), _modelBaseKeys);

            retPush(classType, [
                { title: "Prompt", text: prompt },
                { title: "Negative prompt", text: promptNegative },
                { title: "Steps", text: steps },
                { title: "CFG", text: cfg },
                { title: "Seed", text: seed },
                { title: "Model", text: model },
            ]);
        }
    });

    // easy fullkSampler
    foreachNode((item, inputs, classType) => {
        if (classType === "easy fullkSampler") {
            const prompt = getPrompt(getItemKey(inputs.pipe), _promptBaseKeys);
            const promptNegative = getPrompt(getItemKey(inputs.pipe), _negativePromptBaseKeys);
            const steps = getStringValue(inputs.steps);
            const samplerName = getStringValue(inputs.sampler_name);
            const scheduler = getStringValue(inputs.scheduler);
            const cfg = getStringValue(inputs.cfg);
            const seed = getStringValue(inputs.seed);
            const model = getPrompt(getItemKey(inputs.model), _modelBaseKeys);
            const denoise = getStringValue(inputs.denoise);

            retPush(classType, [
                { title: "Prompt", text: prompt },
                { title: "Negative prompt", text: promptNegative },
                { title: "Steps", text: steps },
                { title: "Sampler", text: samplerName },
                { title: "Scheduler", text: scheduler },
                { title: "CFG", text: cfg },
                { title: "Seed", text: seed },
                { title: "Model", text: model },
                { title: "Denoise", text: denoise },
            ]);
        }
    });

    // WanMoeKSampler
    foreachNode((item, inputs, classType) => {
        if (classType === "WanMoeKSampler") {
            const prompt = getPrompt(getItemKey(inputs.positive), _promptBaseKeys);
            const promptNegative = getPrompt(getItemKey(inputs.negative), _negativePromptBaseKeys);
            const steps = getStringValue(inputs.steps);
            const samplerName = getStringValue(inputs.sampler_name);
            const scheduler = getStringValue(inputs.scheduler);
            const cfgHigh = getStringValue(inputs.cfg_high_noise);
            const cfgLow = getStringValue(inputs.cfg_low_noise);
            const seed = getStringValue(inputs.seed);
            const modelHigh = getPrompt(getItemKey(inputs.model_high_noise), _modelBaseKeys);
            const modelLow = getPrompt(getItemKey(inputs.model_low_noise), _modelBaseKeys);
            const denoise = getStringValue(inputs.denoise);

            retPush(classType, [
                { title: "Prompt", text: prompt },
                { title: "Negative prompt", text: promptNegative },
                { title: "Steps", text: steps },
                { title: "Sampler", text: samplerName },
                { title: "Scheduler", text: scheduler },
                { title: "CFG High", text: cfgHigh },
                { title: "CFG Low", text: cfgLow },
                { title: "Seed", text: seed },
                { title: "Model High", text: modelHigh },
                { title: "Model Low", text: modelLow },
                { title: "Denoise", text: denoise },
            ]);
        }
    });

    // KSampler (Efficient) 💬ED
    foreachNode((item, inputs, classType) => {
        if (classType === "KSampler (Efficient) 💬ED") {
            const prompt = getPrompt(getItemKey(inputs.context), _promptBaseKeys);
            const promptNegative = getPrompt(getItemKey(inputs.context), _negativePromptBaseKeys);
            const steps = getStringValue(inputs.steps);
            const samplerName = getStringValue(inputs.sampler_name);
            const scheduler = getStringValue(inputs.scheduler);
            const cfg = getStringValue(inputs.cfg);
            const seed = getPrompt(getItemKey(inputs.context), _seedBaseKeys, true);
            const ckptName = getPrompt(getItemKey(inputs.context), _modelBaseKeys);
            const denoise = getStringValue(inputs.denoise);

            retPush(classType, [
                { title: "Prompt", text: prompt },
                { title: "Negative prompt", text: promptNegative },
                { title: "Steps", text: steps },
                { title: "Sampler", text: samplerName },
                { title: "Scheduler", text: scheduler },
                { title: "CFG", text: cfg },

                { title: "Seed", text: seed },
                { title: "Model", text: ckptName },
                { title: "Denoise", text: denoise },
            ]);
        }
    });

    // 只追蹤已知的 ComfyUI 基本值節點，無法確定的連線不猜測結果。
    function getMossValue(value: any): string | number | boolean | undefined {
        const seen = new Set<string>();
        while (Array.isArray(value)) {
            value = resolveSwitch(value, seen);
            if (!Array.isArray(value)) { break; }
            const key = getItemKey(value);
            if (typeof key !== "string" || value[1] !== 0 || seen.has(key)) { return undefined; }
            seen.add(key);
            const node = _json[key];
            if (!["PrimitiveBoolean", "PrimitiveInt", "PrimitiveFloat", "PrimitiveString", "PrimitiveStringMultiline"].includes(node?.class_type)) { return undefined; }
            value = node.inputs?.value;
        }
        return typeof value === "string" || typeof value === "number" || typeof value === "boolean" ? value : undefined;
    }

    function getMossTurbo(inputs: any): { state: "on" | "off" | "unknown", inputs?: any, strength?: number } {
        if (inputs.turbo === undefined) { return { state: "off" }; }
        const link = resolveSwitch(inputs.turbo);
        const turbo = _json[getItemKey(link)];
        if (!Array.isArray(link) || link[1] !== 0 || turbo?.class_type !== "HaDeSMossTurbo" || !turbo.inputs) { return { state: "unknown" }; }
        const enabled = turbo.inputs.enabled === undefined ? true : getMossValue(turbo.inputs.enabled);
        const strength = getMossValue(turbo.inputs.strength);
        if (enabled === false || strength === 0) { return { state: "off" }; }
        if (enabled !== true || typeof strength !== "number" || !Number.isFinite(strength)) { return { state: "unknown" }; }
        return { state: "on", inputs: turbo.inputs, strength };
    }

    // HaDeS MOSS Turbo 啟用時會覆寫採樣參數，不能使用一般相容模式。
    foreachNode((item, inputs, classType) => {
        if (classType !== "HaDeSMossKSampler") { return; }
        const turbo = getMossTurbo(inputs);
        const samplingInputs = turbo.state === "on" ? turbo.inputs : turbo.state === "off" ? inputs : undefined;
        const positiveLink = resolveSwitch(inputs.positive);
        const negativeLink = resolveSwitch(inputs.negative);
        const positive = _json[getItemKey(positiveLink)];
        const negative = _json[getItemKey(negativeLink)];
        let prompt: string | undefined;
        let promptIdea: string | undefined;
        let style: string | undefined;
        if (positive?.class_type === "HaDeSMossPromptEnhancer") {
            const pi = positive.inputs;
            if (positiveLink[1] === 0 && pi) {
                const idea = getMossValue(pi.idea);
                const selectedStyle = pi.style === undefined ? "off" : getMossValue(pi.style);
                if (typeof selectedStyle === "string" && selectedStyle !== "off") { style = selectedStyle; }
                if (typeof idea === "string") {
                    if (pi.mode === "as written" && selectedStyle === "off") { prompt = idea; }
                    else { promptIdea = idea; }
                }
            }
        } else { prompt = getPrompt(getItemKey(inputs.positive), _promptBaseKeys); }
        let negativePrompt: string | undefined;
        if (negative?.class_type === "HaDeSMossPromptEnhancer") {
            const value = negative.inputs?.negative;
            if (negativeLink[1] === 1 && typeof value === "string") { negativePrompt = value.trim() || "nsfw, worst quality, bad anatomy, watermark, jpeg artifact"; }
        } else { negativePrompt = getPrompt(getItemKey(inputs.negative), _negativePromptBaseKeys); }
        retPush(classType, [
            { title: "Prompt", text: prompt, layoutSource: inputs.positive },
            { title: "Prompt idea", text: promptIdea },
            { title: "Style", text: style },
            { title: "Negative prompt", text: negativePrompt, layoutSource: inputs.negative },
            { title: "Steps", text: getStringValue(getMossValue(samplingInputs?.steps)) },
            { title: "Sampler", text: getStringValue(getMossValue(samplingInputs?.sampler_name)) },
            { title: "Scheduler", text: getStringValue(getMossValue(samplingInputs?.scheduler)) },
            { title: "CFG", text: getStringValue(getMossValue(samplingInputs?.cfg)) },
            { title: "Seed", text: getValue(inputs, _seedBaseKeys, true) },
            { title: "Size", text: getLatentSize(inputs.latent_image) },
            { title: "Model", text: getValue(inputs, _modelBaseKeys) },
            { title: "Denoise", text: getStringValue(inputs.denoise) },
        ]);
    });

    const nodeNames = [
        "HaDeSMossKSampler",
        "KSampler",
        "KSamplerAdvanced",
        "LCSpeedBoostKSampler",
        "SamplerCustom",
        "KSampler (Efficient)",
        "KSampler Adv. (Efficient)",
        "KSampler SDXL (Eff.)",
        "FaceDetailer",
        "MaskDetailerPipe",
        "UltimateSDUpscale",
    ];

    // 相容模式在細節修復及放大節點之前處理。
    [...nodeNames.slice(0, -3), null, ...nodeNames.slice(-3)].forEach(nodeName => {

        foreachNode((item, inputs, classType) => {

            if (classType === "HaDeSMossKSampler") { return; }

            // 如果指定了節點名稱，則只處理該節點
            if (nodeName !== null && classType !== nodeName) { return; }

            if (classType === "SamplerCustom") {
                if (nodeName === null) { return; }
                const sigmas = getItemKey(inputs.sigmas);
                retPush(classType, [
                    { title: "Prompt", text: getConditioningPrompt(inputs.positive, _promptBaseKeys), layoutSource: inputs.positive },
                    { title: "Negative prompt", text: getConditioningPrompt(inputs.negative, _negativePromptBaseKeys), layoutSource: inputs.negative },
                    { title: "Steps", text: getPrompt(sigmas, _stepsBaseKeys, true) },
                    { title: "Sampler", text: getPrompt(getItemKey(inputs.sampler), _samplerBaseKeys) },
                    { title: "Scheduler", text: getPrompt(sigmas, _schedulerBaseKeys) },
                    { title: "CFG", text: getValue(inputs, _cfgBaseKeys, true) },
                    { title: "Seed", text: inputs.add_noise === false ? undefined : getValue(inputs, _seedBaseKeys, true) },
                    { title: "Size", text: getLatentSize(inputs.latent_image) },
                    { title: "Input image size", text: getVaeInputSize(inputs.latent_image) },
                    { title: "Model", text: getValue(inputs, _modelBaseKeys) },
                    { title: "Denoise", text: getPrompt(sigmas, _denoiseBaseKeys, true) },
                ]);
                return;
            }

            if (classType === "MaskDetailerPipe") {
                if (nodeName === null) { return; }
                const pipe = getItemKey(inputs.basic_pipe);
                const refinerLink = resolveSwitch(inputs.refiner_basic_pipe_opt);
                const refinerNode = _json[getItemKey(refinerLink)];
                // 只解析已確認輸出語意的 pipe，避免模糊追蹤誤讀其他欄位。
                const refiner = Array.isArray(refinerLink) && refinerLink[1] === 0 && refinerNode?.class_type === "ToBasicPipe"
                    ? refinerNode.inputs : undefined;
                retPush(classType, [
                    { title: "Prompt", text: getPrompt(pipe, _promptBaseKeys) },
                    { title: "Negative prompt", text: getPrompt(pipe, _negativePromptBaseKeys) },
                    { title: "Steps", text: getStringValue(inputs.steps) },
                    { title: "Sampler", text: getStringValue(inputs.sampler_name) },
                    { title: "Scheduler", text: getStringValue(inputs.scheduler) },
                    { title: "CFG", text: getStringValue(inputs.cfg) },
                    { title: "Seed", text: getStringValue(inputs.seed) },
                    { title: "Model", text: getPrompt(pipe, _modelBaseKeys) },
                    { title: "Denoise", text: getStringValue(inputs.denoise) },
                    { title: "VAE", text: getPrompt(pipe, _vaeBaseKeys) },
                    { title: "Refiner prompt", text: getPrompt(getItemKey(refiner?.positive), _promptBaseKeys) },
                    { title: "Refiner negative prompt", text: getPrompt(getItemKey(refiner?.negative), _negativePromptBaseKeys) },
                    { title: "Refiner model", text: getPrompt(getItemKey(refiner?.model), _modelBaseKeys) },
                    { title: "Refiner ratio", text: refiner === undefined ? undefined : getStringValue(inputs.refiner_ratio) },
                ]);
                return;
            }

            inputs.positive = inputs.positive || inputs.sdxl_tuple;
            inputs.negative = inputs.negative || inputs.sdxl_tuple;
            inputs.model = inputs.model || inputs.sdxl_tuple;

            // 如果是已知模型節點
            let isModelNode = nodeNames.includes(classType);

            // 嘗試以相容模式尋找
            if (nodeName === null &&
                inputs.model !== undefined &&
                inputs.cfg !== undefined &&
                inputs.positive !== undefined) {

                isModelNode = true;
            }

            // 如果是已知的節點，則略過
            if (nodeName === null && nodeNames.includes(classType)) { return; }

            if (isModelNode === false) { return; }

            let prompt = getConditioningPrompt(inputs.positive, _promptBaseKeys);
            let negativePrompt = getConditioningPrompt(inputs.negative, _negativePromptBaseKeys);
            let steps = getValue(inputs, _stepsBaseKeys, true);
            let sampler = getValue(inputs, _samplerBaseKeys, false);
            // LC 的 sampler 連線會覆寫 sampler_name，無法解析時也不顯示被覆寫的名稱。
            if (classType === "LCSpeedBoostKSampler" && inputs.sampler != null) {
                sampler = getPrompt(getItemKey(inputs.sampler), _samplerBaseKeys);
            }
            let scheduler = getValue(inputs, _schedulerBaseKeys, false);
            let cfg = getValue(inputs, _cfgBaseKeys, true);
            let seed = getValue(inputs, _seedBaseKeys, true);
            let size = getLatentSize(inputs.latent_image);
            let model = getValue(inputs, _modelBaseKeys, false);
            let denoise = getValue(inputs, _denoiseBaseKeys, true);

            retPush(classType, [
                { title: "Prompt", text: prompt, layoutSource: inputs.positive },
                { title: "Negative prompt", text: negativePrompt, layoutSource: inputs.negative },
                { title: "Steps", text: steps },
                { title: "Sampler", text: sampler },
                { title: "Scheduler", text: scheduler },
                { title: "CFG", text: cfg },
                { title: "Seed", text: seed },
                { title: "Size", text: size },
                { title: "Input image size", text: getVaeInputSize(inputs.latent_image) },
                { title: "Model", text: model },
                { title: "Denoise", text: denoise },
            ]);
        });
    });

    // DualCLIPLoader
    foreachNode((item, inputs, classType) => {
        if (classType === "DualCLIPLoader") {
            const ar: { title: string, text: string | undefined }[] = [];
            ar.push({ title: "Clip name 1", text: getStringValue(inputs.clip_name1) });
            ar.push({ title: "Clip name 2", text: getStringValue(inputs.clip_name2) });
            retPush(classType, ar);
        }
    });

    // 標記只被 Switch 未選中分支引用的節點；共享或狀態未知的分支保守保留。
    function getInactiveSwitchNodes(): Set<string> {
        type Edge = { target: string, inactive: boolean };
        const edges = new Map<string, Edge[]>();
        const inactiveRoots: string[] = [];
        foreachNode((item, inputs, classType, nodeKey) => {
            const selected = classType === "ComfySwitchNode" ? getBooleanValue(inputs.switch)
                : classType === "LCBooleanSwitch" ? getBooleanValue(inputs.state) : undefined;
            const nodeEdges: Edge[] = [];
            for (const [name, value] of Object.entries(inputs)) {
                if (!Array.isArray(value) || value.length !== 2 || typeof value[0] !== "string"
                    || !Number.isInteger(value[1]) || !_json[value[0]]) { continue; }
                const inactive = selected !== undefined && (name === "on_true" || name === "on_false")
                    && name !== (selected ? "on_true" : "on_false");
                nodeEdges.push({ target: value[0], inactive });
                if (inactive) { inactiveRoots.push(value[0]); }
            }
            edges.set(nodeKey, nodeEdges);
        });

        const candidates = new Set<string>();
        const pending = [...inactiveRoots];
        while (pending.length) {
            const key = pending.pop()!;
            if (candidates.has(key)) { continue; }
            candidates.add(key);
            for (const edge of edges.get(key) ?? []) { pending.push(edge.target); }
        }

        // 分支內節點仍被其他有效路徑引用時，該節點及其上游都不能排除。
        const live = new Set<string>();
        for (const [source, nodeEdges] of edges) {
            if (candidates.has(source)) { continue; }
            for (const edge of nodeEdges) {
                if (!edge.inactive && candidates.has(edge.target)) { pending.push(edge.target); }
            }
        }
        while (pending.length) {
            const key = pending.pop()!;
            if (live.has(key)) { continue; }
            live.add(key);
            for (const edge of edges.get(key) ?? []) {
                if (!edge.inactive && candidates.has(edge.target)) { pending.push(edge.target); }
            }
        }
        return new Set([...candidates].filter(key => !live.has(key)));
    }

    const inactiveSwitchNodes = getInactiveSwitchNodes();

    // 讀取 Lora 節點
    let arLora: { title: string, text: string | undefined }[] = [];
    foreachNode((item, intputs, classType, nodeKey) => {
        if (inactiveSwitchNodes.has(nodeKey)) { return; }

        // 讀取 LoRA Stacker 節點
        if (classType === "LCLoraLoader" || classType === "LCLoraLoaderSingle") {
            let rows: unknown;
            try { rows = JSON.parse(intputs.lora_rows); } catch { return; }
            if (!Array.isArray(rows)) { return; }
            if (classType === "LCLoraLoaderSingle") { rows = rows.slice(0, 1); }
            for (const row of rows as any[]) {
                if (!row || row.on !== true || typeof row.lora !== "string" || !row.lora || row.lora === "None" || row.lora === "NONE") { continue; }
                const strength = row.strength === undefined ? 1 : Number(row.strength);
                if (!Number.isFinite(strength) || strength === 0) { continue; }
                const label = classType === "LCLoraLoaderSingle" ? "Model Strength" : "Strength";
                arLora.push({ title: row.lora, text: Lib.stringifyWithNewlines({ [label]: toFixedPrecision(strength) }, true, true) });
            }
        }
        else if (classType === "LoRA Stacker") {
            /*
            "20": {
                "inputs": {
                    "input_mode": "simple",
                    "lora_count": 5,
                    "lora_name_1": "\AAA.safetensors",
                    "lora_wt_1": 1.3,
                    "model_str_1": 1,
                    "clip_str_1": 1,
                    "lora_name_2": "\BBB.safetensors",
                    "lora_wt_2": -1.6,
                    "model_str_2": 1,
                    "clip_str_2": 1
                    ...
                },
                "class_type": "LoRA Stacker"
            }*/

            // 數量
            let loraCount = intputs["lora_count"];
            // 如果無法取得數量，則設為 50
            if (typeof loraCount !== "number") {
                loraCount = 50;
            }

            let inputMode = intputs["input_mode"];
            let isSimpleMode = inputMode === "simple";

            for (let i = 1; i <= loraCount; i++) {
                let modelStr;
                let clipStr;
                if (isSimpleMode) { // 如果是 simple mode，則只有 lora_wt
                    let loraWt = intputs["lora_wt_" + i];
                    if (loraWt === undefined) { break; }
                    modelStr = loraWt;
                    clipStr = loraWt;
                }
                else {
                    modelStr = intputs["model_str_" + i];
                    if (modelStr === undefined) { break; }
                    clipStr = intputs["clip_str_" + i];
                    if (clipStr === undefined) { break; }
                }

                let loraName = intputs["lora_name_" + i];
                if (loraName === undefined) { break; }

                if (modelStr === 0 && clipStr === 0) { continue; } // 如果都是 0，則略過
                if (loraName === "None" || loraName === "none") { continue; } // 如果是 None，則略過
                let jsonFormat = Lib.stringifyWithNewlines({
                    "Model Strength": toFixedPrecision(modelStr),
                    "Clip Strength": toFixedPrecision(clipStr)
                }, true, true);
                arLora.push({ title: loraName, text: jsonFormat });

            }
        }

        // 讀取 CR LoRA Stack 節點
        else if (classType === "CR LoRA Stack" || classType === "CR Random LoRA Stack") {
            /*
            "28": {
                "inputs": {
                "switch_1": "Off",
                "lora_name_1": "None",
                "model_weight_1": 1,
                "clip_weight_1": 1,
                "switch_2": "On",
                "lora_name_2": "\AAA.safetensors",
                "model_weight_2": 1,
                "clip_weight_2": 1,
                "switch_3": "Off",
                "lora_name_3": "None",
                "model_weight_3": 1,
                "clip_weight_3": 1
                },
                "class_type": "CR LoRA Stack"
            }*/

            // CR Random LoRA Stack 才有的屬性
            if (item["exclusive_mode"] === "Off") { return; }

            for (let i = 1; i <= 50; i++) {

                // 只顯示開啟的
                let switchName = intputs["switch_" + i];
                if (switchName === "Off") { continue; }

                let loraName = intputs["lora_name_" + i];
                if (loraName === undefined) { break; }
                let modelWeight = intputs["model_weight_" + i];
                if (modelWeight === undefined) { break; }
                let clipWeight = intputs["clip_weight_" + i];
                if (clipWeight === undefined) { break; }

                if (modelWeight === 0 && clipWeight === 0) { continue; } // 如果都是 0，則略過		
                if (loraName === "None" || loraName === "none") { continue; } // 如果是 None，則略過
                let jsonFormat = Lib.stringifyWithNewlines({
                    "Model Strength": toFixedPrecision(modelWeight),
                    "Clip Strength": toFixedPrecision(clipWeight)
                }, true, true);
                arLora.push({ title: loraName, text: jsonFormat });
            }

        }

        // 讀取 easy loraStack 節點
        else if (classType === "easy loraStack") {
            /*
            "426": {
                "inputs": {
                    "toggle": false,
                    "mode": "simple",
                    "num_loras": 1,
                    "lora_1_name": "AntiBlur.safetensors",
                    "lora_1_strength": 0.8,
                    "lora_1_model_strength": 1.0,
                    "lora_1_clip_strength": 1.0,
                    "lora_2_name": "None",
                    "lora_2_strength": 1.0,
                    "lora_2_model_strength": 1.0,
                    "lora_2_clip_strength": 1.0,
                    "lora_3_name": "None",
                    "lora_3_strength": 1.0,
                    "lora_3_model_strength": 1.0,
                    "lora_3_clip_strength": 1.0,
                },
                "class_type": "easy loraStack"
            }*/

            // easy loraStack 才有的屬性
            if (item.inputs["toggle"] === false) { return; }

            for (let i = 1; i <= 10; i++) {

                // 只顯示開啟的
                let loraName = intputs[`lora_${i}_name`];
                if (loraName === "None") { continue; }

                let strength = intputs[`lora_${i}_strength`];
                if (strength === undefined) { break; }

                let strengthModel = intputs[`lora_${i}_model_strength`];
                if (strengthModel === undefined) { break; }

                let clipStrength = intputs[`lora_${i}_clip_strength`];
                if (clipStrength === undefined) { break; }

                let jsonFormat = Lib.stringifyWithNewlines({
                    "Strength": toFixedPrecision(strength),
                    "Model Strength": toFixedPrecision(strengthModel),
                    "Clip Strength": toFixedPrecision(clipStrength)
                }, true, true);
                arLora.push({ title: loraName, text: jsonFormat });
            }

        }

        // 讀取 Power Lora Loader (rgthree)
        else if (classType === "Power Lora Loader (rgthree)") {

            let keys = Object.keys(intputs);
            keys.forEach(key => {
                let value = intputs[key];
                let type = typeof value;
                if (type === "object") {
                    if ((value.on === "true" || value.on === true) && value.lora !== "None") {
                        arLora.push({
                            title: value.lora,
                            text: "Strength: " + toFixedPrecision(value.strength)
                        });
                    }
                }
            });

        }

        // 讀取 Lora Loader Stack (rgthree) 節點
        else if (classType === "Lora Loader Stack (rgthree)") {
            /*
            "71": {
                "inputs": {
                    "lora_01": "aaa.safetensors",
                    "strength_01": 0.7,
                    "lora_02": "bbb.safetensors",
                    "strength_02": 0.5,
                    "lora_03": "None",
                    "strength_03": 1.0,
                    "lora_04": "None",
                    "strength_04": 1.0,
                    "model": [
                        "1",
                        0
                    ],
                    "clip": [
                        "2",
                        0
                    ]
                },
                "class_type": "Lora Loader Stack (rgthree)",
                "_meta": {
                    "title": "Lora Loader Stack (rgthree)"
                }
            */

            // 數量是動態的，但理論上不會有人用到超過 30 個
            for (let i = 1; i <= 30; i++) {

                let loraName = intputs["lora_" + i.toString().padStart(2, "0")];
                if (loraName === "None") { continue; } // 只顯示有名稱的

                if (loraName === undefined) { break; }

                let strength = intputs["strength_" + i.toString().padStart(2, "0")];
                if (strength === 0 && strength === 0) { continue; } // 如果都是 0，則略過		

                let jsonFormat = Lib.stringifyWithNewlines({
                    "Strength": toFixedPrecision(strength)
                }, true, true);
                arLora.push({ title: loraName, text: jsonFormat });
            }

        }

        // ComfyUI 原生 LoRA 堆疊將動態群組展開為 loras.<索引>.<欄位>。
        else if (classType === "LoadLoraModel" || classType === "LoadLoraTextEncoder") {
            const indices = Object.keys(intputs)
                .map(key => /^loras\.(0|[1-9]\d*)\.lora_name$/.exec(key)?.[1])
                .filter((index): index is string => index !== undefined)
                .sort((a, b) => Number(a) - Number(b));
            for (const index of indices) {
                const prefix = `loras.${index}.`;
                const name = intputs[prefix + "lora_name"];
                const strength = intputs[prefix + "strength"];
                if (typeof name !== "string" || !name || intputs[prefix + "enabled"] !== true
                    || typeof strength !== "number" || !Number.isFinite(strength) || strength === 0) { continue; }
                const label = classType === "LoadLoraModel" ? "Model Strength" : "Clip Strength";
                arLora.push({ title: name, text: Lib.stringifyWithNewlines({ [label]: toFixedPrecision(strength) }, true, true) });
            }
        }

        // UltimateLoraLoader 的各項 LoRA 存在 loras_data JSON 字串中。
        else if (classType === "UltimateLoraLoader") {
            if (typeof intputs.loras_data !== "string") { return; }
            let entries: any;
            try { entries = JSON.parse(intputs.loras_data); } catch { return; }
            if (!Array.isArray(entries)) { return; }
            const hasClip = getItemKey(intputs.clip) !== undefined;
            const readStrength = (value: any): number | undefined => {
                if (typeof value !== "number" && (typeof value !== "string" || value.trim() === "")) { return undefined; }
                const number = Number(value);
                return Number.isFinite(number) ? number : undefined;
            };
            for (const entry of entries) {
                if (!entry || typeof entry !== "object" || entry.enabled === false || typeof entry.lora !== "string" || !entry.lora) { continue; }
                const model = readStrength(entry.strengthModel ?? entry.strength ?? 1);
                const clip = hasClip ? readStrength(entry.strengthClip ?? entry.strength ?? 1) : 0;
                if (model === undefined || clip === undefined || (model === 0 && clip === 0)) { continue; }
                const strengths: { [key: string]: number } = { "Model Strength": toFixedPrecision(model) };
                if (hasClip) { strengths["Clip Strength"] = toFixedPrecision(clip); }
                arLora.push({ title: entry.lora, text: Lib.stringifyWithNewlines(strengths, true, true) });
            }
        }

        // 讀取 Lora Loader (LoraManager)
        else if (classType === "Lora Loader (LoraManager)") {
            /*
            "57": {
                "inputs": {
                    "text": "<lora:aaa:1>",
                    "loras": {
                        "__value__": [
                            {
                                "name": "aaa",
                                "strength": 1,
                                "active": true,
                                "expanded": false,
                                "clipStrength": 1,
                                "locked": false
                            }
                        ]
                    },
                    "model": [
                        "60",
                        0
                    ],
                    "clip": [
                        "45",
                        0
                    ]
                },
                "class_type": "Lora Loader (LoraManager)",
            */

            const loras = intputs["loras"];
            const values = Array.isArray(loras) ? loras : loras?.__value__;
            if (!Array.isArray(values)) { return; }
            values.forEach((lora: any) => {
                if (lora?.active === true && typeof lora.name === "string" && lora.name !== "None") {
                    let jsonFormat = Lib.stringifyWithNewlines({
                        "Strength": toFixedPrecision(lora.strength),
                        "Clip Strength": toFixedPrecision(lora.clipStrength ?? lora.strength)
                    }, true, true);
                    arLora.push({ title: lora.name, text: jsonFormat });
                }
            });
        }

        // Turbo 只在採樣器連線且啟用、有強度時才會載入。
        else if (classType === "HaDeSMossTurbo") {
            const used = _arKey.some(key => _json[key]?.class_type === "HaDeSMossKSampler"
                && _json[getItemKey(resolveSwitch(_json[key].inputs?.turbo))] === item && getMossTurbo(_json[key].inputs).state === "on");
            const name = getMossValue(intputs.lora_name);
            const strength = getMossValue(intputs.strength);
            if (!used || typeof name !== "string" || typeof strength !== "number") { return; }
            arLora.push({ title: name, text: Lib.stringifyWithNewlines({ Strength: toFixedPrecision(strength) }, true, true) });
        }

        // 節點內有 lora_name 屬性，則視為 LoRA 節點
        else {
            let loraName = intputs["lora_name"];
            if (loraName === undefined || loraName === null
                || loraName === "None" || loraName === "none") {
                return;
            }

            // 如果是 LoraLoader|pysssss 節點，會多一層
            loraName = loraName.content || loraName;
            if (typeof loraName === "object") {
                loraName = JSON.stringify(loraName);
            }

            let arStrength: any = {};
            let keys = Object.keys(intputs);
            keys.forEach(key => {
                let value = intputs[key];
                let type = typeof value;

                if (type === "number" || type === "string") {

                    if (value === 0) { return; } // 如果是 0，則略過

                    if (key === "strength_model" || key === "lora_model_strength") {
                        arStrength["Model Strength"] = toFixedPrecision(value);
                    }
                    else if (key === "strength_clip" || key === "lora_clip_strength") {
                        arStrength["Clip Strength"] = toFixedPrecision(value);
                    }
                    else if (key.includes("strength")) {
                        arStrength[key] = toFixedPrecision(value);
                    }
                }
            });
            if (Object.keys(arStrength).length === 0) { return; } // 如果沒有任何屬性，則略過
            let jsonFormat = Lib.stringifyWithNewlines(arStrength, true, true);
            arLora.push({ title: loraName, text: jsonFormat });
        }
    });
    retPush("LoRA", arLora);

    // 處理排序
    (() => {
        // 取得所有節點名稱，去除重複
        const nodeNames = _retData
            .map(item => item.nodeTitle)
            .filter((value, index, self) => self.indexOf(value) === index);

        // 依照節點名稱建立字典，並給予排序值
        const nodeNameDict: { [key: string]: number } = {};
        nodeNames.forEach((value, index) => {
            nodeNameDict[value] = (index + 1) * 10000;
        });

        // Prompt 長度越長，排序越前面
        _retData.forEach(item => {
            let sort = nodeNameDict[item.nodeTitle] || 0;
            const prompt = item.data.find(x => x.title === "Prompt")?.text || "";
            item.sort = sort - prompt.length;
        });

        // 排序
        _retData.sort((a, b) => a.sort - b.sort);
    })();

    return _retData;
}
