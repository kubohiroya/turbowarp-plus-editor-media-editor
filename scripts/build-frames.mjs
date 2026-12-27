// Bundles each sandboxed editor into one script, kept as text: a frame with an opaque origin cannot load it by address.
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {build} from 'vite';

// These come from the projects' repositories, since the packages leave them out.
const published = {'@svgedit/svgcanvas': 'licenses/svgedit.txt', 'tui-image-editor': 'licenses/tui-image-editor.txt'};
// The published files of tui-image-editor and tui-color-picker already contain these.
const packages = new Set(['fabric', 'tui-code-snippet']);
// SVG-Edit's PDF export is not used, and is larger than all the rest.
const withoutPdf = {
    name: 'without-pdf', enforce: 'pre',
    resolveId: id => ['jspdf', 'svg2pdf.js'].includes(id) ? '\0no-pdf' : undefined,
    load: id => id === '\0no-pdf' ? 'export const jsPDF = undefined;' : undefined
};

await mkdir('src/generated', {recursive: true});
await Promise.all(['bitmap', 'svg'].map(async name => {
    const result = await build({
        configFile: false, logLevel: 'warn', plugins: [withoutPdf],
        define: {'process.env.NODE_ENV': '"production"'},
        build: {write: false, minify: true, target: 'es2020', cssCodeSplit: false,
            lib: {entry: `src/frames/${name}.ts`, formats: ['iife'], name: 'frame', fileName: () => 'frame.js'}}
    });
    const {code, moduleIds} = result[0].output.find(file => file.type === 'chunk');
    for (const id of moduleIds) {
        const name = /.*node_modules\/((?:@[^/]+\/)?[^/]+)/u.exec(id)?.[1];
        if (name) packages.add(name);
    }
    // Inside a script element, only these two could end or change it.
    const safe = code.replace(/<\/script/giu, '<\\/script').replace(/<!--/gu, '<\\!--');
    await writeFile(`src/generated/${name}-frame.ts`, `const script: string = ${JSON.stringify(safe)};\nexport default script;\n`);
}));

// The bundles above carry these packages' code, which the notices of the main build cannot see.
const notices = [];
for (const name of [...packages].sort()) {
    const {version, license, repository} = JSON.parse(await readFile(`node_modules/${name}/package.json`, 'utf8'));
    let text;
    for (const path of [`node_modules/${name}/LICENSE`, published[name]].filter(Boolean)) {
        text ??= await readFile(path, 'utf8').catch(() => undefined);
    }
    if (!text) throw new Error(`${name} has no license text.`);
    notices.push(`## ${name} - ${version} (${license})\n\n${repository?.url ?? repository ?? ''}\n\n${text.trim()}`);
}
await writeFile('src/generated/frame-notices.md', `# Libraries inside the bitmap and SVG editors\n\n${notices.join('\n\n')}\n`);
