# TurboWarp Plus Editor: media editor

[日本語](README.ja.md)

Edits bitmap, SVG and sound files in a tab of [TurboWarp Plus Editor](https://github.com/kubohiroya/turbowarp-plus-editor).

| Files | Editor | Saved as |
| --- | --- | --- |
| `.png` `.jpg` `.jpeg` `.webp` | [TOAST UI Image Editor](https://github.com/nhn/tui.image-editor) | the same format |
| `.bmp` `.gif` `.avif`, animated PNG and WebP | the same, first frame only | a new file (`.png` if the format cannot be written) |
| `.svg` | [SVG-Edit](https://github.com/SVG-Edit/svgedit)'s canvas with a toolbar of its own | SVG |
| `.wav` | [wavesurfer.js](https://wavesurfer.xyz) with cut, copy, paste, trim, volume, fades, reverse and silence | 16-bit WAV |
| `.mp3` `.ogg` `.oga` `.opus` `.m4a` `.aac` `.flac` | the same | a new `.wav` file |

## Use

```ts
import {mediaKind, mountMediaEditor} from '@kubohiroya/turbowarp-plus-editor-media-editor';

if (mediaKind(file.name)) {
    const session = mountMediaEditor(parent, {
        name: file.name, bytes, locale: 'ja', dark: false,
        copyOnly: path.startsWith('assets/'),
        save: async ({bytes, name, copy}) => write(copy ? freeNameLike(name) : name, bytes)
    });
}
```

- `parent` needs a height. Each editor is loaded only when a file of its kind is opened.
- `save` resolves with the name the file was saved under. When `copy` is true the original must not be overwritten.
- With `copyOnly`, edits always go to a new file. Use it for project assets, whose names are the hash of their content.
- The session has `copy` (whether saving writes a new file), `save()`, `isDirty()`, `readUnsaved()` and `dispose()`. `onDirtyChange` tells when to look at them again.

## Safety and limits

- The bitmap and SVG editors run in a sandboxed frame with an origin of its own and no network access, so scripts in an SVG
  do not run and nothing is sent anywhere. The usage statistics of TOAST UI are off as well.
- The page's Content Security Policy must allow inline scripts and styles in `srcdoc` frames.
- SVG-Edit drops elements it does not know, such as scripts and animations. A notice says so when that happens. A `viewBox` that
  moves or scales the picture is saved as a group with a transform.
- Moving the frame in the page loads the editor again. The content stays; the undo history does not.

## Development

`npm run build`, `npm test` and `npm run test:browser` (headless). `TWPM_SCREENSHOTS=<folder>` saves screenshots.

MPL-2.0. The libraries keep their own licenses: see `dist/THIRD_PARTY_NOTICES.md` and `dist/FRAME_NOTICES.md`.
