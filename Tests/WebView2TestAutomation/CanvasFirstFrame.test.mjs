import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "../../Www/node_modules/esbuild/lib/main.js";

const result = await build({ entryPoints: [fileURLToPath(new URL("../../Www/ts/Tiefseeview/TiefseeviewCanvasRenderer.ts", import.meta.url))], bundle: true, platform: "node", format: "esm", write: false });
const { TiefseeviewCanvasRenderer } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].contents).toString("base64")}`);
globalThis.window = { clearTimeout() {} };
globalThis.OffscreenCanvas = class { getContext() { return {drawImage() {}}; } };
const pending = [];
globalThis.createImageBitmap = () => new Promise(resolve => pending.push(resolve));
let pixelsDrawn = 0;
const options = {
    dataType:"bigimg", isDisplaySizeInitialized:true, nowWidth:100, nowHeight:100,
    deg:0, mirrorHorizontal:false, mirrorVertical:false, url:"image", tempCanvasSN:0,
    tempDrawImage:{scale:-1,dx:0,dy:0,sWidth:1,sHeight:1}, isPinching:false,
    canvas:{style:{},getContext:()=>({drawImage(){pixelsDrawn++;}})},
    domBigimg:{style:{}}, domCon:{style:{left:"0",top:"0"}}, viewport:{offsetWidth:100,offsetHeight:100},
    updateClip(){}, getOriginalWidth:()=>100, getOriginalHeight:()=>100, getRenderDpiZoom:()=>1,
    getBigimgTemp:()=>({img:{width:100,height:100},scale:1}), toNumber:Number, alignToPixel:Math.floor,
    getHighQualityLimit:()=>1000000, isPixelatedRendering:()=>false, debouncedSharpening(){},
};
const renderer = new TiefseeviewCanvasRenderer(options);
let settled = false;
const first = renderer.renderFirstFrame().then(value => {settled = true; return value;});
const newer = renderer.draw(true);
const noop = renderer.draw();
assert.equal(pending.length, 2);
assert.equal(await noop, undefined);
pending[0]({close(){}});
await new Promise(resolve=>setImmediate(resolve));
assert.equal(settled, false, "superseded draw must not complete first-frame wait");
assert.equal(pixelsDrawn, 0);
pending[1]({close(){}});
assert.equal(await newer, true);
assert.equal(await first, true);
assert.equal(pixelsDrawn, 1);
options.isDisplaySizeInitialized = false;
assert.equal(await renderer.renderFirstFrame(), false, "an old completed draw must not make a skipped draw ready");
renderer.dispose();
console.log("Canvas first-frame handoff checks passed");
