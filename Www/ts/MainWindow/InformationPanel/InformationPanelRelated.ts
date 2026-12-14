import { InformationPanelLoad } from "./InformationPanelLoadLifecycle";
import { RelatedFileItem } from "./RelatedFileItem";
import { MainWindow } from "../MainWindow";
import { Lib } from "../../Lib";
import { WebAPI } from "../../WebAPI";

export class InformationPanelRelated {
	private readonly items: RelatedFileItem;
	private activeLoad: InformationPanelLoad | null = null;
	private readonly fileRevisions = new Map<string, number>();
	private readonly relatedFileExtList = ["txt", "json", "xml", "info", "ini", "config"];

	constructor(
		private readonly M: MainWindow,
		private readonly container: HTMLElement,
		nextCollapseId: () => number,
	) {
		this.items = new RelatedFileItem(M, nextCollapseId);
	}

	/**
	 * 讀取 相關檔案(於初始化後呼叫)
	 */
	public async loadRelated(load: InformationPanelLoad | null) {
		this.activeLoad = load;
		this.fileRevisions.clear();
		if (load === null) { return; }

		this.container.innerHTML = "";
		if (load.file.Type === "none") { return; }

		const path = load.file.FullPath;
		const json = await WebAPI.getRelatedFileList(path, this.relatedFileExtList);
		if (!load.isCurrent()) { return; }
		const isCurrent = () => load.isCurrent();
		for (let i = 0; i < json.length; i++) {
			const item = json[i];
			const itemPath = item.path;
			const itemText = item.text;
			const domBox = await this.items.create(itemPath, itemText, path);
			if (!isCurrent()) { return; }
			const itemKey = itemPath.toLowerCase();
			// 載入開始時已清空版本表；有紀錄表示這個檔案在載入期間發生變更。
			if (this.fileRevisions.has(itemKey)) { continue; }
			if (this.findRelatedBox(itemPath)) { continue; }
			this.container.appendChild(domBox);
			this.items.queueImage(domBox);
		}

		if (!this.container.querySelector(".mainExifRelatedBox")) {
			const btnNew = await this.getRelatedBtnAdd(load.file.FullPath)
			if (isCurrent() && !this.container.querySelector(".mainExifRelatedBox, .mainExifRelatedBtnAdd")) this.container.appendChild(btnNew);
		}
	}

	/**
	 * 取得 相關檔案的 新增按鈕
	 * @returns dom
	 */
	private async getRelatedBtnAdd(path: string) {
		const btnNew = Lib.newDom(
			`<div class="mainExifRelatedBtnAdd" i18n="menu.new" role="button">
				${this.M.i18n.t("menu.new")}
			</div>`);

		btnNew.addEventListener("click", async () => {
			const dirPath = Lib.getDirectoryName(path);
			if (dirPath === null) { return; }
			// let pathF = Lib.GetExtension(path).split(".")[0];
			let txtName = Lib.getFileName(path).split(".")[0] + ".txt";
			let txtPath = Lib.combine([dirPath, txtName]);
			if (await WV_File.Exists(txtPath) === true) { // 如果檔案已經存在
				txtName = Lib.getFileName(path).split(".")[0] + ".1.txt";
				txtPath = Lib.combine([dirPath, txtName]);
			}
			this.M.textEditor.show(txtPath);
			this.M.textEditor.setOnSave(async (text: string) => {
				this.M.textEditor.close();
				btnNew.remove();
			})
		})
		return btnNew;
	}

	// 取得要操作的dom，null 表示不存在此
	private findRelatedBox(path: string) {
		path = path.toLowerCase();
		let arContentRelated = this.container.querySelectorAll(".mainExifRelatedBox");
		for (let i = 0; i < arContentRelated.length; i++) {
			const item = arContentRelated[i];
			let dataPath = item.getAttribute("data-path");
			if (dataPath !== null) {
				if (dataPath.toLowerCase() === path) {
					return item;
				}
			}
		}
		return null;
	}

