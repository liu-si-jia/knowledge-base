import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { TextDecoder, TextEncoder } from 'node:util';
import { JSDOM } from 'jsdom';
import { seedState, normalizeState, visibleNodes } from './store.js';
import { RECORDING_TRANSCRIPT } from './askComposer.js';
import {
  ASK_DISCLAIMER,
  EMPTY_SCOPE_NOTE,
  EMPTY_SCOPE_TEXT,
  HIT_ALL_NOTE,
  MISS_NOTE,
  MISS_TEXT,
  RECORDING_ANSWER,
  RECOMMENDED_ANSWERS,
  documentShortcutAnswer,
  mockAnswer,
  normalizeAskQuestion,
} from './askAiAnswers.js';
import { CONFIRM_HEAD, CONFIRM_INTRO, CONFIRM_QUESTIONS } from './askAiFollowups.js';
import {
  ASK_SESSIONS_KEY,
  createSeedHistory,
  historyDeleteDialogTitle,
  loadAskSessions,
  saveAskSessions,
} from './askHistory.js';

const require = createRequire(import.meta.url);
const esbuild = require('esbuild');
const state = normalizeState(seedState());
const userId = 'zhou-ning';
const visibleDocs = visibleNodes(state, userId).filter((node) => node.type === 'doc').map((node) => ({ ...node }));
const faq = state.nodes.find((node) => node.id === 'doc-faq');
const note = state.nodes.find((node) => node.id === 'doc-note');

test('推荐问句去标点后落到同一条既定答法，不再使用权限口吻', () => {
  for (const [question, expected] of Object.entries(RECOMMENDED_ANSWERS)) {
    const withMark = mockAnswer(state, userId, visibleDocs, `${question}？`);
    const without = mockAnswer(state, userId, visibleDocs, question);
    assert.equal(normalizeAskQuestion(`${question}？`), question);
    assert.equal(withMark.text, expected);
    assert.equal(without.text, expected);
    assert.equal(withMark.note, HIT_ALL_NOTE);
    assert.equal(withMark.text.includes('当前身份在这个范围内看不到可引用的文档'), false);
    assert.equal(withMark.text.startsWith('模拟回答：'), false);
  }
  const draft = mockAnswer(state, userId, visibleDocs, '帮我根据库里的材料起草一份说明');
  assert.match(draft.text, /说明草稿/);
});

test('录音固定转写发出后给出三条建议，范围内未命中与空范围文案分开', () => {
  const recorded = mockAnswer(state, userId, visibleDocs, RECORDING_TRANSCRIPT);
  assert.equal(recorded.text, RECORDING_ANSWER);
  assert.match(recorded.text, /1\. 先确认这件事的目标和截止时间/);
  assert.equal(recorded.outcome, 'hit');
  const miss = mockAnswer(state, userId, visibleDocs, '今天午餐吃什么');
  assert.equal(miss.note, MISS_NOTE);
  assert.equal(miss.text, MISS_TEXT);
  assert.equal(miss.outcome, 'miss');
  const empty = mockAnswer(state, userId, [], '今天午餐吃什么');
  assert.equal(empty.note, EMPTY_SCOPE_NOTE);
  assert.equal(empty.text, EMPTY_SCOPE_TEXT);
  assert.equal(empty.outcome, 'empty-scope');
  assert.equal(JSON.stringify([miss, empty, recorded]).includes('当前身份在这个范围内看不到可引用的文档'), false);
});

test('文档快捷问句结构不同，并按当前文档组织而不是复述报销', () => {
  const summary = documentShortcutAnswer('summary', faq);
  const outline = documentShortcutAnswer('outline', faq);
  const structure = documentShortcutAnswer('structure', faq);
  const points = documentShortcutAnswer('points', faq);
  assert.match(summary, /主要说明报销要准备哪些材料/);
  assert.match(outline, /演示提纲：/);
  assert.match(structure, /可以分成两层：/);
  assert.match(points, /关键要点：/);
  assert.equal(new Set([summary, outline, structure, points]).size, 4);
  const other = mockAnswer(state, userId, [note], '请总结这篇文档', note);
  assert.match(other.text, /本周要整理的口径/);
  assert.equal(other.text.includes('差旅报销需要发票'), false);
  const faqSummary = mockAnswer(state, userId, [faq], '请总结这篇文档', faq);
  assert.equal(faqSummary.text, summary);
});

