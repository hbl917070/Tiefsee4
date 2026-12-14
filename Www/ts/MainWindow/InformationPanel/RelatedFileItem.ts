import { MainWindow } from "../MainWindow";
import { Lib } from "../../Lib";
import { Toast } from "../../Toast";
import { WebAPI } from "../../WebAPI";
import { AiParsingUtility } from "../AiParsingUtility/AiParsingUtility";
import { setImageErrorFallback } from "../ImageFallback";
import { getItemDom } from "./InformationPanelItem";
import { civitaiInfoToUrl } from "./CivitaiInfoUrl";

/** 建立相關檔案項目及其操作。 */
export class RelatedFileItem {
	constructor(private readonly mainWindow: MainWindow, private readonly nextCollapseId: () => number) { }

	queueImage(domBox: HTMLElement) {
		const image = domBox.querySelector<HTMLImageElement>("img[data-request-url]");
		const url = image?.dataset.requestUrl;
		if (image === null || image === undefined || !url) return;
		delete image.dataset.requestUrl;
		setImageErrorFallback(image);
		this.mainWindow.imageRequestLimiter.addRequest(image, url);
	}

	/**
	 * 取得 相關檔案的 項目
	 * @param itemPath
	 * @param itemText
	 * @returns dom
	 */
	async create(itemPath: string, itemText: string | null, sourcePath: string) {
		const M = this.mainWindow;

		const name = Lib.getFileName(sourcePath);
		const itemName = Lib.getFileName(itemPath);

		function getText(text: string) {
			let ext = Lib.getExtension(itemPath);
			if (ext === ".json" || ext === ".info") {
				text = Lib.jsonStrFormat(text).jsonFormat;
			}
			return Lib.escape(text);
		}

		// 外框物件
		const domBox = Lib.newDom(
			`<div class="mainExifRelatedBox" data-menu="file">
			</div>`);
		domBox.setAttribute("data-path", itemPath);
		// domTabContentRelated.appendChild(domBox);

		// 標題物件
		let title = itemName.substring(name.split(".")[0].length);
		let domTitle = Lib.newDom(
			`<div class="mainExifRelatedTitle collapse-title">
				<span role="button">${Lib.escape(title)}</span>
				<div class="mainExifRelatedTitleBtnList"></div>
			</div>`);
		domBox.appendChild(domTitle);

		const btnList = domTitle.querySelector(".mainExifRelatedTitleBtnList") as HTMLElement;

		// 內容物件
		let domContent: HTMLElement;
		if (itemText !== null) {

			let text = itemText;

			if (title.toLowerCase().endsWith(".txt")
				&& (
					text.includes("Negative prompt: ")  // 負面提示
					|| text.includes("Steps: ") // 其他參數
				)
			) { // 如果是 SDwebUI 的 info

				domContent = Lib.newDom(
					`<div class="mainExifRelatedContent collapse-content">
						<div class="mainExifList">
						</div>
					</div>`);
				let domContentList = domContent.querySelector(".mainExifList") as HTMLElement;
				AiParsingUtility.getA1111(text).forEach(item => {
					domContentList.appendChild(getItemDom(M, { name: item.title, value: item.text }));
				});
			} else { // 一般的文字檔

				domContent = Lib.newDom(
					`<div class="mainExifRelatedContent collapse-content">
						<div class="mainExifRelatedText">
							<span>${getText(itemText)}</span>
						</div>
					</div>`);

			}

			// 按鈕 - civitai
			if (title.toLowerCase().endsWith(".civitai.info")) {
				const civitaiUrl = await civitaiInfoToUrl(M, null, text);
				if (civitaiUrl !== null) {
					let btnCivitai = Lib.newDom(`<div class="mainExifRelatedTitleBtn" role="button" title="Civitai">${SvgList["civitai.svg"]}</div>`)
					btnList.appendChild(btnCivitai);
					btnCivitai.addEventListener("click", async () => {
						WV_RunApp.OpenUrl(civitaiUrl);
					})
				}
			}

			// 按鈕 - 編輯
			let btnEdit = Lib.newDom(`<div class="mainExifRelatedTitleBtn" role="button" title="${M.i18n.t("menu.edit")}">${SvgList["edit_20_regular.svg"]}</div>`)
			btnList.appendChild(btnEdit);
			btnEdit.addEventListener("click", async () => {
				M.textEditor.show(domBox.getAttribute("data-path"));
				M.textEditor.setOnSave(async (t: string) => { // 儲存時更新面板裡面的文字
					let newItemDom = await this.create(itemPath, t, sourcePath);
					domBox.insertAdjacentElement("afterend", newItemDom);
					this.queueImage(newItemDom);
					domBox.remove();
				});
			})

			// 按鈕 - 複製
			let btnCoyp = Lib.newDom(`<div class="mainExifRelatedTitleBtn" role="button" title="${M.i18n.t("menu.copy")}" aria-label="${M.i18n.t("menu.copy")}" i18n="menu.copy">${SvgList["copy_20_regular.svg"]}</div>`)
			btnList.appendChild(btnCoyp);
			btnCoyp.addEventListener("click", async () => {
				await WV_System.SetClipboard_Text(itemText ?? "");
				Toast.show(M.i18n.t("msg.copyExif", { v: title }), 1000 * 3); // 已將「.txt」複製至剪貼簿
			})

		} else {

			// 取得圖片網址
			const imgData = await M.script.img.getImgData(await WebAPI.getFileInfo2(itemPath));
			const arUrl = imgData.arUrl;
			const imageWidth = imgData.width;
			let imgUrl = arUrl[0].url;
			for (let i = arUrl.length - 1; i >= 0; i--) {
				if (imageWidth * arUrl[i].scale >= 400) {
					imgUrl = arUrl[i].url;
					break;
				}
			}

			domContent = Lib.newDom(
				`<div class="mainExifRelatedContent collapse-content">
					<div class="mainExifRelatedImg">
						<img src="./img/transparent.svg" data-request-url="${Lib.escape(imgUrl)}" fetchpriority="low"/>
					</div>
				</div>`);

			// 快速拖曳
			Lib.addDragThresholdListener(domContent, 5, () => {
				let path = domBox.getAttribute("data-path");
				if (path !== null) {
					M.script.file.dragDropFile(path);
				}
			});

			// 雙擊左鍵
			Lib.addEventDblclick(domContent, async (e: MouseEvent) => { // 圖片物件
				let path = domBox.getAttribute("data-path");
				if (path !== null) {
					M.fileLoad.loadFile(path);
				}
			});

		}
		domBox.appendChild(domContent);

		// 初始化 折疊面板
		let open = M.config.settings.layout.mainExifCollapse[title]; // 從設定讀取折疊狀態
		if (open === undefined) { open = true; } // 不存在就預設為開
		Lib.collapse(domBox, "init-" + open); // 不使用動畫直接初始化狀態
		const domTitleButton = domTitle.querySelector("span") as HTMLElement;
		domContent.id = `mainExif-collapse-content-${this.nextCollapseId()}`;
		domTitleButton.setAttribute("aria-expanded", String(open));
		domTitleButton.setAttribute("aria-controls", domContent.id);
		domTitle.addEventListener("click", (e) => {

			// 如果是右上角的按鈕，則不處理
			const target = e.target as HTMLElement;
			if (target !== null && target.classList.contains("mainExifRelatedTitleBtn")) {
				return;
			}

			Lib.collapse(domBox, "toggle", (type) => { //切換折疊狀態
				domTitleButton.setAttribute("aria-expanded", String(type));

				M.config.settings.layout.mainExifCollapse[title] = type; //更改狀態後，儲存折疊狀態
			});
		})

		return domBox;
	}


}
