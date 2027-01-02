export type MediaKind = 'bitmap' | 'svg' | 'audio';

const types: Record<string, {kind: MediaKind; mime: string; encodes: boolean}> = {
    png: {kind: 'bitmap', mime: 'image/png', encodes: true},
    jpg: {kind: 'bitmap', mime: 'image/jpeg', encodes: true},
    jpeg: {kind: 'bitmap', mime: 'image/jpeg', encodes: true},
    webp: {kind: 'bitmap', mime: 'image/webp', encodes: true},
    // Browsers read these but cannot write them.
    bmp: {kind: 'bitmap', mime: 'image/bmp', encodes: false},
    gif: {kind: 'bitmap', mime: 'image/gif', encodes: false},
    avif: {kind: 'bitmap', mime: 'image/avif', encodes: false},
    svg: {kind: 'svg', mime: 'image/svg+xml', encodes: true},
    wav: {kind: 'audio', mime: 'audio/wav', encodes: true},
    mp3: {kind: 'audio', mime: 'audio/mpeg', encodes: false},
    ogg: {kind: 'audio', mime: 'audio/ogg', encodes: false},
    oga: {kind: 'audio', mime: 'audio/ogg', encodes: false},
    opus: {kind: 'audio', mime: 'audio/ogg', encodes: false},
    m4a: {kind: 'audio', mime: 'audio/mp4', encodes: false},
    aac: {kind: 'audio', mime: 'audio/aac', encodes: false},
    flac: {kind: 'audio', mime: 'audio/flac', encodes: false}
};
const typeOf = (name: string) => {
    const extension = name.includes('.') ? name.split('.').pop()!.toLowerCase() : '';
    return Object.hasOwn(types, extension) ? types[extension] : undefined;
};

/** Which editor opens a file of this name, or undefined when none does. */
export const mediaKind = (name: string): MediaKind | undefined => typeOf(name)?.kind;

/** Whether a PNG or WebP picture moves. Editing keeps only its first frame. */
function animated(bytes: Uint8Array) {
    const head = new TextDecoder('latin1').decode(bytes.subarray(0, 4096));
    return /^\x89PNG[^]*acTL[^]*?(?:IDAT|$)/u.test(head) || /^RIFF[^]{4}WEBP[^]*ANIM/u.test(head);
}

export type SavedMedia = {
    bytes: Uint8Array;
    /** The name to save under. For a copy, the host picks a free name based on it. */
    name: string;
    /** The original must stay: write a new file. */
    copy: boolean;
};
export type MediaEditorOptions = {
    name: string;
    bytes: Uint8Array;
    /** 'ja…' shows Japanese text; anything else shows English. */
    locale: string;
    dark?: boolean;
    /** Never overwrite the file, such as a project asset whose name is the hash of its content. */
    copyOnly?: boolean;
    /** Writes the file and resolves with the name it was saved under. Rejects with a message to show. */
    save(file: SavedMedia): Promise<string>;
    onDirtyChange?(): void;
    /** The host's own shortcut saves the tab, so Ctrl/Cmd + S outside a frame is left to it. */
    hostSaveShortcut?: boolean;
};
export type MediaSaveResult =
    | {status: 'saved' | 'cancelled' | 'still-dirty'}
    | {status: 'failed'; cause: unknown};

export type MediaEditorSession = {
    /** Saving writes a new file instead of this one. */
    readonly copy: boolean;
    save(): Promise<void>;
    saveWithResult(): Promise<MediaSaveResult>;
    isDirty(): boolean;
    /** The edited file, a moment behind the screen, or undefined with nothing to save. */
    readUnsaved(): Uint8Array | undefined;
    dispose(): void;
};

