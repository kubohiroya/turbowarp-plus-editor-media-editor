import WaveSurfer from 'wavesurfer.js';
import RegionsPlugin from 'wavesurfer.js/plugins/regions';
import {amplify, encodeWav, extract, fadeIn, fadeOut, normalize, remove, replace, reverse, silence, soundLength, wavRate} from './audio-ops.js';
import type {Range, Sound} from './audio-ops.js';

const texts = {
    en: {play: 'Play', stop: 'Stop', undo: 'Undo', redo: 'Redo', cut: 'Cut', copy: 'Copy', paste: 'Paste', remove: 'Delete',
        trim: 'Keep selection only', louder: 'Louder', softer: 'Softer', normalize: 'Even out volume', fadeIn: 'Fade in',
        fadeOut: 'Fade out', reverse: 'Reverse', silence: 'Silence',
        hint: 'Drag on the waveform to select a part. With no selection, effects apply to the whole sound.'},
    ja: {play: '再生', stop: '停止', undo: '元に戻す', redo: 'やり直す', cut: '切り取り', copy: 'コピー', paste: '貼り付け', remove: '削除',
        trim: '選択範囲だけ残す', louder: '大きく', softer: '小さく', normalize: '音量をそろえる', fadeIn: 'フェードイン',
        fadeOut: 'フェードアウト', reverse: '逆再生', silence: '無音にする',
        hint: '波形をドラッグすると範囲を選べます。範囲を選ばないときは、効果が全体にかかります。'}
};
type Command = Exclude<keyof typeof texts.en, 'stop' | 'hint'>;

// Copied between the sounds open in this page.
let clipboard: Sound | undefined;

async function decode(bytes: Uint8Array): Promise<Sound> {
    const rate = Math.max(8000, Math.min(96000, wavRate(bytes) ?? 48000));
    const buffer = await new OfflineAudioContext(1, 1, rate).decodeAudioData(bytes.slice().buffer);
    return {rate: buffer.sampleRate, channels: Array.from({length: buffer.numberOfChannels}, (_, index) => buffer.getChannelData(index).slice())};
}

