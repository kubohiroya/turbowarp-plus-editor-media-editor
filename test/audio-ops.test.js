import assert from 'node:assert/strict';
import {test} from 'node:test';
import {amplify, encodeWav, extract, fadeIn, fadeOut, normalize, remove, replace, reverse, silence, wavRate} from '../src/audio-ops.ts';

const sound = (...samples) => ({rate: 4, channels: [Float32Array.from(samples)]});
const samples = value => [...value.channels[0]];
const original = sound(0.5, 0.25, -0.5, 1);
const middle = {start: 1, end: 3};

test('cuts, keeps, inserts and replaces ranges without changing the original', () => {
    assert.deepEqual(samples(extract(original, middle)), [0.25, -0.5]);
    assert.deepEqual(samples(remove(original, middle)), [0.5, 1]);
    assert.deepEqual(samples(replace(original, {start: 1, end: 1}, sound(0, 0))), [0.5, 0, 0, 0.25, -0.5, 1]);
    assert.deepEqual(samples(replace(original, middle, sound(0))), [0.5, 0, 1]);
    assert.deepEqual(samples(original), [0.5, 0.25, -0.5, 1]);
});

test('a pasted clip takes the rate and channels of the sound', () => {
    const stereo = {rate: 8, channels: [new Float32Array(2), new Float32Array(2)]};
    const result = replace(stereo, {start: 2, end: 2}, sound(0.5, 0.5));
    assert.deepEqual(result.channels.map(channel => [...channel]), [[0, 0, 0.5, 0.5, 0.5, 0.5], [0, 0, 0.5, 0.5, 0.5, 0.5]]);
});

test('effects change only the range and stay within the limits', () => {
    const whole = {start: 0, end: 4};
    assert.deepEqual(samples(amplify(original, whole, 2)), [1, 0.5, -1, 1]);
    assert.deepEqual(samples(silence(original, middle)), [0.5, 0, 0, 1]);
    assert.deepEqual(samples(reverse(original, middle)), [0.5, -0.5, 0.25, 1]);
    assert.deepEqual(samples(fadeIn(sound(1, 1, 1), {start: 0, end: 3})), [0, 0.5, 1]);
    assert.deepEqual(samples(fadeOut(sound(1, 1, 1), {start: 0, end: 3})), [1, 0.5, 0]);
    assert.ok(Math.abs(samples(normalize(sound(0.1, -0.2), {start: 0, end: 2}))[1] + 0.98) < 1e-6);
    assert.deepEqual(samples(normalize(sound(0, 0), {start: 0, end: 2})), [0, 0]);
});

test('writes 16-bit WAV and reads its rate, past other chunks', () => {
    const wav = encodeWav({rate: 22050, channels: [Float32Array.from([1, -1]), Float32Array.from([0, 0.5])]});
    const view = new DataView(wav.buffer);
    assert.equal(wav.length, 44 + 8);
    assert.deepEqual([44, 46, 48, 50].map(offset => view.getInt16(offset, true)), [32767, 0, -32768, 16384]);
    assert.equal(wavRate(wav), 22050);
    const list = Uint8Array.from([...wav.slice(0, 12), ...new TextEncoder().encode('LIST'), 3, 0, 0, 0, 1, 2, 3, 0, ...wav.slice(12)]);
    assert.equal(wavRate(list), 22050);
    assert.equal(wavRate(new Uint8Array(3)), undefined);
});
