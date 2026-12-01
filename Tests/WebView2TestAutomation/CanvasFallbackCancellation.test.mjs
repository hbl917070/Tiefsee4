import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "../../Www/node_modules/esbuild/lib/main.js";

const result = await build({ entryPoints: [fileURLToPath(new URL("../../Www/ts/Tiefseeview/TiefseeviewCanvasRenderer.ts", import.meta.url))], bundle: true, platform: "node", format: "esm", write: false });
const { TiefseeviewCanvasRenderer } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].contents).toString("base64")}`);
globalThis.window = { clearTimeout() {} };

async function runFallback({ loaded, changeSource, invalidate }) {
    let finishLoad;
    const sizes = [];
    const options = {
        dataType:"bigimg", isDisplaySizeInitialized:true, nowWidth:100, nowHeight:100,
        deg:0, mirrorHorizontal:false, mirrorVertical:false, url:"old", tempCanvasSN:0,
        tempDrawImage:{scale:-1,dx:0,dy:0,sWidth:1,sHeight:1}, isPinching:false,
        domBigimg:{style:{}}, domCon:{style:{left:"0",top:"0"}}, viewport:{offsetWidth:100,offsetHeight:100},
        updateClip(){}, getOriginalWidth:()=>100, getOriginalHeight:()=>100, getRenderDpiZoom:()=>1,
        getBigimgTemp:()=>({img:{width:70000,height:10},scale:1}), toNumber:Number,
        setDataType(type){this.dataType=type;}, loadImg:()=>new Promise(resolve=>{finishLoad=resolve;}),
        setDataSize(width){sizes.push(width);},
    };
    const renderer = new TiefseeviewCanvasRenderer(options);
    const draw = renderer.draw(true);
    if (changeSource) options.url = "new";
    if (invalidate) options.tempCanvasSN++;
    finishLoad(loaded);
    await draw;
    renderer.dispose();
    return sizes;
}
assert.deepEqual(await runFallback({loaded:false,changeSource:false}), []);
assert.deepEqual(await runFallback({loaded:true,changeSource:true}), []);
assert.deepEqual(await runFallback({loaded:true,changeSource:false,invalidate:true}), []);
assert.deepEqual(await runFallback({loaded:true,changeSource:false}), [70000]);
console.log("Canvas fallback cancellation checks passed");
