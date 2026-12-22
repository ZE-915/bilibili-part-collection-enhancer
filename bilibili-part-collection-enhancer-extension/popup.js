/* popup：七个功能的开关，带「自定义」的项发消息给内容脚本，
   在视频页右侧打开和油猴版一样的设置面板。设置存在 chrome.storage.sync，
   内容脚本通过 storage.onChanged 实时同步。 */
const FEATURES = [
    { key: 'subtitle', label: '【1】分P小标题', panel: 'open-subtitle-panel', def: true },
    { key: 'fullscreen', label: '【2】全屏左上角标题开关', def: false },
    { key: 'partTime', label: '【3】分P视频合集累计时间', def: true },
    { key: 'pinTitle', label: '【4】快捷键钉住标题', panel: 'open-pin-panel', def: true },
    { key: 'wrapTitle', label: '【5】选集列表标题自动换行', def: true },
    { key: 'podSize', label: '【6】选集列表宽高', panel: 'open-pod-panel', def: true },
    { key: 'collectionTime', label: '【7】合集视频累计时间', def: true },
];

const rowsEl = document.getElementById('rows');
const switches = {};

for (const feature of FEATURES) {
    const row = document.createElement('div');
    row.className = 'row';

    const label = document.createElement('div');
    label.className = 'label';
    label.textContent = feature.label;
    row.appendChild(label);

    if (feature.panel) {
        const btn = document.createElement('button');
        btn.className = 'custom';
        btn.textContent = '自定义';
        btn.addEventListener('click', async () => {
            const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
            if (tab?.id) {
                chrome.tabs.sendMessage(tab.id, { type: feature.panel }).catch(() => {});
                window.close();
            }
        });
        row.appendChild(btn);
    }

    const input = document.createElement('input');
    input.type = 'checkbox';
    input.className = 'switch';
    input.checked = feature.def;
    input.addEventListener('change', () => {
        chrome.storage.sync.set({ [feature.key]: input.checked });
    });
    switches[feature.key] = input;
    row.appendChild(input);

    rowsEl.appendChild(row);
}

chrome.storage.sync.get(null, items => {
    for (const feature of FEATURES) {
        if (items && feature.key in items) switches[feature.key].checked = !!items[feature.key];
    }
});
