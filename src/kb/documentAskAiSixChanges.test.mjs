import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { TextDecoder, TextEncoder } from 'node:util';
import { JSDOM } from 'jsdom';

const require = createRequire(import.meta.url);
const esbuild = require('esbuild');

function installBrowser() {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: 'http://localhost:5174/knowledge-base-prototype/#/home',
    pretendToBeVisual: true,
    runScripts: 'dangerously',
  });
  const { window } = dom;
  window.TextEncoder = TextEncoder;
  window.TextDecoder = TextDecoder;
  window.MessageChannel = class {
    constructor() {
      this.port1 = { onmessage: null, postMessage: (data) => queueMicrotask(() => this.port2.onmessage?.({ data })), close() {}, start() {} };
      this.port2 = { onmessage: null, postMessage: (data) => queueMicrotask(() => this.port1.onmessage?.({ data })), close() {}, start() {} };
    }
  };
  window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  window.matchMedia = (query) => ({ matches: String(query).includes('prefers-reduced-motion: reduce'), media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent() { return false; } });
  window.IS_REACT_ACT_ENVIRONMENT = true;
  window.HTMLElement.prototype.scrollIntoView = () => {};
  window.__opened = [];
  window.open = (url, target) => {
    window.__opened.push({ url, target });
    return { closed: false, location: { href: url }, opener: window, close() { this.closed = true; } };
  };
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 });
  return dom;
}

async function boot(dom) {
  const result = await esbuild.build({
    stdin: {
      contents: `
        export { KnowledgeApp } from './src/kb/KnowledgeApp.jsx';
        export { createElement, act } from 'react';
        export { createRoot } from 'react-dom/client';
      `,
      resolveDir: new URL('../..', import.meta.url).pathname,
      sourcefile: 'doc-ask-ai-six-harness.js',
    },
    bundle: true,
    format: 'iife',
    globalName: 'DocAskAiSixHarness',
    platform: 'browser',
    jsx: 'automatic',
    write: false,
    define: {
      'process.env.NODE_ENV': '"test"',
      'import.meta.env.BASE_URL': '"/knowledge-base-prototype/"',
    },
    plugins: [{ name: 'css-stub', setup(build) { build.onLoad({ filter: /\.css$/ }, () => ({ contents: 'export default {}', loader: 'js' })); } }],
  });
  dom.window.eval(result.outputFiles[0].text);
  return dom.window.DocAskAiSixHarness;
}


const click = async (api, element) => { await api.act(async () => { element.click(); }); };
const type = async (api, element, value) => {
  await api.act(async () => {
    const proto = element.tagName === 'TEXTAREA' ? api.dom.window.HTMLTextAreaElement.prototype : api.dom.window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(element, value);
    element.dispatchEvent(new api.dom.window.Event('input', { bubbles: true }));
  });
};

