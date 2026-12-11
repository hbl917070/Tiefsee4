import type { LanguageModule, LocalizedText } from "./language-types";

export const aiRegion = {
    aiRegion: {
        select: { "zh-TW": "選擇區域", "zh-CN": "选择区域", en: "Select region", ja: "領域を選択", ru: "Выберите область" } satisfies LocalizedText,
        type: { "zh-TW": "類型", "zh-CN": "类型", en: "Type", ja: "種類", ru: "Тип" } satisfies LocalizedText,
        object: { "zh-TW": "物件", "zh-CN": "物体", en: "Object", ja: "物体", ru: "Объект" } satisfies LocalizedText,
        character: { "zh-TW": "人物", "zh-CN": "人物", en: "Character", ja: "人物", ru: "Персонаж" } satisfies LocalizedText,
        text: { "zh-TW": "文字", "zh-CN": "文字", en: "Text", ja: "文字", ru: "Текст" } satisfies LocalizedText,
        description: { "zh-TW": "描述", "zh-CN": "描述", en: "Description", ja: "説明", ru: "Описание" } satisfies LocalizedText,
        colors: { "zh-TW": "色彩", "zh-CN": "颜色", en: "Colors", ja: "色", ru: "Цвета" } satisfies LocalizedText,
    },
} satisfies LanguageModule<"aiRegion">;
