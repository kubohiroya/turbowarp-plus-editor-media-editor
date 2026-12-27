import SvgCanvas from '@svgedit/svgcanvas/svgcanvas.js';
import {serve} from './protocol.js';

const namespace = 'http://www.w3.org/2000/svg';
const texts = {
    en: {select: 'Select', fhpath: 'Pencil', line: 'Line', rect: 'Rectangle', ellipse: 'Ellipse', path: 'Path', text: 'Text',
        undo: 'Undo', redo: 'Redo', duplicate: 'Duplicate', remove: 'Delete', front: 'Bring to front', back: 'Send to back',
        fill: 'Fill', noFill: 'No fill', stroke: 'Line color', noStroke: 'No line', width: 'Line width', size: 'Text size',
        content: 'Text content', zoomIn: 'Zoom in', zoomOut: 'Zoom out', tools: 'Tools', sample: 'Text'},
    ja: {select: '選択', fhpath: '鉛筆', line: '直線', rect: '四角形', ellipse: '円', path: 'パス', text: '文字',
        undo: '元に戻す', redo: 'やり直す', duplicate: '複製', remove: '削除', front: '最前面へ', back: '最背面へ',
        fill: '塗り', noFill: '塗りなし', stroke: '線の色', noStroke: '線なし', width: '線の太さ', size: '文字の大きさ',
        content: '文字の内容', zoomIn: '拡大', zoomOut: '縮小', tools: '道具', sample: '文字'}
};
const icons = {
    select: 'M5 3l14 9-6 1-3 6z', fhpath: 'M4 20l1-5L16 4l4 4L9 19z', line: 'M4 20L20 4', rect: 'M4 6h16v12H4z',
    ellipse: 'M12 5a9 7 0 1 0 0 14a9 7 0 0 0 0-14', path: 'M4 19C6 5 18 19 20 5M4 19h.01M20 5h.01', text: 'M5 5h14M12 5v14M9 19h6',
    undo: 'M9 5L4 10l5 5M4 10h10a5 5 0 0 1 0 10h-3', redo: 'M15 5l5 5-5 5M20 10H10a5 5 0 0 0 0 10h3',
    duplicate: 'M8 8h12v12H8zM16 8V4H4v12h4', remove: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
    front: 'M12 20V8M7 13l5-5 5 5M5 4h14', back: 'M12 4v12M7 11l5 5 5-5M5 20h14',
    zoomIn: 'M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 0 0 0-13M15.5 15.5L21 21M7.5 10.5h6M10.5 7.5v6',
    zoomOut: 'M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 0 0 0-13M15.5 15.5L21 21M7.5 10.5h6'
};
const css = `
:root{color-scheme:light;--panel:#fff;--back:#e4e7ec;--text:#444;--line:#cfd3da;--accent:#2468b7}
:root.dark{color-scheme:dark;--panel:#2a2f38;--back:#20242b;--text:#e6e6e6;--line:#454b57;--accent:#8abaff}
[hidden]{display:none!important}html,body{height:100%;margin:0}body{display:flex;flex-direction:column;font:13px sans-serif;color:var(--text);background:var(--back)}
#bar{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;padding:6px 8px;background:var(--panel);border-bottom:1px solid var(--line)}
#bar>span{display:inline-flex;align-items:center;gap:2px}
button{display:inline-flex;padding:4px;border:1px solid transparent;border-radius:5px;background:none;color:inherit;cursor:pointer}
button:hover,button:focus-visible{border-color:var(--accent)}button:disabled{opacity:.35;cursor:default}
button[aria-pressed=true]{background:var(--accent);color:var(--panel)}svg.icon{width:18px;height:18px}
label{display:inline-flex;align-items:center;gap:4px}input[type=color]{width:28px;height:24px;padding:0;border:1px solid var(--line)}
input[type=number]{width:4em}input[type=text]{width:9em}
#area{flex:1;min-height:0;overflow:auto;display:flex}#canvas{margin:auto;flex:none;touch-action:none}#svgroot{display:block;overflow:hidden}
`;

// SVG-Edit reads its rotation cursor from `${imgPath}/rotate.svg`; the frame has no files, and what follows # is ignored.
const rotateCursor = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="${namespace}" width="24" height="24" fill="none"
stroke="#2468b7" stroke-width="2"><path d="M19 12a7 7 0 1 1-2-5M17 3v4h-4"/></svg>`)}#`;

/**
 * SVG-Edit keeps only a width and a height, so a view box that moves or scales the picture becomes a group's transform.
 * Returns the picture in pixels.
 */
