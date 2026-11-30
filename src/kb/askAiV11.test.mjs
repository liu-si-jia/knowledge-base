import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { TextDecoder, TextEncoder } from 'node:util';
import { JSDOM } from 'jsdom';
import { AGENT_MODE_PLACEHOLDER, ASK_COPIED_MS, CONFIRM_DEMO_QUESTION, CONFIRM_HEAD, CONFIRM_TITLE } from './askAiFollowups.js';

const require = createRequire(import.meta.url);
const esbuild = require('esbuild');
const askPage = readFileSync(new URL('./AskPage.jsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('./askAi.css', import.meta.url), 'utf8');

function installBrowser() {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: 'http://localhost:5180/knowledge-base-prototype/#/ask',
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
  window.__ASK_GENERATE_MS = 30;
  window.navigator.clipboard = { writeText: async (text) => { window.__copied = text; } };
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
      sourcefile: 'ask-ai-v11-harness.js',
    },
    bundle: true,
    format: 'iife',
    globalName: 'AskAiV11Harness',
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
  return dom.window.AskAiV11Harness;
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
const wait = (api, ms) => api.act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });

test('源码锁定 Agent 占位、开合文案，并去掉回复文字链', () => {
  assert.match(askPage, /AGENT_MODE_PLACEHOLDER/);
  assert.match(askPage, /收起历史记录/);
  assert.match(askPage, /展开历史记录/);
  assert.match(askPage, /CaretDoubleLeft/);
  assert.match(askPage, /CaretDoubleRight/);
  assert.equal(askPage.includes('收起侧边栏'), false);
  assert.equal(askPage.includes('展开侧边栏'), false);
  assert.equal(askPage.includes('继续追问'), false);
  assert.equal(askPage.includes('有帮助'), false);
  assert.match(askPage, /aria-label="复制"/);
  assert.match(askPage, /aria-label="重新回答"/);
  assert.match(css, /padding:\s*16px 18px 44px/);
  assert.match(css, /\.ai-answer-actions/);
  assert.match(css, /background:#2a2e34/);
  const drawerBlock = css.slice(css.indexOf('.knowledge-ai-workspace .ai-session-drawer{'));
  const drawerRule = drawerBlock.slice(0, drawerBlock.indexOf('}') + 1);
  assert.match(drawerRule, /overflow:\s*visible/);
  assert.equal(/overflow:\s*hidden/.test(drawerRule), false);
  assert.match(css, /\.ai-session-drawer \.ai-history-body\{[\s\S]*?overflow:\s*auto/);
  assert.match(css, /\.ai-workbench-main>\.ai-thread\{[\s\S]*?margin(?:-bottom)?:[^}]*var\(--ai-composer-clearance\)/);
  assert.match(askPage, /scrollIntoView/);
  assert.match(askPage, /threadRef/);
});

test.describe('问AI页 v1.1 交互闭环', { timeout: 180000 }, () => {
  let api;
  test.before(async () => { const dom = installBrowser(); api = { ...await boot(dom), dom }; });
  test.afterEach(async () => { if (api?.root) { await api.act(async () => api.root.unmount()); api.root = null; } });

  async function mount(hash = '#/ask') {
    const { window } = api.dom;
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.__copied = '';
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

  async function openHistory(document, title) {
    const button = [...document.querySelectorAll('.ai-history-item-open')].find((item) => item.textContent === title);
    assert.ok(button, `missing history ${title}`);
    await click(api, button);
  }

  test('历史栏展开时主区隐藏开合和新建，收起后恢复双箭头并改文案', async () => {
    const document = await mount('#/ask');
    const drawer = document.querySelector('[aria-label="会话抽屉"]');
    assert.ok(drawer);
    const collapse = drawer.querySelector('[aria-label="收起历史记录"]');
    assert.ok(collapse);
    assert.equal(document.querySelector('.ai-workbench-main [aria-label="展开历史记录"]'), null);
    assert.equal(document.querySelector('.ai-workbench-main [aria-label="新建会话"]'), null);
    assert.equal(document.querySelector('[aria-label="收起侧边栏"]'), null);
    await click(api, collapse);
    assert.equal(document.querySelector('[aria-label="会话抽屉"]'), null);
    const expanders = [...document.querySelectorAll('.ai-workbench-main [aria-label="展开历史记录"]')];
    assert.equal(expanders.length, 2);
    assert.ok(document.querySelector('.ai-workbench-main [aria-label="新建会话"]'));
    await click(api, expanders[0]);
    assert.ok(document.querySelector('[aria-label="会话抽屉"]'));
    assert.equal(document.querySelector('.ai-workbench-main [aria-label="新建会话"]'), null);
  });

  test('Agent 占位订正为指定知识库', async () => {
    const document = await mount('#/ask');
    await click(api, document.querySelector('[aria-label="切换模式"]'));
    await click(api, byText(document.querySelector('[aria-label="选择模式"]'), 'Agent 模式'));
    assert.equal(document.querySelector('.ai-composer textarea')?.placeholder, AGENT_MODE_PLACEHOLDER);
  });

  test('已有回复不再露出文字链，悬停操作可复制并在原位重新回答', async () => {
    const document = await mount('#/ask');
    await openHistory(document, '报销需要哪些材料');
    const thread = document.querySelector('.ai-thread');
    assert.equal(thread.textContent.includes('继续追问'), false);
    assert.equal(thread.textContent.includes('有帮助'), false);
    assert.ok(document.querySelector('.ai-answer-actions [aria-label="复制"]'));
    assert.ok(document.querySelector('.ai-answer-actions [aria-label="重新回答"]'));
    assert.equal(document.querySelector('.knowledge-ai-user .ai-answer-actions'), null);
    const cards = document.querySelectorAll('.ai-answer-card');
    assert.equal(cards.length, 1);
    await click(api, document.querySelector('[aria-label="复制"]'));
    assert.match(api.dom.window.__copied || '', /差旅报销需要发票/);
    await click(api, document.querySelector('[aria-label="重新回答"]'));
    assert.match(document.querySelector('.ai-answer-pending')?.textContent || '', /正在重新生成/);
    assert.equal(document.querySelector('.ai-answer-actions'), null);
    assert.equal(document.querySelectorAll('.ai-answer-card').length, 1);
    await wait(api, 80);
    assert.match(document.querySelector('.ai-answer-card')?.textContent || '', /（重新生成）/);
    assert.match(document.querySelector('.knowledge-ai-user')?.textContent || '', /报销需要哪些材料/);
    assert.ok(document.querySelector('.ai-answer-actions [aria-label="重新回答"]'));
  });

  test('5.5 预置会话的用户消息可区分类型，报销没有确认卡片', async () => {
    const document = await mount('#/ask');
    await openHistory(document, '报销需要哪些材料');
    assert.equal(document.querySelector('.ai-user-chip'), null);
    assert.equal(document.querySelector('.ai-confirm-card, .ai-confirm-toggle'), null);

    await openHistory(document, '个人知识库里有哪些文件');
    assert.match(document.querySelector('.ai-user-chip.is-knowledge')?.textContent || '', /周宁的个人知识库/);

    await openHistory(document, '帮我做竞品分析');
    assert.match(document.querySelector('.ai-user-chip.is-skill')?.textContent || '', /竞品分析/);
    assert.match(document.querySelector('.knowledge-ai-user')?.textContent || '', /帮我用竞品分析的方式分析一下/);
    assert.ok(document.querySelector('.ai-confirm-toggle'));
    assert.match(document.querySelector('.ai-confirm-toggle')?.textContent || '', new RegExp(CONFIRM_HEAD));

    await openHistory(document, '看看这张发票');
    assert.ok(document.querySelector('.knowledge-ai-user img, .ai-user-images'));
    assert.match(document.querySelector('.knowledge-ai-user')?.textContent || '', /看看这张图里的发票能不能报/);

    await openHistory(document, '先看这份材料');
    assert.match(document.querySelector('.ai-user-file')?.textContent || '', /Q3竞品调研\.pdf/);
    assert.match(document.querySelector('.ai-user-file')?.textContent || '', /1\.2 MB/);

    await openHistory(document, '结合库和截图看看');
    assert.ok(document.querySelector('.ai-user-images img, .ai-user-images'));
    assert.match(document.querySelector('.ai-user-chip.is-knowledge')?.textContent || '', /产品手册库/);

    await openHistory(document, '按库里的材料做分析');
    assert.match(document.querySelector('.ai-user-chip.is-skill')?.textContent || '', /竞品分析/);
    assert.match(document.querySelector('.ai-user-chip.is-knowledge')?.textContent || '', /产品手册库/);
    assert.equal(document.querySelector('.ai-confirm-card, .ai-confirm-toggle'), null);
  });

  test('确认卡片可走完禁用、添加、提交续写，重新回答后回到未提交', async () => {
    const document = await mount('#/ask');
    await openHistory(document, '帮我做竞品分析');
    const submit = document.querySelector('.ai-confirm-submit');
    assert.ok(submit);
    assert.equal(submit.disabled, true);
    assert.equal(submit.textContent.trim(), '提交');
    await click(api, byText(document, 'C. 某个地区/市场的竞争格局'));
    assert.equal(document.querySelector('.ai-confirm-submit').disabled, true);
    const secondQuestion = document.querySelectorAll('.ai-confirm-question')[1];
    await click(api, byText(secondQuestion, '添加选项'));
    const input = document.querySelector('.ai-confirm-input input');
    assert.equal(input.placeholder, '请输入');
    await type(api, input, '会被取消');
    await click(api, document.querySelector('[aria-label="取消"]'));
    assert.equal(document.querySelector('.ai-confirm-input'), null);
    assert.equal(document.querySelector('.ai-confirm-card')?.textContent.includes('会被取消'), false);
    await click(api, byText(document.querySelectorAll('.ai-confirm-question')[1], '添加选项'));
    await type(api, document.querySelector('.ai-confirm-input input'), '华东市场');
    await click(api, document.querySelector('[aria-label="确认"]'));
    assert.match(document.querySelector('.ai-confirm-card')?.textContent || '', /F\. 华东市场/);
    assert.equal(document.querySelector('.ai-confirm-submit').disabled, false);
    await click(api, document.querySelector('.ai-confirm-submit'));
    assert.equal(document.querySelector('.ai-confirm-submit').textContent.trim(), '已提交');
    assert.match(document.querySelector('.ai-confirm-followup')?.textContent || '', /已收到你的确认：分析对象是某个地区\/市场的竞争格局，用途是华东市场/);
    await click(api, document.querySelector('.ai-confirm-toggle'));
    assert.match(document.querySelector('.ai-confirm-state.is-done')?.textContent || '', /已提交/);
    await click(api, document.querySelector('.ai-confirm-toggle'));
    await click(api, document.querySelector('[aria-label="重新回答"]'));
    assert.match(document.querySelector('.ai-answer-pending')?.textContent || '', /正在重新生成/);
    assert.equal(document.querySelector('.ai-confirm-card'), null);
    await wait(api, 80);
    assert.ok(document.querySelector('.ai-confirm-card'));
    assert.equal(document.querySelector('.ai-confirm-submit').textContent.trim(), '提交');
    assert.equal(document.querySelector('.ai-confirm-submit').disabled, true);
    assert.equal(document.querySelector('.ai-confirm-card')?.textContent.includes('F. 华东市场'), false);
    assert.equal((document.querySelector('.ai-confirm-followup')?.textContent || '').includes('已收到你的确认'), false);
    assert.match(document.querySelector('.ai-confirm-followup')?.textContent || document.body.textContent, /请您选择|确认竞品分析目标/);
  });

  test('现场发送先出现用户气泡和正在生成，演示文案才出确认卡片', async () => {
    const document = await mount('#/ask');
    await click(api, document.querySelector('[aria-label="切换模式"]'));
    await click(api, byText(document.querySelector('[aria-label="选择模式"]'), 'Agent 模式'));
    await click(api, document.querySelector('[aria-label="技能"]'));
    const skillDialog = document.querySelector('[aria-label="技能"], .ai-skill-window');
    const skill = byText(skillDialog || document, '竞品分析');
    assert.ok(skill);
    await click(api, skill);
    const textarea = document.querySelector('.ai-composer textarea');
    await type(api, textarea, CONFIRM_DEMO_QUESTION);
    await click(api, document.querySelector('[aria-label="发送"]'));
    assert.match(document.querySelector('.knowledge-ai-user')?.textContent || '', /竞品分析/);
    assert.match(document.querySelector('.knowledge-ai-user')?.textContent || '', new RegExp(CONFIRM_DEMO_QUESTION));
    assert.match(document.querySelector('.ai-answer-pending')?.textContent || '', /正在生成/);
    assert.equal(document.querySelector('.ai-confirm-card'), null);
    assert.equal((document.querySelector('.ai-composer-chips')?.textContent || '').includes('竞品分析'), false);
    await wait(api, 80);
    assert.ok(document.querySelector('.ai-confirm-card'));
    assert.match(document.querySelector('.ai-confirm-title')?.textContent || '', new RegExp(CONFIRM_TITLE));
  });

  test('进入确认卡片会话会滚到提交和收尾说明', async () => {
    const calls = [];
    api.dom.window.HTMLElement.prototype.scrollIntoView = function scrollIntoView(opts) {
      calls.push({
        className: String(this.className || ''),
        tag: this.tagName,
        text: (this.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40),
        opts,
      });
    };
    const document = await mount('#/ask');
    await openHistory(document, '帮我做竞品分析');
    assert.ok(document.querySelector('.ai-confirm-submit'));
    assert.match(document.querySelector('.ai-confirm-followup')?.textContent || '', /我已经向您展示了确认表单，请您选择/);
    assert.ok(calls.some((item) => /ai-confirm-followup|ai-confirm-submit|ai-answer-card/.test(item.className)), JSON.stringify(calls));
    await openHistory(document, '报销需要哪些材料');
    assert.equal(document.querySelector('.ai-confirm-card, .ai-confirm-toggle'), null);
  });
});
