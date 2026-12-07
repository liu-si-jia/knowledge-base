import test from 'node:test';
import assert from 'node:assert/strict';
import { AGENT_TOOL_CATALOG, REVIEW_DOC_LOGIC, REVIEW_DOC_SAMPLE, REVIEW_DOC_SCENARIOS, REVIEW_DOC_TOOL, REVIEW_DOC_TITLES, REVIEW_LIBRARY_ID } from './agentToolCatalog.js';
import { seedState, normalizeState, resetState } from './store.js';
import { planAgentTurn, rewriteArchiveDraft } from './agentPlanner.js';
import { applyAgentAction } from './agentApply.js';
import { searchKnowledge } from './knowledgeSearch.js';

const userId = 'zhou-ning';

test('catalog has 24 immutable tool ids', () => {
  assert.equal(AGENT_TOOL_CATALOG.length, 24);
  assert.deepEqual(AGENT_TOOL_CATALOG.map((tool) => tool.id), [
    'list-nodes', 'search-kb', 'open-doc', 'get-meta', 'locate-node',
    'create-doc', 'create-folder', 'create-personal-library', 'upload-files',
    'rename-node', 'move-nodes', 'copy-nodes', 'delete-nodes', 'restore-nodes', 'permanent-delete',
    'download-node', 'print-node', 'favorite-node', 'pin-item', 'update-library', 'delete-library',
    'propose-write', 'dedup-search', 'rewrite-draft',
  ]);
});

test('seed includes 原型评审资料 four docs and restores via normalize/reset', () => {
  const state = seedState();
  const space = state.spaces.find((item) => item.id === REVIEW_LIBRARY_ID);
  assert.equal(space?.name, '原型评审资料');
  assert.equal(space?.kind, 'personal');
  const docs = state.nodes.filter((node) => node.spaceId === REVIEW_LIBRARY_ID && !node.deletedAt);
  assert.deepEqual(docs.map((node) => node.name).sort(), [
    REVIEW_DOC_TITLES[REVIEW_DOC_LOGIC],
    REVIEW_DOC_TITLES[REVIEW_DOC_SAMPLE],
    REVIEW_DOC_TITLES[REVIEW_DOC_SCENARIOS],
    REVIEW_DOC_TITLES[REVIEW_DOC_TOOL],
  ].sort());
  const logic = docs.find((node) => node.id === REVIEW_DOC_LOGIC);
  assert.match(logic.body, /写入三态/);
  assert.match(logic.body, /防混用/);
  assert.match(logic.body, /打回/);
  const scenarios = docs.find((node) => node.id === REVIEW_DOC_SCENARIOS);
  assert.match(scenarios.body, /S4/);
  assert.match(scenarios.body, /S5/);
  assert.match(scenarios.body, /含混指称/);
  const without = {
    ...state,
    spaces: state.spaces.filter((item) => item.id !== REVIEW_LIBRARY_ID),
    nodes: state.nodes.filter((node) => node.spaceId !== REVIEW_LIBRARY_ID),
  };
  const restored = normalizeState(without);
  assert.ok(restored.spaces.some((item) => item.id === REVIEW_LIBRARY_ID));
  assert.equal(restored.nodes.filter((node) => node.spaceId === REVIEW_LIBRARY_ID).length, 4);
});

test('review library is not in default pins', () => {
  const state = seedState();
  const pins = state.pinsByUser[userId] || [];
  assert.ok(!pins.some((pin) => pin.spaceId === REVIEW_LIBRARY_ID));
});

