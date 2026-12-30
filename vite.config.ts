import {copyFile} from 'node:fs/promises';
import {defineConfig, type Plugin} from 'vite';

// WaveSurfer 8.1.7 bundles createDragStream into both modules. Bind its listeners
// at pointerdown: Dockview can move the same waveform between documents.
const waveformDrag: Plugin = {
    name: 'waveform-drag-window',
    enforce: 'pre',
    transform(code, id) {
        if (!/\/wavesurfer\.js\/dist\/(?:plugins\/regions|wavesurfer)\.esm\.js$/u.test(id)) return;
        const handler = /(\w+)=>\{(?=if\(\1\.button!==\w+\)return;if\(\w+\.has\(\1\.pointerId\)\))/gu;
        if ([...code.matchAll(handler)].length !== 1) {
            this.error('Check the WaveSurfer drag handler before updating ' + id);
        }
        return code.replace(handler, '$&const document=$1.currentTarget.ownerDocument,window=document.defaultView;');
    }
};

export default defineConfig({
    plugins: [waveformDrag, {name: 'frame-notices', closeBundle: () => copyFile('src/generated/frame-notices.md', 'dist/FRAME_NOTICES.md')}],
    build: {
        // The pinned Scratch GUI still parses the library with Webpack 4.
        target: 'es2017',
        minify: false,
        license: {fileName: 'THIRD_PARTY_NOTICES.md'},
        lib: {entry: 'src/index.ts', formats: ['es'], fileName: () => 'index.js'},
        rolldownOptions: {output: {chunkFileNames: '[name]-[hash].js'}}
    }
});
