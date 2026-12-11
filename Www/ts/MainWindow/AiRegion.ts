/** Image-space coordinates, measured from the upper-left corner. */
export interface AiRegion {
    x: number;
    y: number;
    width: number;
    height: number;
    type: "object" | "character" | "text";
    reference?: string;
    description: string;
    text?: string;
    colors?: string[];
}

export interface AiRegionLayout {
    width: number;
    height: number;
    regions: AiRegion[];
}