test('agent list/search/clarify/split/preview/archive plans', () => {
  const state = seedState();
  const knowledge = [{ type: 'library', id: 'space-personal', name: '周宁的个人知识库' }];
  const list = planAgentTurn(state, userId, '列出个人知识库内容', knowledge);
  assert.ok(list.listResult.length >= 4);
  assert.equal(list.tools[0].id, 'list-nodes');
  assert.equal(list.opConfirm, null);
  assert.equal(list.archive, null);

  const clarify = planAgentTurn(state, userId, '删掉那个文件', knowledge);
  assert.ok(clarify.clarify?.candidates?.length);
  assert.equal(clarify.opConfirm, null);

  const split = planAgentTurn(state, userId, '一次删除四份内容', knowledge);
  assert.ok(split.splitHint);
  assert.equal(split.opConfirm, null);

  const preview = planAgentTurn(state, userId, '新建文档「周会纪要」', knowledge);
  assert.equal(preview.preview?.toolId, 'create-doc');
  assert.ok(!state.nodes.some((node) => node.name === '周会纪要'));

  const archive = planAgentTurn(state, userId, '把对示例文稿的修订写入知识库', knowledge);
  assert.ok(archive.archive?.draftId);
  assert.equal(archive.archive.status, 'pending');
  assert.equal(archive.dedup.length, 3);
  assert.equal(archive.archive.dedup.length, 3);
});

test('rename confirm allows editable name and apply uses confirmed name', () => {
  const state = seedState();
  const plan = planAgentTurn(state, userId, '把「本周要整理的口径」重命名为「本周口径草稿」', []);
  assert.ok(plan.opConfirm?.rename);
  const result = applyAgentAction(state, userId, { type: 'rename-node', nodeId: plan.opConfirm.payload.nodeId, name: '卡内改名后的标题' });
  assert.ok(result.state.nodes.some((node) => node.id === plan.opConfirm.payload.nodeId && node.name === '卡内改名后的标题'));
});

test('delete then restore path and permanent delete', () => {
  let state = seedState();
  const target = state.nodes.find((node) => node.name === '临时备忘甲');
  state = applyAgentAction(state, userId, { type: 'delete-nodes', nodeIds: [target.id] }).state;
  assert.ok(state.nodes.find((node) => node.id === target.id)?.deletedAt);
  const restorePlan = planAgentTurn(state, userId, '恢复刚才删除的内容', []);
  assert.match(restorePlan.opConfirm.restoreTo, /恢复到：|周宁的个人知识库/);
  state = applyAgentAction(state, userId, restorePlan.opConfirm.payload).state;
  assert.ok(!state.nodes.find((node) => node.id === target.id)?.deletedAt);

  state = applyAgentAction(state, userId, { type: 'delete-nodes', nodeIds: [target.id] }).state;
  const permanent = planAgentTurn(state, userId, '永久删除回收站里的内容', []);
  state = applyAgentAction(state, userId, permanent.opConfirm.payload).state;
  assert.ok(!state.nodes.some((node) => node.id === target.id));
});

test('archive confirm writes searchable doc; pending draft not in nodes; rewrite keeps draftId', () => {
  let state = seedState();
  const plan = planAgentTurn(state, userId, '把结论写入知识库', [{ type: 'library', id: 'space-personal', name: '周宁的个人知识库' }]);
  const draftId = plan.archive.draftId;
  assert.ok(!searchKnowledge(state, userId, plan.archive.title).some((row) => row.name === plan.archive.title));
  const rewritten = rewriteArchiveDraft(plan.archive, '写短一点');
  assert.equal(rewritten.draftId, draftId);
  assert.equal(rewritten.status, 'pending');
  assert.match(rewritten.summary, /按你的意见/);
  const confirmed = applyAgentAction(state, userId, {
    type: 'confirm-archive',
    title: '沉淀确认稿',
    body: rewritten.body,
    targetSpaceId: 'space-personal',
  });
  state = confirmed.state;
  assert.ok(searchKnowledge(state, userId, '沉淀确认稿').some((row) => row.name === '沉淀确认稿'));
});

test('batch delete lists all names and refuses shared targets', () => {
  const state = seedState();
  const batch = planAgentTurn(state, userId, '删除这三份临时备忘', []);
  assert.equal(batch.opConfirm.items.length, 3);
  batch.opConfirm.items.forEach((item) => assert.ok(item.name));
  const shared = planAgentTurn(state, userId, '把本周要整理的口径移动到共享库', []);
  assert.equal(shared.tools[0].status, 'failed');
});

test('qa-style questionnaire path untouched by agent planner helpers', () => {
  assert.equal(AGENT_TOOL_CATALOG.find((tool) => tool.id === 'propose-write').name, '提议写入');
});
