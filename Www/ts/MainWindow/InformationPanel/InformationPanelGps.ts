export type GpsMapProvider = "google" | "openstreetmap" | "amap" | "none";

/** XMP 標準座標，以及常見的非標準有理數文字（比照 ExifTool）。 */
export function parseXmpGpsCoordinate(value: string, axis: "latitude" | "longitude"): { value: number, approximate: boolean } | undefined {
	const text = value.trim();
	const limit = axis === "latitude" ? 90 : 180;
	const direction = axis === "latitude" ? "NS" : "EW";
	if (/^[+-]?\d+(?:\.\d+)?$/.test(text)) {
		const coordinate = Number(text);
		if (Number.isFinite(coordinate) && Math.abs(coordinate) <= limit)
			return { value: coordinate, approximate: !/^[+-]/.test(text) };
		return undefined;
	}
	const standard = text.match(/^([+-]?\d+(?:\.\d+)?)(?:\s*,\s*(\d+(?:\.\d+)?))?(?:\s*,\s*(\d+(?:\.\d+)?))?\s*([NSEW])$/i);
	if (standard && direction.includes(standard[4].toUpperCase())) {
		const degrees = Number(standard[1]), minutes = Number(standard[2] ?? 0), seconds = Number(standard[3] ?? 0);
		if (degrees < 0 || minutes >= 60 || seconds >= 60) { return undefined; }
		let coordinate = degrees + minutes / 60 + seconds / 3600;
		if (coordinate > limit) { return undefined; }
		if (/[SW]/i.test(standard[4])) { coordinate = -coordinate; }
		return { value: coordinate, approximate: false };
	}
	// 非標準的「度分秒各一個分數」：ExifTool 取前三個數字，缺方向時依正值推定 N/E。
	if (!/^[+-]?\d+\/\d+\s+[+-]?\d+\/\d+\s+[+-]?\d+\/\d+\s*[NSEW]?$/i.test(text)) { return undefined; }
	const suffix = text.match(/[NSEW]$/i)?.[0].toUpperCase();
	if (suffix && !direction.includes(suffix)) { return undefined; }
	const numbers = text.match(/[+-]?\d+/g)?.map(Number);
	if (!numbers || numbers.length < 3) { return undefined; }
	const [degrees, minutes, seconds] = numbers;
	if (degrees < 0 || minutes < 0 || minutes >= 60 || seconds < 0 || seconds >= 60) { return undefined; }
	let coordinate = degrees + minutes / 60 + seconds / 3600;
	if (coordinate > limit) { return undefined; }
	if (suffix === "S" || suffix === "W") { coordinate = -coordinate; }
	return { value: coordinate, approximate: true };
}

/** 將 EXIF 座標轉成十進位經緯度 */
export function parseGpsCoordinate(value: string, reference?: string): number | undefined {
	const parts = value.match(/-?\d+(?:\.\d+)?/g)?.map(Number);
	if (parts === undefined || parts.length === 0) { return undefined; }

	let coordinate = Math.abs(parts[0]);
	if (parts.length > 1) { coordinate += parts[1] / 60; }
	if (parts.length > 2) { coordinate += parts[2] / 3600; }
	if (parts[0] < 0) { coordinate *= -1; }

	const ref = reference?.trim().toUpperCase() ?? "";
	if (ref.startsWith("S") || ref.startsWith("W")) { coordinate = -Math.abs(coordinate); }
	return Number.isFinite(coordinate) && Math.abs(coordinate) <= 180 ? coordinate : undefined;
}

/** 格式化 GPS 座標供詳細資料面板顯示 */
export function formatGpsCoordinates(latitude: number, longitude: number): string {
	return `${Math.abs(latitude).toFixed(6)}° ${latitude < 0 ? "S" : "N"}, ${Math.abs(longitude).toFixed(6)}° ${longitude < 0 ? "W" : "E"}`;
}

/** EXIF 未指定 datum 時依常見 GPS 慣例視為 WGS-84；其他 datum 不用來定位地圖 */
export function isGpsMapDatumSupported(datum: string): boolean {
	const normalizedDatum = datum.toUpperCase().replace(/[^A-Z0-9]/g, "");
	return normalizedDatum === "" || normalizedDatum === "WGS84" || normalizedDatum === "WGS1984";
}

