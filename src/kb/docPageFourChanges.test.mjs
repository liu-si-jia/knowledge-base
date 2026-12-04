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
      sourcefile: 'doc-page-four-changes-harness.js',
    },
    bundle: true,
    format: 'iife',
    globalName: 'DocPageFourHarness',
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
  return dom.window.DocPageFourHarness;
}

const click = async (api, element) => { await api.act(async () => { element.click(); }); };

test.describe('文档页四项调整', { timeout: 180000 }, () => {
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

  test('文档顶栏已无返回知识库，只保留图标、文件名、保存状态和时间、AI、更多', async () => {
    const document = await mount('#/doc/doc-faq?view=shared');
    const bar = document.querySelector('.document-chrome-bar');
    assert.ok(bar);
    assert.equal(bar.querySelector('.knowledge-doc-back, [href*="#/space"]'), null);
    assert.equal(bar.textContent.includes('返回'), false);
    const first = [...bar.children].find((el) => el.tagName !== 'SCRIPT');
    assert.equal(first.classList.contains('document-window-title'), true);
    assert.match(bar.querySelector('.document-window-title')?.textContent || '', /报销需要哪些材料/);
    assert.ok(bar.querySelector('.new-saved-status'));
    assert.ok(bar.querySelector('[aria-label="问 AI"]'));
    assert.ok(bar.querySelector('[aria-label="报销需要哪些材料更多操作"]'));
    const actions = bar.querySelector('.document-window-actions');
    const ai = actions.querySelector('[aria-label="问 AI"]');
    const more = actions.querySelector('[aria-label="报销需要哪些材料更多操作"]');
    assert.ok(ai.compareDocumentPosition(more) & document.DOCUMENT_POSITION_FOLLOWING);
  });

  test('抽屉收起时没有浮动圆形 AI 按钮，顶栏 AI 仍可开关，面板内关闭仍在', async () => {
    const document = await mount('#/doc/doc-faq?view=shared');
    assert.ok(document.querySelector('.document-ai-panel'));
    assert.ok(document.querySelector('[aria-label="关闭 AI 面板"]'));
    await click(api, document.querySelector('[aria-label="问 AI"]'));
    assert.equal(document.querySelector('.document-ai-panel'), null);
    assert.equal(document.querySelector('.document-ai-open-button, [aria-label="打开 AI 面板"]'), null);
    await click(api, document.querySelector('[aria-label="问 AI"]'));
    assert.ok(document.querySelector('.document-ai-panel'));
    await click(api, document.querySelector('[aria-label="关闭 AI 面板"]'));
    assert.equal(document.querySelector('.document-ai-panel'), null);
    assert.equal(document.querySelector('.document-ai-open-button, [aria-label="打开 AI 面板"]'), null);
  });

  test('直达文档地址后没有 OnlyOffice 蒙层，刷新后再进也不出现', async () => {
    const first = await mount('#/doc/doc-faq?view=shared');
    const body = first.body.textContent || '';
    assert.equal(first.querySelector('.prototype-overlay, .onlyoffice-overlay, [aria-label="OnlyOffice 区域"]'), null);
    assert.equal(body.includes('OnlyOffice 区域'), false);
    assert.equal(body.includes('继续查看'), false);
    assert.match(first.querySelector('#doc-summary, #doc-body, .document-sheet')?.textContent || '', /差旅报销|报销/);
    const again = await mount('#/doc/doc-faq?view=shared');
    assert.equal(again.querySelector('.prototype-overlay, .onlyoffice-overlay, [aria-label="OnlyOffice 区域"]'), null);
    assert.equal((again.body.textContent || '').includes('继续查看'), false);
  });

  test('文档页问 AI 已去掉选知识入口，#/ask 选知识仍在', async () => {
    const document = await mount('#/doc/doc-faq?view=shared');
    assert.equal(document.querySelector('.document-ai-overview, .document-ai-actions, .document-ai-related, .document-ai-empty'), null);
    assert.equal((document.querySelector('.document-ai-panel')?.textContent || '').includes('可以围绕报销需要哪些材料提问。'), false);
    assert.ok(document.querySelector('.document-ai-guess-title'));
    assert.match(document.querySelector('.document-ai-guess-title')?.textContent || '', /猜您想问/);
    assert.equal(document.querySelector('[aria-label="指定知识范围"], .knowledge-trigger, .doc-knowledge-menu, .doc-knowledge-dialog'), null);
    const banned = ['当前知识库', '全部知识', '从知识库选择', '添加本地文件'];
    const text = document.body.textContent || '';
    for (const word of banned) assert.equal(text.includes(word), false, word);
    const composer = document.querySelector('.document-ai-system-composer');
    if (composer) {
      await click(api, composer.querySelector('.composer-tools') || composer);
      assert.equal(document.querySelector('.doc-knowledge-menu, [role="menu"][aria-label="指定知识范围"]'), null);
    }

    const ask = await mount('#/ask');
    const knowledge = ask.querySelector('[aria-label="选择知识库"]');
    assert.ok(knowledge, '#/ask 应仍有选择知识库入口');
  });

});
