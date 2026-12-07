import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { TextDecoder, TextEncoder } from 'node:util';
import { JSDOM } from 'jsdom';

const require = createRequire(import.meta.url);
const esbuild = require('esbuild');

const css = readFileSync(new URL('./askAi.css', import.meta.url), 'utf8');
const picker = readFileSync(new URL('./AskKnowledgePicker.jsx', import.meta.url), 'utf8');
const composer = readFileSync(new URL('./askComposer.js', import.meta.url), 'utf8');
const refinements = readFileSync(new URL('./refinements.css', import.meta.url), 'utf8');
const styles = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
const askPage = readFileSync(new URL('./AskPage.jsx', import.meta.url), 'utf8');

const FLAT_LIBRARIES = ['周宁的个人知识库', '原型评审资料', '产品手册库', '交付复盘库', '公司协作资料', '组织知识广场'];
const TEAM_NAMES = ['产品团队', '交付项目', '北辰制造'];

function installBrowser() {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: 'http://localhost:5183/knowledge-base-prototype/#/ask',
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
      sourcefile: 'ask-ai-select-more-harness.js',
    },
    bundle: true,
    format: 'iife',
    globalName: 'AskAiSelectMoreHarness',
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
  return dom.window.AskAiSelectMoreHarness;
}

const click = async (api, element) => { await api.act(async () => { element.click(); }); };
const type = async (api, element, value) => {
  await api.act(async () => {
    const proto = element.tagName === 'TEXTAREA' ? api.dom.window.HTMLTextAreaElement.prototype : api.dom.window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(element, value);
    element.dispatchEvent(new api.dom.window.Event('input', { bubbles: true }));
  });
};
const byText = (root, text, selector = 'button') => [...root.querySelectorAll(selector)].find((item) => item.textContent.includes(text));
const libraryNames = (dialog) => [...dialog.querySelectorAll('.ai-more-library>button>span:not(.library-icon-visual)')].map((item) => item.textContent);
const activeLibrary = (dialog) => dialog.querySelector('.ai-more-library.active')?.querySelector('button>span:not(.library-icon-visual)')?.textContent || '';
const treeText = (dialog) => dialog.querySelector('[aria-label="知识库目录"]')?.textContent || '';

async function openMoreDialog(api) {
  const { window } = api.dom;
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.location.hash = '#/ask';
  const previous = window.document.getElementById('root');
  const host = window.document.createElement('div');
  host.id = 'root';
  previous.replaceWith(host);
  const root = api.createRoot(host);
  await api.act(async () => { root.render(api.createElement(api.KnowledgeApp)); });
  api.root = root;
  const document = window.document;
  await click(api, document.querySelector('.ai-composer-tools [aria-label="选择知识库"]'));
  await click(api, byText(document.querySelector('[role="listbox"][aria-label="选择知识库"]'), '从知识库选择更多'));
  const dialog = document.querySelector('[role="dialog"][aria-label="选择更多"]');
  assert.ok(dialog);
  return { document, dialog, root };
}

