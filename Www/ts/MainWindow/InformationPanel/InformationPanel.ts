import { InformationPanelLoadLifecycle } from "./InformationPanelLoadLifecycle";
import { InformationPanelLora } from "./InformationPanelLora";
import { InformationPanelRelated } from "./InformationPanelRelated";
import { InformationPanelInfo } from "./InformationPanelInfo";
import { MainWindow } from "../MainWindow";
import { Dragbar } from "../Dragbar";
import { TiefseeScroll } from "../../TiefseeScroll";
import { Lib } from "../../Lib";

export class InformationPanel {

	public init;
	public setEnabled;
	public setRelatedFilesEnabled;
	public setHide;
	public setItemWidth;
	public setHorizontal;
	public setMapProvider;
	public updateVideoDuration: (duration: number) => void;
	public updateFileWatcher;
	public dragbar;

	constructor(M: MainWindow) {

		this.init = init;
		this.setEnabled = setEnabled;
		this.setRelatedFilesEnabled = setRelatedFilesEnabled;
		this.setHide = setHide;
		this.setItemWidth = setItemWidth;
		this.setHorizontal = setHorizontal;

		const _domMainExif = document.getElementById("mainExif") as HTMLElement;
		const _domDragbarMainFileList = document.getElementById("dragbar-mainExif") as HTMLElement; // 拖曳條

		const _domTabBtns = _domMainExif.querySelector(".js-tabBtns") as HTMLElement;
		const _domTabBtnInfo = _domMainExif.querySelector(".js-tabBtn-info") as HTMLElement;
		const _domTabBtnRelated = _domMainExif.querySelector(".js-tabBtn-related") as HTMLElement;
		const _domTabContentInfo = _domMainExif.querySelector(".js-tabContent-info") as HTMLElement;
		const _domTabContentRelated = _domMainExif.querySelector(".js-tabContent-related") as HTMLElement;

		// 避免滑鼠超出邊界而觸發全選
		Lib.controlTextSelection(_domTabContentInfo);
		Lib.controlTextSelection(_domTabContentRelated);

		var _fileInfo2: FileInfo2;
		let _collapseContentId = 0;

		var _isEnabled = true; // 啟用 檔案預覽視窗

		/** 頁籤的類型 */
		const TabType = {
			/** 資訊 */
			info: "info",
			/** 相關檔案 */
			related: "related"
		}
		/** 當前頁籤的類型 */
		var _tabType = TabType.info;

		const lifecycle = new InformationPanelLoadLifecycle();
		const relatedFiles = new InformationPanelRelated(M, _domTabContentRelated, () => ++_collapseContentId);
		this.updateFileWatcher = (data: FileWatcherData) => relatedFiles.updateFileWatcher(data);
		const lora = new InformationPanelLora(M, _domTabContentInfo);
		const info = new InformationPanelInfo(M, _domTabContentInfo, () => ++_collapseContentId, lora);
		this.updateVideoDuration = (duration: number) => info.updateVideoDuration(duration);
		this.setMapProvider = (provider: Parameters<InformationPanelInfo["setMapProvider"]>[0]) => info.setMapProvider(provider);

		/** 更新面板時先淘汰舊工作，再把同一個檔案快照交給目前頁籤。 */
		function refresh(noCheckPath = false) {
			lifecycle.invalidate();
			const tab = _tabType === TabType.related ? "related" : "info";
			const canLoad = _isEnabled && _fileInfo2 !== undefined && !(tab === "related" && M.fileLoad.getIsArchiveMode());
			const load = canLoad ? lifecycle.begin(_fileInfo2, tab, noCheckPath, () => M.fileLoad.getFilePath()) : null;
			info.loadInfo(load?.tab === "info" ? load : null);
			relatedFiles.loadRelated(load?.tab === "related" ? load : null);
		}

		// 在工具列滾動時，進行水平移動
		_domTabBtns.addEventListener("wheel", (e: WheelEvent) => {

			let scrollLeft = _domTabBtns.scrollLeft;
			let deltaY = e.deltaY; // 上下滾動的量

			if (deltaY > 0) { // 往右
				_domTabBtns.scroll(scrollLeft + 20, 0);
			}
			if (deltaY < 0) { // 往左
				_domTabBtns.scroll(scrollLeft - 20, 0);
			}
		}, false);

		new TiefseeScroll().initGeneral(_domTabBtns, "x"); // 滾動條元件

		_domTabBtnInfo.addEventListener("click", () => {
			setTab(TabType.info);
			if (_fileInfo2 !== undefined) {
				refresh();
			}
		})
		_domTabBtnRelated.addEventListener("click", () => {
			setTab(TabType.related);
			if (_fileInfo2 !== undefined) {
				refresh();
			}
		})
		function setTab(type: string) {

			if (type === TabType.related) {
				_tabType = TabType.related;
				_domTabBtnInfo.setAttribute("active", "");
				_domTabBtnRelated.setAttribute("active", "true");
				_domTabBtnInfo.setAttribute("aria-selected", "false");
				_domTabBtnRelated.setAttribute("aria-selected", "true");
				_domTabContentInfo.style.display = "none";
				_domTabContentRelated.style.display = "";
			} else {
				_tabType = TabType.info;
				_domTabBtnInfo.setAttribute("active", "true");
				_domTabBtnRelated.setAttribute("active", "");
				_domTabBtnInfo.setAttribute("aria-selected", "true");
				_domTabBtnRelated.setAttribute("aria-selected", "false");
				_domTabContentInfo.style.display = "";
				_domTabContentRelated.style.display = "none";
			}

			M.config.settings.layout.mainExifTabs = _tabType;
		}

		// 拖曳改變 size
		const _dragbar = this.dragbar = new Dragbar();
		_dragbar.init("left", _domMainExif, _domDragbarMainFileList);
		// 拖曳開始
		_dragbar.setEventStart(() => { })
		// 拖曳
		_dragbar.setEventMove((val: number) => {
			if (val < 10) { // 小於10的話就暫時隱藏
				_domMainExif.style.opacity = "0";
				_dragbar.setDragbarPosition(0);
			} else {
				_domMainExif.style.opacity = "1";
				setItemWidth(val);
			}
		})
		// 拖曳 結束
		_dragbar.setEventEnd((val: number) => {
			if (val < 10) { // 小於10的話，關閉檔案預覽視窗
				setEnabled(false);
			}
		})

		/**
		 * 暫時隱藏(不影響設定值，強制隱藏
		 */
		function setHide(val: boolean) {
			if (val) {
				_domMainExif.setAttribute("hide", "true");
				_dragbar.setEnabled(false);
			} else {
				_domMainExif.setAttribute("hide", "");
				_dragbar.setEnabled(M.config.settings.layout.mainExifEnabled);
			}
		}

		/**
		 * 啟用 或 關閉
		 */
		function setEnabled(val: boolean) {

			if (val) {
				_domMainExif.setAttribute("active", "true");

				// 讀取上次的設定
				_tabType = M.config.settings.layout.mainExifTabs;
				setTab(_tabType);

			} else {
				_domMainExif.setAttribute("active", "");
			}

			M.config.settings.layout.mainExifEnabled = val;
			_dragbar.setEnabled(val);
			_domMainExif.style.opacity = "1";

			if (_isEnabled === val) { return; }
			_isEnabled = val;

			refresh();
		}

		/**
		 * 設定是否顯示 相關檔案
		 */
		function setRelatedFilesEnabled(val: boolean) {
			if (val && M.fileLoad.getIsArchiveMode() === false) {
				_domTabBtns.setAttribute("active", "true");
			} else {
				_domTabBtns.setAttribute("active", "false");
				if (_tabType === TabType.related) {
					setTab(TabType.info);
					refresh();
				}
			}
		}

		/**
		 * 設定 size
		 * @param val
		 */
		function setItemWidth(val: number) {

			let valMin = 150;
			let valMax = 400;
			if (val <= valMin) { val = valMin; }
			if (val >= valMax) { val = valMax; }

			M.config.settings.layout.mainExifShowWidth = val;

			// var cssRoot = document.body;
			// cssRoot.style.setProperty("--mainExif-width", val + "px");
			_domMainExif.style.width = val + "px";
			_dragbar.setDragbarPosition(val);
		}

		/**
		 * 初始化
		 * @param _fileInfo2
		 * @param noCheckPath true=不在載入完成後檢查是否已經切換到其他檔案
		 */
		function init(fileInfo2: FileInfo2, noCheckPath = false) {
			_fileInfo2 = fileInfo2;
			// archive entry 沒有實體同層資料夾，相關檔案 tab 不應把 logical path
			// 當成 Windows 路徑送給 getRelatedFileList；資訊 tab 仍可讀取 materialized entry。
			if (M.fileLoad.getIsArchiveMode()) {
				_domTabBtnRelated.style.display = "none";
				if (_tabType === TabType.related) {
					setTab(TabType.info);
				}
			} else {
				_domTabBtnRelated.style.display = "";
			}
			refresh(noCheckPath);
		}

		/**
		 * 設定 「寬度足夠時，橫向排列」
		 */
		function setHorizontal(val: boolean) {
			if (val) {
				_domMainExif.classList.add("mainExif--horizontal");
			} else {
				_domMainExif.classList.remove("mainExif--horizontal");
			}
		}

	}
}