test.describe('文档页问 AI 六项调整', { timeout: 180000 }, () => {
  let api;
  test.before(async () => { const dom = installBrowser(); api = { ...await boot(dom), dom }; });
  test.afterEach(async () => {
    if (api?.root) { await api.act(async () => api.root.unmount()); api.root = null; }
    if (api?.dom) api.dom.window.__opened = [];
  });

  async function mount(hash) {
    const { window } = api.dom;
    window.localStorage.clear();
    window.sessionStorage?.clear?.();
    window.__opened = [];
    window.location.hash = hash;
    const previous = window.document.getElementById('root');
    const host = window.document.createElement('div');
    host.id = 'root';
    previous.replaceWith(host);
    const root = api.createRoot(host);
    await api.act(async () => { root.render(api.createElement(api.KnowledgeApp)); });
    api.root = root;
    return window.document;
  }

  test('文档抽屉去掉页脚声明和旧空态，#/ask 底栏与新会话仍在', async () => {
    const document = await mount('#/doc/doc-faq?view=shared');
    const panel = document.querySelector('.document-ai-panel');
    assert.ok(panel);
    assert.equal(panel.querySelector('.ai-content-disclaimer'), null);
    assert.equal((panel.textContent || '').includes('内容由模拟回答生成，请核实来源。'), false);
    assert.equal((document.body.textContent || '').includes('试试问文档标题，命中问答时会返回原文。'), false);
    assert.equal(document.querySelector('.document-ai-empty'), null);
    assert.equal((panel.textContent || '').includes('针对当前文档提问'), false);
    assert.equal(document.querySelector('[aria-label="新建对话"]'), null);
    assert.ok(document.querySelector('[aria-label="关闭 AI 面板"]'));

    const ask = await mount('#/ask');
    assert.equal(ask.querySelector('.knowledge-ai-disclaimer, .ai-content-disclaimer')?.textContent, '内容由模拟回答生成，请核实来源。');
    assert.ok(ask.querySelector('.ai-session-new, [aria-label="新会话"], [aria-label="新建会话"]') || [...ask.querySelectorAll('button')].some((button) => button.textContent.includes('新会话')));
  });

  test('同一文档关再开保留线程，换文档或刷新回到空态并出现本篇胶囊', async () => {
    const document = await mount('#/doc/doc-faq?view=shared');
    await click(api, document.querySelectorAll('.document-ai-capsule')[0]);
    assert.match(document.querySelector('.question-bubble')?.textContent || '', /差旅报销需要准备哪些材料？/);
    await click(api, document.querySelector('[aria-label="问 AI"]'));
    assert.equal(document.querySelector('.document-ai-panel'), null);
    await click(api, document.querySelector('[aria-label="问 AI"]'));
    assert.match(document.querySelector('.question-bubble')?.textContent || '', /差旅报销需要准备哪些材料？/);
    assert.equal(document.querySelector('.document-ai-guess'), null);

    const note = await mount('#/doc/doc-note?view=personal');
    assert.ok(note.querySelector('.document-ai-guess'));
    assert.equal(note.querySelector('.question-bubble'), null);
    const capsules = [...note.querySelectorAll('.document-ai-capsule')].map((item) => item.textContent.trim());
    assert.equal(capsules[0], '个人资料协作前要先做什么？');
    assert.equal(capsules.includes('差旅报销需要准备哪些材料？'), false);
    assert.equal(note.querySelector('.document-ai-file-tag')?.textContent.includes('本周要整理的口径'), true);
    assert.equal(note.querySelector('.document-ai-file-tag')?.textContent.includes('报销需要哪些材料'), false);
  });

  test('空态为猜您想问和文件名标签，对话中标签仍在且输入框占位已改', async () => {
    const document = await mount('#/doc/doc-faq?view=shared');
    assert.equal(document.querySelector('.document-ai-overview, .document-ai-actions, .document-ai-related'), null);
    assert.match(document.querySelector('.document-ai-guess-title')?.textContent || '', /猜您想问/);
    assert.equal(document.querySelectorAll('.document-ai-capsule').length, 5);
    const tag = document.querySelector('.document-ai-file-tag');
    assert.equal(tag?.getAttribute('aria-label'), '当前提问范围：报销需要哪些材料');
    assert.equal(tag?.tagName === 'BUTTON', false);
    assert.equal(document.querySelector('.document-ai-system-composer textarea')?.placeholder, '围绕这篇文档提问，或划词后问 AI');
    await click(api, document.querySelectorAll('.document-ai-capsule')[0]);
    assert.equal(document.querySelector('.document-ai-guess'), null);
    assert.equal(document.querySelector('.document-ai-file-tag')?.getAttribute('aria-label'), '当前提问范围：报销需要哪些材料');
    assert.ok(document.querySelector('.document-ai-steps'));
    assert.match(document.querySelector('.document-ai-reply-body')?.textContent || '', /差旅报销需要准备发票、行程单，并取得部门负责人确认/);
    assert.match(document.querySelector('.kb-citations')?.textContent || '', /报销需要哪些材料/);
  });

  test('无结果回复完整且不含 @，带引用发送时问句和引用分层', async () => {
    const document = await mount('#/doc/doc-faq?view=shared');
    const field = document.querySelector('.document-ai-system-composer textarea');
    await type(api, field, '今天午餐吃什么');
    await click(api, document.querySelector('.document-ai-system-composer .send'));
    const reply = document.querySelector('.document-ai-reply-body')?.textContent || '';
    assert.equal(reply, '这篇文档里没有找到和这个问题直接对应的资料。你可以换个与正文有关的问法再试。');
    assert.equal(reply.includes('@'), false);
    assert.equal(document.querySelector('.kb-citations'), null);
    assert.match(document.querySelector('.answer-brand small')?.textContent || '', /未找到直接对应的资料/);
    assert.match([...document.querySelectorAll('.document-ai-step')].map((item) => item.textContent).join('|'), /理解问题/);
    assert.match([...document.querySelectorAll('.document-ai-step')].map((item) => item.textContent).join('|'), /检索当前文档/);
    assert.match([...document.querySelectorAll('.document-ai-step')].map((item) => item.textContent).join('|'), /整理回答/);

    const quoteHost = document.querySelector('#doc-summary p');
    const selection = api.dom.window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(quoteHost);
    selection.removeAllRanges();
    selection.addRange(range);
    await api.act(async () => {
      quoteHost.dispatchEvent(new api.dom.window.MouseEvent('mouseup', { bubbles: true }));
    });
    const insert = document.querySelector('[aria-label="插入该段到对话框"]');
    if (insert) {
      assert.equal((document.querySelector('.doc-selection-quote')?.textContent || '').includes(selection.toString().trim().slice(0, 4)), false);
      await click(api, insert);
      assert.ok(document.querySelector('.doc-selection-quote'));
      assert.equal(document.querySelector('.question-bubble .doc-message-quote'), null);
      await type(api, document.querySelector('.document-ai-system-composer textarea'), '这段和前面的问题有关吗');
      await click(api, document.querySelector('.document-ai-system-composer .send'));
      const lastBubble = [...document.querySelectorAll('.question-bubble')].at(-1);
      assert.ok(lastBubble.querySelector('.doc-message-quote'));
      assert.match(lastBubble.textContent, /这段和前面的问题有关吗/);
    }
  });

  test('选中正文不再自动插入输入框，工具条仍在；#/ask 选知识未改', async () => {
    const document = await mount('#/doc/doc-faq?view=shared');
    const before = document.querySelector('.doc-selection-quote');
    assert.equal(before, null);
    const host = document.querySelector('#doc-summary p');
    const selection = api.dom.window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(host);
    selection.removeAllRanges();
    selection.addRange(range);
    await api.act(async () => {
      host.dispatchEvent(new api.dom.window.MouseEvent('mouseup', { bubbles: true }));
    });
    assert.equal(document.querySelector('.doc-selection-quote'), null);
    assert.ok(document.querySelector('.doc-selection-toolbar'), '应保留 AI 改写 / 复制工具条');
    assert.ok(document.querySelector('.doc-selection-ask-popup'));
    assert.equal(document.querySelector('.doc-selection-ask-input')?.placeholder, '问问这段在讲什么');

    const ask = await mount('#/ask');
    assert.ok(ask.querySelector('[aria-label="选择知识库"]'));
  });
});
