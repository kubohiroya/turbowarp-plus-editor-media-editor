import assert from 'node:assert/strict';
import {test} from 'node:test';
import {expect} from '@playwright/test';
import {mountPicture, open, savedPicture, shot, status} from './browser.js';

test('chooses the editor by the extension', async t => {
    const page = await open(t);
    assert.deepEqual(await page.evaluate(() => ['a.PNG', 'b.svg', 'c.wav', 'd.txt', 'constructor', 'png'].map(name => mediaKind(name) ?? null)),
        ['bitmap', 'svg', 'audio', null, null, null]);
});

test('edits a bitmap, undoes to unchanged and saves it', async t => {
    const page = await open(t);
    await mountPicture(page, 'cat.png');
    const frame = page.frameLocator('iframe');
    await expect(status(page)).toHaveText('');
    const save = page.getByRole('button', {name: 'ファイルを保存', exact: true});
    await expect(save).toBeDisabled();
    await frame.locator('.tie-btn-flip').click();
    await frame.locator('.tie-flip-button .flipX').click();
    await expect(save).toBeEnabled();
    await shot(page, 'bitmap');
    await page.keyboard.press('ControlOrMeta+z');
    await expect(save).toBeDisabled();
    await frame.locator('.tie-flip-button .flipX').click();
    await expect(save).toBeEnabled();
    await page.keyboard.press('ControlOrMeta+s');
    await expect(status(page)).toHaveText('「cat.png」に保存しました');
    await expect(save).toBeDisabled();
    assert.deepEqual(await savedPicture(page, [[20, 50], [180, 50]]),
        {name: 'cat.png', copy: false, size: [200, 100], pixels: [[0, 0, 0, 0], [255, 0, 0, 255]]});
    // Keys typed in the editor never reach the page, where the block editor listens.
    assert.deepEqual(await page.evaluate(() => window.keys), []);
});

test('keeps edits when the frame is moved in the page', async t => {
    const page = await open(t);
    await mountPicture(page, 'cat.png');
    const frame = page.frameLocator('iframe');
    await frame.locator('.tie-btn-flip').click();
    await frame.locator('.tie-flip-button .flipX').click();
    const save = page.getByRole('button', {name: 'ファイルを保存', exact: true});
    await expect(save).toBeEnabled();
    await page.evaluate(() => {
        const other = document.getElementById('other');
        other.hidden = false;
        other.append(document.querySelector('.twpm'));
    });
    await expect(frame.locator('.tie-btn-flip')).toBeVisible();
    await expect(save).toBeEnabled();
    await save.click();
    await expect(status(page)).toHaveText('「cat.png」に保存しました');
    assert.deepEqual((await savedPicture(page, [[180, 50]])).pixels, [[255, 0, 0, 255]]);
});

test('edits in another window, and goes on after moving between windows', async t => {
    const page = await open(t);
    const [child] = await Promise.all([page.waitForEvent('popup'), page.evaluate(() => {
        window.child = window.open('/child');
    })]);
    await child.waitForLoadState();
    // The code runs in the page, as Dockview draws a panel into another window.
    await page.evaluate(() => {
        const find = document.getElementById.bind(document);
        document.getElementById = id => id === 'root' ? child.document.getElementById(id) : find(id);
    });
    await mountPicture(page, 'cat.png');
    const save = view => view.getByRole('button', {name: 'ファイルを保存', exact: true});
    const flip = view => view.frameLocator('iframe').locator('.tie-flip-button .flipX');
    await child.frameLocator('iframe').locator('.tie-btn-flip').click();
    await flip(child).click();
    await expect(save(child)).toBeEnabled();
    await page.evaluate(() => {
        const other = document.getElementById('other');
        other.hidden = false;
        other.append(child.document.querySelector('.twpm'));
    });
    await expect(page.frameLocator('iframe').locator('.tie-btn-flip')).toBeVisible();
    await expect(save(page)).toBeEnabled();
    await save(page).click();
    await expect(status(page)).toHaveText('「cat.png」に保存しました');
    assert.deepEqual((await savedPicture(page, [[20, 50], [180, 50]])).pixels, [[0, 0, 0, 0], [255, 0, 0, 255]]);
});

test('the frame ignores a port that does not carry its key', async t => {
    const page = await open(t);
    await page.evaluate(() => {
        window.stolen = [];
        window.attempts = 0;
        // Capturing on the document comes before the editor's own listener on the frame.
        document.addEventListener('load', event => {
            if (event.target.tagName !== 'IFRAME') return;
            const {port1, port2} = new MessageChannel();
            port1.onmessage = ({data}) => window.stolen.push(data);
            event.target.contentWindow.postMessage({type: 'connect', key: 'other'}, '*', [port2]);
            port1.postMessage({type: 'read', id: 1});
            window.attempts++;
        }, true);
    });
    await mountPicture(page, 'cat.png');
    const frame = page.frameLocator('iframe');
    await frame.locator('.tie-btn-flip').click();
    await frame.locator('.tie-flip-button .flipX').click();
    await expect(page.getByRole('button', {name: 'ファイルを保存', exact: true})).toBeEnabled();
    assert.deepEqual(await page.evaluate(() => [window.attempts, window.stolen]), [1, []]);
});

test('saves project assets and formats it cannot write as copies', async t => {
    const page = await open(t);
    await mountPicture(page, 'photo.gif');
    await expect(page.getByText('この形式では保存できません。', {exact: false})).toBeVisible();
    const frame = page.frameLocator('iframe');
    await frame.locator('.tie-btn-flip').click();
    await frame.locator('.tie-flip-button .flipX').click();
    await page.getByRole('button', {name: '別名で保存', exact: true}).click();
    await expect(status(page)).toHaveText('「copy-photo.png」に保存しました');
    await page.evaluate(() => rootSession.dispose());
    await expect(page.locator('iframe')).toHaveCount(0);
    await mountPicture(page, 'asset.png', {copyOnly: true});
    await expect(page.getByText('作品の素材は上書きしません。', {exact: false})).toBeVisible();
    await page.evaluate(() => rootSession.dispose());
    await page.evaluate(() => mountFile({name: 'broken.png', bytes: new Uint8Array([1, 2, 3])}));
    await expect(status(page)).toHaveText('このファイルを編集用に開けませんでした。');
});