/** 將 GPS 常用的 WGS-84 座標轉成高德使用的 GCJ-02 座標 */
function wgs84ToGcj02(latitude: number, longitude: number): { latitude: number, longitude: number } {
	// 使用常見的 GCJ-02 轉換範圍矩形近似判斷；此矩形不是精確的國界多邊形。
	if (longitude < 72.004 || longitude > 137.8347 || latitude < 0.8293 || latitude > 55.8271) {
		return { latitude, longitude };
	}

	const pi = Math.PI;
	const semiMajorAxis = 6378245.0;
	const eccentricitySquared = 0.00669342162296594323;
	const x = longitude - 105.0;
	const y = latitude - 35.0;
	let latitudeOffset = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
	latitudeOffset += (20.0 * Math.sin(6.0 * x * pi) + 20.0 * Math.sin(2.0 * x * pi)) * 2.0 / 3.0;
	latitudeOffset += (20.0 * Math.sin(y * pi) + 40.0 * Math.sin(y / 3.0 * pi)) * 2.0 / 3.0;
	latitudeOffset += (160.0 * Math.sin(y / 12.0 * pi) + 320 * Math.sin(y * pi / 30.0)) * 2.0 / 3.0;
	let longitudeOffset = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
	longitudeOffset += (20.0 * Math.sin(6.0 * x * pi) + 20.0 * Math.sin(2.0 * x * pi)) * 2.0 / 3.0;
	longitudeOffset += (20.0 * Math.sin(x * pi) + 40.0 * Math.sin(x / 3.0 * pi)) * 2.0 / 3.0;
	longitudeOffset += (150.0 * Math.sin(x / 12.0 * pi) + 300.0 * Math.sin(x / 30.0 * pi)) * 2.0 / 3.0;

	const latitudeRadians = latitude / 180.0 * pi;
	const sinLatitude = Math.sin(latitudeRadians);
	const magic = 1.0 - eccentricitySquared * sinLatitude * sinLatitude;
	const sqrtMagic = Math.sqrt(magic);
	latitudeOffset = latitudeOffset * 180.0 / ((semiMajorAxis * (1.0 - eccentricitySquared)) / (magic * sqrtMagic) * pi);
	longitudeOffset = longitudeOffset * 180.0 / (semiMajorAxis / sqrtMagic * Math.cos(latitudeRadians) * pi);
	return { latitude: latitude + latitudeOffset, longitude: longitude + longitudeOffset };
}

/** 取得指定地圖來源的嵌入網址 */
export function getGpsMapUrl(latitude: number, longitude: number, provider: GpsMapProvider): string {
	if (provider === "openstreetmap") {
		const lat = latitude.toFixed(6);
		const lon = longitude.toFixed(6);
		const latDelta = 0.003;
		const lonDelta = 0.005;
		const bbox = [longitude - lonDelta, latitude - latDelta, longitude + lonDelta, latitude + latDelta]
			.map(value => value.toFixed(6)).join(",");
		return `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=mapnik&marker=${lat}%2C${lon}`;
	}
	if (provider === "amap") {
		const amapCoordinates = wgs84ToGcj02(latitude, longitude);
		return `https://www.amap.com/ssr/embed/place?lng=${amapCoordinates.longitude.toFixed(6)}&lat=${amapCoordinates.latitude.toFixed(6)}&zoom=16&platform=pc&src=tiefsee`;
	}
	const lat = latitude.toFixed(6);
	const lon = longitude.toFixed(6);
	return `https://maps.google.com.tw/maps?q=${lat}%2C${lon}&z=16&output=embed`;
}

/** 從同一來源讀取完整的 GPS 座標，優先使用 EXIF。 */
export function getGpsLocation(data: { name: string; value: string }[]) {
	const getItem = (name: string) => data.find(item => item.name === name);
	let gpsLat = getItem("GPS Latitude")?.value; // 緯度
	let gpsLng = getItem("GPS Longitude")?.value; // 經度
	let gpsMapDatum = getItem("GPS Map Datum")?.value.trim() ?? "";
	if (gpsLat === `0° 0' 0"` && gpsLng === `0° 0' 0"`) { // 避免空白資料
		gpsLat = undefined;
		gpsLng = undefined;
	}
	let gpsLatitude = gpsLat === undefined ? undefined : parseGpsCoordinate(gpsLat, getItem("GPS Latitude Ref")?.value);
	let gpsLongitude = gpsLng === undefined ? undefined : parseGpsCoordinate(gpsLng, getItem("GPS Longitude Ref")?.value);
	if (gpsLatitude !== undefined && Math.abs(gpsLatitude) > 90) { gpsLatitude = undefined; }
	let gpsApproximate = false;
	// EXIF 是一組時才使用，避免把不同來源的緯度和經度拼在一起。
	if (gpsLatitude === undefined || gpsLongitude === undefined) {
		const xmpLat = getItem("XMP GPS Latitude")?.value;
		const xmpLng = getItem("XMP GPS Longitude")?.value;
		const lat = xmpLat === undefined ? undefined : parseXmpGpsCoordinate(xmpLat, "latitude");
		const lng = xmpLng === undefined ? undefined : parseXmpGpsCoordinate(xmpLng, "longitude");
		gpsLatitude = lat?.value;
		gpsLongitude = lng?.value;
		gpsApproximate = !!(lat?.approximate || lng?.approximate);
		gpsMapDatum = getItem("XMP GPS Map Datum")?.value.trim() ?? "";
	}
	if (gpsLatitude === undefined || gpsLongitude === undefined) return undefined;
	return { latitude: gpsLatitude, longitude: gpsLongitude, datum: gpsMapDatum, approximate: gpsApproximate };
}
