import ImageEditor from 'tui-image-editor';
import colorPickerCss from 'tui-color-picker/dist/tui-color-picker.min.css?raw';
import css from 'tui-image-editor/dist/tui-image-editor.min.css?raw';
import {serve} from './protocol.js';

const japanese = {
    Crop: '切り抜き', Resize: 'サイズ変更', Flip: '反転', Rotate: '回転', Draw: '描画', Shape: '図形', Icon: 'アイコン',
    Text: '文字', Mask: 'マスク', Filter: 'フィルター', ZoomIn: '拡大', ZoomOut: '縮小', Hand: '手のひら', History: '履歴',
    Undo: '元に戻す', Redo: 'やり直す', Reset: 'リセット', Delete: '削除', DeleteAll: 'すべて削除',
    Apply: '適用', Cancel: 'キャンセル', Custom: '自由', Square: '正方形', Width: '幅', Height: '高さ',
    'Lock Aspect Ratio': '縦横比を固定', 'Flip X': '左右反転', 'Flip Y': '上下反転', Range: '太さ', Free: '自由線', Straight: '直線',
    Color: '色', Fill: '塗り', Stroke: '線', Rectangle: '四角形', Circle: '円', Triangle: '三角形', Bold: '太字', Italic: '斜体',
    Underline: '下線', Left: '左揃え', Center: '中央揃え', Right: '右揃え', 'Text size': '文字の大きさ',
    Arrow: '矢印', 'Arrow-2': '矢印 2', 'Arrow-3': '矢印 3', 'Star-1': '星 1', 'Star-2': '星 2', Polygon: '多角形',
    Location: '位置', Heart: 'ハート', Bubble: '吹き出し', 'Custom icon': '画像を選ぶ', 'Load Mask Image': 'マスク画像を選ぶ',
    Grayscale: 'グレースケール', Invert: '色の反転', Sepia: 'セピア', Sepia2: 'セピア 2', Blur: 'ぼかし', Sharpen: 'シャープ',
    Emboss: 'エンボス', 'Remove White': '白を透明に', Distance: '範囲', Brightness: '明るさ', Noise: 'ノイズ',
    Pixelate: 'モザイク', 'Color Filter': '色を透明に', Threshold: 'しきい値', Tint: '色合い', Multiply: '乗算', Blend: '合成'
};

const colorsFor = (dark: boolean) => dark ?
    {back: '#20242b', panel: '#2a2f38', text: '#e6e6e6', line: '#454b57', accent: '#8abaff'} :
    {back: '#eef0f4', panel: '#fff', text: '#444', line: '#d5d8df', accent: '#2468b7'};
const themeFor = (dark: boolean) => {
    const {back, panel, text, line, accent} = colorsFor(dark);
    return {
        // The defaults include a logo read from the network.
        'common.bi.image': '', 'common.bisize.width': '0', 'common.bisize.height': '0',
        'common.backgroundColor': back, 'common.border': '0', 'header.backgroundColor': 'transparent',
        'menu.backgroundColor': panel, 'menu.normalIcon.color': text, 'menu.activeIcon.color': accent,
        'menu.disabledIcon.color': line, 'menu.hoverIcon.color': accent,
        'submenu.backgroundColor': panel, 'submenu.partition.color': line,
        'submenu.normalIcon.color': text, 'submenu.activeIcon.color': accent,
        'submenu.normalLabel.color': text, 'submenu.activeLabel.color': accent,
        'checkbox.border': `1px solid ${line}`, 'checkbox.backgroundColor': panel,
        'range.pointer.color': accent, 'range.bar.color': line, 'range.subbar.color': accent,
        'range.value.color': text, 'range.value.border': `1px solid ${line}`, 'range.value.backgroundColor': panel,
        'range.title.color': text, 'colorpicker.button.border': `1px solid ${line}`, 'colorpicker.title.color': text
    };
};

let editor: ImageEditor;
let mime = 'image/png';
serve({
    async open(message, changed) {
        mime = message.mime;
        const style = document.createElement('style');
        const {back, panel, text, line} = colorsFor(message.dark);
        style.textContent = `${colorPickerCss}${css}
            html,body,#editor{height:100%;margin:0;overflow:hidden}
            .tui-image-editor-header-logo,.tui-image-editor-header-buttons{display:none!important}
            .tui-image-editor-container .tui-image-editor-controls{background:${panel};border-top:1px solid ${line}}
            .tui-image-editor-container .tui-image-editor-menu>.tui-image-editor-item.active{background:${back}}
            .tui-image-editor-container .tui-image-editor-checkbox>label>span{color:${text}}
            .tui-image-editor-container .tui-image-editor-canvas-container .lower-canvas{
                background:repeating-conic-gradient(#ddd 0 25%,#fff 0 50%) 0 0/16px 16px}`;
        const root = document.createElement('div');
        root.id = 'editor';
        document.head.append(style);
        document.body.append(root);
        const url = URL.createObjectURL(new Blob([message.bytes as Uint8Array<ArrayBuffer>], {type: mime}));
        // Checked first: the editor reports a picture it cannot read only as an unhandled rejection.
        const image = new Image();
        image.src = url;
        await image.decode();
        editor = new ImageEditor(root, {
            includeUI: {
                loadImage: {path: url, name: 'image'}, menuBarPosition: 'bottom', theme: themeFor(message.dark),
                locale: message.locale.toLowerCase().startsWith('ja') ? japanese : {}, uiSize: {width: '100%', height: '100%'}
            },
            usageStatistics: false
        } as ConstructorParameters<typeof ImageEditor>[1]);
        await new Promise<void>((resolve, reject) => {
            const started = Date.now();
            const check = () => {
                const size = editor.getCanvasSize();
                if (editor.getImageName() && size.width > 1) resolve();
                else if (Date.now() - started > 15000) reject(new Error('The picture did not open.'));
                else window.setTimeout(check, 50);
            };
            check();
        });
        // Opening the picture is not a change to undo.
        editor.clearUndoStack();
        for (const event of ['undoStackChanged', 'redoStackChanged', 'objectMoved', 'objectScaled', 'objectRotated']) {
            editor.on(event, changed);
        }
        return {lossy: false};
    },
    async read() {
        const url = editor.toDataURL({format: mime.slice('image/'.length), quality: 0.92});
        return Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), character => character.charCodeAt(0));
    }
});
