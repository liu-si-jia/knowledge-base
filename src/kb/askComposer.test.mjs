import test from 'node:test';
import assert from 'node:assert/strict';
import { seedState, normalizeState } from './store.js';
import {
  AGENT_MODE,
  ASK_MODELS,
  ASK_PROMPT_BATCHES,
  ASK_TOOL_LABELS,
  DEFAULT_ASK_MODEL_ID,
  QA_MODE,
  QA_MODE_HINT,
  AGENT_MODE_HINT,
  OPTIMIZE_PROMPT_HINT,
  attachmentsAfterModeChange,
  composerToolsForMode,
  availableKnowledgeSelection,
  filterKnowledgeGroups,
  filterKnowledgeLibraries,
  flattenKnowledgeLibraries,
  formatRecordTime,
  waveformBarCount,
  knowledgePoolFromSelection,
  knowledgeTeamGroups,
  nextPromptBatch,
  formatConversationTime,
  optimizePrompt,
  recentKnowledgeItems,
  selectionKey,
  toggleKnowledgeSelection,
} from './askComposer.js';

const state = normalizeState(seedState());
const userId = 'zhou-ning';

test('知识库按现有个人、团队和组织分组，不使用标注里的示例名', () => {
  const groups = knowledgeTeamGroups(state, userId);
  assert.deepEqual(groups.map((group) => group.name), ['个人', '产品团队', '交付项目', '北辰制造']);
  assert.deepEqual(groups.find((group) => group.id === 'personal').libraries.map((item) => item.name), ['周宁的个人知识库']);
  assert.deepEqual(groups.find((group) => group.id === 'team-product').libraries.map((item) => item.name), ['产品手册库']);
  assert.deepEqual(groups.find((group) => group.id === 'team-delivery').libraries.map((item) => item.name), ['交付复盘库']);
  assert.deepEqual(groups.find((group) => group.id === 'org').libraries.map((item) => item.name), ['公司协作资料', '组织知识广场']);
  assert.deepEqual(flattenKnowledgeLibraries(groups).map((item) => item.name), [
    '周宁的个人知识库',
    '产品手册库',
    '交付复盘库',
    '公司协作资料',
    '组织知识广场',
  ]);
  assert.equal(JSON.stringify(groups).includes('刘思家'), false);
});

test('知识多选按条目计数，父级与子级可同时存在', () => {
  const library = { type: 'library', id: 'space-handbook', name: '产品手册库' };
  const folder = { type: 'node', id: 'folder-guide', name: '功能说明', spaceId: 'space-handbook' };
  const file = { type: 'node', id: 'doc-guide', name: '知识库怎么授权', spaceId: 'space-handbook' };
  const selected = [library, folder, file].reduce((list, item) => toggleKnowledgeSelection(list, item), []);
  assert.equal(selected.length, 3);
  assert.equal(selectionKey(library), 'library:space-handbook');
  const removed = toggleKnowledgeSelection(selected, folder);
  assert.equal(removed.length, 2);
  assert.equal(removed.some((item) => item.id === 'folder-guide'), false);
});

test('已选知识可用于过滤提问范围，并在不可访问时剔除', () => {
  const selected = [
    { type: 'library', id: 'space-personal', name: '周宁的个人知识库' },
    { type: 'node', id: 'folder-guide', name: '功能说明', spaceId: 'space-handbook' },
  ];
  const pool = knowledgePoolFromSelection(state, userId, selected);
  assert.deepEqual(pool.map((node) => node.id).sort(), ['doc-guide', 'doc-note']);
  const valid = availableKnowledgeSelection(state, userId, [...selected, { type: 'library', id: 'space-chen-personal' }]);
  assert.equal(valid.some((item) => item.id === 'space-chen-personal'), false);
  assert.equal(recentKnowledgeItems(state, userId).map((item) => item.id).includes('doc-faq'), true);
  const nodesBySpace = new Map([
    ['space-handbook', state.nodes.filter((node) => node.spaceId === 'space-handbook')],
  ]);
  const groups = knowledgeTeamGroups(state, userId);
  const filteredByContent = filterKnowledgeLibraries(flattenKnowledgeLibraries(groups), '报销', nodesBySpace);
  assert.deepEqual(filteredByContent.map((item) => item.name), ['产品手册库']);
  assert.deepEqual(filterKnowledgeGroups(groups, '报销', nodesBySpace).map((group) => group.name), ['产品团队']);
  assert.deepEqual(filterKnowledgeLibraries(flattenKnowledgeLibraries(groups), '产品团队', nodesBySpace), []);
  assert.deepEqual(filterKnowledgeGroups(groups, '产品团队', nodesBySpace), []);
});

