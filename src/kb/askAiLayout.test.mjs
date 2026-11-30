import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { TextDecoder, TextEncoder } from 'node:util';
import { JSDOM } from 'jsdom';

const require = createRequire(import.meta.url);
const esbuild = require('esbuild');

const css = readFileSync(new URL('./askAi.css', import.meta.url), 'utf8');
const askPage = readFileSync(new URL('./AskPage.jsx', import.meta.url), 'utf8');
const styles = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');

test('问AI页样式令牌与18px左缘写入 askAi.css，且不改全局 knowledge-page 规则', () => {
  assert.match(css, /--ai-content-width:\s*800px/);
  assert.match(css, /--ai-content-max:\s*min\(var\(--ai-content-width\),\s*calc\(100% - 48px\)\)/);
  assert.match(css, /--ai-composer-bottom:\s*36px/);
  assert.match(css, /--ai-disclaimer-bottom:\s*10px/);
  assert.match(css, /--ai-composer-clearance:\s*180px/);
  assert.match(css, /--ai-composer-inset-x:\s*18px/);
  assert.match(css, /--ai-drawer-width:\s*280px/);
  assert.match(css, /--ai-drawer-pad-x:\s*16px/);
  assert.match(css, /\.knowledge-page:has\(\.ask-page-frame\)[\s\S]*?padding:\s*0\s*!important/);
  assert.match(css, /height:\s*100%\s*!important/);
  assert.match(css, /padding:\s*16px 18px 8px 18px\s*!important/);
  assert.match(css, /\.knowledge-ai-workspace \.ai-composer-bottom\{[\s\S]*?padding:\s*0 10px 8px 10px\s*!important/);
  assert.match(css, /\.knowledge-ai-workspace \.ai-mode-trigger\{[\s\S]*?padding:\s*0 8px\s*!important/);
  assert.match(css, /\.ai-workbench-main\s*>\s*\.ai-welcome[\s\S]*?width:\s*var\(--ai-content-max\)/);
  assert.match(css, /\.ai-workbench-main\s*>\s*\.ai-thread[\s\S]*?width:\s*var\(--ai-content-max\)/);
  assert.match(css, /\.ai-workbench-main \.knowledge-ai-composer[\s\S]*?width:\s*var\(--ai-content-max\)/);
  assert.match(css, /\.ai-workbench-main \.knowledge-ai-disclaimer[\s\S]*?width:\s*var\(--ai-content-max\)/);
  assert.match(css, /@media\(max-width:760px\)[\s\S]*?\.ai-welcome,[\s\S]*?\.ai-thread,[\s\S]*?\.ai-composer,[\s\S]*?\.knowledge-ai-disclaimer\{width:calc\(100% - 32px\)\}/);
  assert.match(styles, /\.knowledge-shell \.knowledge-page\{[^}]*padding:42px 44px 70px/);
  assert.equal(styles.includes('padding:0 !important'), false);
  assert.equal(styles.includes('--ai-content-max'), false);
});

test('模型菜单模板改为名称+对勾两列，不再包含限时折扣或52px标签列', () => {
  assert.match(askPage, /className="ai-model-name"/);
  assert.match(askPage, /className="ai-model-check"/);
  assert.equal(askPage.includes('ai-model-badge'), false);
  assert.equal(askPage.includes('限时折扣'), false);
  assert.equal(askPage.includes('item.badge'), false);
  const menu = askPage.slice(askPage.indexOf('function ModelMenu'), askPage.indexOf('function AIComposer'));
  assert.match(menu, /<span className="ai-model-name">\{item\.name\}<\/span>/);
  assert.match(menu, /<span className="ai-model-check"/);
  assert.match(menu, /selected \? <Check size=\{16\} weight="bold" \/> : null/);
  assert.match(css, /\.ai-model-menu\s*\{[^}]*width:\s*280px/);
  assert.match(css, /\.ai-model-name\{flex:1;min-width:0/);
  assert.match(css, /\.ai-model-check\{flex:0 0 16px;width:16px/);
  assert.equal(css.includes('ai-model-badge'), false);
  assert.equal(css.includes('flex:0 0 52px'), false);
  assert.equal(css.includes('限时折扣'), false);
  assert.match(css, /\.ai-composer-tools \.ai-hover-anchor > button\{[^}]*display:flex;align-items:center;justify-content:center/);
  assert.match(css, /\.ai-tool-at\{display:flex;align-items:center;justify-content:center;width:16px;height:16px/);
  assert.match(css, /button\.is-active,\.ai-model-menu button:hover\{background:#f4f6f9/);
});

function installBrowser() {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: 'http://localhost:5179/knowledge-base-prototype/#/ask',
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
  window.open = () => null;
  if (!window.URL.createObjectURL) window.URL.createObjectURL = () => 'blob:mock';
  if (!window.URL.revokeObjectURL) window.URL.revokeObjectURL = () => {};
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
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
      sourcefile: 'ask-ai-layout-harness.js',
    },
    bundle: true,
    format: 'iife',
    globalName: 'AskAiLayoutHarness',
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
  return dom.window.AskAiLayoutHarness;
}

test('打开模型菜单时每一行都是名称与16px对勾两列，没有限时折扣或52px空位', async () => {
  const dom = installBrowser();
  const api = { ...await boot(dom), dom };
  const { window } = dom;
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.location.hash = '#/ask';
  const host = window.document.getElementById('root');
  const root = api.createRoot(host);
  await api.act(async () => { root.render(api.createElement(api.KnowledgeApp)); });
  const trigger = window.document.querySelector('[aria-label="选择模型"]');
  assert.ok(trigger);
  await api.act(async () => { trigger.click(); });
  const menu = window.document.querySelector('.ai-model-menu[role="listbox"]');
  assert.ok(menu);
  const rows = [...menu.querySelectorAll('button[role="option"]')];
  assert.equal(rows.length, 7);
  assert.deepEqual(rows.map((row) => row.querySelector('.ai-model-name').textContent.trim()), [
    'DeepSeek-V4.1-Flash',
    'DeepSeek-V4-Pro',
    'DeepSeek-V4-Flash',
    'Hy4-Flash',
    'Hy4',
    'Hy4-preview',
    'Hy3',
  ]);
  for (const row of rows) {
    const kids = [...row.children];
    assert.equal(kids.length, 2);
    assert.equal(kids[0].classList.contains('ai-model-name'), true);
    assert.ok(kids[0].textContent.trim().length > 0);
    assert.equal(kids[0].querySelector('em, .ai-model-badge'), null);
    assert.equal(kids[1].classList.contains('ai-model-check'), true);
  }
  assert.equal(menu.textContent.includes('限时折扣'), false);
  assert.equal(menu.querySelector('.ai-model-badge, em'), null);
  const selected = rows.filter((row) => row.getAttribute('aria-selected') === 'true');
  assert.equal(selected.length, 1);
  assert.ok(selected[0].querySelector('.ai-model-check svg, .ai-model-check [data-icon]'));
  const plain = rows.filter((row) => row.getAttribute('aria-selected') !== 'true');
  assert.ok(plain.every((row) => !row.querySelector('.ai-model-check svg')));
  await api.act(async () => root.unmount());
});
