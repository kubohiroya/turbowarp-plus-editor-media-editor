import assert from 'node:assert/strict';
import {test} from 'node:test';
import {expect} from '@playwright/test';
import {open, shot, status} from './browser.js';

const drawing = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="100 50 100 50" width="200" height="100">
<script>parent.document.title = 'hacked'</script><rect x="100" y="50" width="50" height="50" fill="#ff0000"/></svg>`;
const mountSvg = (page, name, source, id) => page.evaluate(({name, source, id}) =>
    mountFile({name, bytes: new TextEncoder().encode(source)}, id), {name, source, id});
const renderSaved = page => page.evaluate(async () => {
    const source = new TextDecoder().decode(window.saved.at(-1).bytes);
    const image = new Image();
    image.src = `data:image/svg+xml,${encodeURIComponent(source)}`;
    await image.decode();
    const context = new OffscreenCanvas(image.width, image.height).getContext('2d');
    context.drawImage(image, 0, 0);
    return {source, size: [image.width, image.height],
        pixels: [[50, 50], [150, 50]].map(([x, y]) => [...context.getImageData(x, y, 1, 1).data])};
});

test('edits an SVG whose view box moves the picture, without running its scripts', async t => {
    const page = await open(t);
    await mountSvg(page, 'cat.svg', drawing);
    const frame = page.frameLocator('iframe');
    await expect(page.getByText('このSVGには、ここで扱えない部分があります。', {exact: false})).toBeVisible();
    const save = page.getByRole('button', {name: 'ファイルを保存', exact: true});
    await expect(save).toBeDisabled();
    await frame.getByRole('button', {name: '四角形', exact: true}).click();
    const box = await frame.locator('#canvas').boundingBox();
    await page.mouse.move(box.x + 120, box.y + 20);
    await page.mouse.down();
    await page.mouse.move(box.x + 180, box.y + 80, {steps: 5});
    await page.mouse.up();
    await expect(save).toBeEnabled();
    await shot(page, 'svg');
    await save.click();
    await expect(status(page)).toHaveText('「cat.svg」に保存しました');
    const {source, size, pixels} = await renderSaved(page);
    assert.deepEqual({size, pixels}, {size: [200, 100], pixels: [[255, 0, 0, 255], [76, 151, 255, 255]]});
    assert.ok(!source.includes('script'));
    assert.notEqual(await page.title(), 'hacked');
    await frame.getByRole('button', {name: '元に戻す', exact: true}).click();
    await expect(save).toBeEnabled();
    await save.click();
    await page.waitForFunction(() => window.saved.length === 2);
    await expect(save).toBeDisabled();
    assert.deepEqual((await renderSaved(page)).pixels, [[255, 0, 0, 255], [0, 0, 0, 0]]);
});

test('two SVG files are edited side by side', async t => {
    const page = await open(t);
    await page.evaluate(() => {
        document.getElementById('root').style.height = document.getElementById('other').style.height = '50%';
        document.getElementById('other').hidden = false;
    });
    await mountSvg(page, 'a.svg', drawing, 'root');
    await mountSvg(page, 'b.svg', drawing, 'other');
    for (const id of ['root', 'other']) {
        const area = page.locator(`#${id}`);
        await expect(area.getByRole('button', {name: 'ファイルを保存'})).toBeDisabled();
        const frame = area.frameLocator('iframe');
        await frame.locator('#svgcontent rect').click();
        await frame.getByRole('button', {name: '削除', exact: true}).click();
        await expect(area.getByRole('button', {name: 'ファイルを保存'})).toBeEnabled();
        if (id === 'root') assert.equal(await page.evaluate(() => otherSession.isDirty()), false);
    }
});
