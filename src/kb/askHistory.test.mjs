import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HISTORY_DELETE_COPY,
  createSeedHistory,
  deleteHistory,
  filterHistory,
  groupHistory,
  renameHistory,
  upsertHistory,
  loadAskSessions,
  ASK_SESSIONS_KEY,
} from './askHistory.js';
import { AGENT_DEMO_HISTORY_ID, AGENT_DEMO_HISTORY_TITLE, AGENT_DEMO_REVISION, ensureAgentDemoSession } from './agentDemoHistory.js';

const now = Date.UTC(2026, 10, 27, 2, 0, 0);

test('默认历史按近7天和更早分组，标题彼此区分且完整可读', () => {
  const items = createSeedHistory(now);
  const titles = items.map((item) => item.title);
  assert.deepEqual([...titles].sort(), [...new Set(titles)].sort());
  assert.equal(titles.some((title) => title.includes('…') || title.endsWith('Deep')), false);
  assert.equal(titles.includes('报销需要哪些材料？'), true);
  assert.equal(titles.includes('个人知识库里有哪些文件？'), true);
  const { recent, earlier } = groupHistory(items, now);
  const required = ['报销需要哪些材料？', '个人知识库里有哪些文件？', '帮我用竞品分析的方式分析一下', '看看这张图里的发票能不能报', '先看这份材料', '结合知识库和这张图，帮我看看授权说明', '按这个库里的材料做分析'];
  assert.equal(required.every((title) => titles.includes(title)), true);
  assert.deepEqual(recent.map((item) => item.title), [AGENT_DEMO_HISTORY_TITLE, ...required, '知识库怎么授权给同事']);
  assert.deepEqual(earlier.map((item) => item.title), ['竞品分析需要关注哪些维度？', '交付复盘的结论怎么整理', '本周待办事项有哪些？']);
  assert.equal(recent.every((item) => now - item.updatedAt <= 7 * 24 * 60 * 60 * 1000), true);
  assert.equal(earlier.every((item) => now - item.updatedAt > 7 * 24 * 60 * 60 * 1000), true);
});

test('历史对话支持搜索、重命名、删除和写回列表', () => {
  const items = createSeedHistory(now);
  const matched = filterHistory(items, '报销');
  assert.deepEqual(matched.map((item) => item.title), ['报销需要哪些材料？']);
  const missed = filterHistory(items, '没有这句问法xyz');
  assert.deepEqual(missed, []);
  const renamed = renameHistory(items, 'ask-hist-reimburse', '报销材料清单（已更名）');
  assert.equal(renamed.find((item) => item.id === 'ask-hist-reimburse').title, '报销材料清单（已更名）');
  assert.equal(renameHistory(items, 'ask-hist-reimburse', '   ').length, items.length);
  const removed = deleteHistory(renamed, 'ask-hist-todos');
  assert.equal(removed.some((item) => item.id === 'ask-hist-todos'), false);
  assert.equal(removed.length, items.length - 1);
  const conversation = { id: 'ask-live-1', title: '新建的问题', messages: [] };
  const next = upsertHistory(removed, conversation, now);
  assert.equal(next[0].id, 'ask-live-1');
  assert.equal(next[0].updatedAt, now);
});

test('预置历史不再挂技能，删除文案保持不变', () => {
  const items = createSeedHistory(now);
  assert.equal(items.every((item) => (item.messages || []).every((message) => !(message.skills || []).length)), true);
  const compete = items.find((item) => item.title === '帮我用竞品分析的方式分析一下');
  assert.ok(compete?.messages[0]?.confirm);
  assert.equal(HISTORY_DELETE_COPY, '这条对话将从历史中移除。');
});

test('预置历史标题与首条气泡同一文案，回答正文没有模拟回答前缀', () => {
  const items = createSeedHistory(now);
  for (const item of items) {
    if (item.id === AGENT_DEMO_HISTORY_ID) continue;
    const question = item.messages[0]?.question;
    assert.equal(item.title, question, item.id);
    assert.equal(String(item.messages[0]?.answer?.text || '').startsWith('模拟回答：'), false);
  }
});

