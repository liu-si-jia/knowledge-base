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
const composer = readFileSync(new URL('./askComposer.js', import.meta.url), 'utf8');
const styles = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');

function installBrowser() {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: 'http://localhost:5181/knowledge-base-prototype/#/ask',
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
      sourcefile: 'ask-ai-v12-harness.js',
    },
    bundle: true,
    format: 'iife',
    globalName: 'AskAiV12Harness',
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
  return dom.window.AskAiV12Harness;
}

const NAMES = [
  'DeepSeek-V4.1-Flash',
  'DeepSeek-V4-Pro',
  'DeepSeek-V4-Flash',
  'Hy4-Flash',
  'Hy4',
  'Hy4-preview',
  'Hy3',
];

async function mountAsk(domApi) {
  const { window } = domApi.dom;
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.location.hash = '#/ask';
  const host = window.document.getElementById('root');
  const root = domApi.createRoot(host);
  await domApi.act(async () => { root.render(domApi.createElement(domApi.KnowledgeApp)); });
  return root;
}

const keyDown = async (api, element, key, options = {}) => {
  await api.act(async () => {
    element.dispatchEvent(new api.dom.window.KeyboardEvent('keydown', {
      key,
      code: key === ' ' ? 'Space' : key,
      bubbles: true,
      cancelable: true,
      ...options,
    }));
  });
};

// Real pointer sequence, flushing React between pointerdown and click
// so a dismiss-on-pointerdown cannot be hidden by a batched el.click().
const pointerGesture = async (api, element) => {
  const { window } = api.dom;
  const fire = (type) => element.dispatchEvent(new window.MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    view: window,
    button: 0,
    buttons: type === 'pointerdown' || type === 'mousedown' ? 1 : 0,
  }));
  await api.act(async () => { fire('pointerdown'); });
  await api.act(async () => {
    fire('mousedown');
    fire('mouseup');
    fire('click');
  });
};

