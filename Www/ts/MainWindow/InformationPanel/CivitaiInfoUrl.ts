import { MainWindow } from "../MainWindow";
import { WebAPI } from "../../WebAPI";

/**
 * 從 *.civitai.info 取得 civitai 的網址
 * @param civitaiInfoPath
 * @param civitaiInfoText
 * @returns 網址 或 null
 */
export async function civitaiInfoToUrl(M: MainWindow, civitaiInfoPath: string | null, civitaiInfoText: string | null) {
	try {
		if (civitaiInfoPath === null && civitaiInfoText === null) { return null; }
		let civitaiInfo: any;
		if (civitaiInfoPath !== null) {
			civitaiInfo = JSON.parse(await WebAPI.getText(civitaiInfoPath));
		} else {
			if (typeof civitaiInfoText === "string") {
				civitaiInfo = JSON.parse(civitaiInfoText);
			}
			else {
				civitaiInfo = civitaiInfoText;
			}
		}
		const modelId = civitaiInfo.modelId;
		if (modelId !== undefined) {
			return "https://" + M.config.settings.layout.civitaiResourcesDomain + "/models/" + modelId;
		}
	} catch (e) { }
	return null;
}