test('推荐提问批次可循环切换，模型列表与优化提问使用模拟数据', () => {
  assert.equal(ASK_PROMPT_BATCHES.length >= 2, true);
  assert.deepEqual(ASK_PROMPT_BATCHES[0].map((item) => item.text), ['报销需要哪些材料？', '帮我根据库里的材料起草一份说明', '竞品分析需要关注哪些维度？', '把交付复盘的结论整理成纪要']);
  assert.deepEqual(ASK_PROMPT_BATCHES[1].map((item) => item.text), ['个人知识库里有哪些文件？', '先看这份材料并给出要点', '本周待办事项有哪些？', '知识库怎么授权给同事']);
  assert.equal(nextPromptBatch(0), 1);
  assert.equal(nextPromptBatch(1), 0);
  assert.equal(nextPromptBatch(3), 0);
  assert.equal(DEFAULT_ASK_MODEL_ID, 'deepseek-v4.1-flash');
  assert.equal(ASK_MODELS[0].name, 'DeepSeek-V4.1-Flash');
  assert.deepEqual(ASK_MODELS.map((item) => item.name), [
    'DeepSeek-V4.1-Flash',
    'DeepSeek-V4-Pro',
    'DeepSeek-V4-Flash',
    'Hy4-Flash',
    'Hy4',
    'Hy4-preview',
    'Hy3',
  ]);
  assert.equal(ASK_MODELS.every((item) => !item.badge), true);
  assert.equal(JSON.stringify(ASK_MODELS).includes('限时折扣'), false);
  assert.equal(optimizePrompt('报销怎么走'), '报销怎么走？请按当前可见知识说明，并列出依据。');
  assert.equal(optimizePrompt('报销需要哪些材料'), '报销需要哪些材料？请按当前可见知识说明，并列出依据。');
  assert.equal(optimizePrompt('报销需要哪些材料？'), '报销需要哪些材料？');
  assert.equal(optimizePrompt('请基于当前可见知识，围绕以下问题给出结构化回答，先列出要点和依据，再给出可执行建议：\n报销怎么走'), '报销怎么走？请按当前可见知识说明，并列出依据。');
  assert.equal(optimizePrompt('  '), '');
  assert.equal(formatRecordTime(6), '0:06');
  assert.equal(formatRecordTime(75), '1:15');
  assert.equal(waveformBarCount(0), 0);
  assert.equal(waveformBarCount(3), 0);
  assert.equal(waveformBarCount(4), 1);
  assert.equal(waveformBarCount(10), 1);
  assert.equal(waveformBarCount(11), 2);
  assert.equal(waveformBarCount(516), 74);
  assert.equal(waveformBarCount(592), 85);
  assert.equal(waveformBarCount(516), Math.floor((516 + 3) / 7));
  assert.deepEqual(attachmentsAfterModeChange(QA_MODE, [{ name: 'a.png' }]), []);
  assert.equal(attachmentsAfterModeChange(AGENT_MODE, [{ name: 'a.png' }]).length, 1);
  assert.equal(QA_MODE_HINT, '基于知识库搜索，优先保证回答速度');
  assert.equal(AGENT_MODE_HINT, 'Agent 可自主规划与执行复杂任务');
  assert.equal(OPTIMIZE_PROMPT_HINT, '优化提问');
  assert.deepEqual(composerToolsForMode(QA_MODE), ['knowledge', 'webSearch', 'deepThink']);
  assert.deepEqual(composerToolsForMode(AGENT_MODE), ['knowledge', 'attachment', 'image', 'deepThink']);
  assert.equal(ASK_TOOL_LABELS.knowledge, '选择知识库');
  assert.equal(ASK_TOOL_LABELS.webSearch, '联网搜索');
  assert.equal(ASK_TOOL_LABELS.deepThink, '深度思考');
  assert.equal('skill' in ASK_TOOL_LABELS, false);
  assert.equal(ASK_TOOL_LABELS.attachment, '上传附件');
  assert.equal(ASK_TOOL_LABELS.image, '上传图片');
});

test('问 AI 会话顶栏时间用今天或中文月日，不用斜线格式', () => {
  const now = Date.parse('2026-12-01T07:04:00+08:00');
  assert.equal(formatConversationTime(Date.parse('2026-12-01T16:04:00+08:00'), now), '今天 16:04');
  assert.equal(formatConversationTime(Date.parse('2026-11-29T16:04:00+08:00'), now), '11月29日 16:04');
  assert.equal(formatConversationTime(Date.parse('2025-11-29T16:04:00+08:00'), now), '2025年11月29日 16:04');
  assert.equal(formatConversationTime(now, now).includes('/'), false);
});