function flattenViewBox(root: SVGSVGElement) {
    const number = (name: string) => {
        const match = /^\s*([\d.]+)(?:px)?\s*$/u.exec(root.getAttribute(name) ?? '');
        return match && Number(match[1]) || undefined;
    };
    const box = root.getAttribute('viewBox')?.trim().split(/[\s,]+/u).map(Number);
    const valid = box?.length === 4 && box.every(Number.isFinite) && box[2]! > 0 && box[3]! > 0;
    const [x, y, boxWidth, boxHeight] = valid ? box as [number, number, number, number] :
        [0, 0, number('width') ?? 480, number('height') ?? 360] as const;
    const given = [number('width'), number('height')];
    const width = given[0] ?? (given[1] ? given[1] * boxWidth / boxHeight : boxWidth);
    const height = given[1] ?? (given[0] ? given[0] * boxHeight / boxWidth : boxHeight);
    const stretch = root.getAttribute('preserveAspectRatio')?.trim() === 'none';
    const scale = Math.min(width / boxWidth, height / boxHeight);
    const [scaleX, scaleY] = stretch ? [width / boxWidth, height / boxHeight] : [scale, scale];
    const left = (width - boxWidth * scaleX) / 2 - x * scaleX;
    const top = (height - boxHeight * scaleY) / 2 - y * scaleY;
    if (left || top || scaleX !== 1 || scaleY !== 1) {
        const group = root.ownerDocument.createElementNS(namespace, 'g');
        group.setAttribute('transform', `matrix(${scaleX} 0 0 ${scaleY} ${left} ${top})`);
        group.append(...[...root.childNodes].filter(node => !['defs', 'style', 'title', 'desc', 'metadata'].includes(node.nodeName)));
        root.append(group);
    }
    for (const name of ['viewBox', 'preserveAspectRatio']) root.removeAttribute(name);
    root.setAttribute('width', String(width));
    root.setAttribute('height', String(height));
    return {width, height};
}

const countElements = (root: Element) => {
    const counts = new Map<string, number>();
    for (const {localName} of root.querySelectorAll('*')) counts.set(localName, (counts.get(localName) ?? 0) + 1);
    return counts;
};

