import type {FromFrame, ToFrame} from './frames/protocol.js';

// Nothing in the frame may use the network: SVG files and the bitmap editor's usage statistics would otherwise.
const policy = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline' data:; img-src data: blob:; font-src data:";
// SVG-Edit shares its clipboard through storage, which a frame with an opaque origin does not have.
const storage = `for (const name of ['localStorage', 'sessionStorage']) {
    const items = new Map();
    Object.defineProperty(window, name, {value: {getItem: key => items.get(String(key)) ?? null,
        setItem: (key, value) => {items.set(String(key), String(value));}, removeItem: key => {items.delete(String(key));}}});
}`;

type FrameOptions = {
    script: string; title: string; mime: string; locale: string; dark: boolean; bytes: Uint8Array;
    content(bytes: Uint8Array, first: boolean, lossy: boolean): void;
    save(): void;
    failed(): void;
};

/** Runs an editor in a frame of its own, apart from the page's scripts, styles, keys and data. */
export function openFrame(parent: HTMLElement, options: FrameOptions) {
    const {ownerDocument} = parent;
    const browser = ownerDocument.defaultView!;
    const frame = ownerDocument.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.title = options.title;
    frame.className = 'twpm-frame';
    const reads = new Map<number, {resolve(bytes: Uint8Array): void; reject(error: Error): void}>();
    let nextRead = 0;
    let latest = options.bytes;
    let opened = false;
    const post = (message: ToFrame) => frame.contentWindow?.postMessage(message, '*');
    const rejectReads = () => {
        for (const {reject} of reads.values()) reject(new Error('The editor could not read its content.'));
        reads.clear();
    };
    const receive = (event: MessageEvent) => {
        if (event.source !== frame.contentWindow) return;
        const message = event.data as FromFrame;
        if (message.type === 'ready') {
            // Moving a frame in the page, as docking a tab does, loads it again. It then goes on from its last content.
            post({type: 'open', bytes: latest, mime: options.mime, locale: options.locale, dark: options.dark});
            for (const id of reads.keys()) post({type: 'read', id});
        } else if (message.type === 'content') {
            latest = message.bytes;
            const first = !opened;
            opened = true;
            options.content(message.bytes, first, message.lossy);
        } else if (message.type === 'read') {
            reads.get(message.id)?.resolve(message.bytes);
            reads.delete(message.id);
        } else if (message.type === 'save') options.save();
        else if (message.type === 'failed') {
            rejectReads();
            if (!opened) options.failed();
        }
    };
    browser.addEventListener('message', receive);
    frame.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}">` +
        `</head><body><script>${storage}</script><script>${options.script}</script></body></html>`;
    parent.append(frame);
    return {
        read: () => new Promise<Uint8Array>((resolve, reject) => {
            const id = nextRead++;
            reads.set(id, {resolve, reject});
            post({type: 'read', id});
        }),
        dispose() {
            browser.removeEventListener('message', receive);
            rejectReads();
            frame.remove();
        }
    };
}
