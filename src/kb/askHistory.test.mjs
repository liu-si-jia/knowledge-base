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
} from './askHistory.js';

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
  assert.deepEqual(recent.map((item) => item.title), [...required, '知识库怎么授权给同事']);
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
    const question = item.messages[0]?.question;
    assert.equal(item.title, question, item.id);
    assert.equal(String(item.messages[0]?.answer?.text || '').startsWith('模拟回答：'), false);
  }
});