	/**
	 * 檔案被修改時呼叫
	 */
	public async updateFileWatcher(fileWatcherData: FileWatcherData) {
		const load = this.activeLoad;
		if (load === null || !load.isCurrent()) { return; }
		if (fileWatcherData.ChangeType === "changed") { return; }
		const key = fileWatcherData.FullPath.toLowerCase();
		const version = (this.fileRevisions.get(key) ?? 0) + 1;
		this.fileRevisions.set(key, version);
		if (fileWatcherData.OldFullPath) {
			const oldKey = fileWatcherData.OldFullPath.toLowerCase();
			if (oldKey !== key) {
				this.fileRevisions.set(oldKey, (this.fileRevisions.get(oldKey) ?? 0) + 1);
			}
		}
		const isCurrent = () => load.isCurrent() && this.fileRevisions.get(key) === version;

		// 取得標題，null 表示不是相關檔案，例如 .min.js
		const getTitle = () => {
			let name = Lib.getFileName(load.file.FullPath); // 目前檔案的檔名
			let itemName = Lib.getFileName(fileWatcherData.FullPath);
			let nameF = name.split(".")[0]; // 取得檔名第一個.之前的部分
			let itemNameF = itemName.split(".")[0];

			if (nameF.toLowerCase() === itemNameF.toLowerCase()) { // 檔名與原先檔名一樣
				let title = itemName.substring(nameF.length);
				return title;
			}
			return null;
		}

		let changeType = fileWatcherData.ChangeType;

		if (changeType === "deleted") {
			let relatedBox = this.findRelatedBox(fileWatcherData.FullPath);
			if (relatedBox === null) { return; }
			relatedBox.remove();

			// 如果沒有其他檔案，就顯示 新增按鈕
			if (this.container.querySelectorAll(".mainExifRelatedBox").length === 0) {
				let btnNew = await this.getRelatedBtnAdd(load.file.FullPath)
				if (isCurrent() && !this.container.querySelector(".mainExifRelatedBox, .mainExifRelatedBtnAdd")) this.container.appendChild(btnNew);
			}
		}

		else if (changeType === "renamed") {
			let relatedBox = this.findRelatedBox(fileWatcherData.OldFullPath);
			if (relatedBox !== null) {

				relatedBox.setAttribute("data-path", fileWatcherData.FullPath);

				let relatedTitle = relatedBox.querySelector(".mainExifRelatedTitle span") as HTMLElement;
				if (relatedTitle !== null) {
					let title = getTitle(); // 取得新標題
					if (title !== null) {
						relatedTitle.innerText = Lib.escape(title);
					} else { // 取得標題失敗表示不是相關檔案，則移除舊項目
						relatedBox.remove();

						// 如果沒有其他檔案，就顯示 新增按鈕
						if (this.container.querySelectorAll(".mainExifRelatedBox").length === 0) {
							let btnNew = await this.getRelatedBtnAdd(load.file.FullPath)
							if (isCurrent() && !this.container.querySelector(".mainExifRelatedBox, .mainExifRelatedBtnAdd")) this.container.appendChild(btnNew);
						}
					}
				}

			} else {
				changeType = "created"; // 如果更改檔名後是不存在於列表的項目，就視為新增
			}

		}


		if (changeType === "created") {

			let title = getTitle();
			if (title !== null) {
				let path = fileWatcherData.FullPath;
				let ext = Lib.getExtension(path).replace(".", "");
				let text = null;
				if (this.relatedFileExtList.includes(ext)) {
					text = await WV_File.GetText(path);
				}
				if (!isCurrent()) { return; }
				let domBox = await this.items.create(path, text, load.file.FullPath);
				if (!isCurrent() || this.findRelatedBox(path)) { return; }
				this.container.appendChild(domBox);
				this.items.queueImage(domBox);

				// 新增檔案後就隱藏 新增按鈕
				let btnNew = this.container.querySelector(".mainExifRelatedBtnAdd");
				if (btnNew !== null) {
					btnNew.remove();
				}

			}

		}
	}

}
