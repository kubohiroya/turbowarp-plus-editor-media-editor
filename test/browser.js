import assert from 'node:assert/strict';
import {after, before} from 'node:test';
import {readdir, readFile} from 'node:fs/promises';
import {chromium} from '@playwright/test';

const dist = new URL('../dist/', import.meta.url);
const origin = 'http://localhost:41019';
let browser;
before(async () => {browser = await chromium.launch({headless: true});});
after(() => browser.close());

export async function open(t) {
    const scripts = new Map(await Promise.all((await readdir(dist)).filter(name => name.endsWith('.js'))
        .map(async name => [`/${name}`, await readFile(new URL(name, dist))])));
    const context = await browser.newContext({viewport: {width: 1000, height: 700}});
    t.after(() => context.close());
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const errors = [];
    const requests = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {if (message.type() === 'error') errors.push(message.text());});
    t.after(() => assert.deepEqual({errors, requests}, {errors: [], requests: []}));
    await context.route('**/*', route => {
        const {origin: from, pathname} = new URL(route.request().url());
        if (from !== origin) {requests.push(route.request().url()); return route.abort();}
        return scripts.has(pathname) ? route.fulfill({body: scripts.get(pathname), contentType: 'text/javascript'}) :
            route.fulfill({contentType: 'text/html', body: `<!doctype html><meta charset="utf-8">
                <style>html,body{margin:0;height:100%;font:14px sans-serif}#root,#other{height:100%}</style>
                <div id="root"></div><div id="other" hidden></div><script type="module">
                import {mountMediaEditor, mediaKind} from '/index.js';
                window.mediaKind = mediaKind;
                window.saved = [];
                window.keys = [];
                document.addEventListener('keydown', event => window.keys.push(event.key));
                window.mountFile = (options, id = 'root') => window[id + 'Session'] = mountMediaEditor(document.getElementById(id), {
                    locale: 'ja', ...options, save: async file => {window.saved.push(file); return file.copy ? 'copy-' + file.name : file.name;}});
                </script>`});
    });
    await page.goto(origin);
    await page.waitForFunction(() => window.mountFile);
    return page;
}
export const status = page => page.getByRole('status');
export const shot = (page, name) => process.env.TWPM_SCREENSHOTS ? page.screenshot({path: `${process.env.TWPM_SCREENSHOTS}/${name}.png`}) : undefined;
export const mountPicture = (page, name, options = {}) => page.evaluate(async ({name, options}) => {
    const canvas = document.createElement('canvas');
    canvas.width = 200;
    canvas.height = 100;
    const context = canvas.getContext('2d');
    context.fillStyle = '#ff0000';
    context.fillRect(0, 0, 100, 100);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, name.endsWith('jpg') ? 'image/jpeg' : 'image/png'));
    mountFile({name, bytes: new Uint8Array(await blob.arrayBuffer()), ...options});
}, {name, options});
/** The size and some pixels of the last saved picture. */
export const savedPicture = (page, points, type = 'image/png') => page.evaluate(async ({points, type}) => {
    const {bytes, name, copy} = window.saved.at(-1);
    const bitmap = await createImageBitmap(new Blob([bytes], {type}));
    const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');
    context.drawImage(bitmap, 0, 0);
    return {name, copy, size: [bitmap.width, bitmap.height], pixels: points.map(([x, y]) => [...context.getImageData(x, y, 1, 1).data])};
}, {points, type});

