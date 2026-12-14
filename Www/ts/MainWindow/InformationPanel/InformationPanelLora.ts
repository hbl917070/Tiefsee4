import { civitaiInfoToUrl } from "./CivitaiInfoUrl";
import { MainWindow } from "../MainWindow";
import { Lib } from "../../Lib";
import { Toast } from "../../Toast";
import { WebAPI } from "../../WebAPI";
import { getItemDom } from "./InformationPanelItem";

export class InformationPanelLora {
	private previewRevision = 0;

	/** 資訊頁切換或重載後，舊的模型資訊與預覽圖回應都不再有效。 */
	invalidate(): void {
		this.previewRevision++;
	}

	constructor(private readonly mainWindow: MainWindow, private readonly container: HTMLElement) { }

	/**
	 * 剖析 LoRA 語法，加入開啟預覽卡片的功能
	 * @param title
	 * @param input
	 * @param isPrompt true=解析 Lora 語法，false=把全部的文字當作檔名
	 */
	render(title: string, input: string, isPrompt: boolean) {
		const M = this.mainWindow;
		const _domTabContentInfo = this.container;

		let parsed = "";
		if (isPrompt) {
			// 分段處理：先拆分 LoRA 語法與非 LoRA 文本
			parsed = input
				.replace(/<(lora:[^>]+)>/g, (match, loraContent) => {
					const parts = loraContent.split(':');
					// 取出名稱部分 (parts[0] 是 'lora', parts[1] 是檔名)，若沒有檔名則回傳空字串
					const fileName = Lib.escape(parts[1] || '');
					return `<font class="lora" data-name="${fileName}">&lt;${Lib.escape(loraContent)}&gt;</font>`;
				})
				.split(/(<font class="lora"[^>]*>.*?<\/font>)/g) // 分割 Lora 語法與其餘文字
				.map((segment) => {
					// 對非 LoRA 語法段落去除可能破壞 html 的跳脫符號
					if (!segment.startsWith(`<font class="lora"`)) {
						return Lib.escape(segment).replace(/\n/g, "<br>");
					}
					return segment; // 保留 LoRA 語法標籤不變
				})
				.join("");
		}
		else {
			const fileName = Lib.escape(input);
			parsed = `<font class="lora" data-name="${fileName}">${Lib.escape(input)}</font>`;
		}


		const itemDom = getItemDom(M, { name: title, value: parsed, isEscape: false, copyText: input });
		const loraDoms = itemDom.querySelectorAll(".lora");
		loraDoms.forEach((dom: Element) => {
			dom.setAttribute("role", "button");
			dom.addEventListener("mouseup", async () => {
				// 如果有選取文字，就不執行
				if (Lib.isTxtSelect()) { return; }

				const domMenu = document.querySelector("#menu-lora") as HTMLElement;
				const domMenuFile = document.querySelector("#menu-lora-file") as HTMLElement;
				const domMenuFileBody = domMenuFile.querySelector(".menu-box") as HTMLElement;

				const domImg = domMenu.querySelector(".js-img") as HTMLElement;
				const domInfo = domMenu.querySelector(".js-info") as HTMLElement;
				const domLoading = domMenu.querySelector(".js-loading") as HTMLElement;
				const domNotFound = domMenu.querySelector(".js-notFound") as HTMLElement;
				const domNotSpecified = domMenu.querySelector(".js-notSpecified") as HTMLElement;
				const domMain = domMenu.querySelector(".js-main") as HTMLElement;
				const btnSearch = domMenu.querySelector(".js-search") as HTMLElement;
				const btnSetting = domMenu.querySelector(".js-setting") as HTMLElement;
				const btnFile = domMenu.querySelector(".js-file") as HTMLElement;
				const btnCivitai = domMenu.querySelector(".js-civitai") as HTMLElement;

				function showMenu(domLora: Element, domMenu: HTMLElement, type: "loading" | "main" | "notFound" | "notSpecified") {

					domLoading.style.display = "none";
					domNotFound.style.display = "none";
					domNotSpecified.style.display = "none";
					domMain.style.display = "none";

					if (type === "loading") domLoading.style.display = "";
					if (type === "notFound") domNotFound.style.display = "";
					if (type === "notSpecified") domNotSpecified.style.display = "";
					if (type === "main") domMain.style.display = "";

					M.menu.openAtButton(domMenu, domLora as HTMLElement, "active", "leftOrRight");
				}


				const name = dom.getAttribute("data-name") as string;
				const previewRevision = ++this.previewRevision;

				domImg.style.backgroundImage = ``;
				domImg.classList.remove("is-icon-error");
				domImg.replaceChildren();
				domInfo.innerHTML = "";

				let a1111Models = M.config.settings.layout.a1111Models;

				// 未指定 A1111 Models
				if (a1111Models === undefined || a1111Models === "") {
					showMenu(dom, domMenu, "notSpecified");
					btnSetting.onclick = () => {
						M.script.setting.showSetting("layout", "a1111Models");
					}
					return;
				}

				showMenu(dom, domMenu, "loading");
				const excludeDirs = [
					"node_modules",
					".git",
					"cache",
					"venv",
					".venv",
					"extensions",
					"ldm_patched",
					"modules",
					"repositories",
					"python",
					"outputs",
				];
				const loraResource = await WebAPI.getA1111LoraResource(a1111Models.split("\n"), [name], excludeDirs);
				if (previewRevision !== this.previewRevision) return;
				const files = loraResource[name].sort();

				// 找不到檔案
				if (files.length === 0) {
					showMenu(dom, domMenu, "notFound");
					btnSearch.onclick = () => {
						const urlCivitai = `https://${M.config.settings.layout.civitaiResourcesDomain}/search/models?query=${name}`;
						WV_RunApp.OpenUrl(urlCivitai);
					}
					return;
				}

				// 取出預覽圖
				const ext = [".jpg", ".png", "webp", ".avif", ".bmp", ".gif", ".mp4", ".webm"];
				let img = files.find(x => ext.some(y =>
					x.toLowerCase().endsWith(y) &&
					x.toLowerCase().endsWith(".preview." + y) === false));
				// 優先取出非 preview 的圖片
				if (img === undefined) {
					img = files.find(x => ext.some(y => x.toLowerCase().endsWith(y)));
				}
				// 如果都沒有圖片，就取第一個檔案
				if (img === undefined) {
					img = files[0];
				}

				const imgUrl = WebAPI.Img.fileIcon(img);
				const previewImage = document.createElement("img");
				previewImage.alt = "";
				previewImage.hidden = true;
				previewImage.addEventListener("load", () => {
					if (previewRevision !== this.previewRevision) return;
					domImg.style.backgroundImage = `url(${imgUrl.replace(/\(/g, "\\(").replace(/\)/g, "\\)")})`;
				}, { once: true });
				previewImage.addEventListener("error", () => {
					if (previewRevision !== this.previewRevision) return;
					domImg.classList.add("is-icon-error");
					domImg.innerHTML = SvgList["document_dismiss_20_regular.svg"];
				}, { once: true });
				domImg.appendChild(previewImage);
				M.imageRequestLimiter.addRequest(previewImage, imgUrl);

				// 避免重複註冊
				if (domImg.getAttribute("data-path") === null) {
					Lib.addEventDblclick(domImg, () => {
						const path = domImg.getAttribute("data-path");
						if (path !== null) M.script.open.openNewWindow(path);
					});
				}
				domImg.setAttribute("data-path", img);
				domImg.setAttribute("role", "button");
				const ariaLabelValues = { v: Lib.getFileName(img) };
				domImg.setAttribute("i18n", "script.doubleClickOpenNewWindow");
				domImg.setAttribute("i18n-v", JSON.stringify(ariaLabelValues));
				domImg.setAttribute("aria-label", M.i18n.t("script.doubleClickOpenNewWindow", ariaLabelValues));

				// 取得 .json
				const jsonPath = files.find(x => x.toLowerCase().endsWith(".json"));
				if (jsonPath !== undefined) {
					try {

						const json = JSON.parse(await WebAPI.getText(jsonPath));
						if (previewRevision !== this.previewRevision) return;

						const jsonKeys = Object.keys(json);

						for (let i = 0; i < jsonKeys.length; i++) {
							const key = jsonKeys[i];
							let value = json[key];

							if (typeof value === "string") {
								if (value === "" || value === "Unknown") {
									continue;
								}
								value = value.trim();
							}
							else if (typeof value === "object") {
								value = Lib.jsonStrFormat(value).jsonFormat;
							} else {
								continue;
							}

							const infoDiv = Lib.newDom(
								`<div class="loraBox-item">
									<div class="loraBox-title"></div>
									<div class="loraBox-text"></div>
								</div>`);
							infoDiv.querySelector(".loraBox-title")!.innerHTML = Lib.escape(key);
							infoDiv.querySelector(".loraBox-text")!.innerHTML = Lib.escape(value).replace(/\n/g, "<br>");
							domInfo.appendChild(infoDiv);
						}
					} catch (e) {
						console.warn("Lora json 解析失敗", e);
					}
				}

				if (previewRevision !== this.previewRevision) return;

				// 如果有 *.civitai.info
				const civitaiInfoPath = files.find(x => x.toLowerCase().endsWith(".civitai.info"));
				if (civitaiInfoPath !== undefined) {
					btnCivitai.style.display = "";
					btnCivitai.onclick = async () => {
						const civitaiUrl = await civitaiInfoToUrl(M, civitaiInfoPath, null);
						if (civitaiUrl !== null)
							WV_RunApp.OpenUrl(civitaiUrl);
						else
							Toast.show("civitai.info Error", 1000 * 3); // Civitai info 解析失敗
					}

				} else {
					btnCivitai.style.display = "none";
				}

				btnFile.onclick = () => {
					domMenuFileBody.innerHTML = "";

					// 複製路徑
					files.forEach(filePath => {
						const text = `<span>${M.i18n.t("menu.copyFilePath")}: </span>` +
							"<b>" + Lib.getFileName(filePath).substring(name.length) + "</b>";
						const dom = Lib.newDom(
							`<div class="menu-hor-item" role="button">
								<div class="menu-hor-icon"></div>
								<div class="menu-hor-txt">${text}</div>
							</div>`);
						dom.onclick = async () => {
							await WV_System.SetClipboard_Text(filePath);
							Toast.show(M.i18n.t("msg.copyFilePath"), 1000 * 3); // 已將「檔案路徑」複製至剪貼簿
							M.script.menu.close(domMenuFile);
						}
						domMenuFileBody.appendChild(dom);
					});

					// 水平線
					domMenuFileBody.appendChild(Lib.newDom(`<div class="menu-hor-hr"></div>`));

					// 在檔案總管中顯示
					files.forEach(filePath => {
						const text = `<span>${M.i18n.t("menu.revealInFileExplorer")}: </span>` +
							"<b>" + Lib.getFileName(filePath).substring(name.length) + "</b>";
						const dom = Lib.newDom(`
							<div class="menu-hor-item" role="button">
								<div class="menu-hor-icon"></div>
								<div class="menu-hor-txt">${text}</div>
							</div>
						`);
						dom.onclick = async () => {
							M.script.open.revealInFileExplorer(filePath);
							M.script.menu.close(domMenuFile);
						}
						domMenuFileBody.appendChild(dom);
					});

					M.menu.openAtButton(domMenuFile, btnFile as HTMLElement, "active", "leftOrRight");
				}

				showMenu(dom, domMenu, "main");
			});
		})
		_domTabContentInfo.appendChild(itemDom);
	}

}