let canvas: SvgCanvas;
let size = {width: 480, height: 360};
serve({
    async open(message, changed) {
        const text = message.locale.toLowerCase().startsWith('ja') ? texts.ja : texts.en;
        document.documentElement.classList.toggle('dark', message.dark);
        const style = document.createElement('style');
        style.textContent = css;
        document.head.append(style);
        const bar = document.createElement('div');
        bar.id = 'bar';
        const area = document.createElement('div');
        area.id = 'area';
        const holder = document.createElement('div');
        holder.id = 'canvas';
        area.append(holder);
        document.body.append(bar, area);

        const parsed = new DOMParser().parseFromString(new TextDecoder().decode(message.bytes), 'image/svg+xml');
        const root = parsed.documentElement as unknown as SVGSVGElement;
        if (root.localName !== 'svg' || root.namespaceURI !== namespace || parsed.querySelector('parsererror')) {
            throw new Error('The file is not an SVG picture.');
        }
        const before = countElements(root);
        size = flattenViewBox(root);
        canvas = new SvgCanvas(holder, {
            initFill: {color: '4c97ff', opacity: 1}, initStroke: {color: '333333', opacity: 1, width: 2}, initOpacity: 1,
            text: {stroke_width: 0, font_size: 32, font_family: 'sans-serif'}, imgPath: rotateCursor, baseUnit: 'px',
            dimensions: [size.width, size.height], show_outside_canvas: false, selectNew: true
        });
        if (!canvas.setSvgString(new XMLSerializer().serializeToString(parsed), true)) throw new Error('The file is not an SVG picture.');
        const after = countElements(canvas.getSvgContent());
        const lossy = [...before].some(([name, count]) => (after.get(name) ?? 0) < count);

        const buttons = new Map<string, HTMLButtonElement>();
        const group = (...nodes: Node[]) => {
            const span = document.createElement('span');
            span.append(...nodes);
            bar.append(span);
            return span;
        };
        const button = (name: keyof typeof icons, action: () => void) => {
            const node = document.createElement('button');
            node.type = 'button';
            node.title = text[name];
            node.setAttribute('aria-label', text[name]);
            node.innerHTML = `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
                stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[name]}"/></svg>`;
            node.addEventListener('click', action);
            buttons.set(name, node);
            return node;
        };
        const field = (label: string, type: string, value: string, action: (value: string) => void) => {
            const node = document.createElement('label');
            const input = document.createElement('input');
            input.type = type;
            input.value = value;
            input.addEventListener(type === 'color' || type === 'text' ? 'input' : 'change', () => action(input.value));
            node.append(label, input);
            return {node, input};
        };
        const tools = ['select', 'fhpath', 'line', 'rect', 'ellipse', 'path', 'text'] as const;
        const selected = (): Element[] => canvas.getSelectedElements().filter(Boolean);
        const refresh = () => {
            const mode = canvas.getMode();
            const current = ['resize', 'rotate', 'multiselect'].includes(mode) ? 'select' :
                mode === 'textedit' ? 'text' : mode === 'pathedit' ? 'path' : mode;
            for (const tool of tools) buttons.get(tool)!.setAttribute('aria-pressed', String(tool === current));
            buttons.get('undo')!.disabled = !canvas.undoMgr.getUndoStackSize();
            buttons.get('redo')!.disabled = !canvas.undoMgr.getRedoStackSize();
            const [element] = selected();
            for (const name of ['duplicate', 'remove', 'front', 'back']) buttons.get(name)!.disabled = !element;
            const isText = element?.localName === 'text';
            content.node.hidden = fontSize.node.hidden = !isText;
            if (isText && document.activeElement !== content.input) content.input.value = element.textContent ?? '';
            if (isText) fontSize.input.value = String(canvas.getFontSize());
            for (const [name, input] of [['fill', fill.input], ['stroke', stroke.input]] as const) {
                const color = element?.getAttribute(name);
                if (color && /^#[\da-f]{6}$/iu.test(color)) input.value = color;
            }
            const width = element?.getAttribute('stroke-width');
            if (width && Number.isFinite(Number(width))) strokeWidth.input.value = width;
        };
        const act = (action: () => void) => () => {
            action();
            changed();
            refresh();
        };
        const step = (redo: boolean) => act(() => {
            canvas.clearSelection();
            if (redo) canvas.undoMgr.redo();
            else canvas.undoMgr.undo();
        });
        const zoom = (factor: number) => () => {
            const value = Math.max(0.1, Math.min(16, canvas.getZoom() * factor));
            canvas.setCurrentZoom(value);
            holder.style.width = `${size.width * value}px`;
            holder.style.height = `${size.height * value}px`;
            canvas.updateCanvas(size.width * value, size.height * value);
        };
        group(...tools.map(tool => button(tool, () => {canvas.setMode(tool); refresh();}))).setAttribute('aria-label', text.tools);
        group(button('undo', step(false)), button('redo', step(true)));
        const remove = act(() => canvas.deleteSelectedElements());
        group(button('duplicate', act(() => canvas.cloneSelectedElements(12, 12))), button('remove', remove),
            button('front', act(() => canvas.moveToTopSelectedElement())), button('back', act(() => canvas.moveToBottomSelectedElement())));
        const paint = (type: 'fill' | 'stroke') => (color: string) => act(() => canvas.setColor(type, color))();
        const fill = field(text.fill, 'color', '#4c97ff', paint('fill'));
        const stroke = field(text.stroke, 'color', '#333333', paint('stroke'));
        const none = (label: string, type: 'fill' | 'stroke') => {
            const node = document.createElement('button');
            node.type = 'button';
            node.textContent = label;
            node.addEventListener('click', () => paint(type)('none'));
            return node;
        };
        group(fill.node, none(text.noFill, 'fill'));
        group(stroke.node, none(text.noStroke, 'stroke'));
        const strokeWidth = field(text.width, 'number', '2', value => act(() => canvas.setStrokeWidth(Math.max(0, Number(value))))());
        strokeWidth.input.min = '0';
        const fontSize = field(text.size, 'number', '32', value => act(() => canvas.setFontSize(Math.max(1, Number(value))))());
        fontSize.input.min = '1';
        const content = field(text.content, 'text', '', value => {canvas.setTextContent(value); changed();});
        group(strokeWidth.node, fontSize.node, content.node);
        group(button('zoomOut', zoom(0.8)), button('zoomIn', zoom(1.25)));
        canvas.textActions.setInputElem(content.input);

        canvas.bind('changed', () => {changed(); refresh();});
        canvas.bind('selected', () => window.setTimeout(refresh));
        // SVG-Edit goes back to selecting after a shape is drawn, without saying so.
        holder.addEventListener('mouseup', () => window.setTimeout(refresh));
        window.addEventListener('keydown', event => {
            const command = event.metaKey || event.ctrlKey;
            const key = event.key.toLowerCase();
            const typing = event.target instanceof HTMLInputElement && event.target.type !== 'color';
            if (typing) return;
            const action = command && key === 'z' ? step(event.shiftKey) : command && key === 'y' ? step(true) :
                ['Delete', 'Backspace'].includes(event.key) && selected().length ? remove : undefined;
            if (!action) return;
            event.preventDefault();
            action();
        });
        const fit = Math.min(1, (area.clientWidth - 24) / size.width, (area.clientHeight - 24) / size.height);
        zoom(fit > 0 ? fit : 1)();
        canvas.undoMgr.resetUndoStack();
        canvas.setMode('select');
        refresh();
        return {lossy};
    },
    async read() {
        const output = new DOMParser().parseFromString(canvas.svgCanvasToString(), 'image/svg+xml');
        const root = output.documentElement;
        for (const [name, value] of [['width', size.width], ['height', size.height]] as const) root.setAttribute(name, String(value));
        root.setAttribute('viewBox', `0 0 ${size.width} ${size.height}`);
        return new TextEncoder().encode(`${new XMLSerializer().serializeToString(output)}\n`);
    }
});
