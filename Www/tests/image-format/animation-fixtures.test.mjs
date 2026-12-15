import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Lib } from "../../ts/Lib";

// 使用實際素材的檔頭驗證前端選擇靜態或瀏覽器動畫處理路徑。
describe("圖片格式：實際素材的動畫辨識", () => {
    const fixtureDir = new URL("../../../Tests/Tiefsee.Tests/TestData/", import.meta.url);

    it.each([
        ["colors.png", "image.png", false],
        ["animation.apng", "image.png", true],
        ["animation-late.apng", "image.png", true],
        ["animation.gif", "image.gif", true],
        ["animation.webp", "image.webp", true],
        ["animation.avifs", "image.avif", true],
        ["animation.avifs", "image.avifs", true],
        ["colors.svg", "image.svg", true],
        ["colors.avif", "image.avif", false],
    ])("辨識 %s (%s)", (fixture, name, expected) => {
        const bytes = readFileSync(new URL(fixture, fixtureDir)).subarray(0, 2000);
        const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, "0").toUpperCase()).join(" ");
        const info = { Path: name, FullPath: name, HexValue: hex };
        expect(Lib.isAnimation(info)).toBe(expected);
    });

    // MPO 使用 JPEG 檔頭，目前前端會選擇 JPEG 路徑處理第一張影像。
    it("將雙影像 MPO 的 JPEG 檔頭辨識為 jpg", () => {
        const bytes = readFileSync(new URL("multiframe.mpo", fixtureDir)).subarray(0, 2000);
        const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, "0").toUpperCase()).join(" ");
        expect(Lib.getFileType({ Path: "image.mpo", FullPath: "image.mpo", HexValue: hex })).toBe("jpg");
    });
});
