import type {FrameConnect, FromFrame, ToFrame} from './frames/protocol.js';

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
    const frame = ownerDocument.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.title = options.title;
    frame.className = 'twpm-frame';
    // The tab may show in another window than the one this code runs in, and move between windows. Messages to a window name
    // the code's window as their source and arrive only at the frame's current parent, so the two talk through a port.
    // The key shows the frame which port is ours; other frames of the page can post to it, but cannot read it.
    const key = Array.from(crypto.getRandomValues(new Uint32Array(4)), part => part.toString(36)).join('-');
    let port: MessagePort | undefined;
    const reads = new Map<number, {resolve(bytes: Uint8Array): void; reject(error: Error): void}>();
    let nextRead = 0;
    let latest = options.bytes;
    let opened = false;
    const post = (message: ToFrame) => port?.postMessage(message);
    const rejectReads = () => {
        for (const {reject} of reads.values()) reject(new Error('The editor could not read its content.'));
        reads.clear();
    };
    const receive = ({data: message}: MessageEvent<FromFrame>) => {
        if (message.type === 'content') {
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
    // Moving a frame in the page, as docking a tab does, loads it again. It then goes on from its last content.
    frame.addEventListener('load', () => {
        port?.close();
        const channel = new MessageChannel();
        port = channel.port1;
        port.onmessage = receive;
        const connect: FrameConnect = {type: 'connect', key};
        frame.contentWindow!.postMessage(connect, '*', [channel.port2]);
        post({type: 'open', bytes: latest, mime: options.mime, locale: options.locale, dark: options.dark});
        for (const id of reads.keys()) post({type: 'read', id});
    });
    frame.srcdoc = `<!doctype html><html data-key="${key}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}">` +
        `</head><body><script>${storage}</script><script>${options.script}</script></body></html>`;
    parent.append(frame);
    return {
        read: () => new Promise<Uint8Array>((resolve, reject) => {
            const id = nextRead++;
            reads.set(id, {resolve, reject});
            post({type: 'read', id});
        }),
        dispose() {
            port?.close();
            rejectReads();
            frame.remove();
        }
    };
}