test('Agent 演示会话固定 id，近 7 天，覆盖关键交互卡', () => {
  const items = createSeedHistory(now);
  const demo = items.find((item) => item.id === AGENT_DEMO_HISTORY_ID);
  assert.ok(demo);
  assert.equal(demo.title, AGENT_DEMO_HISTORY_TITLE);
  assert.equal(demo.demoRevision, AGENT_DEMO_REVISION);
  assert.equal(now - demo.updatedAt <= 7 * 24 * 60 * 60 * 1000, true);
  assert.equal(demo.messages.length >= 12, true);
  assert.equal(demo.messages.every((message) => message.status === 'ready' && message.mode === 'agent' && message.agent?.animated === true), true);
  assert.equal(demo.messages.every((message) => !message.confirm && !message.agent?.archive), true);

  const agents = demo.messages.map((message) => message.agent);
  assert.ok(agents.some((agent) => agent.askTargetLibrary));
  assert.ok(agents.some((agent) => agent.suggestCreate?.status === 'open' && agent.suggestCreate?.kind === 'new-file'));
  assert.ok(agents.some((agent) => agent.suggestCreate?.status === 'open' && agent.suggestCreate?.kind === 'into-file' && agent.suggestCreate?.targetNodeId));
  assert.ok(agents.some((agent) => agent.suggestCreate?.fileRevise));
  assert.ok(agents.some((agent) => agent.suggestRevise));
  assert.ok(agents.some((agent) => agent.modifyResult));
  assert.ok(agents.some((agent) => agent.suggestMerge?.status === 'open'));
  assert.ok(agents.some((agent) => agent.suggestSplit?.status === 'open' && agent.suggestSplit?.parts?.length >= 2));
  assert.ok(agents.some((agent) => agent.conflictCard));
  assert.ok(agents.some((agent) => agent.preview?.destination));
  assert.ok(agents.some((agent) => agent.opConfirm?.destination || agent.opConfirm?.toolId === 'delete-nodes'));
  assert.ok(agents.some((agent) => agent.clarify));
  assert.ok(agents.some((agent) => agent.splitHint));
  assert.ok(agents.some((agent) => /暂不支持恢复/.test(agent.body || '')));
  assert.ok(agents.some((agent) => agent.tools?.some((tool) => tool.summary === '已覆盖同一草稿')));
  assert.ok(!agents.some((agent) => (agent.suggestCreate?.status === 'open') && (agent.suggestCreate?.dedup?.length)));
});

test('演示会话 demoRevision 低于当前修订时强制整段替换', () => {
  const stale = [{
    id: AGENT_DEMO_HISTORY_ID,
    title: AGENT_DEMO_HISTORY_TITLE,
    demoRevision: 1,
    updatedAt: now,
    messages: [{ id: 'old', question: '旧待审', status: 'ready', agent: { archive: { status: 'pending', title: '旧', body: 'x' }, animated: true } }],
  }];
  const next = ensureAgentDemoSession(stale, now);
  assert.equal(next[0].demoRevision, AGENT_DEMO_REVISION);
  assert.equal(next[0].messages.every((message) => !message.agent?.archive), true);
  assert.ok(next[0].messages.some((message) => message.agent?.suggestCreate));
});

test('已有 sessionStorage 缺少演示会话时会注入', () => {
  const memory = new Map();
  const storage = {
    getItem: (key) => (memory.has(key) ? memory.get(key) : null),
    setItem: (key, value) => { memory.set(key, String(value)); },
  };
  storage.setItem(ASK_SESSIONS_KEY, JSON.stringify({
    history: [{ id: 'ask-hist-reimburse', title: '报销需要哪些材料？', updatedAt: now, messages: [] }],
    activeId: 'ask-hist-reimburse',
    promptBatch: 0,
  }));
  const loaded = loadAskSessions(storage);
  assert.equal(loaded.history.some((item) => item.id === AGENT_DEMO_HISTORY_ID), true);
  assert.equal(loaded.history[0].id, AGENT_DEMO_HISTORY_ID);
  assert.equal(loaded.activeId, 'ask-hist-reimburse');
  const again = loadAskSessions(storage);
  assert.equal(again.history.filter((item) => item.id === AGENT_DEMO_HISTORY_ID).length, 1);
});