test('选择更多源码锁定：无组织列、两列宽度、图标只改本对话框选择器', () => {
  assert.match(css, /\.ai-more-dialog\{width:min\(920px,calc\(100vw - 32px\)\);height:min\(620px,calc\(100vh - 48px\)\)/);
  assert.match(css, /\.ai-more-dialog>header\{height:52px/);
  assert.match(css, /\.ai-more-dialog>footer\{height:56px/);
  assert.match(css, /\.ai-more-columns\{flex:1;min-height:0;display:grid;grid-template-columns:280px minmax\(0,1fr\)/);
  assert.equal(css.includes('grid-template-columns:160px 240px minmax(0,1fr)'), false);
  assert.equal(css.includes('aria-label="团队"'), false);
  assert.equal(css.includes('没有匹配的团队'), false);
  assert.match(css, /\.ai-more-library>button>\.library-icon-visual\{flex:0 0 22px;width:22px;height:22px;border-radius:6px\}/);
  assert.match(css, /\.ai-more-library>button>span:not\(\.library-icon-visual\)\{min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap\}/);
  assert.equal(/\.ai-more-library>button span\{/.test(css), false);
  assert.match(css, /\.ai-more-library>button\{[^}]*gap:8px/);
  assert.match(css, /\.ai-more-search\{[^}]*width:min\(280px,100%\);height:34px/);
  assert.match(css, /\.ai-more-recent\{flex:1;min-height:0;overflow:auto/);
  assert.equal(css.includes('.ai-more-recent{') && css.includes('grid-template-columns:160px'), false);

  assert.match(refinements, /\.library-icon-visual\{display:inline-flex;flex-shrink:0;align-items:center;justify-content:center;border-radius:9px/);
  assert.equal(css.includes('.library-icon-visual{display:inline-flex'), false);
  assert.equal(styles.includes('.ai-more-library>button>.library-icon-visual'), false);
  assert.equal(styles.includes('grid-template-columns:280px minmax(0,1fr)'), false);

  assert.equal(picker.includes('aria-label="团队"'), false);
  assert.equal(picker.includes('没有匹配的团队'), false);
  assert.equal(picker.includes('搜索团队、知识库、知识'), false);
  assert.match(picker, /placeholder="搜索知识库、知识"/);
  assert.match(picker, /aria-label="搜索知识库、知识"/);
  assert.match(picker, /没有匹配的知识库/);
  assert.match(picker, /flattenKnowledgeLibraries/);
  assert.match(picker, /filterKnowledgeLibraries/);
  assert.match(composer, /export function flattenKnowledgeLibraries/);
  assert.match(composer, /export function filterKnowledgeLibraries/);
  assert.equal(composer.includes('teamHit'), false);
  assert.match(askPage, /function useDismiss\(open, onClose, root, except\)/);
  assert.match(askPage, /if \(except\?\.current\?\.contains\(target\)\) return;/);
});

test.describe('选择更多对话框交互', { timeout: 180000 }, () => {
  let api;
  test.before(async () => { const dom = installBrowser(); api = { ...await boot(dom), dom }; });
  test.afterEach(async () => { if (api?.root) { await api.act(async () => api.root.unmount()); api.root = null; } });

  test('目录为展平两列：无组织列、默认第一项、点名称切树、勾选不切树', async () => {
    const { dialog } = await openMoreDialog(api);
    assert.equal(dialog.querySelector('[aria-label="团队"]'), null);
    assert.equal(dialog.querySelectorAll('.ai-more-columns > section').length, 2);
    assert.ok(dialog.querySelector('[aria-label="知识库"]'));
    assert.ok(dialog.querySelector('[aria-label="知识库目录"]'));
    for (const name of TEAM_NAMES) assert.equal(dialog.textContent.includes(name), false);
    assert.equal(dialog.textContent.includes('没有匹配的团队'), false);
    assert.deepEqual(libraryNames(dialog), FLAT_LIBRARIES);
    assert.equal(activeLibrary(dialog), '周宁的个人知识库');
    assert.match(treeText(dialog), /本周要整理的口径/);
    assert.equal(treeText(dialog).includes('报销需要哪些材料'), false);

    await click(api, dialog.querySelector('[aria-label="选择知识库 产品手册库"]'));
    assert.equal(activeLibrary(dialog), '周宁的个人知识库');
    assert.match(treeText(dialog), /本周要整理的口径/);
    assert.equal(dialog.querySelector('[aria-label="选择知识库 产品手册库"]').checked, true);
    assert.match(dialog.textContent, /已选 1 个/);

    await click(api, byText(dialog.querySelector('[aria-label="知识库"]'), '产品手册库'));
    assert.equal(activeLibrary(dialog), '产品手册库');
    assert.match(treeText(dialog), /报销需要哪些材料/);
    assert.match(treeText(dialog), /功能说明/);
  });

  test('搜索占位改为知识库与知识，不再按团队名匹配，无结果时提示知识库', async () => {
    const { dialog } = await openMoreDialog(api);
    const input = dialog.querySelector('[aria-label="搜索知识库、知识"]');
    assert.equal(input?.placeholder, '搜索知识库、知识');
    assert.equal(dialog.querySelector('[aria-label="搜索团队、知识库、知识"]'), null);

    await type(api, input, '产品团队');
    assert.deepEqual(libraryNames(dialog), []);
    assert.match(dialog.textContent, /没有匹配的知识库/);
    assert.equal(dialog.textContent.includes('没有匹配的团队'), false);
    assert.equal(dialog.textContent.includes('产品手册库'), false);

    await type(api, input, '报销');
    assert.deepEqual(libraryNames(dialog), ['产品手册库']);
    assert.equal(activeLibrary(dialog), '产品手册库');
    assert.match(treeText(dialog), /报销需要哪些材料/);

    await type(api, input, '周宁的个人知识库');
    assert.deepEqual(libraryNames(dialog), ['周宁的个人知识库']);
    assert.equal(activeLibrary(dialog), '周宁的个人知识库');
  });

  test('页签、底栏保留，最近使用仍为不带组织分区的知识列表', async () => {
    const { dialog } = await openMoreDialog(api);
    assert.ok(byText(dialog, '最近使用'));
    assert.ok(byText(dialog, '知识库目录'));
    assert.match(dialog.textContent, /已选 0 个/);
    assert.ok(byText(dialog, '取消'));
    assert.ok(byText(dialog, '确认'));

    await click(api, byText(dialog, '最近使用'));
    const recent = dialog.querySelector('[aria-label="最近使用"]');
    assert.ok(recent);
    assert.equal(dialog.querySelector('.ai-more-columns'), null);
    assert.equal(dialog.querySelector('[aria-label="团队"]'), null);
    for (const name of TEAM_NAMES) assert.equal(recent.textContent.includes(name), false);
    const names = [...recent.querySelectorAll('.ai-more-recent-row span')].map((item) => item.textContent);
    assert.deepEqual(names, ['报销需要哪些材料', '本周要整理的口径']);
  });
});
