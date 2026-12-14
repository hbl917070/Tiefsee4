import { describe, expect, it } from "vitest";
import { getGpsLocation } from "../../ts/MainWindow/InformationPanel/InformationPanelGps";

const entries = (values: Record<string, string>) => Object.entries(values).map(([name, value]) => ({ name, value }));

describe("詳細資料面板：GPS 位置", () => {
    it("完整 EXIF 座標優先於 XMP", () => {
        expect(getGpsLocation(entries({
            "GPS Latitude": "25° 0' 0\"", "GPS Latitude Ref": "N",
            "GPS Longitude": "121° 30' 0\"", "GPS Longitude Ref": "E",
            "GPS Map Datum": " WGS-84 ",
            "XMP GPS Latitude": "10,0N", "XMP GPS Longitude": "20,0E",
        }))).toEqual({ latitude: 25, longitude: 121.5, datum: "WGS-84", approximate: false });
    });

    it("使用完整 XMP 座標而不混用不同來源", () => {
        expect(getGpsLocation(entries({
            "GPS Latitude": "25° 0' 0\"",
            "XMP GPS Latitude": "-10", "XMP GPS Longitude": "20",
            "XMP GPS Map Datum": "WGS84",
        }))).toEqual({ latitude: -10, longitude: 20, datum: "WGS84", approximate: true });
    });

    it("忽略零座標並拒絕不完整的 XMP 座標", () => {
        expect(getGpsLocation(entries({
            "GPS Latitude": "0° 0' 0\"", "GPS Longitude": "0° 0' 0\"",
            "XMP GPS Latitude": "10,0N",
        }))).toBeUndefined();
    });
});
