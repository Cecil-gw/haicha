// ==UserScript==
// @name         学习通粘贴修复（专用版）
// @namespace    local.chaoxing.ueditor-paste
// @version      1.2
// @description  恢复学习通作业 UEditor 答案框的纯文本粘贴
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
        let doc;
        try { doc = frame.contentDocument; } catch (_) { return; }
        if (!doc || !doc.body) return;
        if (!doc.body.isContentEditable && doc.designMode !== 'on') return;
        if (seen.get(frame) === doc.body) return;
        seen.set(frame, doc.body);
        doc.addEventListener('paste', event => {
            const text = event.clipboardData && event.clipboardData.getData('text/plain');
            if (!text) return;
            event.preventDefault();
            event.stopImmediatePropagation();
            insertPlainText(doc, text);
        }, true);
    }

    function scan() {
        document.querySelectorAll('iframe[id^="ueditor_"]').forEach(frame => {
            attach(frame);
            if (!frame.__cxPasteLoadHook) {
                frame.__cxPasteLoadHook = true;
                frame.addEventListener('load', () => {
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
})();