const messages = {
    en: {
        save: 'Save file', saveCopy: 'Save as copy', loading: 'Opening the editor…', failed: 'This file could not be opened for editing.',
        unsaved: 'Unsaved changes', saving: 'Saving…', saved: (name: string) => `Saved as “${name}”.`, saveFailed: 'The file could not be saved.',
        lossy: 'Some parts of this SVG are not supported here and will be lost when you save.',
        copyOnly: 'A project asset is not overwritten. Your edits are saved as a new file.',
        png: 'This format cannot be written. Your edits are saved as a new PNG file.',
        wav: 'This format cannot be written. Your edits are saved as a new WAV file.',
        still: 'Only the first frame of this animation can be edited. Your edits are saved as a new file.'
    },
    ja: {
        save: 'ファイルを保存', saveCopy: '別名で保存', loading: 'エディターを開いています…', failed: 'このファイルを編集用に開けませんでした。',
        unsaved: '未保存の変更があります', saving: '保存中…', saved: (name: string) => `「${name}」に保存しました`, saveFailed: 'ファイルを保存できませんでした。',
        lossy: 'このSVGには、ここで扱えない部分があります。保存すると、その部分は失われます。',
        copyOnly: '作品の素材は上書きしません。編集した内容は新しいファイルに保存します。',
        png: 'この形式では保存できません。編集した内容は新しいPNGファイルに保存します。',
        wav: 'この形式では保存できません。編集した内容は新しいWAVファイルに保存します。',
        still: 'アニメーションは最初の1コマだけを編集できます。編集した内容は新しいファイルに保存します。'
    }
};

const css = `
.twpm{display:flex;flex-direction:column;height:100%;min-height:0;box-sizing:border-box;color:inherit;font:inherit}
.twpm-bar{display:flex;flex-wrap:wrap;align-items:center;gap:.3rem .7rem;padding:.4rem .7rem;border-bottom:1px solid rgba(128,128,128,.3)}
.twpm-bar p{margin:0;font-size:.82em}
.twpm button{font:inherit;font-size:.85em;color:inherit;background:transparent;border:1px solid rgba(128,128,128,.45);
border-radius:.3rem;padding:.25rem .55rem;cursor:pointer}
.twpm button:disabled{opacity:.5;cursor:default}
.twpm-body{position:relative;flex:1;min-height:0;overflow:auto}
.twpm-frame{display:block;width:100%;height:100%;border:0}
.twpm-audio{box-sizing:border-box;min-height:100%;padding:.7rem;outline:none}
.twpm-audio-bar{display:flex;flex-wrap:wrap;gap:.35rem;margin-bottom:.7rem}
.twpm-audio-wave{border:1px solid rgba(128,128,128,.3);border-radius:.3rem;overflow:hidden}
.twpm-audio p{margin:.5rem 0 0;font-size:.82em}
.twpm-audio .twpm-audio-time{font-variant-numeric:tabular-nums}
`;

const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((value, index) => value === b[index]);

