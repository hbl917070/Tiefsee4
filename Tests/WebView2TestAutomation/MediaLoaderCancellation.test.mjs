import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "../../Www/node_modules/esbuild/lib/main.js";

const result = await build({
    entryPoints: [fileURLToPath(new URL("../../Www/ts/Tiefseeview/TiefseeviewMediaLoader.ts", import.meta.url))],
    bundle: true, platform: "node", format: "esm", write: false,
});
const { TiefseeviewMediaLoader } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].contents).toString("base64")}`);
const images = [];
globalThis.document = { createElement() {
    const img = { naturalWidth: 640, naturalHeight: 480, onload: null, onerror: null, removeAttribute() { this.src = ""; } };
    images.push(img);
    return img;
} };
const sizes = [];
const types = [];
let url = "";
const loader = new TiefseeviewMediaLoader({
    domImg: {}, domVideo: { pause() {}, hasAttribute() { return false; } },
    mediaRenderer: { setDataType(type) { types.push(type); } },
    setUrl(value) { url = value; }, getUrl() { return url; },
    setOriginalSize(w, h) { sizes.push([w, h]); }, setDisplaySizeInitialized() {},
    resetBigimgCache() {}, resetDrawImage() {}, setTempCanvas() {}, clipFull() {},
    urlToCanvas() { return {}; },
});
const old = loader.loadBigimg("old");
const oldCallback = images[0].onload;
loader.cancelImageLoads();
const current = loader.loadBigimg("new");
oldCallback(); // A callback already queued before cancellation must also be harmless.
assert.equal(await old, false);
assert.deepEqual(sizes, []);
assert.deepEqual(types, []);
images[1].onload();
assert.equal(await current, true);
assert.deepEqual(sizes, [[640, 480]]);
assert.deepEqual(types, ["bigimg"]);
assert.equal(url, "new");
console.log("Image load cancellation passed");
