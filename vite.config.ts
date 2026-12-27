import {copyFile} from 'node:fs/promises';
import {defineConfig} from 'vite';

export default defineConfig({
    plugins: [{name: 'frame-notices', closeBundle: () => copyFile('src/generated/frame-notices.md', 'dist/FRAME_NOTICES.md')}],
    build: {
        // The pinned Scratch GUI still parses the library with Webpack 4.
        target: 'es2017',
        minify: false,
        license: {fileName: 'THIRD_PARTY_NOTICES.md'},
        lib: {entry: 'src/index.ts', formats: ['es'], fileName: () => 'index.js'},
        rolldownOptions: {output: {chunkFileNames: '[name]-[hash].js'}}
    }
});
