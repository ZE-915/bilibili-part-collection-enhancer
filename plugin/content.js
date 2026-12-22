
// icon使用.ico搜索，在网络抓包里找favicon.ico，一般都是这个名，找后缀就行
// 往 Vue 管理的 DOM 里插入了 h3 和 br 两个外来节点，Vue 重新渲染时可能移除或挪动它们，MutationObserver 又立刻插回去，双方反复打架占满主线程，封面、评论这些懒加载就排不上队了。
// 禁用脚本恢复正常、改成 CSS::after 后也恢复正常，都验证了这一点。一句话：改文字和属性可以，往 Vue 的地盘里插节点不行。

//const el = document.querySelector('.up-info__btn-panel.old-charge-btn > span');
//if (el && el.textContent!== 'nihao') el.textContent = 'nihao';


(function () {
    'use strict';
    console.log('[B站增强] 脚本已运行');

    /* 功能开关：在插件 popup 里切换，设置保存在 chrome.storage，刷新后仍有效 */
    const settings = {
        subtitle: true,
        fullscreen: false,  // 默认为关
        partTime: true,
        pinTitle: true,  // 快捷键钉住标题，默认开
        pinKey: 'b',  // 钉住标题的快捷键，默认 B
        wrapTitle: true,  // 选集列表标题自动换行，默认开
        podSize: true,  // 选集列表宽高自定义，默认开（没改过数值时不改变布局）
        podWidth: 0,  // 0 = 用B站默认宽度
        podHeight: 0,  // 0 = 用B站默认高度
        collectionTime: true,  // 合集视频累计时间，默认开
    };

    /* 分P小标题样式：字号 / 颜色 / 粗细，同样保存在 chrome.storage */
    const subtitleStyleDefaults = { fontSize: 16, color: '#ff6699', fontWeight: 'bold' };
    const subtitleStyle = {
        fontSize: Math.min(32, Math.max(10, Number(subtitleStyleDefaults.fontSize) || subtitleStyleDefaults.fontSize)),
        color: /^#[0-9a-f]{6}$/i.test(subtitleStyleDefaults.color)
            ? subtitleStyleDefaults.color.toLowerCase()
            : subtitleStyleDefaults.color,
        fontWeight: subtitleStyleDefaults.fontWeight === 'normal' ? 'normal' : 'bold',
    };

    /* 钉住标题样式：和分P小标题分开管理，默认值相同但互不影响 */
    const pinStyleDefaults = { fontSize: 16, color: '#ff6699', fontWeight: 'bold' };
    const pinStyle = {
        fontSize: Math.min(32, Math.max(10, Number(pinStyleDefaults.fontSize) || pinStyleDefaults.fontSize)),
        color: /^#[0-9a-f]{6}$/i.test(pinStyleDefaults.color)
            ? pinStyleDefaults.color.toLowerCase()
            : pinStyleDefaults.color,
        fontWeight: pinStyleDefaults.fontWeight === 'normal' ? 'normal' : 'bold',
    };

    /* 插件版没有油猴菜单：开关在 popup 里，自定义面板由 popup 发消息打开。
       registerMenus 保留为空函数，面板代码里同步菜单的调用不用改 */
    const registerMenus = () => {};

    /* 设置保存到 chrome.storage.sync，popup 改了设置会通过 onChanged 同步回来。
       颜色选择器拖动时 input 事件会连发，而 sync 存储每分钟有写入次数上限，
       所以合并写入：停手 250ms 后只写一次，预览仍由样式变量即时生效 */
    let saveTimer = null;
    const flushSettings = () => {
        if (!saveTimer) return;
        clearTimeout(saveTimer);
        saveTimer = null;
        chrome.storage.sync.set({
            ...settings,
            subtitleFontSize: subtitleStyle.fontSize,
            subtitleColor: subtitleStyle.color,
            subtitleFontWeight: subtitleStyle.fontWeight,
            pinFontSize: pinStyle.fontSize,
            pinColor: pinStyle.color,
            pinFontWeight: pinStyle.fontWeight,
        });
    };
    const saveSettings = () => {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(flushSettings, 250);
    };
    window.addEventListener('pagehide', flushSettings);

    const applyStoredSettings = items => {
        if (!items) return;
        for (const key of Object.keys(settings)) {
            if (key in items) settings[key] = items[key];
        }
        if (items.subtitleFontSize) subtitleStyle.fontSize = Math.min(32, Math.max(10, Number(items.subtitleFontSize) || 16));
        if (/^#[0-9a-f]{6}$/i.test(items.subtitleColor || '')) subtitleStyle.color = items.subtitleColor.toLowerCase();
        if (items.subtitleFontWeight) subtitleStyle.fontWeight = items.subtitleFontWeight === 'normal' ? 'normal' : 'bold';
        if (items.pinFontSize) pinStyle.fontSize = Math.min(32, Math.max(10, Number(items.pinFontSize) || 16));
        if (/^#[0-9a-f]{6}$/i.test(items.pinColor || '')) pinStyle.color = items.pinColor.toLowerCase();
        if (items.pinFontWeight) pinStyle.fontWeight = items.pinFontWeight === 'normal' ? 'normal' : 'bold';
        applySubtitleStyle();
        applyPinStyle();
        scheduleApply();
    };

    /* 页面数据（分P时长、合集 ugc_season）：内容脚本和页面隔离，读不到
       __INITIAL_STATE__，靠注入 page-bridge.js 在页面里读出来再发消息回来 */
    let pageData = null;
    let bridgeRetries = 0;
    window.addEventListener('message', event => {
        if (event.source !== window || event.data?.type !== 'bili-enhancer-page-data') return;
        pageData = event.data.videoData;
        bridgeRetries = 0;
        scheduleApply();
    });
    /* 注入一次桥接脚本读页面数据。刚打开时数据可能还没就绪，读不到就重试几次；
       站内不刷新切换到别的视频时地址栏 BV 号会变，也要重新读，不能一直用旧视频的数据 */
    const requestPageData = () => {
        const bridge = document.createElement('script');
        bridge.src = chrome.runtime.getURL('page-bridge.js');
        bridge.onload = () => bridge.remove();
        (document.head || document.documentElement).appendChild(bridge);
    };
    requestPageData();
    let lastBvid = location.pathname.match(/BV[0-9A-Za-z]+/)?.[0] || '';
    setInterval(() => {
        const bvid = location.pathname.match(/BV[0-9A-Za-z]+/)?.[0] || '';
        if (bvid !== lastBvid) {
            lastBvid = bvid;
            bridgeRetries = 0;
            requestPageData();
        } else if (!pageData && bridgeRetries < 10) {
            bridgeRetries++;
            requestPageData();
        }
    }, 1000);

    /* 增加分P小标题（不包含合集中的分P） */

    if (!document.getElementById('bili-part-subtitle-style')) {
        const style = document.createElement('style');
        style.id = 'bili-part-subtitle-style';
        style.textContent = `
#viewbox_report > div.video-info-title[data-bili-part-title]::after{content:attr(data-bili-part-title);display:block;font-size:var(--bili-part-subtitle-size,16px);font-weight:var(--bili-part-subtitle-weight,bold);color:var(--bili-part-subtitle-color,#ff6699);margin-top:6px;line-height:1.4;}
#viewbox_report:has(> div.video-info-title[data-bili-part-title]){height:auto !important;padding-bottom:16px;}
#mirror-vdcon > div.right-container > div > div.rcmd-tab > div.video-pod.video-pod > div.video-pod__header > div[data-bili-part-time]::after{content:attr(data-bili-part-time);margin-left:auto;font-size:13px;color:#61666d;white-space:nowrap;}
#mirror-vdcon .video-pod__header > div.header-bottom[data-bili-collection-time]{display:flex;align-items:center;}
#mirror-vdcon .video-pod__header > div.header-bottom[data-bili-collection-time] > div.left{order:1;}
#mirror-vdcon .video-pod__header > div.header-bottom[data-bili-collection-time]::after{content:attr(data-bili-collection-time);order:2;margin-left:auto;margin-right:12px;font-size:13px;color:#61666d;white-space:nowrap;}
#mirror-vdcon .video-pod__header > div.header-bottom[data-bili-collection-time] > div.right{order:3;}
.bili-settings-panel{position:fixed;top:80px;right:24px;width:340px;max-width:calc(100vw - 32px);box-sizing:border-box;background:#fff;color:#18191c;border:1px solid #e3e5e7;border-radius:12px;box-shadow:0 8px 30px rgba(0,0,0,.18);z-index:99999;padding:18px 20px 16px;font-size:14px;font-family:"PingFang SC","Microsoft YaHei",sans-serif;}
.bili-settings-panel .bili-panel-title{font-size:16px;font-weight:bold;padding-bottom:10px;border-bottom:2px solid #ff6699;}
.bili-settings-panel .bili-panel-row{display:flex;align-items:center;gap:12px;margin-top:14px;}
.bili-settings-panel .bili-panel-label{width:48px;flex:none;color:#61666d;}
.bili-settings-panel input[type="number"],.bili-settings-panel input[type="text"],.bili-settings-panel select{flex:1;min-width:0;height:36px;box-sizing:border-box;border:1px solid #e3e5e7;border-radius:8px;padding:0 10px;background:#fff;color:#18191c;font-size:14px;outline:none;}
.bili-settings-panel input[type="number"]:focus,.bili-settings-panel input[type="text"]:focus,.bili-settings-panel select:focus{border-color:#ff6699;}
.bili-settings-panel input[type="color"]{width:44px;height:36px;flex:none;box-sizing:border-box;border:1px solid #e3e5e7;border-radius:8px;padding:3px;background:#fff;cursor:pointer;}
.bili-settings-panel .bili-panel-switch{appearance:none;-webkit-appearance:none;width:44px;height:24px;flex:none;margin:0;border-radius:999px;background:#c9ccd0;position:relative;cursor:pointer;transition:background .2s;outline:none;}
.bili-settings-panel .bili-panel-switch::after{content:"";position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:#fff;transition:left .2s;}
.bili-settings-panel .bili-panel-switch:checked{background:#ff6699;}
.bili-settings-panel .bili-panel-switch:checked::after{left:23px;}
.bili-settings-panel .bili-panel-hint{margin-top:14px;text-align:right;font-size:12px;color:#9499a0;}
.bili-settings-panel .bili-panel-hint2{margin-top:0;text-align:right;font-size:12px;color:#9499a0;}
.bili-settings-panel .bili-panel-footer{display:flex;justify-content:flex-end;gap:10px;margin-top:12px;padding-top:14px;border-top:1px solid #f1f2f3;}
.bili-settings-panel .bili-panel-footer button{border:none;border-radius:8px;padding:8px 18px;background:#f1f2f3;color:#18191c;font-size:14px;font-weight:600;cursor:pointer;}
.bili-settings-panel .bili-panel-footer button:hover{background:#e3e5e7;}
.bili-settings-panel .bili-panel-keybtn{flex:1;min-width:0;height:36px;box-sizing:border-box;border:1px solid #e3e5e7;border-radius:8px;padding:0 10px;background:#fff;color:#18191c;font-size:14px;text-align:left;cursor:pointer;outline:none;}
.bili-settings-panel .bili-panel-keybtn:hover,.bili-settings-panel .bili-panel-keybtn:focus{border-color:#ff6699;}
#bili-part-title-pin{position:absolute;top:12px;left:50%;transform:translateX(-50%);z-index:99999;pointer-events:none;background:rgba(0,0,0,.45);color:var(--bili-pin-title-color,#ff6699);font-size:var(--bili-pin-title-size,16px);font-weight:var(--bili-pin-title-weight,bold);padding:6px 14px;border-radius:8px;max-width:90%;box-sizing:border-box;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:center;font-family:"PingFang SC","Microsoft YaHei",sans-serif;}
`;
        document.head.appendChild(style);
    }

    /* 把样式写进 CSS 变量，小标题的 ::after 读变量，改动立刻生效 */
    const applySubtitleStyle = () => {
        document.documentElement.style.setProperty('--bili-part-subtitle-size', `${subtitleStyle.fontSize}px`);
        document.documentElement.style.setProperty('--bili-part-subtitle-color', subtitleStyle.color);
        document.documentElement.style.setProperty('--bili-part-subtitle-weight', subtitleStyle.fontWeight);
    };
    const saveSubtitleStyle = () => {
        saveSettings();
        applySubtitleStyle();
    };
    applySubtitleStyle();

    /* 钉住标题的样式变量，和小标题那套分开 */
    const applyPinStyle = () => {
        document.documentElement.style.setProperty('--bili-pin-title-size', `${pinStyle.fontSize}px`);
        document.documentElement.style.setProperty('--bili-pin-title-color', pinStyle.color);
        document.documentElement.style.setProperty('--bili-pin-title-weight', pinStyle.fontWeight);
    };
    const savePinStyle = () => {
        saveSettings();
        applyPinStyle();
    };
    applyPinStyle();

    /* 分P小标题自定义弹窗：挂在 body 上，不进 Vue 管理的区域 */
    let closeSubtitlePanel = null;
    let closePinPanel = null;
    let closePodPanel = null;
    const openSubtitlePanel = () => {
        if (closeSubtitlePanel) { closeSubtitlePanel(); return; }  // 再点一次菜单就关掉
        closePinPanel?.();  // 弹窗只开一个
        closePodPanel?.();
        const panel = document.createElement('div');
        panel.id = 'bili-part-subtitle-panel';
        panel.className = 'bili-settings-panel';
        panel.innerHTML = `
            <div class="bili-panel-title">分P小标题样式</div>
            <div class="bili-panel-row">
                <span class="bili-panel-label">开关</span>
                <input type="checkbox" class="bili-panel-switch" data-role="switch" ${settings.subtitle ? 'checked' : ''}>
                <span data-role="switch-text">${settings.subtitle ? '开' : '关'}</span>
            </div>
            <div class="bili-panel-row">
                <span class="bili-panel-label">字号</span>
                <input type="number" data-role="size" min="10" max="32" style="width:100px;flex:none" step="1" value="${subtitleStyle.fontSize}">
                <span>px</span>
            </div>
            <div class="bili-panel-row">
                <span class="bili-panel-label">颜色</span>
                <input type="color" data-role="color-picker" value="${subtitleStyle.color}">
                <input type="text" data-role="color-text" maxlength="7" spellcheck="false" value="${subtitleStyle.color}">
            </div>
            <div class="bili-panel-row">
                <span class="bili-panel-label">粗细</span>
                <select data-role="weight">
                    <option value="normal" ${subtitleStyle.fontWeight === 'normal' ? 'selected' : ''}>默认</option>
                    <option value="bold" ${subtitleStyle.fontWeight === 'bold' ? 'selected' : ''}>bold 粗体</option>
                </select>
            </div>
            <div class="bili-panel-hint">实时预览 — 改动即时生效</div>
            <div class="bili-panel-footer">
                <button type="button" data-role="reset">重置默认</button>
                <button type="button" data-role="close">关闭</button>
            </div>`;
        document.body.appendChild(panel);

        const el = role => panel.querySelector(`[data-role="${role}"]`);
        const switchEl = el('switch');
        const switchTextEl = el('switch-text');
        const sizeEl = el('size');
        const colorPickerEl = el('color-picker');
        const colorTextEl = el('color-text');
        const weightEl = el('weight');

        const onKeydown = event => { if (event.key === 'Escape') closeSubtitlePanel?.(); };
        closeSubtitlePanel = () => {
            document.removeEventListener('keydown', onKeydown);
            panel.remove();
            closeSubtitlePanel = null;
        };
        document.addEventListener('keydown', onKeydown);

        switchEl.addEventListener('change', () => {
            settings.subtitle = switchEl.checked;
            saveSettings();
            switchTextEl.textContent = settings.subtitle ? '开' : '关';
            registerMenus();  // 设置已保存，popup 打开时会读到最新状态
            scheduleApply();
        });
        // 数字输入框：上下箭头或键盘上下键调节，输入合法值时实时生效
        sizeEl.addEventListener('input', () => {
            const value = Number(sizeEl.value);
            if (value >= 10 && value <= 32) {
                subtitleStyle.fontSize = value;
                saveSubtitleStyle();
            }
        });
        sizeEl.addEventListener('change', () => {
            subtitleStyle.fontSize = Math.min(32, Math.max(10, Number(sizeEl.value) || subtitleStyleDefaults.fontSize));
            sizeEl.value = subtitleStyle.fontSize;
            saveSubtitleStyle();
        });
        colorPickerEl.addEventListener('input', () => {
            subtitleStyle.color = colorPickerEl.value;
            colorTextEl.value = subtitleStyle.color;
            saveSubtitleStyle();
        });
        colorTextEl.addEventListener('input', () => {
            const value = colorTextEl.value.trim().toLowerCase();
            if (/^#[0-9a-f]{6}$/.test(value)) {
                subtitleStyle.color = value;
                colorPickerEl.value = value;
                saveSubtitleStyle();
            }
        });
        colorTextEl.addEventListener('change', () => { colorTextEl.value = subtitleStyle.color; });
        weightEl.addEventListener('change', () => {
            subtitleStyle.fontWeight = weightEl.value === 'normal' ? 'normal' : 'bold';
            saveSubtitleStyle();
        });
        el('reset').addEventListener('click', () => {
            Object.assign(subtitleStyle, subtitleStyleDefaults);
            sizeEl.value = subtitleStyle.fontSize;
            colorPickerEl.value = subtitleStyle.color;
            colorTextEl.value = subtitleStyle.color;
            weightEl.value = subtitleStyle.fontWeight;
            saveSubtitleStyle();
        });
        el('close').addEventListener('click', () => closeSubtitlePanel?.());
    };

    /* 钉住标题设置弹窗：开关 + 自定义快捷键 + 样式（字号/颜色/粗细，参考【1】），弹窗外观与分P小标题共用 */
    const formatPinKey = key => key === ' ' ? '空格' : (key.length === 1 ? key.toUpperCase() : key);
    const openPinPanel = () => {
        if (closePinPanel) { closePinPanel(); return; }  // 再点一次菜单就关掉
        closeSubtitlePanel?.();  // 弹窗只开一个
        closePodPanel?.();
        const panel = document.createElement('div');
        panel.id = 'bili-pin-title-panel';
        panel.className = 'bili-settings-panel';
        panel.innerHTML = `
            <div class="bili-panel-title">钉住标题</div>
            <div class="bili-panel-row">
                <span class="bili-panel-label">开关</span>
                <input type="checkbox" class="bili-panel-switch" data-role="switch" ${settings.pinTitle ? 'checked' : ''}>
                <span data-role="switch-text">${settings.pinTitle ? '开' : '关'}</span>
            </div>
            <div class="bili-panel-row">
                <span class="bili-panel-label">快捷键</span>
                <button type="button" class="bili-panel-keybtn" data-role="key">${formatPinKey(settings.pinKey)}</button>
            </div>
            <div class="bili-panel-row">
                <span class="bili-panel-label">字号</span>
                <input type="number" data-role="size" min="10" max="32" style="width:100px;flex:none" step="1" value="${pinStyle.fontSize}">
                <span>px</span>
            </div>
            <div class="bili-panel-row">
                <span class="bili-panel-label">颜色</span>
                <input type="color" data-role="color-picker" value="${pinStyle.color}">
                <input type="text" data-role="color-text" maxlength="7" spellcheck="false" value="${pinStyle.color}">
            </div>
            <div class="bili-panel-row">
                <span class="bili-panel-label">粗细</span>
                <select data-role="weight">
                    <option value="normal" ${pinStyle.fontWeight === 'normal' ? 'selected' : ''}>默认</option>
                    <option value="bold" ${pinStyle.fontWeight === 'bold' ? 'selected' : ''}>bold 粗体</option>
                </select>
            </div>
            <div class="bili-panel-hint">点击快捷键框后按下要设置的按键，Esc 取消</div>
            <div class="bili-panel-hint2">注意：只支持单键快捷键，不支持组合键</div>
            <div class="bili-panel-hint2"> — 改动即时生效</div>
            <div class="bili-panel-footer">
                <button type="button" data-role="reset">重置默认</button>
                <button type="button" data-role="close">关闭</button>
            </div>`;
        document.body.appendChild(panel);

        const el = role => panel.querySelector(`[data-role="${role}"]`);
        const switchEl = el('switch');
        const switchTextEl = el('switch-text');
        const keyBtnEl = el('key');
        const sizeEl = el('size');
        const colorPickerEl = el('color-picker');
        const colorTextEl = el('color-text');
        const weightEl = el('weight');

        let capturing = false;
        const stopCapture = () => {
            capturing = false;
            document.removeEventListener('keydown', onCapture, true);
            keyBtnEl.textContent = formatPinKey(settings.pinKey);
            keyBtnEl.blur();  // 不然按钮保持焦点，按空格会误触发点击
        };
        const onCapture = event => {
            event.preventDefault();
            event.stopPropagation();  // 录制按键时不要触发钉住/取消
            if (event.key === 'Escape') { stopCapture(); return; }
            if (['Control', 'Alt', 'Shift', 'Meta'].includes(event.key)) return;  // 单独按修饰键不算，继续等
            settings.pinKey = event.key.length === 1 ? event.key.toLowerCase() : event.key;
            saveSettings();
            stopCapture();
        };
        keyBtnEl.addEventListener('click', () => {
            if (capturing) return;
            capturing = true;
            keyBtnEl.textContent = '请按快捷键…';
            document.addEventListener('keydown', onCapture, true);
        });

        const onKeydown = event => { if (event.key === 'Escape' && !capturing) closePinPanel?.(); };
        closePinPanel = () => {
            if (capturing) stopCapture();
            document.removeEventListener('keydown', onKeydown);
            panel.remove();
            closePinPanel = null;
        };
        document.addEventListener('keydown', onKeydown);

        switchEl.addEventListener('change', () => {
            settings.pinTitle = switchEl.checked;
            saveSettings();
            switchTextEl.textContent = settings.pinTitle ? '开' : '关';
            registerMenus();  // 设置已保存，popup 打开时会读到最新状态
            scheduleApply();  // 关掉时如果正钉着会自动取消
        });
        sizeEl.addEventListener('input', () => {
            const value = Number(sizeEl.value);
            if (value >= 10 && value <= 32) {
                pinStyle.fontSize = value;
                savePinStyle();
            }
        });
        sizeEl.addEventListener('change', () => {
            pinStyle.fontSize = Math.min(32, Math.max(10, Number(sizeEl.value) || pinStyleDefaults.fontSize));
            sizeEl.value = pinStyle.fontSize;
            savePinStyle();
        });
        colorPickerEl.addEventListener('input', () => {
            pinStyle.color = colorPickerEl.value;
            colorTextEl.value = pinStyle.color;
            savePinStyle();
        });
        colorTextEl.addEventListener('input', () => {
            const value = colorTextEl.value.trim().toLowerCase();
            if (/^#[0-9a-f]{6}$/.test(value)) {
                pinStyle.color = value;
                colorPickerEl.value = value;
                savePinStyle();
            }
        });
        colorTextEl.addEventListener('change', () => { colorTextEl.value = pinStyle.color; });
        weightEl.addEventListener('change', () => {
            pinStyle.fontWeight = weightEl.value === 'normal' ? 'normal' : 'bold';
            savePinStyle();
        });
        el('reset').addEventListener('click', () => {
            settings.pinTitle = true;
            settings.pinKey = 'b';
            Object.assign(pinStyle, pinStyleDefaults);
            sizeEl.value = pinStyle.fontSize;
            colorPickerEl.value = pinStyle.color;
            colorTextEl.value = pinStyle.color;
            weightEl.value = pinStyle.fontWeight;
            savePinStyle();
            switchEl.checked = true;
            switchTextEl.textContent = '开';
            if (capturing) stopCapture(); else keyBtnEl.textContent = formatPinKey(settings.pinKey);
            registerMenus();
            scheduleApply();
        });
        el('close').addEventListener('click', () => closePinPanel?.());
    };

    /* 选集列表宽高弹窗：开关 + 宽度/高度数字框，参考【1】 */
    const measurePodSize = () => {
        const podEl = document.querySelector('#mirror-vdcon .video-pod');
        const rect = podEl?.getBoundingClientRect();
        return {
            width: Math.round(rect?.width) || 350,
            height: Math.round(rect?.height) || 320,
        };
    };
    const openPodPanel = () => {
        if (closePodPanel) { closePodPanel(); return; }  // 再点一次菜单就关掉
        closeSubtitlePanel?.();  // 弹窗只开一个
        closePinPanel?.();
        const measured = measurePodSize();
        const panel = document.createElement('div');
        panel.id = 'bili-pod-size-panel';
        panel.className = 'bili-settings-panel';
        panel.innerHTML = `
            <div class="bili-panel-title">选集列表宽高</div>
            <div class="bili-panel-row">
                <span class="bili-panel-label">开关</span>
                <input type="checkbox" class="bili-panel-switch" data-role="switch" ${settings.podSize ? 'checked' : ''}>
                <span data-role="switch-text">${settings.podSize ? '开' : '关'}</span>
            </div>
            <div class="bili-panel-row">
                <span class="bili-panel-label">宽度</span>
                <input type="number" data-role="width" min="260" max="600" style="width:100px;flex:none" step="10" value="${settings.podWidth || measured.width}">
                <span>px</span>
            </div>
            <div class="bili-panel-row">
                <span class="bili-panel-label">高度</span>
                <input type="number" data-role="height" min="160" max="800" style="width:100px;flex:none" step="10" value="${settings.podHeight || measured.height}">
                <span>px</span>
            </div>
            <div class="bili-panel-hint">实时预览 — 改动即时生效</div>
            <div class="bili-panel-footer">
                <button type="button" data-role="reset">重置默认</button>
                <button type="button" data-role="close">关闭</button>
            </div>`;
        document.body.appendChild(panel);

        const el = role => panel.querySelector(`[data-role="${role}"]`);
        const switchEl = el('switch');
        const switchTextEl = el('switch-text');
        const widthEl = el('width');
        const heightEl = el('height');

        const onKeydown = event => { if (event.key === 'Escape') closePodPanel?.(); };
        closePodPanel = () => {
            document.removeEventListener('keydown', onKeydown);
            panel.remove();
            closePodPanel = null;
        };
        document.addEventListener('keydown', onKeydown);

        switchEl.addEventListener('change', () => {
            settings.podSize = switchEl.checked;
            saveSettings();
            switchTextEl.textContent = settings.podSize ? '开' : '关';
            registerMenus();  // 设置已保存，popup 打开时会读到最新状态
            scheduleApply();  // 关掉时恢复B站默认宽高
        });
        const bindSizeInput = (inputEl, key, min, max) => {
            inputEl.addEventListener('input', () => {
                const value = Number(inputEl.value);
                if (value >= min && value <= max) {
                    settings[key] = value;
                    saveSettings();
                    scheduleApply();
                }
            });
            inputEl.addEventListener('change', () => {
                settings[key] = Math.min(max, Math.max(min, Number(inputEl.value) || min));
                inputEl.value = settings[key];
                saveSettings();
                scheduleApply();
            });
        };
        bindSizeInput(widthEl, 'podWidth', 260, 600);
        bindSizeInput(heightEl, 'podHeight', 160, 800);
        el('reset').addEventListener('click', () => {
            settings.podSize = true;
            settings.podWidth = 0;
            settings.podHeight = 0;
            saveSettings();
            switchEl.checked = true;
            switchTextEl.textContent = '开';
            updatePodSizeStyle();  // 先移除自定义样式，再量默认尺寸填回输入框
            const defaults = measurePodSize();
            widthEl.value = defaults.width;
            heightEl.value = defaults.height;
            registerMenus();
            scheduleApply();
        });
        el('close').addEventListener('click', () => closePodPanel?.());
    };
    registerMenus();

    const formatTime = seconds => {
        seconds = Math.max(0, Math.floor(seconds));
        const h = Math.floor(seconds / 3600);
        const m = Math.floor(seconds % 3600 / 60);
        const s = seconds % 60;
        return h > 0
            ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
            : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    };

    /* 记录脚本自己写进全屏标题的小标题，避免切换分P后把它误存成原标题 */
    let lastAppliedPartTitle = '';

    /* 快捷键钉住标题：样式在【4】弹窗里单独自定义，不跟随分P小标题的设置。
       浮层直接挂进播放器的视频区域，用 absolute 定位在上方正中间，
       这样滚动、网页全屏、真全屏时都会跟着视频走，不用再算坐标 */
    let titlePinned = false;
    let pinTitleEl = null;
    const updatePinTitle = text => {
        if (!titlePinned || !settings.pinTitle || !text) {
            pinTitleEl?.remove();
            pinTitleEl = null;
            if (!settings.pinTitle) titlePinned = false;
            return;
        }
        const parent = document.querySelector('#bilibili-player .bpx-player-video-area')
            || document.querySelector('#bilibili-player');
        if (!parent) return;
        if (!pinTitleEl) {
            pinTitleEl = document.createElement('div');
            pinTitleEl.id = 'bili-part-title-pin';
        }
        if (getComputedStyle(parent).position === 'static') parent.style.position = 'relative';
        if (pinTitleEl.parentElement !== parent) parent.appendChild(pinTitleEl);
        if (pinTitleEl.textContent !== text) pinTitleEl.textContent = text;
    };

    /* 【5】选集列表标题自动换行：单独一个 style 元素，关掉开关就移除，恢复B站默认的单行截断 */
    const updateWrapStyle = () => {
        const existing = document.getElementById('bili-part-wrap-style');
        if (settings.wrapTitle && !existing) {
            const style = document.createElement('style');
            style.id = 'bili-part-wrap-style';
            style.textContent = `
#mirror-vdcon .video-pod__body .simple-base-item{height:auto !important;min-height:0 !important;flex:none !important;align-items:flex-start !important;padding-top:4px !important;padding-bottom:4px !important;box-sizing:border-box;}
#mirror-vdcon .video-pod__body .simple-base-item .title{flex:1;min-width:0;height:auto !important;overflow:visible !important;}
#mirror-vdcon .video-pod__body .simple-base-item .title-txt{height:auto !important;white-space:normal !important;overflow:visible !important;text-overflow:clip !important;display:block !important;-webkit-line-clamp:none !important;max-height:none !important;word-break:break-all;line-height:1.5 !important;}
`;
            document.head.appendChild(style);
        } else if (!settings.wrapTitle && existing) {
            existing.remove();
        }
    };

    /* 【6】选集列表宽高：单独一个 style 元素，只包含用户改过的维度；关掉或重置就移除 */
    const updatePodSizeStyle = () => {
        const existing = document.getElementById('bili-pod-size-style');
        const rules = [];
        if (settings.podSize && settings.podWidth > 0) {
            rules.push(`#mirror-vdcon > div.right-container{width:${settings.podWidth}px !important;flex:none !important;}`);
            rules.push('#mirror-vdcon .video-pod{width:100% !important;}');
        }
        if (settings.podSize && settings.podHeight > 0) {
            rules.push(`#mirror-vdcon .video-pod{height:auto !important;max-height:${settings.podHeight}px !important;display:flex !important;flex-direction:column !important;}`);  // 高度是上限：内容少时自动收缩，不留白
            rules.push('#mirror-vdcon .video-pod__body{flex:1 !important;min-height:0 !important;height:auto !important;max-height:none !important;overflow-y:auto !important;}');
        }
        if (!rules.length) {
            existing?.remove();
            return;
        }
        const style = existing || document.createElement('style');
        style.id = 'bili-pod-size-style';
        const text = rules.join('\n');
        if (style.textContent !== text) style.textContent = text;
        if (!existing) document.head.appendChild(style);
    };

    const apply = () => {
        updateWrapStyle();
        updatePodSizeStyle();
        const partTitleEl = document.querySelector('#mirror-vdcon > div.right-container > div > div.rcmd-tab > div.video-pod.video-pod > div.video-pod__body > div > div.simple-base-item.video-pod__item.active.normal > div.title > div.title-txt');
        const mainTitleEl = document.querySelector('#viewbox_report > div.video-info-title');
        const items = document.querySelectorAll('#mirror-vdcon > div.right-container > div > div.rcmd-tab > div.video-pod.video-pod > div.video-pod__body > div > div.simple-base-item.video-pod__item');
        const activeIndex = [...items].findIndex(el => el.classList.contains('active'));
        const partTitleText = partTitleEl?.textContent.trim() || '';
        const partTitle = partTitleText && items.length > 1 && activeIndex >= 0
            ? `P${activeIndex + 1}/${items.length} · ${partTitleText}`
            : partTitleText;
        if (mainTitleEl) {
            const subtitleText = settings.subtitle ? partTitle : '';
            if (mainTitleEl.dataset.biliPartTitle !== subtitleText) {
                if (subtitleText) mainTitleEl.dataset.biliPartTitle = subtitleText;
                else delete mainTitleEl.dataset.biliPartTitle;
            }
        }

        /* 钉住的标题：优先分P小标题，没有分P时用大标题 */
        const mainTitleText = document.querySelector('#viewbox_report > div.video-info-title > div > h1')?.textContent.trim() || '';
        updatePinTitle(partTitle || mainTitleText);

        /* 全屏左上角标题换成分P小标题，关掉开关时恢复原标题 */
        const playerTitleEl = document.querySelector('#bilibili-player > div > div > div.bpx-player-primary-area > div.bpx-player-video-area > div.bpx-player-top-wrap > div.bpx-player-top-left > div.bpx-player-top-left-title');
        if (playerTitleEl) {
            const currentText = playerTitleEl.textContent.trim();
            if (currentText && currentText !== partTitle && currentText !== lastAppliedPartTitle) {
                playerTitleEl.dataset.biliOriginalTitle = currentText;
            }
            if (settings.fullscreen && partTitle && currentText !== partTitle) {
                playerTitleEl.textContent = partTitle;
                lastAppliedPartTitle = partTitle;
            } else if (!settings.fullscreen && playerTitleEl.dataset.biliOriginalTitle && currentText === partTitle) {
                playerTitleEl.textContent = playerTitleEl.dataset.biliOriginalTitle;
                lastAppliedPartTitle = '';
            }
        }

        /* 有 header-bottom（播放量/简介/已订阅那一行）的是视频合集，不是分P */
        const headerBottomEl = document.querySelector('#mirror-vdcon > div.right-container > div > div.rcmd-tab > div.video-pod.video-pod > div.video-pod__header > div.header-bottom');
        const isCollection = !!headerBottomEl;

        /* 【3】视频选集一行最右侧显示累计时间：前面分P总长 + 当前播放位置 / 全部总长 */
        const headerEl = document.querySelector('#mirror-vdcon > div.right-container > div > div.rcmd-tab > div.video-pod.video-pod > div.video-pod__header > div');
        if (headerEl && (!settings.partTime || isCollection)) {
            delete headerEl.dataset.biliPartTime;
        } else if (headerEl) {
            const pageParam = Number(new URLSearchParams(location.search).get('p'));
            /* 页面数据还是上一个视频的（站内切换后新数据没回来）时不用它的分P时长 */
            const urlBvid = location.pathname.match(/BV[0-9A-Za-z]+/)?.[0];
            const pages = (!urlBvid || !pageData?.bvid || pageData.bvid === urlBvid) ? pageData?.pages : undefined;
            let durations = Array.isArray(pages) ? pages.map(page => Number(page.duration) || 0) : [];
            if (!(durations.length > 1 && durations.every(d => d > 0) &&
                  (durations.length === items.length || (pageParam >= 1 && pageParam <= durations.length)))) {
                durations = [...items].map(item => {
                    const match = item.textContent.match(/\b(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\b/);
                    return match ? Number(match[1] || 0) * 3600 + Number(match[2]) * 60 + Number(match[3]) : 0;
                });
            }
            const currentIndex = pageParam >= 1 && pageParam <= durations.length ? pageParam - 1 : activeIndex;
            const videoEl = document.querySelector('#bilibili-player video, video');
            if (videoEl && !videoEl.dataset.biliTimeBound) {
                videoEl.dataset.biliTimeBound = '1';
                videoEl.addEventListener('timeupdate', scheduleApply);
                videoEl.addEventListener('seeked', scheduleApply);
            }
            let partTime = '';
            if (durations.length > 1 && durations.every(d => d > 0) && currentIndex >= 0 && videoEl) {
                const total = durations.reduce((sum, d) => sum + d, 0);
                const before = durations.slice(0, currentIndex).reduce((sum, d) => sum + d, 0);
                const current = Math.min(Math.floor(videoEl.currentTime || 0) + 1, durations[currentIndex]);  // 播放器从第1秒开始数，补上这一秒
                partTime = `${formatTime(before + current)} / ${formatTime(total)}`;
            }
            if (headerEl.dataset.biliPartTime !== partTime) {
                if (partTime) headerEl.dataset.biliPartTime = partTime;
                else delete headerEl.dataset.biliPartTime;
            }
        }

        /* 【7】合集视频累计时间：前面视频总长 + 当前播放位置 / 合集全部总长，
           显示在 header-bottom 里简介和已订阅按钮中间（CSS ::after + flex order） */
        if (headerBottomEl && !settings.collectionTime) {
            delete headerBottomEl.dataset.biliCollectionTime;
        } else if (headerBottomEl) {
            /* 时长优先读页面数据里的合集数据（ugc_season）：合集长时列表只渲染一部分，
               从列表文字读会缺项、算不出总长。读不到再退回列表文字 */
            const videoData = pageData;
            const episodes = (videoData?.ugc_season?.sections || []).flatMap(section => section.episodes || []);
            let durations = episodes.map(ep => Number(ep.arc?.duration || ep.duration || ep.page?.duration) || 0);
            /* 当前是哪一集要看地址栏的 BV 号：合集里点别的视频不刷新页面，
               __INITIAL_STATE__ 里还是最初打开的那一集，拿它对位置会算错。
               【3】没这个问题是因为分P切换时地址栏的 ?p= 会跟着变 */
            const urlBvid = location.pathname.match(/BV[0-9A-Za-z]+/)?.[0];
            const currentBvid = urlBvid || videoData?.bvid;
            let currentIndex = episodes.findIndex(ep =>
                (currentBvid && ep.bvid === currentBvid) ||
                (!urlBvid && videoData?.aid && ep.aid === videoData.aid));
            if (!(durations.length > 1 && durations.every(d => d > 0) && currentIndex >= 0)) {
                durations = [...items].map(item => {
                    const matches = [...item.textContent.matchAll(/\b(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\b/g)];
                    const match = matches[matches.length - 1];
                    return match ? Number(match[1] || 0) * 3600 + Number(match[2]) * 60 + Number(match[3]) : 0;
                });
                currentIndex = activeIndex;
            }
            const videoEl = document.querySelector('#bilibili-player video, video');
            if (videoEl && !videoEl.dataset.biliTimeBound) {
                videoEl.dataset.biliTimeBound = '1';
                videoEl.addEventListener('timeupdate', scheduleApply);
                videoEl.addEventListener('seeked', scheduleApply);
            }
            let collectionTime = '';
            if (durations.length > 1 && durations.every(d => d > 0) && currentIndex >= 0 && videoEl) {
                const total = durations.reduce((sum, d) => sum + d, 0);
                const before = durations.slice(0, currentIndex).reduce((sum, d) => sum + d, 0);
                const current = Math.min(Math.floor(videoEl.currentTime || 0) + 1, durations[currentIndex]);  // 播放器从第1秒开始数，补上这一秒
                collectionTime = `${formatTime(before + current)} / ${formatTime(total)}`;
            }
            if (headerBottomEl.dataset.biliCollectionTime !== collectionTime) {
                if (collectionTime) headerBottomEl.dataset.biliCollectionTime = collectionTime;
                else delete headerBottomEl.dataset.biliCollectionTime;
            }
        }
    };

    let scheduled = false;
    const scheduleApply = () => {
        if (scheduled) return;
        scheduled = true;
        requestAnimationFrame(() => {
            scheduled = false;
            apply();
        });
    };

    /* 快捷键（默认 B，可在【4】弹窗里改）：钉住 / 取消钉住标题；在输入框、评论框里打字时不触发 */
    document.addEventListener('keydown', event => {
        if (!settings.pinTitle || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
        if (event.key.toLowerCase() !== settings.pinKey.toLowerCase()) return;
        const target = event.target;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return;
        titlePinned = !titlePinned;
        scheduleApply();
    });
    chrome.storage.sync.get(null, applyStoredSettings);
    chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'sync') return;
        const items = {};
        for (const [key, change] of Object.entries(changes)) items[key] = change.newValue;
        applyStoredSettings(items);
    });
    chrome.runtime.onMessage.addListener(message => {
        if (message?.type === 'open-subtitle-panel') openSubtitlePanel();
        if (message?.type === 'open-pin-panel') openPinPanel();
        if (message?.type === 'open-pod-panel') openPodPanel();
    });
    apply();
    new MutationObserver(scheduleApply).observe(document.documentElement, {
        childList: true,
        subtree: true,
    });
    /* 累计时间主要靠 video 的 timeupdate 同步刷新，这里每秒兜底一次 */
    setInterval(scheduleApply, 1000);
})();
