// ==UserScript==
// @name         头歌 Pro（专用版）
// @namespace    http://tampermonkey.net/
// @version      8.1
// @description  粘贴处理 + 完整代码提取 + 手动复制 + 弹窗写入
// @match        *://*.educoder.net/*
// @license      MIT
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    // 防止脚本重复初始化
    if (window.__educoderProInitialized) {
        console.log('头歌 Pro 已初始化，跳过重复执行');
        return;
    }
    window.__educoderProInitialized = true;

    console.log('🔥 脚本注入成功:', location.href);

    /***********************
     * 1. 增强粘贴处理
     ***********************/

    // 保存原始事件方法，避免重复包装
    const rawStopImmediatePropagation =
        Event.prototype.stopImmediatePropagation;

    // 阻止页面通过 stopImmediatePropagation 拦截粘贴事件
    Event.prototype.stopImmediatePropagation = function () {
        if (this.type === 'paste') {
            return;
        }
        return rawStopImmediatePropagation.call(this);
    };

    // 捕获阶段处理粘贴事件
    function insertTextIntoTarget(target, text) {
        if (!target || typeof text !== 'string') return false;
        const editable = target.closest && target.closest('input, textarea, [contenteditable="true"]');
        if (!editable) return false;
        editable.focus();
        if (editable.isContentEditable) {
            document.execCommand('insertText', false, text);
        } else {
            const proto = editable.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
            const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
            const start = editable.selectionStart ?? editable.value.length;
            const end = editable.selectionEnd ?? start;
            const next = editable.value.slice(0, start) + text + editable.value.slice(end);
            if (setter) { setter.call(editable, next); } else { editable.value = next; }
            editable.setSelectionRange(start + text.length, start + text.length);
            editable.dispatchEvent(new InputEvent('input', {bubbles:true, inputType:'insertFromPaste', data:text}));
            editable.dispatchEvent(new Event('change', {bubbles:true}));
        }
        return true;
    }
    document.addEventListener('paste', function (event) {
        const text = event.clipboardData && event.clipboardData.getData('text/plain');
        if (!text) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        event.stopPropagation();
        insertTextIntoTarget(event.target, text);
    }, true);

    // 记录已经处理过的文档，防止 MutationObserver 重复绑定
    const observedDocuments = new WeakSet();

    function installPasteHandler(doc) {
        if (!doc || observedDocuments.has(doc)) {
            return;
        }

        observedDocuments.add(doc);

        doc.addEventListener('paste', function (event) {
            const text = event.clipboardData && event.clipboardData.getData('text/plain');
            if (!text || !event.target.closest || !event.target.closest('input, textarea, [contenteditable]')) return;
            event.preventDefault();
            event.stopPropagation();
            insertTextIntoTarget(event.target, text);
        }, true);
    }

    function allowPaste() {
        document
            .querySelectorAll('input, textarea, [contenteditable]')
            .forEach(function (element) {
                element.onpaste = null;
                element.oncopy = null;
                element.oncut = null;

                element.style.userSelect = 'text';
                element.style.webkitUserSelect = 'text';
                element.style.pointerEvents = 'auto';

                // 仅解除普通输入控件上的只读或禁用状态
                // 不修改 Monaco 内部的 textarea，避免破坏编辑器状态
                if (
                    element.tagName === 'INPUT' ||
                    element.tagName === 'TEXTAREA'
                ) {
                    element.readOnly = false;
                    element.disabled = false;
                }
            });

        document.querySelectorAll('iframe').forEach(function (iframe) {
            try {
                const iframeDocument = iframe.contentDocument;

                if (!iframeDocument) {
                    return;
                }

                installPasteHandler(iframeDocument);

                iframeDocument
                    .querySelectorAll(
                        'input, textarea, [contenteditable]'
                    )
                    .forEach(function (element) {
                        element.onpaste = null;
                        element.oncopy = null;
                        element.oncut = null;

                        element.style.userSelect = 'text';
                        element.style.webkitUserSelect = 'text';

                        if (
                            element.tagName === 'INPUT' ||
                            element.tagName === 'TEXTAREA'
                        ) {
                            element.readOnly = false;
                            element.disabled = false;
                        }
                    });
            } catch (error) {
                // 跨域 iframe 无法直接访问，忽略
            }
        });
    }

    const observer = new MutationObserver(function () {
        allowPaste();
    });

    observer.observe(document.documentElement, {
        childList: true,
        subtree: true
    });

    allowPaste();

    console.log('✅ 粘贴处理增强版已加载');

    /***********************
     * 2. 等待 Monaco 编辑器
     ***********************/

    function waitForMonaco(callback, timeout = 8000) {
        const startTime = Date.now();

        const timer = setInterval(function () {
            try {
                if (
                    window.monaco &&
                    window.monaco.editor &&
                    window.monaco.editor.getModels().length > 0
                ) {
                    clearInterval(timer);
                    console.log('✅ Monaco 已加载');
                    callback(true);
                    return;
                }
            } catch (error) {
                // 编辑器尚未初始化
            }

            if (Date.now() - startTime >= timeout) {
                clearInterval(timer);
                console.warn('⚠️ 等待 Monaco 超时');
                callback(false);
            }
        }, 300);
    }

    /***********************
     * 3. 获取代码
     ***********************/

    function getCode() {
        try {
            if (
                window.monaco &&
                window.monaco.editor
            ) {
                const models = window.monaco.editor.getModels();

                if (models.length > 0) {
                    // 优先选择包含实际代码的模型
                    const model = models
                        .map(function (item) {
                            return {
                                model: item,
                                value: item.getValue()
                            };
                        })
                        .filter(function (item) {
                            return item.value.trim().length > 0;
                        })
                        .sort(function (a, b) {
                            return b.value.length - a.value.length;
                        })[0];

                    if (model && model.value.trim()) {
                        console.log(
                            '✅ 已获取 Monaco 代码，长度:',
                            model.value.length
                        );
                        return model.value;
                    }
                }
            }
        } catch (error) {
            console.warn('Monaco 读取失败:', error);
        }

        console.warn('⚠️ Monaco 未获取到代码，尝试 textarea');

        const textareas = Array.from(
            document.querySelectorAll('textarea')
        );

        const values = textareas
            .map(function (element) {
                return element.value;
            })
            .filter(function (value) {
                return value && value.trim().length > 0;
            })
            .sort(function (a, b) {
                return b.length - a.length;
            });

        if (values.length > 0) {
            console.log('✅ 已从 textarea 获取代码');
            return values[0];
        }

        console.warn('⚠️ 没有获取到代码');
        return '';
    }

    // 控制台调试接口
    window.getCode = getCode;

    /***********************
     * 4. 显示代码并选中
     ***********************/

    function showCopyBox(code) {
        let box = document.getElementById('code-copy-box');

        if (!box) {
            box = document.createElement('textarea');
            box.id = 'code-copy-box';

            Object.assign(box.style, {
                position: 'fixed',
                top: '10%',
                left: '50%',
                transform: 'translateX(-50%)',
                width: '80%',
                height: '70%',
                zIndex: '2147483647',
                background: '#111',
                color: '#00ff00',
                fontSize: '14px',
                lineHeight: '1.5',
                padding: '10px',
                border: '2px solid #00ff00',
                borderRadius: '6px',
                boxSizing: 'border-box',
                whiteSpace: 'pre',
                overflow: 'auto'
            });

            document.body.appendChild(box);
        }

        box.value = code;
        box.focus();
        box.select();

        console.log('📋 代码已选中，长度:', code.length);
        alert('📋 代码已选中，请按 Ctrl+C 复制');
    }

    /***********************
     * 5. 写入代码
     ***********************/

    function setCode(code) {
        if (typeof code !== 'string' || !code.length) {
            alert('⚠️ 代码不能为空');
            return;
        }

        try {
            if (
                window.monaco &&
                window.monaco.editor
            ) {
                const models = window.monaco.editor.getModels();

                if (models.length > 0) {
                    // 优先写入当前选定的非空模型；
                    // 如果没有非空模型，则写入第一个模型
                    const targetModel =
                        models.find(function (model) {
                            return model.getValue().trim().length > 0;
                        }) || models[0];

                    targetModel.setValue(code);

                    console.log('✅ 已写入 Monaco，长度:', code.length);
                    alert('✅ 已写入 Monaco 编辑器');
                    return;
                }
            }
        } catch (error) {
            console.warn('Monaco 写入失败:', error);
        }

        const textarea = Array.from(
            document.querySelectorAll('textarea')
        ).find(function (element) {
            return element.id !== 'code-copy-box' &&
                !element.disabled &&
                !element.readOnly;
        });

        if (textarea) {
            textarea.focus();

            const descriptor = Object.getOwnPropertyDescriptor(
                HTMLTextAreaElement.prototype,
                'value'
            );

            if (descriptor && descriptor.set) {
                descriptor.set.call(textarea, code);
            } else {
                textarea.value = code;
            }

            textarea.dispatchEvent(
                new Event('input', { bubbles: true })
            );

            textarea.dispatchEvent(
                new Event('change', { bubbles: true })
            );

            console.log('✅ 已写入 textarea');
            alert('✅ 已写入 textarea');
            return;
        }

        alert('⚠️ 未找到可写入的编辑器');
    }

    /***********************
     * 6. 快捷键
     ***********************/

    document.addEventListener('keydown', function (event) {
        // Alt + C：提取代码
        if (
            event.altKey &&
            !event.ctrlKey &&
            !event.shiftKey &&
            event.key.toLowerCase() === 'c'
        ) {
            event.preventDefault();

            console.log('🚀 触发代码提取');

            waitForMonaco(function () {
                const code = getCode();

                if (!code) {
                    alert('⚠️ 没有检测到代码');
                    return;
                }

                showCopyBox(code);
            });

            return;
        }

        // Alt + V：手动输入或粘贴代码
        if (
            event.altKey &&
            !event.ctrlKey &&
            !event.shiftKey &&
            event.key.toLowerCase() === 'v'
        ) {
            event.preventDefault();

            const code = prompt('请输入或粘贴代码：');

            if (code !== null && code.length > 0) {
                setCode(code);
            }
        }
    });

    console.log('✅ 快捷键已注册：Alt+C 提取代码，Alt+V 写入代码');
})();


