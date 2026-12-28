/** What the page and a sandboxed editor frame say to each other. */
export type FrameOpen = {type: 'open'; bytes: Uint8Array; mime: string; locale: string; dark: boolean};
/** Hands over the port for everything else, once each time the frame loads. */
export type FrameConnect = {type: 'connect'; key: string};
export type ToFrame = FrameOpen | {type: 'read'; id: number};
export type FromFrame =
    /** The file as the editor writes it. The first one, right after opening, is what "no changes" looks like. */
    | {type: 'content'; bytes: Uint8Array; opened: boolean; lossy: boolean}
    | {type: 'read'; id: number; bytes: Uint8Array}
    | {type: 'save'}
    | {type: 'failed'};

type Editor = {
    open(message: FrameOpen, changed: () => void): Promise<{lossy: boolean}>;
    read(): Promise<Uint8Array>;
};

/** Runs an editor inside its frame, which talks only through the port that comes with its own key. */
export function serve({open, read}: Editor) {
    const {key} = document.documentElement.dataset;
    let port: MessagePort | undefined;
    const post = (message: FromFrame) => port?.postMessage(message);
    let timer: number | undefined;
    let lossy = false;
    let version = 0;
    // Content read before the file is open would be an empty picture.
    let opening: Promise<{lossy: boolean}> | undefined;
    const publish = async (opened: boolean) => {
        const current = ++version;
        const bytes = await read();
        if (current === version) post({type: 'content', bytes, opened, lossy});
    };
    const changed = () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(() => void publish(false).catch(() => {}), 150);
    };
    const receive = ({data: message}: MessageEvent<ToFrame>) => {
        if (message.type === 'read') {
            void Promise.resolve(opening).then(read).then(bytes => post({type: 'read', id: message.id, bytes}), () => post({type: 'failed'}));
        } else if (message.type === 'open') {
            opening = open(message, changed);
            void opening.then(async result => {
                lossy = result.lossy;
                await publish(true);
            }).catch(() => post({type: 'failed'}));
        }
    };
    window.addEventListener('message', event => {
        const message = event.data as FrameConnect | undefined;
        if (port || message?.type !== 'connect' || message.key !== key) return;
        port = event.ports[0];
        port.onmessage = receive;
    });
    window.addEventListener('keydown', event => {
        if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey || event.key.toLowerCase() !== 's') return;
        event.preventDefault();
        event.stopImmediatePropagation();
        post({type: 'save'});
    }, true);
}
