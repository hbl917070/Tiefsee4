import { MainWindow } from "../MainWindow";
import { Lib } from "../../Lib";
import { GpsMapProvider, formatGpsCoordinates, isGpsMapDatumSupported, getGpsMapUrl } from "./InformationPanelGps";

/** 顯示 GPS 位置，並在地圖來源變更時更新現有項目。 */
export class InformationPanelMap {
	constructor(private readonly mainWindow: MainWindow, private readonly container: HTMLElement) { }

	/** 設定 GPS 地圖來源，同時更新目前顯示的地圖 */
	setProvider(provider: GpsMapProvider) {
		const mapItems = this.container.querySelectorAll<HTMLElement>(".mainExifGpsItem");
		mapItems.forEach(mapItem => {
			const latitude = Number(mapItem.dataset.latitude);
			const longitude = Number(mapItem.dataset.longitude);
			if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
				this.render(mapItem, latitude, longitude, provider, mapItem.dataset.gpsMapDatum ?? "");
			}
		});
	}

	render(mapItem: HTMLElement, latitude: number, longitude: number, provider: GpsMapProvider, datum: string) {
		const content = mapItem.querySelector(".mainExifValue") as HTMLElement;
		const approximate = mapItem.dataset.gpsApproximate === "true";
		const createWarning = () => {
			const notice = Lib.newDom(`<div class="mainExifGpsWarning" tabindex="0" title="" aria-label="" i18n="sw.informationPanel.gpsApproximateDetail"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2 1.5 17h17L10 2Zm0 4v5.5m0 2.5v.2" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg><span i18n="sw.informationPanel.gpsApproximate"></span></div>`);
			const detail = this.mainWindow.i18n.t("sw.informationPanel.gpsApproximateDetail");
			notice.title = detail;
			notice.setAttribute("aria-label", detail);
			(notice.querySelector("span") as HTMLElement).textContent = this.mainWindow.i18n.t("sw.informationPanel.gpsApproximate");
			return notice;
		}

		if (provider === "none" || !isGpsMapDatumSupported(datum)) {
			mapItem.classList.remove("mainExifMapItem", "mainExifMapItem--map");
			content.setAttribute("i18n", "");
			if (approximate) {
				content.replaceChildren(createWarning());
			} else {
				const coordinates = formatGpsCoordinates(latitude, longitude);
				if (content.textContent !== coordinates) { content.textContent = coordinates; }
			}
			return;
		}

		const mapUrl = getGpsMapUrl(latitude, longitude, provider);
		if (content.querySelector<HTMLIFrameElement>(".mainExifMapIframe")?.src === mapUrl) { return; }

		mapItem.classList.add("mainExifMapItem", "mainExifMapItem--map");
		content.setAttribute("i18n", "");
		content.replaceChildren();
		const mapContainer = document.createElement("div");
		mapContainer.className = "mainExifMap";
		const mapIframe = document.createElement("iframe");
		mapIframe.className = "mainExifMapIframe";
		mapIframe.setAttribute("credentialless", "");
		mapIframe.setAttribute("loading", "lazy");
		mapIframe.title = this.mainWindow.i18n.t("sw.informationPanel.gpsLocation");
		mapIframe.setAttribute("i18n", "sw.informationPanel.gpsLocation");
		mapIframe.src = mapUrl;
		mapContainer.appendChild(mapIframe);
		content.appendChild(mapContainer);
		if (approximate) {
			content.appendChild(createWarning());
		}
	}

}
