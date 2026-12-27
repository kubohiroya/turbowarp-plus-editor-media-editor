/** Sound as samples from -1 to 1. Every operation returns a new sound, so earlier ones can be undone to. */
export type Sound = {readonly rate: number; readonly channels: readonly Float32Array[]};
/** A range in samples; `end` is not included. */
export type Range = {start: number; end: number};

export const soundLength = (sound: Sound) => sound.channels[0]?.length ?? 0;

const map = (sound: Sound, change: (samples: Float32Array) => Float32Array): Sound =>
    ({rate: sound.rate, channels: sound.channels.map(change)});

const join = (...parts: Float32Array[]) => {
    const joined = new Float32Array(parts.reduce((length, part) => length + part.length, 0));
    let offset = 0;
    for (const part of parts) {
        joined.set(part, offset);
        offset += part.length;
    }
    return joined;
};

export const extract = (sound: Sound, {start, end}: Range) => map(sound, samples => samples.slice(start, end));
export const remove = (sound: Sound, {start, end}: Range) =>
    map(sound, samples => join(samples.subarray(0, start), samples.subarray(end)));

const resample = (samples: Float32Array, from: number, to: number) => {
    if (from === to) return samples;
    const result = new Float32Array(Math.round(samples.length * to / from));
    for (let i = 0; i < result.length; i++) {
        const position = i * from / to;
        const index = Math.floor(position);
        const before = samples[Math.min(index, samples.length - 1)]!;
        const after = samples[Math.min(index + 1, samples.length - 1)]!;
        result[i] = before + (after - before) * (position - index);
    }
    return result;
};

/** Puts `clip` in place of the range; an empty range inserts it. The clip takes the sound's rate and channels. */
export const replace = (sound: Sound, {start, end}: Range, clip: Sound): Sound => ({rate: sound.rate,
    channels: sound.channels.map((samples, index) => join(samples.subarray(0, start),
        resample(clip.channels[index] ?? clip.channels[0]!, clip.rate, sound.rate), samples.subarray(end)))});

/** `gain` gets how far into the range a sample is, from 0 to 1. */
const scale = (sound: Sound, {start, end}: Range, gain: (progress: number) => number) => map(sound, samples => {
    const result = samples.slice();
    const last = Math.max(1, end - start - 1);
    for (let i = start; i < end; i++) result[i] = Math.max(-1, Math.min(1, samples[i]! * gain((i - start) / last)));
    return result;
});

export const amplify = (sound: Sound, range: Range, gain: number) => scale(sound, range, () => gain);
export const silence = (sound: Sound, {start, end}: Range) => map(sound, samples => samples.slice().fill(0, start, end));
export const fadeIn = (sound: Sound, range: Range) => scale(sound, range, progress => progress);
export const fadeOut = (sound: Sound, range: Range) => scale(sound, range, progress => 1 - progress);

export const reverse = (sound: Sound, {start, end}: Range) => map(sound, samples => {
    const result = samples.slice();
    result.subarray(start, end).reverse();
    return result;
});

/** Raises or lowers the range so that its loudest sample is just under the limit. */
export function normalize(sound: Sound, range: Range) {
    let peak = 0;
    for (const samples of sound.channels) {
        for (let i = range.start; i < range.end; i++) peak = Math.max(peak, Math.abs(samples[i]!));
    }
    return peak ? amplify(sound, range, 0.98 / peak) : sound;
}

/** 16-bit PCM. */
export function encodeWav(sound: Sound): Uint8Array<ArrayBuffer> {
    const channels = sound.channels.length;
    const length = soundLength(sound);
    const view = new DataView(new ArrayBuffer(44 + length * channels * 2));
    const tag = (offset: number, value: string) => {
        for (let i = 0; i < 4; i++) view.setUint8(offset + i, value.charCodeAt(i));
    };
    tag(0, 'RIFF');
    view.setUint32(4, view.byteLength - 8, true);
    tag(8, 'WAVE');
    tag(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, channels, true);
    view.setUint32(24, sound.rate, true);
    view.setUint32(28, sound.rate * channels * 2, true);
    view.setUint16(32, channels * 2, true);
    view.setUint16(34, 16, true);
    tag(36, 'data');
    view.setUint32(40, length * channels * 2, true);
    let offset = 44;
    for (let i = 0; i < length; i++) {
        for (const samples of sound.channels) {
            view.setInt16(offset, Math.max(-32768, Math.min(32767, Math.round(samples[i]! * 32768))), true);
            offset += 2;
        }
    }
    return new Uint8Array(view.buffer);
}

/** The sampling rate a WAV file names, since decoding would otherwise change it to the one of the output device. */
export function wavRate(bytes: Uint8Array) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const tag = (offset: number) => String.fromCharCode(...bytes.subarray(offset, offset + 4));
    if (bytes.length < 12 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return undefined;
    for (let offset = 12; offset + 8 <= bytes.length; offset += 8 + view.getUint32(offset + 4, true) + view.getUint32(offset + 4, true) % 2) {
        if (tag(offset) === 'fmt ' && offset + 16 <= bytes.length) return view.getUint32(offset + 12, true);
    }
    return undefined;
}
