import { MainWindow } from "../MainWindow";
import { DbStoreName } from "../IndexedDBManager";
import { Lib } from "../../Lib";

/** 建立資訊頁的折疊區塊，並管理其儲存的展開狀態。 */
export class InformationPanelCollapse {
	constructor(private readonly mainWindow: MainWindow, private readonly nextId: () => number) { }

	/**
	 * 折疊面板的 dom
	 * @param title 標題
	 * @param type 初始狀態
	 * @param key 儲存設定值的key
	 */
	async create(title: string, type: boolean, key?: string, funcChange?: (type: boolean) => void) {

		// 外框物件
		const domBox = Lib.newDom(
			`<div class="mainExifRelatedBox">
			</div>`);

		// 標題物件
		const domTitle = Lib.newDom(
			`<div class="mainExifRelatedTitle collapse-title">
				<span role="button">${Lib.escape(title)}</span>
				<div class="mainExifRelatedTitleBtnList"></div>
			</div>`);
		domBox.appendChild(domTitle);

		// 內容物件
		const domContent: HTMLElement = Lib.newDom(
			`<div class="mainExifRelatedContent collapse-content">
				<div class="mainExifList">
				</div>
			</div>`);
		const domContentList = domContent.querySelector(".mainExifList") as HTMLElement;
		domBox.appendChild(domContent);

		// 從設定讀取折疊狀態
		let open;
		// 從 db 讀取折疊狀態
		if (key !== undefined) {
			let dbCollapse = await this.mainWindow.db?.getData(DbStoreName.infoPanelCollapse, key);
			if (dbCollapse !== undefined) { open = dbCollapse.collapse; }
		}
		if (open === undefined) {
			open = type;
		}

		// 初始化 折疊面板
		Lib.collapse(domBox, "init-" + open); // 不使用動畫直接初始化狀態
		const domTitleButton = domTitle.querySelector("span") as HTMLElement;
		domContent.id = `mainExif-collapse-content-${this.nextId()}`;
		domTitleButton.setAttribute("aria-expanded", String(open));
		domTitleButton.setAttribute("aria-controls", domContent.id);
		domTitle.addEventListener("click", (e) => {
			// 如果是右上角的按鈕，則不處理
			const target = e.target as HTMLElement;
			if (target !== null && target.classList.contains("mainExifRelatedTitleBtn")) {
				return;
			}
			Lib.collapse(domBox, "toggle", async (type) => {
				domTitleButton.setAttribute("aria-expanded", String(type));
				if (key !== undefined) {
					funcChange?.(type);
					// 更改狀態後，儲存折疊狀態
					await this.mainWindow.db?.saveData(DbStoreName.infoPanelCollapse, { id: key, collapse: type });
				}
			}); // 切換折疊狀態
		});

		return {
			domBox: domBox,
			domTitle: domTitle,
			domContent: domContentList,
		};
	}

}
