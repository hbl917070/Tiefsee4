import type { AiRegionLayout } from "./AiRegion";

/** A read-only, keyboard-accessible preview of image generation regions. */
export function createAiRegionPreview(layout: AiRegionLayout, translate: (key: string) => string): HTMLElement {
    const root = document.createElement("div");
    root.className = "ai-region-preview";
    const canvas = document.createElement("div");
    canvas.className = "ai-region-preview__canvas";
    canvas.style.aspectRatio = `${layout.width} / ${layout.height}`;
    const details = document.createElement("div");
    details.className = "ai-region-preview__details";
    details.setAttribute("aria-live", "polite");
    // Do not switch the surrounding panel to contenteditable while selecting these details.
    details.addEventListener("mousedown", event => {
        if (event.button === 0) { event.stopPropagation(); }
    });
    const buttons: HTMLButtonElement[] = [];
    const selector = document.createElement("select");
    selector.className = "ai-region-preview__select";
    selector.setAttribute("aria-label", translate("aiRegion.select"));
    selector.addEventListener("mousedown", event => { if (event.button === 0) { event.stopPropagation(); } });
    selector.addEventListener("keydown", event => event.stopPropagation());
    const heading = document.createElement("div");
    heading.className = "ai-region-preview__heading";
    const type = document.createElement("span");
    type.className = "ai-region-preview__type";
    heading.append(selector, type);
    const selectRegion: (() => void)[] = [];
    selector.addEventListener("change", () => { selectRegion[Number(selector.value)]?.(); });

    layout.regions.forEach((region, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "ai-region-preview__region";
        button.style.left = `${region.x / layout.width * 100}%`;
        button.style.top = `${region.y / layout.height * 100}%`;
        button.style.width = `${region.width / layout.width * 100}%`;
        button.style.height = `${region.height / layout.height * 100}%`;
        button.setAttribute("aria-label", `${index + 1}: ${region.description || translate(`aiRegion.${region.type}`)}`);
        button.setAttribute("aria-pressed", "false");
        const number = document.createElement("span");
        number.className = "ai-region-preview__number";
        number.textContent = String(index + 1).padStart(2, "0");
        const caption = document.createElement("span");
        caption.className = "ai-region-preview__caption";
        caption.textContent = region.text ? `“${region.text}” ${region.description}` : region.description;
        button.append(number, caption);
        const option = document.createElement("option");
        option.value = String(index);
        option.textContent = String(index + 1).padStart(2, "0");
        selector.append(option);
        const select = () => {
            selector.value = String(index);
            type.textContent = translate(`aiRegion.${region.type}`) + (region.reference ? ` · <${region.reference}>` : "");
            buttons.forEach(other => other.setAttribute("aria-pressed", String(other === button)));
            details.replaceChildren();
            const add = (key: string, value: string) => {
                const row = document.createElement("div");
                const label = document.createElement("span");
                label.className = "ai-region-preview__label";
                label.textContent = `${translate(key)}: `;
                row.append(label, document.createTextNode(value));
                details.append(row);
            };
            if (region.description) { add("aiRegion.description", region.description); }
            if (region.text) { add("aiRegion.text", region.text); }
            if (region.colors?.length) {
                const palette = document.createElement("div");
                palette.className = "ai-region-preview__palette";
                const label = document.createElement("span");
                label.className = "ai-region-preview__label";
                label.textContent = `${translate("aiRegion.colors")}:`;
                palette.append(label);
                for (const color of region.colors) {
                    const item = document.createElement("span");
                    item.className = "ai-region-preview__color";
                    if (CSS.supports("color", color)) {
                        const swatch = document.createElement("span");
                        swatch.className = "ai-region-preview__swatch";
                        swatch.style.backgroundColor = color;
                        swatch.setAttribute("aria-hidden", "true");
                        item.append(swatch);
                    }
                    item.append(document.createTextNode(color));
                    palette.append(item);
                }
                details.append(palette);
            }
            details.hidden = false;
        };
        selectRegion.push(select);
        button.addEventListener("click", select);
        buttons.push(button);
        canvas.append(button);
    });
    details.hidden = true;
    heading.hidden = layout.regions.length === 0;
    root.append(canvas, heading, details);
    selectRegion[0]?.();
    return root;
}
