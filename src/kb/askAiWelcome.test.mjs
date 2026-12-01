import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { TextDecoder, TextEncoder } from 'node:util';
import { JSDOM } from 'jsdom';
import { AGENT_MODE_PLACEHOLDER, QA_MODE_PLACEHOLDER } from './askAiFollowups.js';
import { ASK_PROMPT_BATCHES } from './askComposer.js';

const require = createRequire(import.meta.url);
const esbuild = require('esbuild');
const askPage = readFileSync(new URL('./AskPage.jsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('./askAi.css', import.meta.url), 'utf8');
const intro = readFileSync(new URL('../../public/product-introduction.html', import.meta.url), 'utf8');

const BATCH_1 = ASK_PROMPT_BATCHES[0].map((item) => item.text);
const BATCH_2 = ASK_PROMPT_BATCHES[1].map((item) => item.text);

function installBrowser() {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: 'http://localhost:5185/knowledge-base-prototype/#/ask',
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
      sourcefile: 'ask-ai-welcome-harness.js',
    },
    bundle: true,
    format: 'iife',
    globalName: 'AskAiWelcomeHarness',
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
  return dom.window.AskAiWelcomeHarness;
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
const toolLabels = (root) => [...root.querySelectorAll('.ai-composer-tools [aria-label]')].map((item) => item.getAttribute('aria-label'));
const cardTexts = (document) => [...document.querySelectorAll('.ai-prompt-card')].map((item) => (item.textContent || '').replace(/\s+/g, ''));

test('源码不再使用技能卡类名，产品介绍去掉调用技能', () => {
  assert.equal(askPage.includes('ai-skill-card'), false);
  assert.equal(askPage.includes('ai-skill-refresh'), false);
  assert.equal(askPage.includes('ASK_SKILL_BATCHES'), false);
  assert.equal(askPage.includes('AskSkillPicker'), false);
  assert.equal(css.includes('.ai-skill-card'), false);
  assert.equal(css.includes('.ai-prompt-cards'), true);
  assert.match(css, /grid-template-columns:\s*repeat\(2,/);
  assert.match(css, /min-height:\s*88px/);
  assert.match(intro, /可提问并查看历史对话/);
  assert.equal(intro.includes('调用技能'), false);
  assert.equal(AGENT_MODE_PLACEHOLDER, QA_MODE_PLACEHOLDER);
  assert.equal(AGENT_MODE_PLACEHOLDER.includes('调用技能'), false);
});

test.describe('问AI欢迎区方案 A', { timeout: 180000 }, () => {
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

  test('欢迎区是 2×2 完整问句，换一换在两批之间循环', async () => {
    const document = await mount('#/ask');
    assert.match(document.querySelector('.ai-welcome')?.textContent || '', /企业知识助手/);
    assert.match(document.querySelector('.ai-welcome')?.textContent || '', /今天想从哪里开始？/);
    assert.equal(document.querySelectorAll('.ai-prompt-card').length, 4);
    assert.deepEqual(cardTexts(document), BATCH_1.map((text) => text.replace(/\s+/g, '')));
    assert.equal(document.querySelector('.ai-skill-card, .ai-skill-refresh, .ai-skill-card-art'), null);
    assert.equal((document.querySelector('.ai-welcome')?.textContent || '').includes('一键'), false);
    const refresh = document.querySelector('.ai-prompt-refresh');
    assert.equal(refresh?.textContent.replace(/\s+/g, ''), '换一换');
    assert.equal(refresh?.getAttribute('aria-label'), '换一批推荐提问');
    await click(api, refresh);
    assert.deepEqual(cardTexts(document), BATCH_2.map((text) => text.replace(/\s+/g, '')));
    await click(api, refresh);
    assert.deepEqual(cardTexts(document), BATCH_1.map((text) => text.replace(/\s+/g, '')));
  });

  test('点推荐提问写入输入框并聚焦，不自动发送、不挂技能', async () => {
    const document = await mount('#/ask');
    const prompt = BATCH_1[0];
    await click(api, document.querySelector(`.ai-prompt-card[aria-label="${prompt}"]`));
    await wait(api, 0);
    const textarea = document.querySelector('.ai-composer textarea');
    assert.equal(textarea?.value, prompt);
    assert.equal(document.activeElement === textarea, true);
    assert.equal(textarea.selectionStart, prompt.length);
    assert.ok(document.querySelector('.ai-welcome'));
    assert.equal(document.querySelector('.ai-thread, .knowledge-ai-user'), null);
    assert.equal(document.querySelector('.composer-skill-chip, .ai-user-chip.is-skill, [aria-label="已选技能"]'), null);
    await click(api, document.querySelector('[aria-label="发送"]'));
    assert.ok(document.querySelector('.knowledge-ai-user'));
    assert.match(document.querySelector('.knowledge-ai-user')?.textContent || '', new RegExp(prompt.replace(/[？?]/g, '')));
    assert.equal(document.querySelector('.ai-user-chip.is-skill, [aria-label="已选技能"]'), null);
    assert.equal(document.querySelector('.ai-welcome'), null);
  });

  test('问答与 Agent 占位一致，Agent 工具只留 @ 附件图片深度思考且 @ 最前', async () => {
    const document = await mount('#/ask');
    const composer = document.querySelector('.ai-composer');
    assert.equal(composer.querySelector('textarea')?.placeholder, QA_MODE_PLACEHOLDER);
    assert.deepEqual(toolLabels(composer), ['选择知识库', '联网搜索', '深度思考']);
    await click(api, document.querySelector('[aria-label="切换模式"]'));
    await click(api, byText(document.querySelector('[aria-label="选择模式"]'), 'Agent 模式'));
    assert.equal(composer.querySelector('textarea')?.placeholder, AGENT_MODE_PLACEHOLDER);
    assert.deepEqual(toolLabels(composer), ['选择知识库', '上传附件', '上传图片', '深度思考']);
    assert.equal(toolLabels(composer)[0], '选择知识库');
    assert.equal(composer.querySelector('[aria-label="技能"]'), null);
    assert.equal(document.querySelector('.ai-skill-window, [aria-label="探索更多技能"]'), null);
    const textarea = composer.querySelector('textarea');
    await type(api, textarea, '/帮我写作');
    assert.equal(document.querySelector('.ai-skill-window, [aria-label="技能"], [aria-label="探索更多技能"]'), null);
    assert.equal(textarea.value, '/帮我写作');
  });

  test('历史里帮我做竞品分析仍可进入确认，导语不再提技能', async () => {
    const document = await mount('#/ask');
    await click(api, byText(document, '帮我用竞品分析的方式分析一下'));
    assert.ok(document.querySelector('.ai-confirm-card'));
    const body = document.querySelector('.ai-answer-card, .ai-thread')?.textContent || '';
    assert.match(body, /为明确分析目标/);
    assert.equal(body.includes('先加载竞品分析技能'), false);
    assert.equal(document.querySelector('.ai-user-chip.is-skill'), null);
  });

  test('文档问 AI 四个入口点即发出对应问句，面板没有技能', async () => {
    const document = await mount('#/doc/doc-faq?view=shared');
    assert.equal(document.querySelector('.doc-capability-picker, .capability-trigger, [aria-label="技能"], [aria-label="已选技能"]'), null);
    const expected = [
      ['总结这篇文档', '请总结这篇文档'],
      ['整理演示提纲', '请根据这篇文档整理一份演示提纲'],
      ['梳理文档结构', '请按层级梳理这篇文档的主要内容'],
      ['提炼关键要点', '请把这篇文档的关键信息用要点说明清楚'],
    ];
    assert.deepEqual(
      [...document.querySelectorAll('.document-ai-actions button')].map((button) => button.textContent.replace(/\s+/g, '')),
      expected.map(([label]) => label),
    );
    for (const [label, question] of expected) {
      const fresh = [...document.querySelectorAll('[aria-label="新建对话"], [aria-label="新建会话"]')].find(Boolean);
      if (document.querySelector('.question-bubble') && fresh) await click(api, fresh);
      await click(api, [...document.querySelectorAll('.document-ai-actions button')].find((button) => button.textContent.includes(label)));
      const bubbles = [...document.querySelectorAll('.question-bubble')].map((item) => item.textContent);
      assert.equal(bubbles.includes(question), true, `missing ${question} in ${bubbles.join(' | ')}`);
      assert.equal(document.querySelector('[aria-label="已选技能"], .doc-skill-chip, .ai-user-chip.is-skill'), null);
      assert.equal(document.querySelector('.ai-welcome'), null);
    }
  });
});
