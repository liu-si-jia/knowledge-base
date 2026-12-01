import test from 'node:test';
import assert from 'node:assert/strict';
import { scrollDocumentAiToLatestTurn } from './documentAiScroll.js';

test('文档问 AI 对话区滚到可滚动范围的末尾，而不是停在中途', () => {
  const root = { scrollHeight: 900, clientHeight: 400, scrollTop: 142 };
  const next = scrollDocumentAiToLatestTurn(root);
  assert.equal(root.scrollTop, 500);
  assert.equal(next, 500);
});

test('内容不足一屏时保持在顶部', () => {
  const root = { scrollHeight: 300, clientHeight: 400, scrollTop: 0 };
  assert.equal(scrollDocumentAiToLatestTurn(root), 0);
  assert.equal(root.scrollTop, 0);
});

test('缺少滚动根时不抛错', () => {
  assert.equal(scrollDocumentAiToLatestTurn(null), 0);
  assert.equal(scrollDocumentAiToLatestTurn(undefined), 0);
});
