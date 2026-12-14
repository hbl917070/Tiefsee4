import { InformationPanelLoad } from "./InformationPanelLoadLifecycle";
import { InformationPanelCollapse } from "./InformationPanelCollapse";
import { InformationPanelMap } from "./InformationPanelMap";
import { InformationPanelLora } from "./InformationPanelLora";
import { LazyImageLoader } from "./LazyImageLoader";
import { CivitaiResources } from "./InformationPanelCivitai";
import { MainWindow } from "../MainWindow";
import { WebAPI } from "../../WebAPI";
import { GroupType } from "../../Config";
import { Lib } from "../../Lib";
import { AiParsingUtility } from "../AiParsingUtility/AiParsingUtility";
import { createAiRegionPreview } from "../AiRegionPreview";
import { getItemDom } from "./InformationPanelItem";
import { GpsMapProvider, formatGpsCoordinates, getGpsLocation } from "./InformationPanelGps";

export class InformationPanelInfo {
	private videoDuration = 0;
	private videoDurationElement: HTMLElement | undefined;
	private readonly images: LazyImageLoader;
	private readonly collapse: InformationPanelCollapse;
	private readonly map: InformationPanelMap;
	private readonly civitaiResources: CivitaiResources;

	constructor(
		private readonly M: MainWindow,
		private readonly container: HTMLElement,
		nextCollapseId: () => number,
		private readonly lora: InformationPanelLora,
	) {
		this.images = new LazyImageLoader(M);
		this.collapse = new InformationPanelCollapse(M, nextCollapseId);
		this.map = new InformationPanelMap(M, container);
		this.civitaiResources = new CivitaiResources(M, container, this.images, this.collapse);
	}

	public setMapProvider(provider: GpsMapProvider): void {
		this.map.setProvider(provider);
	}

	/**
	 * 儲存影片長度，並更新目前已建立的詳細資料項目
	 */
	public updateVideoDuration(duration: number) {
		this.videoDuration = duration;

		if (this.videoDurationElement?.isConnected !== true) {
			this.videoDurationElement = undefined;
			return;
		}

		const domValue = this.videoDurationElement.querySelector(".mainExifValue") as HTMLElement;
		if (domValue === null) { return; }

		const value = duration > 0 ? this.formatVideoLength(duration) : " ";
		domValue.textContent = value;
		this.videoDurationElement.setAttribute("data-copy-text", value);
	}


