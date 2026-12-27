# TurboWarp Plus Editor: メディアエディター

[English](README.md)

[TurboWarp Plus Editor](https://github.com/kubohiroya/turbowarp-plus-editor) のタブで、ビットマップ画像・SVG・音声のファイルを編集します。

| ファイル | エディター | 保存する形式 |
| --- | --- | --- |
| `.png` `.jpg` `.jpeg` `.webp` | [TOAST UI Image Editor](https://github.com/nhn/tui.image-editor) | 同じ形式 |
| `.bmp` `.gif` `.avif`、動く PNG と WebP | 同じ（最初の 1 コマだけ） | 新しいファイル（書き出せない形式は `.png`） |
| `.svg` | [SVG-Edit](https://github.com/SVG-Edit/svgedit) のキャンバスと独自のツールバー | SVG |
| `.wav` | [wavesurfer.js](https://wavesurfer.xyz) と、切り取り・コピー・貼り付け・範囲の切り出し・音量・フェード・逆再生・無音 | 16 ビットの WAV |
| `.mp3` `.ogg` `.oga` `.opus` `.m4a` `.aac` `.flac` | 同じ | 新しい `.wav` ファイル |

## 使い方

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

- `parent` には高さが必要です。各エディターは、その種類のファイルを開いたときにだけ読み込みます。
- `save` は、実際に保存した名前を返します。`copy` が true のときは、元のファイルを上書きしてはいけません。
- `copyOnly` を指定すると、編集した内容は必ず新しいファイルに保存します。名前が内容のハッシュになっている作品の素材に使います。
- 戻り値には `copy`（保存先が別のファイルになるか）・`save()`・`isDirty()`・`readUnsaved()`・`dispose()` があります。状態が変わると `onDirtyChange` を呼びます。

## 安全性と制限

- ビットマップと SVG のエディターは、ページとは別のオリジンの、通信できないサンドボックスのフレームで動きます。SVG の中のスクリプトは動かず、
  外部には何も送りません。TOAST UI の利用統計も止めています。
- ページの Content Security Policy は、`srcdoc` フレームのインラインスクリプトとスタイルを許可している必要があります。
- SVG-Edit が知らない要素（スクリプトやアニメーションなど）は失われます。そのときは画面で知らせます。絵を移動・拡大する `viewBox` は、
  変形を付けたグループとして保存します。
- ページの中でフレームを移動すると、エディターを読み込み直します。内容は残りますが、元に戻す履歴は消えます。

## 開発

`npm run build`、`npm test`、`npm run test:browser`（ヘッドレス）。`TWPM_SCREENSHOTS=<フォルダー>` を付けると画面を保存します。

MPL-2.0。ライブラリのライセンスは `dist/THIRD_PARTY_NOTICES.md` と `dist/FRAME_NOTICES.md` にあります。
