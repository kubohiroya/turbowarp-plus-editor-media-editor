import assert from 'node:assert/strict';
import {test} from 'node:test';
import {expect} from '@playwright/test';
import {open, shot, status} from './browser.js';

const mountSound = page => page.evaluate(() => {
    // One second at 8000 Hz: silence, then a loud half.
    const view = new DataView(new ArrayBuffer(44 + 16000));
    const tag = (offset, value) => [...value].forEach((character, index) => view.setUint8(offset + index, character.charCodeAt(0)));
    tag(0, 'RIFF'); view.setUint32(4, 36 + 16000, true); tag(8, 'WAVEfmt '); view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, 8000, true); view.setUint32(28, 16000, true);
    view.setUint16(32, 2, true); view.setUint16(34, 16, true); tag(36, 'data'); view.setUint32(40, 16000, true);
    for (let i = 4000; i < 8000; i++) view.setInt16(44 + i * 2, Math.sin(i / 3) * 16000, true);
    window.wav = new Uint8Array(view.buffer);
    mountFile({name: 'meow.wav', bytes: window.wav});
});

test('trims a sound and pastes it, with undo', async t => {
    const page = await open(t);
    await mountSound(page);
    const save = page.getByRole('button', {name: 'ファイルを保存', exact: true});
    const button = name => page.getByRole('button', {name, exact: true});
    await expect(page.locator('.twpm-audio-time')).toHaveText('0.00 / 1.00');
    await expect(save).toBeDisabled();
    await expect(button('選択範囲だけ残す')).toBeDisabled();
    const box = await page.locator('.twpm-audio-wave').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + 60);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * .75, box.y + 60, {steps: 8});
    await page.mouse.up();
    await expect(button('選択範囲だけ残す')).toBeEnabled();
    await shot(page, 'audio');
    await page.keyboard.press('ControlOrMeta+c');
    await button('選択範囲だけ残す').click();
    await expect(page.locator('.twpm-audio-time')).toHaveText(/\/ 0\.2\d$/u);
    await button('貼り付け').click();
    await expect(page.locator('.twpm-audio-time')).toHaveText(/\/ 0\.(?:49|5\d)$/u);
    await save.click();
    await expect(status(page)).toHaveText('「meow.wav」に保存しました');
    assert.deepEqual(await page.evaluate(() => {
        const {bytes, name, copy} = window.saved.at(-1);
        return {name, copy, rate: new DataView(bytes.buffer, bytes.byteOffset).getUint32(24, true)};
    }), {name: 'meow.wav', copy: false, rate: 8000});
    await button('元に戻す').click();
    await button('元に戻す').click();
    await expect(page.locator('.twpm-audio-time')).toHaveText(/\/ 1\.00$/u);
    assert.equal(await page.evaluate(() => rootSession.readUnsaved().every((byte, index) => byte === window.wav[index])), true);
    await expect(button('元に戻す')).toBeDisabled();
    assert.deepEqual(await page.evaluate(() => window.keys.filter(key => key === 'c')), []);
});

test('selects part of a sound in a popout and again after docking', async t => {
    const page = await open(t);
    await mountSound(page);
    await expect(page.locator('.twpm-audio-time')).toHaveText('0.00 / 1.00');
    const [child] = await Promise.all([page.waitForEvent('popup'), page.evaluate(() => {
        window.child = window.open('/child');
    })]);
    await child.waitForLoadState();
    const trim = async view => {
        const wave = view.locator('.twpm-audio-wave');
        await expect(wave.locator('canvas').first()).toBeVisible();
        const {x, y, width} = await wave.boundingBox();
        await view.mouse.move(x + width * 0.25, y + 60);
        await view.mouse.down();
        await view.mouse.move(x + width * 0.75, y + 60, {steps: 10});
        await view.mouse.up();
        const keep = view.getByRole('button', {name: '選択範囲だけ残す'});
        await expect(keep).toBeEnabled();
        await keep.click();
    };
    await page.evaluate(() => child.document.getElementById('root').append(document.querySelector('.twpm')));
    await trim(child);
    await expect(child.locator('.twpm-audio-time')).toHaveText(/\/ 0\.5\d$/u);
    await page.evaluate(() => document.getElementById('root').append(child.document.querySelector('.twpm')));
    await child.close();
    await trim(page);
    await expect(page.locator('.twpm-audio-time')).toHaveText(/\/ 0\.2\d$/u);
    await page.getByRole('button', {name: 'ファイルを保存', exact: true}).click();
    await expect(status(page)).toHaveText('「meow.wav」に保存しました');
    const samples = await page.evaluate(() => (window.saved.at(-1).bytes.length - 44) / 2);
    assert.ok(samples > 1900 && samples < 2200);
});

test('draws the waveform before the player reports its duration', async t => {
    const page = await open(t);
    await page.evaluate(() => {
        const media = HTMLMediaElement.prototype;
        Object.defineProperty(media, 'duration', {get: () => NaN});
        const listen = media.addEventListener;
        media.addEventListener = function (type, ...args) {
            if (type !== 'loadedmetadata') listen.call(this, type, ...args);
        };
    });
    await mountSound(page);
    await expect(page.locator('.twpm-audio-wave canvas').first()).toBeVisible();
    await expect(status(page)).toHaveText('');
    await expect(page.locator('.twpm-audio-time')).toHaveText('0.00 / 1.00');
});

test('the host can distinguish failure, newer edits, completed and disposed audio saves', async t => {
    const page = await open(t);
    await mountSound(page);
    await expect(page.locator('.twpm-audio-time')).toHaveText('0.00 / 1.00');
    await page.evaluate(() => {
        rootSession.dispose();
        mountFile({name: 'sound.wav', bytes: wav, save() {
            window.write = Promise.withResolvers();
            return write.promise;
        }});
    });
    await expect(page.locator('.twpm-audio-time')).toHaveText('0.00 / 1.00');
    const box = await page.locator('.twpm-audio-wave').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + 60);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * .75, box.y + 60, {steps: 8});
    await page.mouse.up();
    await page.getByRole('button', {name: '選択範囲だけ残す'}).click();
    const startSave = async () => {
        await page.evaluate(() => {window.write = undefined; window.saving = rootSession.saveWithResult();});
        await page.waitForFunction(() => window.write);
    };
    const finishSave = () => page.evaluate(async () => {
        write.resolve('sound.wav');
        return [(await saving).status, rootSession.isDirty()];
    });
    await startSave();
    assert.deepEqual(await page.evaluate(async () => {
        write.reject(new Error('write rejected'));
        const result = await saving;
        return [result.status, result.cause.message, rootSession.isDirty()];
    }), ['failed', 'write rejected', true]);
    await startSave();
    await page.getByRole('button', {name: '元に戻す'}).click();
    await expect(page.locator('.twpm-audio-time')).toHaveText('0.00 / 1.00');
    assert.deepEqual(await finishSave(), ['still-dirty', true]);
    await startSave();
    assert.deepEqual(await finishSave(), ['saved', false]);
    await page.getByRole('button', {name: 'やり直す'}).click();
    await startSave();
    await page.evaluate(() => rootSession.dispose());
    assert.equal((await finishSave())[0], 'cancelled');
});