export async function openAudio(parent: HTMLElement, {bytes, locale, changed}: {bytes: Uint8Array; locale: string; changed(): void}) {
    const {ownerDocument: document} = parent;
    const text = locale.toLowerCase().startsWith('ja') ? texts.ja : texts.en;
    let sound = await decode(bytes);
    if (!soundLength(sound)) throw new Error('The sound is empty.');
    const undone: Sound[] = [];
    const done: Sound[] = [];
    const root = document.createElement('div');
    root.className = 'twpm-audio';
    const bar = document.createElement('div');
    bar.className = 'twpm-audio-bar';
    bar.setAttribute('role', 'toolbar');
    const wave = document.createElement('div');
    wave.className = 'twpm-audio-wave';
    const time = document.createElement('p');
    time.className = 'twpm-audio-time';
    const hint = document.createElement('p');
    hint.textContent = text.hint;
    root.append(bar, wave, time, hint);
    root.tabIndex = -1;
    parent.append(root);

    const regions = RegionsPlugin.create();
    const surfer = WaveSurfer.create({container: wave, height: 160, waveColor: '#cf63cf', progressColor: '#8f3f8f',
        cursorColor: '#2468b7', plugins: [regions]});
    regions.enableDragSelection({color: 'rgba(76,151,255,.3)'});
    let selection: {start: number; end: number; remove(): void; play(): void} | undefined;
    const buttons = new Map<Command, HTMLButtonElement>();
    const range = (): Range => {
        const length = soundLength(sound);
        if (!selection) return {start: 0, end: length};
        const at = (seconds: number) => Math.max(0, Math.min(length, Math.round(seconds * sound.rate)));
        return {start: at(selection.start), end: at(selection.end)};
    };
    const refresh = () => {
        const selected = Boolean(selection);
        const whole = range().end - range().start >= soundLength(sound);
        for (const name of ['cut', 'remove', 'trim'] as const) buttons.get(name)!.disabled = !selected || whole;
        buttons.get('paste')!.disabled = !clipboard;
        buttons.get('undo')!.disabled = !done.length;
        buttons.get('redo')!.disabled = !undone.length;
        const playing = surfer.isPlaying();
        buttons.get('play')!.textContent = playing ? text.stop : text.play;
        const seconds = (value: number) => value.toFixed(2);
        time.textContent = selection ? `${seconds(selection.start)} – ${seconds(selection.end)} / ${seconds(soundLength(sound) / sound.rate)}` :
            `${seconds(surfer.getCurrentTime())} / ${seconds(soundLength(sound) / sound.rate)}`;
    };
    const draw = async () => {
        surfer.pause();
        regions.clearRegions();
        selection = undefined;
        refresh();
        // WebKit may defer the media element's metadata until playback. The decoded sound already has a duration.
        await surfer.loadBlob(new Blob([encodeWav(sound)], {type: 'audio/wav'}), undefined, soundLength(sound) / sound.rate);
        refresh();
    };
    const show = (next: Sound) => {
        sound = next;
        changed();
        // Loading again replaces an earlier one that has not finished, which then fails.
        void draw().catch(() => {});
    };
    const apply = (next: Sound) => {
        if (!soundLength(next) || next === sound) return;
        done.push(sound);
        if (done.length > 30) done.shift();
        undone.length = 0;
        show(next);
    };
    regions.on('region-created', region => {
        for (const other of regions.getRegions()) if (other !== region) other.remove();
        selection = region;
        refresh();
    });
    regions.on('region-updated', refresh);
    surfer.on('interaction', () => {
        regions.clearRegions();
        selection = undefined;
        refresh();
    });
    for (const event of ['play', 'pause', 'finish', 'timeupdate'] as const) surfer.on(event, refresh);

    const commands: Record<Command, () => void> = {
        play() {
            if (surfer.isPlaying()) surfer.pause();
            else if (selection) void surfer.play(selection.start, selection.end);
            else void surfer.play();
        },
        undo() {
            const previous = done.pop();
            if (previous) {undone.push(sound); show(previous);}
        },
        redo() {
            const next = undone.pop();
            if (next) {done.push(sound); show(next);}
        },
        cut() {clipboard = extract(sound, range()); apply(remove(sound, range()));},
        copy() {clipboard = extract(sound, range()); refresh();},
        paste() {
            if (!clipboard) return;
            const at = Math.min(soundLength(sound), Math.round(surfer.getCurrentTime() * sound.rate));
            apply(replace(sound, selection ? range() : {start: at, end: at}, clipboard));
        },
        remove: () => apply(remove(sound, range())),
        trim: () => apply(extract(sound, range())),
        louder: () => apply(amplify(sound, range(), 1.25)),
        softer: () => apply(amplify(sound, range(), 0.8)),
        normalize: () => apply(normalize(sound, range())),
        fadeIn: () => apply(fadeIn(sound, range())),
        fadeOut: () => apply(fadeOut(sound, range())),
        reverse: () => apply(reverse(sound, range())),
        silence: () => apply(silence(sound, range()))
    };
    for (const name of Object.keys(commands) as Command[]) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = text[name];
        button.addEventListener('click', commands[name]);
        buttons.set(name, button);
        bar.append(button);
    }
    root.addEventListener('keydown', event => {
        const command = event.metaKey || event.ctrlKey;
        const key = event.key.toLowerCase();
        const name: Command | undefined = command ? ({z: event.shiftKey ? 'redo' : 'undo', y: 'redo', x: 'cut', c: 'copy', v: 'paste'} as const)[key] :
            key === ' ' && !(event.target as Element).closest('button') ? 'play' :
                key === 'delete' || key === 'backspace' ? 'remove' : undefined;
        if (!name) return;
        event.preventDefault();
        // The block editor listens for the same keys on the page.
        event.stopPropagation();
        const button = buttons.get(name)!;
        if (!button.disabled) commands[name]();
    });
    // A click on the waveform leaves the focus here, for the keys above.
    wave.addEventListener('pointerdown', () => root.focus({preventScroll: true}));
    refresh();
    await draw();
    return {
        read: () => encodeWav(sound),
        dispose() {
            surfer.destroy();
            root.remove();
        }
    };
}