/** Opens the editor for a bitmap, SVG or sound file in `parent`. `mediaKind(name)` tells whether there is one. */
export function mountMediaEditor(parent: HTMLElement, options: MediaEditorOptions): MediaEditorSession {
    const type = typeOf(options.name);
    if (!type) throw new TypeError(`No editor opens “${options.name}”.`);
    const {ownerDocument: document} = parent;
    const message = options.locale.toLowerCase().startsWith('ja') ? messages.ja : messages.en;
    const still = type.kind === 'bitmap' && type.encodes && animated(options.bytes);
    const copy = Boolean(options.copyOnly) || !type.encodes || still;
    const extension = type.kind === 'audio' ? 'wav' : 'png';
    const name = type.encodes ? options.name : options.name.replace(/\.[^.]+$/u, `.${extension}`);

    const root = document.createElement('div');
    root.className = 'twpm';
    const style = document.createElement('style');
    style.textContent = css;
    const bar = document.createElement('div');
    bar.className = 'twpm-bar';
    const saveButton = document.createElement('button');
    saveButton.type = 'button';
    saveButton.textContent = copy ? message.saveCopy : message.save;
    saveButton.disabled = true;
    const note = document.createElement('p');
    note.textContent = still ? message.still : !type.encodes ? message[extension] : options.copyOnly ? message.copyOnly : '';
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    status.textContent = message.loading;
    bar.append(saveButton, status, note);
    const body = document.createElement('div');
    body.className = 'twpm-body';
    root.append(style, bar, body);
    parent.append(root);

    let editor: {read(): Uint8Array | Promise<Uint8Array>; dispose(): void} | undefined;
    let baseline: Uint8Array | undefined;
    let latest: Uint8Array | undefined;
    let dirty = false;
    let saving = false;
    let disposed = false;
    const refresh = (text?: string) => {
        saveButton.disabled = saving || !dirty;
        status.textContent = text ?? (saving ? message.saving : dirty ? message.unsaved : '');
    };
    const update = (bytes: Uint8Array, text?: string) => {
        // The same content again, as after the frame was moved, keeps the message on screen.
        if (!text && latest && same(bytes, latest)) {
            refresh(dirty ? undefined : saving ? message.saving : status.textContent === message.saving ? '' : status.textContent ?? '');
            return;
        }
        latest = bytes;
        const wasDirty = dirty;
        dirty = Boolean(baseline) && !same(bytes, baseline!);
        refresh(text);
        if (dirty || wasDirty) options.onDirtyChange?.();
    };
    const fail = () => {
        if (disposed) return;
        editor?.dispose();
        editor = undefined;
        refresh(message.failed);
    };
    const saveWithResult = async (): Promise<MediaSaveResult> => {
        const active = editor;
        if (disposed || !active || !baseline) return {status: 'cancelled'};
        if (saving) return {status: 'still-dirty'};
        saving = true;
        refresh();
        let result: string | undefined;
        try {
            const known = latest;
            const bytes = await active.read();
            if (disposed || active !== editor) return {status: 'cancelled'};
            if (!same(bytes, baseline)) {
                const savedName = await options.save({bytes, name, copy});
                if (disposed || active !== editor) return {status: 'cancelled'};
                baseline = bytes;
                result = message.saved(savedName);
            }
            // If a newer edit arrived during the write it is still unsaved.
            if (latest === known) latest = bytes;
            else if (!same(latest!, baseline)) result = message.unsaved;
        } catch (cause) {
            if (disposed || active !== editor) return {status: 'cancelled'};
            result = cause instanceof Error && cause.message || message.saveFailed;
            return {status: 'failed', cause};
        } finally {
            saving = false;
            if (!disposed && active === editor) update(latest ?? baseline, result);
        }
        return {status: dirty ? 'still-dirty' : 'saved'};
    };
    const save = async () => {await saveWithResult();};
    saveButton.addEventListener('click', () => void save());
    root.addEventListener('keydown', event => {
        if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 's' || options.hostSaveShortcut) return;
        event.preventDefault();
        event.stopPropagation();
        void save();
    });

    void (async () => {
        if (type.kind === 'audio') {
            const {openAudio} = await import('./audio.js');
            if (disposed) return;
            const audio = await openAudio(body, {bytes: options.bytes, locale: options.locale, changed: () => update(audio.read())});
            if (disposed) {audio.dispose(); return;}
            editor = audio;
            baseline = audio.read();
            update(baseline);
            return;
        }
        const [{openFrame}, {default: script}] = await Promise.all([import('./frame-host.js'),
            type.kind === 'svg' ? import('./generated/svg-frame.js') : import('./generated/bitmap-frame.js')]);
        if (disposed) return;
        editor = openFrame(body, {script, title: options.name, mime: type.encodes ? type.mime : 'image/png', locale: options.locale,
            dark: Boolean(options.dark), bytes: options.bytes, failed: fail, save: () => void save(),
            content(bytes, first, lossy) {
                if (first) {
                    baseline = bytes;
                    if (lossy) note.textContent = [note.textContent, message.lossy].filter(Boolean).join(' ');
                }
                update(bytes);
            }});
    })().catch(fail);

    return {
        copy,
        save, saveWithResult,
        isDirty: () => dirty,
        readUnsaved: () => dirty ? latest : undefined,
        dispose() {
            disposed = true;
            editor?.dispose();
            root.remove();
        }
    };
}
