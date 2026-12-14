import { MainWindow } from "../MainWindow";
import { DbStoreName } from "../IndexedDBManager";
import { WebAPI } from "../../WebAPI";
import { Lib } from "../../Lib";
import { getItemDom } from "./InformationPanelItem";
import { InformationPanelCollapse } from "./InformationPanelCollapse";
import { LazyImageLoader } from "./LazyImageLoader";

interface CivitaiMetadata {
	civitaiResources: string | undefined;
	lorahashes: string | undefined;
	hashes: string | undefined;
	tiHashes: string | undefined;
	modelHash: string | undefined;
}

/** 整合各種來源記錄的模型 hash 和資源清單。 */
function parseResources(civitai: CivitaiMetadata): any[] {
	let data: any = civitai.civitaiResources;
	if (typeof data === "string") {
		try {
			data = JSON.parse(data);
		} catch (e) {
			console.warn("Civitai resources 解析失敗", data);
			return [];
		}
	}
	// 如果不是集合
	if (data instanceof Array === false) {
		data = [];
	}

	if (civitai.modelHash !== undefined) {
		data.push({ type: "", hash: civitai.modelHash });
	}

	/**
		Lora hashes 範例
		aaa: 69d6c487ff4c,
		bbb: 7a1336916118
	 */
	function addHash(hashList: string | undefined) {
		if (typeof hashList !== "string") { return; }

		// 如果是 json 就直接解析
		if (hashList.trim().startsWith("{")) {
			try {
				const json = JSON.parse(hashList);
				console.log(json);
				for (const key in json) {
					if (json.hasOwnProperty(key)) {
						const value = json[key];
						if (typeof value === "string") {
							data.push({ type: "", hash: value });
						}
					}
				}
			} catch (e) {
				console.warn("解析 hashList 失敗", hashList);
			}
			console.warn(data);
			return;
		}

		let hashes = hashList.split(",");
		hashes.forEach((item: string) => {
			let x = item.split(": ");
			if (x.length !== 2) { return; }

			// 取最後一個
			let value = x[x.length - 1].trim();
			// 移除非英數字元
			value = value.replace(/[^a-zA-Z0-9]/g, "");

			// 如果已經存在，就不再加入
			let isExist = data.some((item: any) => {
				return item.hash === value;
			})
			if (isExist === false) {
				data.push({ type: "", hash: value });
			}
		})
	}
	addHash(civitai.lorahashes);
	addHash(civitai.hashes);
	addHash(civitai.tiHashes);

	return data;
}

export class CivitaiResources {
	constructor(
		private readonly mainWindow: MainWindow,
		private readonly container: HTMLElement,
		private readonly images: LazyImageLoader,
		private readonly collapse: InformationPanelCollapse,
	) { }

