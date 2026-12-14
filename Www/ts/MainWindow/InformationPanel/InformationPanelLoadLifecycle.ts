/** 每次面板重新載入都取得新的工作階段；失效的非同步工作不可更新面板。 */
export class InformationPanelLoadLifecycle {
	private revision = 0;

	invalidate(): void {
		this.revision++;
	}

	begin(file: FileInfo2, tab: "info" | "related", noCheckPath: boolean, getCurrentPath: () => string): InformationPanelLoad {
		const revision = ++this.revision;
		const path = file.FullPath;
		return {
			file,
			tab,
			isCurrent: () => revision === this.revision && (noCheckPath || getCurrentPath() === path),
		};
	}
}

export interface InformationPanelLoad {
	readonly file: FileInfo2;
	readonly tab: "info" | "related";
	isCurrent(): boolean;
}
