import { MainWindow } from "../MainWindow";
import { Lib } from "../../Lib";
import { Toast } from "../../Toast";

/**
 * exif 項目的 dom
 */
export function getItemDom(M: MainWindow, data: {
	name: string;
	value: string | HTMLElement;
	nameI18n?: string;
	valueI18n?: string;
	isEscape?: boolean;
	copyText?: string;
}) {

	let name = data.name;
	let value = data.value;
	let nameI18n = data.nameI18n ?? "";
	let valueI18n = data.valueI18n ?? "";
	let isEscape = data.isEscape ?? true;
	let copyText = data.copyText ?? value.toString();

	if (name === undefined || name === null) { name = ""; }
	if (value === undefined || value === null) { value = ""; }

	name = name.toString();
	name = Lib.escape(name); // 移除可能破壞html的跳脫符號

	// 如果是 value 是 dom
	if (typeof value !== "string") {
		let div = Lib.newDom(
			`<div class="mainExifItem">
				<div class="mainExifName" i18n="${nameI18n}">${name}</div>
				<div class="mainExifValue"></div>
			</div>`
		);
		let divValue = div.querySelector(".mainExifValue") as HTMLElement;
		divValue.appendChild(value);
		return div;
	}

	value = value.toString();
	if (isEscape)
		value = Lib.escape(value);

	const div = Lib.newDom(
		`<div class="mainExifItem">
			<div class="mainExifName" i18n="${nameI18n}">${name}</div>
			<div class="mainExifValue" i18n="${valueI18n}">${value}</div>
			<div class="mainExifBtns">
				<div class="btn mainExifBtnExpand" role="button" title="${M.i18n.t("menu.expand")}" aria-label="${M.i18n.t("menu.expand")}" i18n="menu.expand">${SvgList["chevron_up_down_20_regular.svg"]}</div>
				<div class="btn mainExifBtnCollapse" role="button" title="${M.i18n.t("menu.collapse")}" aria-label="${M.i18n.t("menu.collapse")}" i18n="menu.collapse">${SvgList["chevron_down_up_20_regular.svg"]}</div>
				<div class="btn mainExifBtnCopy" role="button" title="${M.i18n.t("menu.copy")}" aria-label="${M.i18n.t("menu.copy")}" i18n="menu.copy">${SvgList["copy_20_regular.svg"]}</div>
			</div>
		</div>`
	);
	div.setAttribute("data-copy-text", copyText);
	const divValue = div.querySelector(".mainExifValue") as HTMLElement;
	const btnCopy = div.querySelector(".mainExifBtnCopy") as HTMLElement; // 複製
	const btnExpand = div.querySelector(".mainExifBtnExpand") as HTMLElement; // 折疊
	const btnCollapse = div.querySelector(".mainExifBtnCollapse") as HTMLElement; // 折疊
	btnCopy.addEventListener("click", async () => { // 複製到剪貼簿
		await WV_System.SetClipboard_Text(copyText);
		Toast.show(M.i18n.t("msg.copyExif", { v: name }), 1000 * 3); // 已將「exifName」複製至剪貼簿
	});

	let type: "collapse" | "expand" = "collapse"; // 狀態 折疊|展開

	// 套用狀態
	function setType(t: "collapse" | "expand") {
		if (t === "collapse") { // 狀態是折疊，顯示展開按鈕
			type = "collapse";
			let lineClamp = divValue.scrollHeight > divValue.clientHeight; // 超出範圍，結尾顯示出「...」
			if (lineClamp) {
				btnExpand.style.display = "";
				btnCollapse.style.display = "none";
			} else {
				btnExpand.style.display = "none";
				btnCollapse.style.display = "none";
			}
		} else { // 狀態是展開，顯示折疊按鈕
			type = "expand";
			btnExpand.style.display = "none";
			btnCollapse.style.display = "";
		}
	}

	btnExpand.addEventListener("click", async () => { // 折疊
		divValue.style.webkitLineClamp = "9999"; // 最大顯示行數
		setType("expand");
	});

	btnCollapse.addEventListener("click", async () => { // 折疊
		divValue.style.webkitLineClamp = ""; // 沒有設定就會使用設定值
		setType("collapse");
	});

	div.addEventListener("mouseenter", async () => { // 滑鼠進入時
		setType(type);
	});

	return div;
}
