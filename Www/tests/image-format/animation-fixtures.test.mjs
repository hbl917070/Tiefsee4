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

    // 依檔頭辨識 ICO，讓副檔名錯誤的圖片仍能選擇 ICO 處理流程。
    it.each(["image.ico", "image.png", "image.unknown"])("辨識 ICO 檔頭：%s", name => {
        const bytes = readFileSync(new URL("colors.ico", fixtureDir)).subarray(0, 2000);
        const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, "0").toUpperCase()).join(" ");
        expect(Lib.getFileType({ Path: name, FullPath: name, HexValue: hex })).toBe("ico");
    });

    // 游標檔的 type 為 2，不能只依前兩個零位元組判定成 ICO。
    it("不將 CUR 檔頭辨識成 ICO", () => {
        expect(Lib.getFileType({ Path: "image.cur", FullPath: "image.cur", HexValue: "00 00 02 00 01 00 " })).toBe("cur");
    });
});