test('v1.2 源码锁定：无营销标签、两列菜单、图标按钮光学居中，且未改 styles.css', () => {
  assert.equal(composer.includes('限时折扣'), false);
  assert.equal(composer.includes('badge:'), false);
  assert.equal(askPage.includes('ai-model-badge'), false);
  assert.equal(askPage.includes('限时折扣'), false);
  assert.match(askPage, /aria-activedescendant/);
  assert.match(askPage, /onKeyDown=\{onModelTriggerKeyDown\}/);
  assert.match(css, /\.ai-model-menu\s*\{[^}]*width:\s*280px/);
  assert.match(css, /\.ai-model-check\{flex:0 0 16px;width:16px/);
  assert.equal(css.includes('ai-model-badge'), false);
  assert.equal(css.includes('flex:0 0 52px'), false);
  assert.match(css, /display:flex;align-items:center;justify-content:center/);
  assert.match(css, /\.knowledge-ai-workspace \.ai-composer-tools \.ai-hover-anchor > button\{[\s\S]*?display:flex !important;[\s\S]*?align-items:center !important;[\s\S]*?justify-content:center !important/);
  assert.match(css, /\.ai-tool-at\{display:flex;align-items:center;justify-content:center;width:16px;height:16px/);
  assert.match(css, /background:#f4f6f9/);
  assert.equal(styles.includes('padding:0 !important'), false);
  assert.equal(styles.includes('--ai-content-max'), false);
});

test('模型菜单键盘：方向键循环、Home/End、Enter 选中后焦点回到触发器', async () => {
  const dom = installBrowser();
  const api = { ...await boot(dom), dom };
  const { window } = dom;
  const root = await mountAsk(api);
  const trigger = window.document.querySelector('.ai-model-trigger');
  assert.equal(trigger.textContent.trim(), NAMES[0]);
  trigger.focus();
  await api.act(async () => { trigger.click(); });
  assert.equal(trigger.getAttribute('aria-expanded'), 'true');
  let menu = window.document.querySelector('.ai-model-menu[role="listbox"]');
  assert.ok(menu);
  const optionId = (index) => `ai-model-option-${index}`;
  assert.equal(trigger.getAttribute('aria-activedescendant'), optionId(0));
  assert.equal(menu.querySelectorAll('[aria-selected="true"]').length, 1);

  await keyDown(api, trigger, 'ArrowDown');
  assert.equal(trigger.getAttribute('aria-activedescendant'), optionId(1));
  assert.equal(menu.querySelector(`#${optionId(1)}`).classList.contains('is-active'), true);
  assert.equal(menu.querySelector(`#${optionId(0)}`).getAttribute('aria-selected'), 'true');

  await keyDown(api, trigger, 'End');
  assert.equal(trigger.getAttribute('aria-activedescendant'), optionId(6));
  await keyDown(api, trigger, 'ArrowDown');
  assert.equal(trigger.getAttribute('aria-activedescendant'), optionId(0));
  await keyDown(api, trigger, 'ArrowUp');
  assert.equal(trigger.getAttribute('aria-activedescendant'), optionId(6));
  await keyDown(api, trigger, 'Home');
  assert.equal(trigger.getAttribute('aria-activedescendant'), optionId(0));
  await keyDown(api, trigger, 'End');
  await keyDown(api, trigger, 'Enter');

  menu = window.document.querySelector('.ai-model-menu[role="listbox"]');
  assert.equal(menu, null);
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');
  assert.equal(trigger.textContent.trim(), 'Hy3');
  assert.equal(window.document.activeElement, trigger);

  await api.act(async () => { trigger.click(); });
  menu = window.document.querySelector('.ai-model-menu[role="listbox"]');
  assert.ok(menu);
  assert.equal(trigger.getAttribute('aria-activedescendant'), optionId(6));
  assert.equal(menu.querySelector(`#${optionId(6)}`).getAttribute('aria-selected'), 'true');
  await keyDown(api, trigger, 'Home');
  await keyDown(api, trigger, 'Escape');
  assert.equal(window.document.querySelector('.ai-model-menu'), null);
  assert.equal(trigger.textContent.trim(), 'Hy3');
  assert.equal(window.document.activeElement, trigger);

  await api.act(async () => root.unmount());
});

test('模型菜单鼠标悬停跟随活动项，点击选中后关闭并回焦，点菜单外关闭且不改选择', async () => {
  const dom = installBrowser();
  const api = { ...await boot(dom), dom };
  const { window } = dom;
  const root = await mountAsk(api);
  const trigger = window.document.querySelector('.ai-model-trigger');
  await api.act(async () => { trigger.click(); });
  let menu = window.document.querySelector('.ai-model-menu');
  const rows = [...menu.querySelectorAll('[role="option"]')];
  await api.act(async () => {
    rows[2].dispatchEvent(new window.MouseEvent('mouseover', { bubbles: true }));
  });
  assert.equal(rows[2].classList.contains('is-active'), true);
  assert.equal(trigger.getAttribute('aria-activedescendant'), rows[2].id);
  await api.act(async () => { rows[2].click(); });
  assert.equal(window.document.querySelector('.ai-model-menu'), null);
  assert.equal(trigger.textContent.trim(), 'DeepSeek-V4-Flash');
  assert.equal(window.document.activeElement, trigger);

  await api.act(async () => { trigger.click(); });
  const previous = trigger.textContent.trim();
  await api.act(async () => {
    window.document.body.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true }));
  });
  assert.equal(window.document.querySelector('.ai-model-menu'), null);
  assert.equal(trigger.textContent.trim(), previous);
  await api.act(async () => root.unmount());
});

test('模型菜单已打开时再点触发器：pointerdown+click 只关不重开，选择不变', async () => {
  const dom = installBrowser();
  const api = { ...await boot(dom), dom };
  const { window } = dom;
  const root = await mountAsk(api);
  const trigger = window.document.querySelector('.ai-model-trigger');
  const initial = trigger.textContent.trim();
  await pointerGesture(api, trigger);
  assert.equal(trigger.getAttribute('aria-expanded'), 'true');
  assert.ok(window.document.querySelector('.ai-model-menu[role="listbox"]'));

  await pointerGesture(api, trigger);
  assert.equal(window.document.querySelector('.ai-model-menu'), null);
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');
  assert.equal(trigger.textContent.trim(), initial);

  // A third gesture opens again; the same selection is still the active item.
  await pointerGesture(api, trigger);
  const menu = window.document.querySelector('.ai-model-menu[role="listbox"]');
  assert.ok(menu);
  assert.equal(trigger.getAttribute('aria-expanded'), 'true');
  assert.equal(trigger.textContent.trim(), initial);
  const selected = [...menu.querySelectorAll('[role="option"]')].filter((row) => row.getAttribute('aria-selected') === 'true');
  assert.equal(selected.length, 1);
  assert.equal(selected[0].querySelector('.ai-model-name').textContent.trim(), initial);

  // Clicking outside still closes and keeps the selection.
  await api.act(async () => {
    window.document.body.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true, cancelable: true }));
  });
  assert.equal(window.document.querySelector('.ai-model-menu'), null);
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');
  assert.equal(trigger.textContent.trim(), initial);
  await api.act(async () => root.unmount());
});