test('会话可写入 sessionStorage，删除标题避免叠问号，确认步骤名已改', () => {
  const memory = new Map();
  const storage = {
    getItem: (key) => (memory.has(key) ? memory.get(key) : null),
    setItem: (key, value) => { memory.set(key, String(value)); },
  };
  const history = createSeedHistory(Date.parse('2026-12-01T08:00:00+08:00'));
  saveAskSessions({ history, activeId: 'ask-hist-reimburse', promptBatch: 1 }, storage);
  const loaded = loadAskSessions(storage);
  assert.equal(loaded.activeId, 'ask-hist-reimburse');
  assert.equal(loaded.promptBatch, 1);
  assert.equal(loaded.history[0].title, history[0].title);
  assert.equal(storage.getItem(ASK_SESSIONS_KEY).includes('ask-hist-reimburse'), true);
  assert.equal(historyDeleteDialogTitle('报销需要哪些材料？'), '要删除对话「报销需要哪些材料？」吗？');
  assert.equal(historyDeleteDialogTitle('帮我用竞品分析的方式分析一下'), '要删除对话「帮我用竞品分析的方式分析一下」吗？');
  assert.equal(CONFIRM_HEAD, '请确认分析目标');
  assert.equal(CONFIRM_INTRO.includes('您'), false);
  assert.equal(CONFIRM_INTRO.includes('不做无用功'), false);
  assert.equal(CONFIRM_QUESTIONS[0].options[0].label, 'A. 我自己的产品/方案');
  assert.equal(CONFIRM_QUESTIONS[0].options[1].label, 'B. 某个外部产品/公司');
  assert.equal(ASK_DISCLAIMER, '内容由模拟回答生成，请核实来源。');
});

function installBrowser() {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: 'http://localhost:5186/knowledge-base-prototype/#/ask',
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
      sourcefile: 'ask-ai-content-fix-harness.js',
    },
    bundle: true,
    format: 'iife',
    globalName: 'AskAiContentFixHarness',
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
  return dom.window.AskAiContentFixHarness;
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

