// ==UserScript==
// @name         学习通粘贴修复（专用版）
// @namespace    local.chaoxing.ueditor-paste
// @version      1.3
// @description  处理学习通作业 UEditor iframe 的粘贴并显示诊断
// @license      MIT
// @match        *://*.chaoxing.com/*
// @match        *://*.chaoxing.cn/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
    'use strict';
    if (window.__cxUeditorPasteFix) return;
    window.__cxUeditorPasteFix = true;
    const seen = new WeakMap();
    const history = [];
    let badge, panel;

    function report(message) {
        const line = new Date().toLocaleTimeString() + ' ' + message;
        history.push(line);
        if (history.length > 40) history.shift();
        console.log('[UE粘贴]', line);
        if (badge) badge.textContent = 'UE粘贴：' + message.slice(0, 32) + '（点击）';
        if (panel) panel.textContent = history.join('\n');
    }

    function showUI() {
        if (!document.body || badge) return;
        badge = document.createElement('button');
        badge.type = 'button';
        Object.assign(badge.style, { position: 'fixed', right: '8px', bottom: '8px', zIndex: '2147483647', background: '#176b37', color: '#fff', padding: '7px 10px', border: '0', borderRadius: '4px', cursor: 'pointer' });
        badge.textContent = 'UE粘贴：已运行（点击）';
        panel = document.createElement('pre');
        Object.assign(panel.style, { display: 'none', position: 'fixed', right: '8px', bottom: '46px', zIndex: '2147483647', width: 'min(650px, 90vw)', height: 'min(300px, 50vh)', overflow: 'auto', padding: '10px', background: '#111', color: '#fff', whiteSpace: 'pre-wrap', font: '12px monospace' });
        panel.textContent = history.join('\n');
        badge.addEventListener('click', () => { panel.style.display = panel.style.display === 'none' ? 'block' : 'none'; });
        document.body.append(badge, panel);
    }

    function insertPlainText(doc, text) {
        const body = doc.body;
        if (!body) return false;
        body.focus();
        if (doc.execCommand('insertText', false, text)) return true;
        const selection = doc.getSelection();
        if (!selection || !selection.rangeCount) return false;
        const range = selection.getRangeAt(0);
        if (!body.contains(range.commonAncestorContainer)) return false;
        range.deleteContents();
        const lines = text.split(/\r\n|\r|\n/);
        const fragment = doc.createDocumentFragment();
        lines.forEach((line, index) => {
            if (index) fragment.appendChild(doc.createElement('br'));
            fragment.appendChild(doc.createTextNode(line));
        });
        const last = fragment.lastChild;
        range.insertNode(fragment);
        if (last) {
            range.setStartAfter(last);
            range.collapse(true);
            selection.removeAllRanges();
            selection.addRange(range);
        }
        body.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste', data: text }));
        return true;
    }

    function attach(frame) {
        if (!frame.id.startsWith('ueditor_')) return;
        let doc;
        try { doc = frame.contentDocument; } catch (_) { report(frame.id + ' 无法访问 iframe 文档'); return; }
        if (!doc || !doc.body) return;
        const editable = doc.body.isContentEditable || doc.designMode === 'on';
        if (!editable) return;
        if (seen.get(frame) === doc.body) return;
        seen.set(frame, doc.body);
        report('编辑区已就绪 ' + frame.id + '，contenteditable=' + doc.body.isContentEditable + '，designMode=' + doc.designMode);
        const win = frame.contentWindow;
        doc.addEventListener('keydown', event => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'v') report(frame.id + ' 收到 Ctrl+V，目标=' + event.target.nodeName);
        }, true);
        doc.addEventListener('paste', event => {
            const text = event.clipboardData && event.clipboardData.getData('text/plain');
            report(frame.id + ' 收到 paste，文本长度=' + (text ? text.length : 0) + '，已取消=' + event.defaultPrevented);
            if (!text) return;
            event.preventDefault();
            event.stopImmediatePropagation();
            const ok = insertPlainText(doc, text);
            report(frame.id + (ok ? ' 已插入文本' : ' 插入失败：找不到编辑位置'));
        }, true);
    }

    function scan() {
        showUI();
        document.querySelectorAll('iframe[id^="ueditor_"]').forEach(frame => {
            attach(frame);
            if (!frame.__cxPasteLoadHook) {
                frame.__cxPasteLoadHook = true;
                frame.addEventListener('load', () => {
                    report(frame.id + ' 重新加载');
                    attach(frame);
                    setTimeout(() => attach(frame), 100);
                    setTimeout(() => attach(frame), 500);
                });
            }
        });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scan, { once: true });
    else scan();
    new MutationObserver(scan).observe(document, { childList: true, subtree: true });
    setInterval(scan, 1000);
    report('脚本已启动');
})();