	/**
	 * 初始化 Civitai Resources 區塊
	 */
	async load(civitai: CivitaiMetadata, isCurrent: () => boolean) {
		const M = this.mainWindow;
		const _domTabContentInfo = this.container;
		const getCivitaiDomain = () => M.config.settings.layout.civitaiResourcesDomain;

		if (M.config.settings.layout.civitaiResourcesEnabled === false) { return; }

		const data = parseResources(civitai);
		if (data.length === 0) { return; }

		// 判斷是否有重複的項目
		let tempId: any[] = [];

		// 折疊面板
		const collapseDom = await this.collapse.create("Civitai Resources", true, "civitaiResources");
		if (!isCurrent()) { return; }

		let pendingCount = 0;
		let queuedAll = false;
		const removeEmptySection = () => {
			if (queuedAll && pendingCount === 0 && collapseDom.domContent.children.length === 0) {
				collapseDom.domBox.parentNode?.removeChild(collapseDom.domBox);
			}
		};

		for (let i = 0; i < data.length; i++) {
			const item = data[i];
			let hash = item.hash;
			let modelVersionId = item.modelVersionId;

			// 新版的 API 會把資源記錄在 air 欄位
			// 例如 "urn:air:anima:lora:civitai:1560760@2798518"
			if (item.air !== undefined) {
				const atIndex = item.air.lastIndexOf("@");
				if (atIndex !== -1) {
					const airId = item.air.substring(atIndex + 1);
					if (airId.length > 4) {
						modelVersionId = airId;
					}
				}
			}

			let dbKey = modelVersionId || hash;
			if (dbKey === undefined || dbKey === null) {
				console.warn("Civitai 未預期的格式", item);
				continue;
			}

			let modelId: any;
			let modelType: any = item.type;
			let modelName: any;
			let name: any;
			let images: any[];
			let error: any;

			// 先嘗試從 indexedDB 取得資料
			let dbData = await M.db?.getData(DbStoreName.civitaiResources, dbKey);

			// 如果發生過錯誤
			if (dbData !== undefined && dbData.error !== undefined) {
				let time = new Date(dbData.time).getTime();
				let timeNow = new Date().getTime();

				if (dbData.error === "Model not found") { // 如果找不到資源，則 1 天後再重試
					if (isNaN(time) || timeNow - time > 24 * 60 * 60 * 1000) {
						dbData = undefined;
					}
				} else { // 其他錯誤，1 小時後再重試
					if (isNaN(time) || timeNow - time > 60 * 60 * 1000) {
						dbData = undefined;
					}
				}
			}

			if (dbData !== undefined) {

				modelId = dbData.modelId;
				modelType = dbData.modelType;
				modelName = dbData.modelName;
				name = dbData.name;
				images = dbData.images;
				modelVersionId = dbData.modelVersionId;
				error = dbData.error;
				// console.log("indexedDB 取得資料", modelId, modelName, error);

				// 重複的項目
				if (tempId.includes(modelVersionId)) { continue; }
				tempId.push(modelVersionId);
			}

			// 避免在載入期間已經切換到其他檔案
			if (!isCurrent()) { return; }

			// 曾經下載過，且發生過錯誤
			if (error !== undefined) { continue; }

			// 先產生一個空的 dom 項目，待資料載入完畢後，再替換
			let oldDom = getItemDom(M, { name: dbKey, value: "Loading" + "\n" + "-" });
			collapseDom.domContent.appendChild(oldDom);

			pendingCount++;
			const completeFunc = () => {
				pendingCount--;
				removeEmptySection();
			};

			setTimeout(async () => {
				if (!isCurrent()) { return; }

				// 如果 indexedDB 沒有資料，則從 Civitai 取得資料
				if (error === undefined &&
					(modelId === undefined || modelName === undefined || images === undefined)) {
					let url: string = "";
					let result;
					let timeout = 10 * 1000;

					try {
						if (hash) {

							url = `https://${getCivitaiDomain()}/api/v1/model-versions/by-hash/` + hash;
							result = await Lib.sendGet("json", url, timeout);

							// 如果 hash 超過 10 個字，且找不到資源，則只取前 10 個字再試一次
							if (result.error && hash.length > 10) {
								hash = hash.substring(0, 10);
								url = `https://${getCivitaiDomain()}/api/v1/model-versions/by-hash/` + hash;
								result = await Lib.sendGet("json", url, timeout);
								// console.log("Civitai 重新請求資料", url);
							}
						} else {
							url = `https://${getCivitaiDomain()}/api/v1/model-versions/` + modelVersionId;
							result = await Lib.sendGet("json", url, timeout);
						}
					} catch (e) {
						console.error("Civitai request error", url, e);
						result = {
							error: "Request error"
						}
					}

					// 請求可能在切換檔案或頁籤後才結束，避免舊回應更新畫面或快取。
					if (!isCurrent()) { return; }
					if (result === null || typeof result !== "object" || (!result.error && !Array.isArray(result.images))) {
						result = { error: "Invalid response" };
					}

					modelId = result.modelId;
					modelName = result.model?.name;
					modelType = result.model?.type;
					name = result.name;
					images = result.images;
					modelVersionId = result.id;
					error = result.error;

					if (result.error) {
						console.log("Civitai error", url, result);
						let exifValue = oldDom.querySelector(".mainExifValue") as HTMLElement
						exifValue.innerHTML = "Error";

						// 如果找不到資源，則一樣存到 indexedDB
						M.db?.saveData(DbStoreName.civitaiResources, {
							id: dbKey,
							time: new Date().format("yyyy-MM-dd hh:mm:ss"),
							error: result.error
						});
					} else {
						if (modelId === undefined || modelName === undefined) {
							console.log("Civitai 返回資料解析失敗", url, result);
						}

						// 存到 indexedDB
						let images2 = result.images.map((item: any) => {
							return {
								url: item.url,
								nsfwLevel: item.nsfwLevel,
								type: item.type
							};
						});
						await M.db?.saveData(DbStoreName.civitaiResources, {
							id: dbKey,
							time: new Date().format("yyyy-MM-dd hh:mm:ss"),
							modelId: modelId,
							modelVersionId: modelVersionId,
							modelName: modelName,
							modelType: modelType,
							name: name,
							images: images2
						});
						console.log("Civitai success", url);

					}

					if (!isCurrent()) { return; }

					// 重複的項目
					if (modelVersionId !== undefined && tempId.includes(modelVersionId)) {
						oldDom.parentNode?.removeChild(oldDom);
						completeFunc();
						return;
					}
					tempId.push(modelVersionId);
				}

				if (error) {
					oldDom.parentNode?.removeChild(oldDom);
					completeFunc();
					return;
				}

				if (modelId === undefined || modelName === undefined) {
					completeFunc();
					return;
				}

				if (!isCurrent()) { return; }

				// 檢查 oldDom 是否還存在
				if (oldDom.parentNode !== null) {

					if (baseWindow.appInfo === undefined) { return; }

					// 產生新的 dom
					const newItem = Lib.newDom(
						`<div class="mainExifItem" data-hash="${Lib.escape(dbKey)}">
							<div class="mainExifName">${Lib.escape(modelType)}</div>
							<div class="mainExifValue mainExifValue__nowrap">
								${Lib.escape(modelName)}<br>
								${Lib.escape(name)}
								<div class="mainExifImgList">
								</div>
							</div>
							<div class="mainExifBtns">
								<div class="btn mainExifBtnExpand" role="button" title="${M.i18n.t("menu.expand")}" aria-label="${M.i18n.t("menu.expand")}" i18n="menu.expand">${SvgList["chevron_up_down_20_regular.svg"]}</div>
								<div class="btn mainExifBtnCollapse" role="button" title="${M.i18n.t("menu.collapse")}" aria-label="${M.i18n.t("menu.collapse")}" i18n="menu.collapse">${SvgList["chevron_down_up_20_regular.svg"]}</div>
								<div class="btn mainExifBtnCivitai" role="button" title="Civitai">${SvgList["civitai.svg"]}</div>
							</div>
						</div>`);
					_domTabContentInfo.appendChild(newItem);

					const btnExpand = newItem.querySelector(".mainExifBtnExpand") as HTMLElement; // 折疊
					const btnCollapse = newItem.querySelector(".mainExifBtnCollapse") as HTMLElement; // 折疊
					const btnCivitai = newItem.querySelector(".mainExifBtnCivitai") as HTMLElement;
					const divImgList = newItem.querySelector(".mainExifImgList") as HTMLElement;
					btnCivitai.setAttribute("aria-label", `Civitai: ${modelName}`);

					// 產生預覽圖
					let imgCount = M.config.settings.layout.civitaiResourcesImgNumber;
					let nsfwLevel = M.config.settings.layout.civitaiResourcesNsfwLevel;

					// 判斷是否有圖片
					let isHaveImg = false;

					for (let i = 0; i < images.length; i++) {
						const item = images[i];
						if (item.type === "image" && item.nsfwLevel <= nsfwLevel) {

							isHaveImg = true;

							// 開啟網址時下載圖片，並回傳其 icon
							const name = `Civitai\\${dbKey}-${i + 1}.jpg`;
							const imgPath = Lib.combine([baseWindow.appInfo.tempDirWebFile, name]);
							const imgUrl = WebAPI.Img.webIcon(item.url, name);

							const imgItem = Lib.newDom(
								`<div class="mainExifImgItem" role="button">
									<img src="./img/transparent.svg" fetchpriority="low"/>
								</div>`);

							imgItem.setAttribute("data-path", imgPath);
							const ariaLabelValues = { v: Lib.getFileName(imgPath) };
							imgItem.setAttribute("i18n", "script.doubleClickOpenNewWindow");
							imgItem.setAttribute("i18n-v", JSON.stringify(ariaLabelValues));
							imgItem.setAttribute("aria-label", M.i18n.t("script.doubleClickOpenNewWindow", ariaLabelValues));

							const domImg = imgItem.querySelector("img") as HTMLImageElement;

							// 圖片出現在畫面時，載入圖片
							divImgList.appendChild(imgItem);
							// 由共用 observer 管理懶載入，切換檔案時可統一 disconnect
							this.images.observe(imgItem, domImg, imgUrl);

							// 圖片載入失敗時
							domImg.addEventListener("error", () => {
								this.images.unobserve(imgItem);
								console.warn("Civitai image load error", imgPath);
								// 顯示錯誤圖示
								/*domImg.src = "./img/error.svg";
								domImg.style.objectFit = "contain";*/

								// 移除 dom
								imgItem.parentNode?.removeChild(imgItem);
								console.warn("Civitai image load error", imgPath);
							});

							// 雙擊左鍵
							Lib.addEventDblclick(imgItem, async (e: MouseEvent) => { // 圖片物件
								openImageInNewWindow();
							});
							function openImageInNewWindow() {
								const path = imgItem.getAttribute("data-path");
								if (path === null) { return; }
								M.script.open.openNewWindow(path);
							}

							imgCount--;
							if (imgCount <= 0) { break; }
						}
					}

					btnCivitai.addEventListener("click", async () => {
						let url = "https://" + getCivitaiDomain() + "/models/" + modelId + "?modelVersionId=" + modelVersionId;
						WV_RunApp.OpenUrl(url);
					});

					// 套用狀態。 true=展開 、 false=折疊、 null=不顯示
					function setCollapse(t: boolean | null) {
						if (t) { // 狀態是展開，顯示折疊按鈕
							btnExpand.style.display = "none";
							btnCollapse.style.display = "";
							divImgList.setAttribute("active", "true");
						} else if (t === false) {
							btnExpand.style.display = "";
							btnCollapse.style.display = "none";
							divImgList.setAttribute("active", "");
						} else {
							// 什麼都不顯示
							btnExpand.style.display = "none";
							btnCollapse.style.display = "none";
							divImgList.removeAttribute("active");
						}
					}
					btnExpand.addEventListener("click", async () => { // 展開
						setCollapse(true);
						// 儲存折疊狀態
						M.db?.saveData(DbStoreName.infoPanelCollapse, { id: "civitaiImg-" + dbKey, collapse: true });
					});
					btnCollapse.addEventListener("click", async () => { // 折疊
						setCollapse(false);
						// 儲存折疊狀態
						M.db?.saveData(DbStoreName.infoPanelCollapse, { id: "civitaiImg-" + dbKey, collapse: false });
					});

					// 從 db 讀取折疊狀態
					let dbCollapse = await M.db?.getData(DbStoreName.infoPanelCollapse, "civitaiImg-" + dbKey);
					if (!isCurrent()) { newItem.remove(); return; }
					if (dbCollapse !== undefined) {
						setCollapse(dbCollapse.collapse);
					} else {
						setCollapse(M.config.settings.layout.civitaiResourcesDefault);
					}
					// 如果沒有圖片，就不顯示展開按鈕
					if (isHaveImg === false) {
						setCollapse(null);
					}

					// 把新的 dom 插到原有的 dom 後面，然後刪除原有的 dom
					oldDom.insertAdjacentElement("afterend", newItem);
					oldDom.parentNode?.removeChild(oldDom);

					completeFunc();
				}

			}, 1);
		}

		queuedAll = true;
		removeEmptySection();
		if (isCurrent() && collapseDom.domContent.children.length > 0) {
			_domTabContentInfo.appendChild(collapseDom.domBox);
		}

	}

}
