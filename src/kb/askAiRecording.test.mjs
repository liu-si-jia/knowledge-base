import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { TextDecoder, TextEncoder } from 'node:util';
import { JSDOM } from 'jsdom';
import { RECORDING_TRANSCRIPT, waveformBarCount } from './askComposer.js';
import { ASK_PROMPT_BATCHES } from './askComposer.js';

const require = createRequire(import.meta.url);
const esbuild = require('esbuild');
const askPage = readFileSync(new URL('./AskPage.jsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('./askAi.css', import.meta.url), 'utf8');
const styles = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
const composer = readFileSync(new URL('./askComposer.js', import.meta.url), 'utf8');

test('录音条源码按深色胶囊规范落地，不写死 24 根，也不改冻结范围', () => {
  assert.match(css, /\.ai-recording-bar\{[^}]*height:64px/);
  assert.match(css, /\.ai-recording-bar\{[^}]*padding:0 12px 0 16px/);
  assert.match(css, /\.ai-recording-bar\{[^}]*border-radius:18px/);
  assert.match(css, /\.ai-recording-bar\{[^}]*background:#2a2f36/);
  assert.match(css, /\.ai-recording-bar\{[^}]*box-shadow:0 10px 30px rgba\(28,42,64,\.11\)/);
  assert.match(css, /\.knowledge-ai-workspace \.ai-composer\.ai-recording-bar\{[\s\S]*?padding:0 12px 0 16px\s*!important/);
  assert.match(css, /\.knowledge-ai-workspace \.ai-composer\.ai-recording-bar\{[\s\S]*?background:#2a2f36\s*!important/);
  assert.match(css, /\.ai-waveform\{[^}]*justify-content:flex-start/);
  assert.match(css, /\.knowledge-ai-workspace \.ai-recording-bar>div\{[\s\S]*?justify-content:flex-start/);
  assert.match(css, /\.ai-waveform i\{[^}]*width:4px/);
  assert.match(css, /\.ai-waveform i\{[^}]*height:22px/);
  assert.match(css, /@keyframes ai-wave\{from\{transform:scaleY\(calc\(8 \/ 22\)\)\}to\{transform:scaleY\(1\)\}\}/);
  assert.match(css, /\.ai-waveform\.is-paused i\{animation-play-state:paused;opacity:\.8\}/);
  assert.equal(css.includes('.ai-waveform.is-paused i{animation:none'), false);
  assert.match(css, /@media\(prefers-reduced-motion:reduce\)\{\s*\.ai-waveform i\{animation:none;transition:none;transform:scaleY\(var\(--ai-wave-scale,1\)\)\}/);
  assert.match(css, /\.ai-record-time\{[^}]*color:#e8eaed;font-size:13px;font-weight:500;line-height:16px/);
  assert.match(css, /\.ai-record-cancel\{[^}]*border-radius:8px;background:transparent;color:#c8cdd4/);
  assert.match(css, /\.ai-record-stop\{[^}]*border-radius:50%;background:rgba\(255,255,255,\.14\);color:#f3f5f7/);
  const stopRules = [...css.matchAll(/\.ai-record-stop(?:[^{:]*)?\{[^}]*\}/g)].map((item) => item[0]).join('\n');
  assert.equal(stopRules.includes('background:#fff'), false);
  assert.equal(stopRules.includes('border-radius:8px'), false);
  assert.equal(stopRules.includes('border-radius:50%'), true);
  assert.match(css, /\.ai-record-stop:disabled,\.ai-record-stop:disabled:hover\{opacity:\.35/);
  assert.match(css, /\.ai-record-send\{[^}]*width:36px;height:36px/);
  assert.match(css, /\.knowledge-ai-workspace \.ai-record-send\{[\s\S]*?width:36px\s*!important[\s\S]*?height:36px\s*!important[\s\S]*?background:#3478ed\s*!important/);
  assert.equal(css.includes('#4d7ef0'), false);
  assert.equal(askPage.includes('Array.from({ length: 24 }'), false);
  assert.equal(askPage.includes('animationDelay'), false);
  assert.match(askPage, /waveformBarCount/);
  assert.match(askPage, /waveformBarStyle/);
  assert.match(askPage, /<Square size=\{12\} weight="fill" \/>/);
  assert.match(askPage, /<ArrowUp size=\{18\} weight="bold" \/>/);
  assert.match(composer, /export function waveformBarCount/);
  assert.equal(RECORDING_TRANSCRIPT, '请根据刚才的语音整理三条可执行建议。');
  assert.match(css, /grid-template-columns:\s*repeat\(2,/);
  assert.equal(css.includes('.ai-skill-card'), false);
  assert.equal(askPage.includes('ai-skill-card'), false);
  assert.match(css, /\.ai-more-columns\{flex:1;min-height:0;display:grid;grid-template-columns:280px minmax\(0,1fr\)/);
  assert.equal(css.includes('grid-template-columns:160px 240px minmax(0,1fr)'), false);
  assert.match(css, /\.ai-model-name\{flex:1;min-width:0/);
  assert.match(css, /\.ai-model-check\{flex:0 0 16px;width:16px/);
  assert.match(styles, /\.knowledge-shell \.knowledge-page\{[^}]*padding:42px 44px 70px/);
  assert.match(styles, /\.knowledge-shell \.knowledge-page\{padding-top:14px\}/);
  assert.equal(styles.includes('--ai-content-max'), false);
});

function installBrowser() {
  const observers = new Set();
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: 'http://localhost:5189/knowledge-base-prototype/#/ask',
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
  window.ResizeObserver = class {
    constructor(cb) { this.cb = cb; observers.add(this); }
    observe(el) { this.el = el; this.fire(); }
    fire() {
      if (!this.el) return;
      this.cb([{ target: this.el, contentRect: { width: this.el.clientWidth || 0 } }], this);
    }
    unobserve() { this.el = null; }
    disconnect() { observers.delete(this); this.el = null; }
  };
  window.__fireResizeObservers = () => observers.forEach((item) => item.fire());
  Object.defineProperty(window.HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get() { return this.__waveWidth ?? (this.classList?.contains('ai-waveform') ? 516 : 0); },
  });
  window.IS_REACT_ACT_ENVIRONMENT = true;
  window.HTMLElement.prototype.scrollIntoView = () => {};
  window.open = () => null;
  if (!window.URL.createObjectURL) window.URL.createObjectURL = () => 'blob:mock';
  if (!window.URL.revokeObjectURL) window.URL.revokeObjectURL = () => {};
  window.__ASK_GENERATE_MS = 30;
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
      sourcefile: 'ask-ai-recording-harness.js',
    },
    bundle: true,
    format: 'iife',
    globalName: 'AskAiRecordingHarness',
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
  return dom.window.AskAiRecordingHarness;
}

const click = async (api, element) => { await api.act(async () => { element.click(); }); };
const wait = (api, ms) => api.act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
const toolLabels = (root) => [...root.querySelectorAll('.ai-composer-tools [aria-label]')].map((item) => item.getAttribute('aria-label'));
const cardTexts = (document) => [...document.querySelectorAll('.ai-prompt-card')].map((item) => (item.textContent || '').replace(/\s+/g, ''));
const byText = (root, text, selector = 'button') => [...root.querySelectorAll(selector)].find((item) => item.textContent.includes(text));

test.describe('问AI录音条深色胶囊', { timeout: 180000 }, () => {
  let api;
  test.before(async () => { const dom = installBrowser(); api = { ...await boot(dom), dom }; });
  test.afterEach(async () => { if (api?.root) { await api.act(async () => api.root.unmount()); api.root = null; } });

  async function mount(hash = '#/ask') {
    const { window } = api.dom;
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.__ASK_GENERATE_MS = 30;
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

  test('波形根数按轨道实宽铺满，724/800 变宽后根数跟着变', async () => {
    const document = await mount('#/ask');
    await click(api, document.querySelector('[aria-label="开始语音输入"]'));
    const wave = document.querySelector('.ai-waveform');
    assert.ok(wave);
    assert.equal(wave.children.length, waveformBarCount(516));
    assert.equal(wave.children.length, 74);
    const first = wave.children[0];
    assert.equal(first.style.getPropertyValue('--ai-wave-duration'), '0.7s');
    assert.equal(wave.children[1].style.getPropertyValue('--ai-wave-duration'), '0.9s');
    assert.equal(wave.children[2].style.getPropertyValue('--ai-wave-duration'), '1.1s');
    assert.notEqual(first.style.getPropertyValue('--ai-wave-scale'), wave.children[1].style.getPropertyValue('--ai-wave-scale'));
    wave.__waveWidth = 592;
    await api.act(async () => { api.dom.window.__fireResizeObservers(); });
    assert.equal(wave.children.length, waveformBarCount(592));
    assert.equal(wave.children.length, 85);
  });

  test('停止后冻结最后一帧、停止钮禁用、计时不再累加，仍可取消', async () => {
    const document = await mount('#/ask');
    await click(api, document.querySelector('[aria-label="开始语音输入"]'));
    const bar = document.querySelector('.ai-recording-bar');
    await wait(api, 1100);
    const time = bar.querySelector('[aria-label="录音时长"]')?.textContent;
    assert.equal(time, '0:01');
    const stop = bar.querySelector('[aria-label="停止录音"]');
    assert.equal(stop.disabled, false);
    await click(api, stop);
    assert.equal(bar.classList.contains('is-stopped'), true);
    assert.equal(document.querySelector('.ai-waveform').classList.contains('is-paused'), true);
    assert.equal(stop.disabled, true);
    await wait(api, 1100);
    assert.equal(bar.querySelector('[aria-label="录音时长"]')?.textContent, '0:01');
    assert.ok(bar.querySelector('[aria-label="取消录音"]'));
    assert.ok(bar.querySelector('[aria-label="发送录音"]'));
    await click(api, bar.querySelector('[aria-label="取消录音"]'));
    assert.equal(document.querySelector('.ai-recording-bar'), null);
    assert.ok(document.querySelector('.ai-composer textarea'));
  });

  test('发送录音走现有模拟转写，不出现技能标签', async () => {
    const document = await mount('#/ask');
    await click(api, document.querySelector('[aria-label="开始语音输入"]'));
    await click(api, document.querySelector('[aria-label="发送录音"]'));
    await wait(api, 80);
    assert.match(document.querySelector('.knowledge-ai-user')?.textContent || '', /请根据刚才的语音整理三条可执行建议/);
    assert.equal(document.querySelector('.ai-user-chip.is-skill, [aria-label="已选技能"], .composer-skill-chip'), null);
    assert.equal(document.querySelector('.ai-recording-bar'), null);
  });

  test('欢迎区方案 A 与 Agent 工具未回潮，模型菜单再点触发器只关不重开', async () => {
    const document = await mount('#/ask');
    assert.equal(document.querySelectorAll('.ai-prompt-card').length, 4);
    assert.deepEqual(cardTexts(document), ASK_PROMPT_BATCHES[0].map((item) => item.text.replace(/\s+/g, '')));
    assert.equal(document.querySelector('.ai-skill-card, [aria-label="技能"]'), null);
    const composerEl = document.querySelector('.ai-composer');
    assert.deepEqual(toolLabels(composerEl), ['选择知识库', '联网搜索', '深度思考']);
    await click(api, document.querySelector('[aria-label="切换模式"]'));
    await click(api, byText(document.querySelector('[aria-label="选择模式"]'), 'Agent 模式'));
    assert.deepEqual(toolLabels(composerEl), ['选择知识库', '上传附件', '上传图片', '深度思考']);
    assert.equal(composerEl.querySelector('[aria-label="技能"]'), null);
    const trigger = document.querySelector('[aria-label="选择模型"]');
    await click(api, trigger);
    assert.ok(document.querySelector('[role="listbox"][aria-label="选择模型"], [aria-label="选择模型"][role="listbox"]'));
    await click(api, trigger);
    assert.equal(document.querySelector('[role="listbox"][aria-label="选择模型"], [aria-label="选择模型"][role="listbox"]'), null);
  });
});