	/**
	 * 讀取 資訊(於初始化後呼叫)
	 */
	public async loadInfo(load: InformationPanelLoad | null) {
		this.videoDurationElement = undefined;
		this.lora.invalidate();
		this.images.clear();
		if (load === null) { return; }

		this.container.innerHTML = "";
		const file = load.file;
		if (file.Type === "none") { return; }

		const path = file.FullPath;
		const maxLength = this.M.config.settings.advanced.exifReadMaxLength;
		const json = await WebAPI.getExif(file, maxLength);
		if (!load.isCurrent() || json.code != "1") { return; }
		const isCurrent = () => load.isCurrent();
		const groupType = this.M.fileShow.getGroupType();

		const gps = getGpsLocation(json.data);
		if (gps) {
			json.data.push({ group: "GPS", name: "Map", value: `${gps.latitude},${gps.longitude}` });
		}

		let deferredFunc: (() => void)[] = []; // 最後才執行的函數
		let comfyuiPrompt: string | undefined;
		let comfyuiWorkflow: string | undefined;
		let comfyuiGenerationData: any | undefined;
		let comfyScript: any | undefined;
		let civitai = {
			civitaiResources: undefined as string | undefined,
			lorahashes: undefined as string | undefined,
			hashes: undefined as string | undefined,
			tiHashes: undefined as string | undefined,
			modelHash: undefined as string | undefined,
		};

		// 設定影片長度項目，並套用播放列目前已取得的值
		const setVideoDurationElement = (domVideo: HTMLElement) => {
			this.videoDurationElement = domVideo;
			this.updateVideoDuration(this.videoDuration);
		}

		// 不重要的資訊，排到最後面才顯示
		const lastItem = (name: string, val: string) => {
			const itemDom = getItemDom(this.M, { name: name, value: val });
			deferredFunc.push(() => {
				this.container.appendChild(itemDom);
			})
		}

		let ar = json.data;
		let whitelist = this.M.config.exif.whitelist;
		for (let i = 0; i < whitelist.length; i++) {

			let name = whitelist[i];

			// 如果是影片
			if (groupType === GroupType.video && name === "Video Duration") {
				// 先產生一個沒有資料的項目
				let domVideo = getItemDom(this.M, { name: this.M.i18n.t(`exif.name.${name}`), value: " " });
				this.container.appendChild(domVideo);
				// 待影片載入完畢，更新「影片長度」的資訊
				setVideoDurationElement(domVideo);
				continue;
			}

			let exifItem = this.getItem(ar, name);
			if (exifItem === undefined) { continue; }
			let value = exifItem.value;
			let group = exifItem.group;
			if (value === "") { continue; }

			if (name === "Map") {
				const mapDom = getItemDom(this.M, {
					name: this.M.i18n.t("sw.informationPanel.gpsLocation"),
					nameI18n: "sw.informationPanel.gpsLocation",
					value: formatGpsCoordinates(gps!.latitude, gps!.longitude),
					copyText: `${gps!.latitude.toFixed(6)}, ${gps!.longitude.toFixed(6)}`,
				});
				mapDom.classList.add("mainExifGpsItem");
				mapDom.dataset.latitude = gps!.latitude.toString();
				mapDom.dataset.longitude = gps!.longitude.toString();
				mapDom.dataset.gpsMapDatum = gps!.datum;
				mapDom.dataset.gpsApproximate = String(gps!.approximate);
				this.map.render(mapDom, gps!.latitude, gps!.longitude, this.M.config.settings.layout.mainExifMapProvider, gps!.datum);
				this.container.appendChild(mapDom);

			}
			else if (name === "Frame Count") { // 總幀數
				const nameI18n = `exif.name.${name}`;
				name = this.M.i18n.t(`exif.name.${name}`);

				const domValue = Lib.newDom(`<span>${value}<div class="btnExport" title="${this.M.i18n.t("menu.export")}" aria-label="${this.M.i18n.t("menu.export")}" i18n="menu.export" role="button"> ${SvgList["share_ios_20_regular.svg"]} </div><span>`);
				const domBtn = domValue.querySelector(".btnExport") as HTMLElement;
				domBtn.addEventListener("click", () => {
					this.M.script.open.showFrames(path);
				})
				const itemDom = getItemDom(this.M, { name: name, value: domValue, nameI18n: nameI18n });

				this.container.appendChild(itemDom);

			}
			else if ((name === "Make" || name === "Model") && value.toLowerCase().startsWith("prompt:{")) { // ComfyUI 的 webp

				comfyuiPrompt = value.substring(7);

			}
			else if ((name === "Make" || name === "Image Description") && value.toLowerCase().startsWith("workflow:{")) { // ComfyUI 的 webp

				comfyuiWorkflow = value.substring(9);

			}
			else if (name === "Comment" || name === "User Comment" || name === "Windows XP Comment" || name === "Image Description") {

				// Stable Diffusion webui 輸出的 jpg 或 webp
				if (value.includes("Steps: ") &&
					(value.includes("Size: ") || value.includes("Samplers: ") || value.includes("Model: "))
				) {
					ar.push({
						group: "PNG-tEXt",
						name: "Textual Data",
						value: "parameters: " + value
					});
				}
				// StableSwarmUI 輸出的 jpg
				else if (value.includes(`"sui_image_params":`)) {
					ar.push({
						group: "PNG-tEXt",
						name: "Textual Data",
						value: "parameters: " + value
					});
				}
				else {

					const jsonF = Lib.jsonStrFormat(value);
					if (jsonF.ok) {
						// 某些情況下 ComfyUI 的資料會被放在 User Comment 裡面
						if (value.startsWith(`{"prompt":`) && value.includes(`class_type`)) { // ComfyUI
							comfyuiPrompt = JSON.parse(value)["prompt"];
							// console.log("ComfyUI User Comment----");
						}
						// 可能來自於某種 ComfyUI 的 civitai 插件，裡面通常包含 extraMetadata 欄位
						else if (value.includes(`"class_type":"`) && value.includes(`"inputs":{"`)) {
							comfyuiPrompt = jsonF.json;
							try {
								const json = JSON.parse(jsonF.json.extraMetadata);
								if (json.resources !== undefined) {
									civitai.civitaiResources = json.resources;
								}
							} catch (e) {
								console.warn("extraMetadata 內缺少 resources 欄位", jsonF.json);
							}
						}
						else {
							this.container.appendChild(getItemDom(this.M, { name: name, value: value }));
						}
					} else {
						this.container.appendChild(getItemDom(this.M, { name: name, value: value }));
					}
				}

			}
			else if (name === "Textual Data") { // PNG iTXt / zTXt / tEXt

				let vals = this.getItems(ar, name);
				for (let i = 0; i < vals.length; i++) {
					let val = vals[i];
					let x = val.indexOf(": "); // 資料格式通常為 aaaaa: xxxxxx
					if (x === -1) {
						this.container.appendChild(getItemDom(this.M, { name: name, value: val }));

					} else {

						let name = val.substring(0, x);
						val = val.substring(x + 1).trim();

						//  NovelAI 才有的欄位。此欄位與解析後的 prompt 相同，所以不顯示
						if (name === "Description") {
							let prompt = ar.find(x => x.name === "Textual Data" && x.value.startsWith("Comment: {\"prompt\": "));
							if (prompt !== undefined) {
								try {
									let json = JSON.parse(prompt.value.substring(9));
									if (json.prompt.trim() == val) { // 開頭為「Comment: {"prompt": "」
										continue;
									}
								} catch (e) { }
							}
						}

						if (name === "Comment") { // NovelAI 才有的欄位
							if (val.includes(`"steps": `)) {
								AiParsingUtility.getNovelai(val).forEach(item => {
									this.container.appendChild(getItemDom(this.M, { name: item.title, value: item.text }));
								})
							} else {
								this.container.appendChild(getItemDom(this.M, { name: name, value: val }));
							}
						}
						else if (name === "Generation time") { // ComfyUI
							// 這個資訊不重要，所以排到最後面
							lastItem(name, val);
							continue;
						}

						else if (name === "metadata") { // 不明，資料為一般的 json
							if (val.includes(`"seed": `)) {
								AiParsingUtility.getNormalJson(val).forEach(item => {
									this.container.appendChild(getItemDom(this.M, { name: item.title, value: item.text }));
								})
							} else {
								this.container.appendChild(getItemDom(this.M, { name: name, value: val }));
							}
						}

						else if (name === "parameters") { // Stable Diffusion webui 才有的欄位
							if (val.includes(`"sui_image_params":`)) { // StableSwarmUI
								let json = JSON.parse(val)["sui_image_params"];
								AiParsingUtility.getNormalJson(json).forEach(item => {
									this.container.appendChild(getItemDom(this.M, { name: item.title, value: item.text }));
								})
							}
							else if (val.includes("Steps: ")) { // A1111
								AiParsingUtility.getA1111(val).forEach(item => {

									//if (["Prompt", "Negative prompt", "TIPO prompt", "DTG prompt", "ADetailer prompt"].indexOf(item.title) !== -1) {
									if (item.title.search(/prompt/ig) !== -1) {
										this.lora.render(item.title, item.text, true);
									}
									else if (item.title.toLowerCase() === "model") {
										this.lora.render(item.title, item.text, false);
									}
									else {

										if (item.title == "Civitai resources") {
											civitai.civitaiResources = item.text;
										}
										else if (item.title === "Lora hashes") {
											civitai.lorahashes = item.text;
										}
										else if (item.title === "Model hash") {
											civitai.modelHash = item.text;
										}
										else if (item.title === "Hashes") {
											civitai.hashes = item.text;
										}
										else if (item.title === "TI hashes") {
											civitai.tiHashes = item.text;
										}
										this.container.appendChild(getItemDom(this.M, { name: item.title, value: item.text }));
									}
								})
							} else {
								this.container.appendChild(getItemDom(this.M, { name: name, value: val }));
							}
						}

						else if (name === "prompt") { // ComfyUI
							comfyuiPrompt = val;
						}
						else if (name === "workflow") { // ComfyUI
							comfyuiWorkflow = val;
						}
						else if (name === "generation_data") { // ComfyUI
							comfyuiGenerationData = val;
						}
						else if (name === "ComfyScript") { // ComfyUI
							comfyScript = val;
						}

						else if (name === "sd-metadata" || name === "invokeai_metadata" || name === "invokeai_graph" || name === "Dream") { // invoke ai
							if (name === "invokeai_graph") {
								continue;
							}

							// 這個資訊不重要，所以排到最後面
							if (name === "Dream") {
								lastItem(name, val);
								continue;
							}

							let items = AiParsingUtility.getInvokeai(val);
							if (items.length > 0) {
								items.forEach(item => {
									this.container.appendChild(getItemDom(this.M, { name: item.title, value: item.text }));
								})
							} else {
								this.container.appendChild(getItemDom(this.M, { name: name, value: val }));
							}
						}

						else {
							this.container.appendChild(getItemDom(this.M, { name: name, value: val }));
						}
					}
				}

			}
			else {

				let nameI18n = `exif.name.${name}`;
				let valueI18n = "";

				// 處理 value 的值
				if (name === "Metering Mode") {
					valueI18n = `exif.value.${name}.${value}`;
					value = this.M.i18n.t(`exif.value.${name}.${value}`);
				}
				else if (name === "Flash") {
					valueI18n = `exif.value.${name}.${value}`;
					value = this.M.i18n.t(`exif.value.${name}.${value}`);
				}
				else if (name === "Length") {
					value = Lib.getFileLength(Number(value));
				}

				name = this.M.i18n.t(`exif.name.${name}`);
				this.container.appendChild(getItemDom(this.M, { name: name, value: value, nameI18n: nameI18n, valueI18n: valueI18n }));
			}
		}

		// 最後才執行的函數
		deferredFunc.forEach(func => {
			func();
		});

		// 初始化 Civitai Resources 區塊
		this.civitaiResources.load(civitai, isCurrent);

		// 解析 ComfyUI
		if (comfyuiPrompt !== undefined) {
			let jsonF = Lib.jsonStrFormat(comfyuiPrompt);
			if (jsonF.ok) { // 解析欄位
				let cdata = AiParsingUtility.getComfyui(comfyuiPrompt);
				for (let i = 0; i < cdata.length; i++) {
					const node = cdata[i].nodeTitle;
					const data = cdata[i].data;

					// 折疊面板
					let collapseDom = await this.collapse.create(node, true);
					if (!isCurrent()) { return; }
					data.forEach(item => {
						collapseDom.domContent.appendChild(getItemDom(this.M, { name: item.title, value: item.text }));
						if (item.regionLayout) {
							collapseDom.domContent.appendChild(createAiRegionPreview(item.regionLayout, key => this.M.i18n.t(key)));
						}
					});
					this.container.appendChild(collapseDom.domBox);
				}
			}
		}

		// 把 ComfyScript 放在最下面，並預設展開
		if (comfyScript !== undefined) {
			// 折疊面板
			let collapseDom = await this.collapse.create("ComfyScript", true);
			if (!isCurrent()) { return; }
			collapseDom.domContent.appendChild(getItemDom(this.M, { name: "ComfyScript", value: comfyScript }));
			this.container.appendChild(collapseDom.domBox);
		}
		// 把 ComfyUI 的原始資料放在最下面，並預設折疊
		if (comfyuiPrompt !== undefined || comfyuiWorkflow !== undefined) {
			// 折疊面板
			let collapseDom = await this.collapse.create("ComfyUI Data", false);
			if (!isCurrent()) { return; }

			if (comfyuiGenerationData !== undefined) {
				let jsonF = Lib.jsonStrFormat(comfyuiGenerationData);
				if (jsonF.ok) { // 解析欄位
					collapseDom.domContent.appendChild(getItemDom(this.M, { name: "Generation Data", value: jsonF.jsonFormat }));
				} else {
					collapseDom.domContent.appendChild(getItemDom(this.M, { name: "Generation Data", value: comfyuiGenerationData }));
				}
			}
			if (comfyuiPrompt !== undefined) {
				if (typeof comfyuiPrompt === "object") { // 從 mp4 提取出來的 Prompt 是 json，所以要轉回 string
					try {
						comfyuiPrompt = JSON.stringify(comfyuiPrompt);
					} catch { }
				}
				collapseDom.domContent.appendChild(getItemDom(this.M, { name: "Prompt", value: comfyuiPrompt }));
			}
			if (comfyuiWorkflow !== undefined) {
				collapseDom.domContent.appendChild(getItemDom(this.M, { name: "Workflow", value: comfyuiWorkflow }));
			}
			this.container.appendChild(collapseDom.domBox);
		}
		// 不存在 ComfyUI 的資料，但是有 GenerationData，則直接顯示
		else if (comfyuiGenerationData !== undefined) {

			if (comfyuiGenerationData.includes(`"seed":`)) {
				AiParsingUtility.getNormalJson(comfyuiGenerationData).forEach(item => {
					this.container.appendChild(getItemDom(this.M, { name: item.title, value: item.text }));
				})
			} else {
				this.container.appendChild(getItemDom(this.M, { name: "Generation Data", value: comfyuiGenerationData }));
			}
		}

	}