test.describe('问 AI 内容与体验增量', { timeout: 180000 }, () => {
  let api;
  test.before(async () => { const dom = installBrowser(); api = { ...await boot(dom), dom }; });
  test.afterEach(async () => { if (api?.root) { await api.act(async () => api.root.unmount()); api.root = null; } });

  async function mount(hash = '#/ask', { clearSession = true } = {}) {
    const { window } = api.dom;
    window.localStorage.clear();
    if (clearSession) window.sessionStorage.clear();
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

  test('空输入发送钮禁用，推荐问句和无关问句文案正确，底栏统一且无模拟回答前缀', async () => {
    const document = await mount('#/ask');
    const send = document.querySelector('.ai-composer .send');
    assert.ok(send);
    assert.equal(send.disabled, true);
    assert.equal(document.querySelector('.knowledge-ai-disclaimer')?.textContent, ASK_DISCLAIMER);
    const textarea = document.querySelector('.ai-composer textarea');
    await type(api, textarea, '报');
    assert.equal(document.querySelector('.ai-composer .send').disabled, false);
    await type(api, textarea, '');
    assert.equal(document.querySelector('.ai-composer .send').disabled, true);
    await type(api, textarea, '报销需要哪些材料？');
    await click(api, document.querySelector('.ai-composer .send'));
    await wait(api, 80);
    const answer = document.querySelector('.ai-answer-card')?.textContent || '';
    assert.match(answer, /差旅报销需要发票、行程单和部门负责人确认/);
    assert.equal(answer.includes('模拟回答：'), false);
    assert.match(document.querySelector('.ai-thread-heading h1')?.textContent || '', /报销需要哪些材料？/);
    assert.match(document.querySelector('.ai-thread-heading time')?.textContent || '', /今天 \d{2}:\d{2}|[0-9]{1,2}月[0-9]{1,2}日 \d{2}:\d{2}/);
    await click(api, document.querySelector('.ai-session-new'));
    await type(api, document.querySelector('.ai-composer textarea'), '今天午餐吃什么');
    await click(api, document.querySelector('.ai-composer .send'));
    await wait(api, 80);
    assert.match(document.querySelector('.answer-brand small')?.textContent || '', new RegExp(MISS_NOTE));
    assert.match(document.querySelector('.ai-answer-card p')?.textContent || '', new RegExp(MISS_TEXT));
    assert.equal((document.body.textContent || '').includes('当前身份在这个范围内看不到可引用的文档'), false);
    assert.equal((document.querySelector('.knowledge-ai-workspace')?.textContent || '').includes('您'), false);
  });

  test('切换会话或新会话会清掉知识标签，离开再返回保留会话和选中态', async () => {
    const document = await mount('#/ask');
    const atButton = document.querySelector('.ai-composer-tools [aria-label="选择知识库"]');
    await click(api, atButton);
    await click(api, byText(document.querySelector('[role="listbox"][aria-label="选择知识库"]'), '周宁的个人知识库'));
    assert.match(document.querySelector('.ai-composer-chips')?.textContent || '', /周宁的个人知识库/);
    await click(api, document.querySelector('.ai-session-new'));
    assert.equal((document.querySelector('.ai-composer-chips')?.textContent || '').includes('周宁的个人知识库'), false);
    assert.match(document.querySelector('.ai-welcome')?.textContent || '', /今天想从哪里开始？/);
    await click(api, document.querySelector('.ai-composer-tools [aria-label="选择知识库"]'));
    await click(api, byText(document.querySelector('[role="listbox"][aria-label="选择知识库"]'), '产品手册库'));
    assert.match(document.querySelector('.ai-composer-chips')?.textContent || '', /产品手册库/);
    await click(api, byText(document.querySelector('[aria-label="历史对话"]'), '报销需要哪些材料？'));
    assert.equal((document.querySelector('.ai-composer-chips')?.textContent || '').includes('产品手册库'), false);
    await click(api, document.querySelector('.ai-session-new'));
    await type(api, document.querySelector('.ai-composer textarea'), '报销需要哪些材料？');
    await click(api, document.querySelector('.ai-composer .send'));
    await wait(api, 80);
    const createdTitle = document.querySelector('.ai-thread-heading h1')?.textContent;
    assert.equal(createdTitle, '报销需要哪些材料？');
    await api.act(async () => { api.dom.window.location.hash = '#/home'; });
    await wait(api, 30);
    assert.equal(document.querySelector('.knowledge-ai-workspace'), null);
    await api.act(async () => { api.dom.window.location.hash = '#/ask'; });
    await wait(api, 30);
    const again = api.dom.window.document;
    assert.match(again.querySelector('.ai-thread-heading h1')?.textContent || '', /报销需要哪些材料？/);
    assert.match(again.querySelector('.ai-answer-card')?.textContent || '', /差旅报销需要发票/);
    const historyTitles = [...again.querySelectorAll('.ai-history-item-open')].map((item) => item.textContent);
    assert.equal(historyTitles.includes('报销需要哪些材料？'), true);
    await click(api, again.querySelector('.ai-session-new'));
    await api.act(async () => { api.dom.window.location.hash = '#/doc/doc-faq'; });
    await wait(api, 30);
    await api.act(async () => { api.dom.window.location.hash = '#/ask'; });
    await wait(api, 30);
    const back = api.dom.window.document;
    assert.match(back.querySelector('.ai-welcome')?.textContent || '', /今天想从哪里开始？/);
    assert.equal([...back.querySelectorAll('.ai-history-item-open')].some((item) => item.textContent === '报销需要哪些材料？'), true);
  });

  test('文档四个快捷入口回答结构不同，发出后概览收起，底栏统一', async () => {
    const document = await mount('#/doc/doc-faq?view=shared');
    assert.equal(document.querySelector('.ai-content-disclaimer')?.textContent, ASK_DISCLAIMER);
    assert.ok(document.querySelector('.document-ai-actions'));
    const expected = [
      ['总结这篇文档', /主要说明报销要准备哪些材料/],
      ['整理演示提纲', /演示提纲：/],
      ['梳理文档结构', /可以分成两层：/],
      ['提炼关键要点', /关键要点：/],
    ];
    const answers = [];
    for (const [label, pattern] of expected) {
      const fresh = document.querySelector('[aria-label="新建对话"]');
      if (document.querySelector('.question-bubble') && fresh) await click(api, fresh);
      assert.ok(document.querySelector('.document-ai-actions'), `overview should be open before ${label}`);
      await click(api, [...document.querySelectorAll('.document-ai-actions button')].find((button) => button.textContent.includes(label)));
      const text = [...document.querySelectorAll('.answer-block p')].at(-1)?.textContent || '';
      assert.match(text, pattern);
      assert.equal(text.startsWith('模拟回答：'), false);
      answers.push(text);
      assert.equal(document.querySelector('.document-ai-actions'), null);
      assert.equal(document.querySelector('.document-ai-overview [aria-expanded="false"], .document-ai-section-title .closed, .document-ai-section-title'), document.querySelector('.document-ai-section-title'));
    }
    assert.equal(new Set(answers).size, 4);
    const small = [...document.querySelectorAll('.answer-brand small')].at(-1)?.textContent || '';
    assert.equal(small.includes('模拟回答'), false);
    assert.match(small, /已引用 报销需要哪些材料/);
  });
});
