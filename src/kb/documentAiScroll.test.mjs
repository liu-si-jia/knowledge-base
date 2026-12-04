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

import { applyDocumentAiDockClearance, documentAiClearancePadding, DOCUMENT_AI_REPLY_GAP, latestDocumentAiRevealTarget, scrollDocumentAiToLatestTurn as scrollLatest } from './documentAiScroll.js';

test('底内边距按滚动区与停靠区的实际重叠再加 12px，不写死固定值', () => {
  const root = { getBoundingClientRect: () => ({ top: 80, bottom: 700, height: 620 }), style: {}, scrollHeight: 900, clientHeight: 620, scrollTop: 0 };
  const dock = { getBoundingClientRect: () => ({ top: 504, bottom: 684, height: 180 }), offsetHeight: 180 };
  assert.equal(documentAiClearancePadding(root, dock, DOCUMENT_AI_REPLY_GAP), 208);
  assert.equal(applyDocumentAiDockClearance(root, dock), 208);
  assert.equal(root.style.paddingBottom, '208px');
});

test('回复完成后继续下滚，使目标底边距停靠区顶至少 12px', () => {
  const root = { getBoundingClientRect: () => ({ top: 80, bottom: 700 }), style: {}, scrollHeight: 1400, clientHeight: 620, scrollTop: 300 };
  const dock = { getBoundingClientRect: () => ({ top: 500, bottom: 684 }) };
  const target = { getBoundingClientRect: () => ({ bottom: 620 }) };
  const next = scrollLatest(root, { dock, gap: 12, target });
  assert.equal(root.scrollTop, 432);
  assert.equal(next, 432);
});

test('最新一轮优先露出引用芯片，否则露出重要回复区', () => {
  const chips = { className: 'kb-citations' };
  const body = { className: 'document-ai-reply-body' };
  const older = { querySelector: () => body, className: 'document-ai-turn' };
  const latest = {
    className: 'document-ai-turn',
    querySelector: (selector) => ({ '.kb-citations': chips, '.document-ai-reply-body': body }[selector] || null),
  };
  const root = { querySelectorAll: (selector) => selector === '.document-ai-turn' ? [older, latest] : [] };
  assert.equal(latestDocumentAiRevealTarget(root), chips);
});