	/**
	 * 格式化影片長度。毫秒 → 00:00
	 */
	private formatVideoLength(input: any): string {
		if (input === undefined || input === null || input === "") { return ""; }

		const milliseconds = Number(input);
		if (isNaN(milliseconds)) { return input; }

		const totalSeconds = Math.floor(milliseconds);
		const hours = Math.floor(totalSeconds / 3600);
		const minutes = Math.floor((totalSeconds % 3600) / 60);
		const seconds = totalSeconds % 60;

		// 如果小時數小於1，則只返回分鐘和秒數
		if (hours < 1) {
			return (minutes < 10 ? "0" : "") + minutes + ":" + (seconds < 10 ? "0" : "") + seconds;
		} else {
			// 否則，返回格式化的小時、分鐘和秒數
			return (hours < 10 ? "0" : "") + hours + ":" + (minutes < 10 ? "0" : "") + minutes + ":" + (seconds < 10 ? "0" : "") + seconds;
		}
	}


	/**
	 * 從 exif 裡面取得全部的 value
	 */
	private getItems(ar: { group: string, name: string, value: string }[], key: string) {
		let arOutput = [];
		for (let i = 0; i < ar.length; i++) {
			let item = ar[i];
			if (item.name == key) {
				arOutput.push(item.value);
			}
		}
		return arOutput;
	}

	/**
	 * 從 exif 裡面取得第一筆的 value
	 */
	private getItem(ar: { group: string, name: string, value: string }[], key: string) {
		for (let i = 0; i < ar.length; i++) {
			let item = ar[i];
			if (item.name == key) {
				return {
					"group": item.group,
					"value": item.value
				};
			}
		}
		return undefined;
	}


}
