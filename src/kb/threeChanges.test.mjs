import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { TextDecoder, TextEncoder } from 'node:util';
import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';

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
  window.IS_REACT_ACT_ENVIRONMENT = true;
  window.HTMLElement.prototype.scrollIntoView = () => {};
  window.__opened = [];
  window.open = (url, target, features) => {
    window.__opened.push({ url, target, features });
    return { closed: false, location: { href: url }, close() { this.closed = true; } };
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
      sourcefile: 'three-changes-harness.js',
    },
    bundle: true,
    format: 'iife',
    globalName: 'ThreeChangesHarness',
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
  return dom.window.ThreeChangesHarness;
}

const click = async (api, element) => { await api.act(async () => { element.click(); }); };

test.describe('三项改动：去掉优化提问、文件新标签打开、收紧文档顶栏', { timeout: 180000 }, () => {
  let api;
  test.before(async () => { const dom = installBrowser(); api = { ...await boot(dom), dom }; });
  test.afterEach(async () => {
    if (api?.root) { await api.act(async () => api.root.unmount()); api.root = null; }
    if (api?.dom) api.dom.window.__opened = [];
  });

  async function mount(hash) {
    const { window } = api.dom;
    window.localStorage.clear();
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

  test('问 AI 页输入后仍没有优化提问或还原原文入口', async () => {
    const document = await mount('#/ask');
    const textarea = document.querySelector('.ai-composer textarea, [aria-label="向AI提问"], textarea');
    assert.ok(textarea);
    await api.act(async () => {
      textarea.focus();
      textarea.value = '报销怎么走';
      textarea.dispatchEvent(new api.dom.window.Event('input', { bubbles: true }));
    });
    assert.equal(document.querySelector('[aria-label="优化提问"], [aria-label="优化提示词"], [aria-label="润色提示词"], .ai-optimize, .ai-restore-prompt'), null);
    assert.equal((document.body.textContent||"").includes('还原原文'), false);
    assert.equal((document.body.textContent||"").includes('优化提问'), false);
  });

  test('首页最近访问左键打开文件走新标签，原路由不变；打开文件夹仍在原页', async () => {
    const document = await mount('#/home');
    let fileRow = document.querySelector('[aria-label="打开 报销需要哪些材料"]');
    if (!fileRow) {
      const favoriteTab = [...document.querySelectorAll('[role="tablist"] button')].find((el) => el.textContent.trim() === '收藏');
      if (favoriteTab) await click(api, favoriteTab);
      fileRow = document.querySelector('[aria-label="打开 报销需要哪些材料"]');
    }
    assert.ok(fileRow);
    const before = api.dom.window.location.hash;
    await click(api, fileRow);
    assert.equal(api.dom.window.location.hash, before);
    assert.equal(api.dom.window.__opened.length, 1);
    const opened = api.dom.window.__opened[0];
    assert.equal(opened.target, '_blank');
    assert.match(opened.url, /^http:\/\/localhost:5174\/knowledge-base-prototype\/#\/doc\/doc-faq/);
    assert.equal(opened.url.includes('download'), false);

    api.dom.window.__opened = [];
    const folderRow = document.querySelector('[aria-label="打开 功能说明"]');
    if (folderRow) {
      await click(api, folderRow);
      assert.equal(api.dom.window.__opened.length, 0);
      assert.match(api.dom.window.location.hash, /#\/space\/space-handbook/);
    }
  });

  test('知识库文件列表左键打开文件走新标签，进入知识库仍在原页', async () => {
    const listing = await mount('#/shared');
    const library = listing.querySelector('[aria-label="打开知识库 产品手册库"]');
    assert.ok(library);
    await click(api, library);
    assert.equal(api.dom.window.__opened.length, 0);
    assert.match(api.dom.window.location.hash, /#\/space\/space-handbook/);

    const document = await mount('#/space/space-handbook?view=shared');
    const folderRow = document.querySelector('[aria-label="打开文件夹 功能说明"]');
    assert.ok(folderRow, `missing folder row; labels=${[...document.querySelectorAll('[aria-label]')].map(el=>el.getAttribute('aria-label')).filter(v=>/打开/.test(v||'')).join('|')}`);
    await click(api, folderRow);
    assert.equal(api.dom.window.__opened.length, 0);
    assert.match(api.dom.window.location.hash, /folder=folder-guide/);
    await api.act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    const row = document.querySelector('[aria-label="打开文件 知识库怎么授权"]');
    assert.ok(row, 'missing file row in folder');
    const listHash = api.dom.window.location.hash;
    api.dom.window.__opened = [];
    await click(api, row);
    assert.equal(api.dom.window.location.hash, listHash);
    assert.equal(api.dom.window.__opened.length, 1);
    assert.match(api.dom.window.__opened[0].url, /#\/doc\/doc-guide\?view=shared&folder=folder-guide/);
    assert.equal(api.dom.window.__opened[0].url.includes('download'), false);
  });

  test('源码用户可见文案不再出现优化提问相关词', () => {
    const askPage = readFileSync(new URL('./AskPage.jsx', import.meta.url), 'utf8');
    const composer = readFileSync(new URL('./askComposer.js', import.meta.url), 'utf8');
    const app = readFileSync(new URL('./KnowledgeApp.jsx', import.meta.url), 'utf8');
    for (const word of ['润色提示词', '优化提示词', '优化提问', '还原原文']) {
      assert.equal(askPage.includes(word), false, `AskPage still has ${word}`);
      assert.equal(composer.includes(word), false, `askComposer still has ${word}`);
      assert.equal(app.includes(word), false, `KnowledgeApp still has ${word}`);
    }
  });
});
