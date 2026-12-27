// The package's own type definitions do not resolve as an ES module and leave some methods out. This is what is used here.
export default class SvgCanvas {
    constructor(container: HTMLElement, config: Record<string, unknown>);
    undoMgr: {undo(): void; redo(): void; getUndoStackSize(): number; getRedoStackSize(): number; resetUndoStack(): void};
    textActions: {setInputElem(input: HTMLInputElement): void};
    setSvgString(source: string, preventUndo?: boolean): boolean;
    svgCanvasToString(): string;
    getSvgContent(): SVGSVGElement;
    bind(event: 'changed' | 'selected', listener: () => void): void;
    getMode(): string;
    setMode(mode: string): void;
    getSelectedElements(): Element[];
    clearSelection(): void;
    deleteSelectedElements(): void;
    cloneSelectedElements(x: number, y: number): void;
    moveToTopSelectedElement(): void;
    moveToBottomSelectedElement(): void;
    getZoom(): number;
    setCurrentZoom(zoom: number): void;
    updateCanvas(width: number, height: number): void;
    setColor(type: 'fill' | 'stroke', color: string): void;
    setStrokeWidth(width: number): void;
    getFontSize(): number;
    setFontSize(size: number): void;
    setTextContent(text: string): void;
}
