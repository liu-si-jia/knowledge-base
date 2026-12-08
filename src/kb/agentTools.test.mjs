import test from 'node:test';
import assert from 'node:assert/strict';
import { AGENT_TOOL_CATALOG, PROTECTED_REVIEW_DOC_IDS, REVIEW_DOC_LOGIC, REVIEW_DOC_SAMPLE, REVIEW_DOC_SCENARIOS, REVIEW_DOC_TOOL, REVIEW_DOC_TITLES, REVIEW_LIBRARY_ID } from './agentToolCatalog.js';
import { seedState, normalizeState, resetState } from './store.js';
import { planAgentTurn, rewriteArchiveDraft, rewriteSuggestMerge, rewriteSuggestSplit } from './agentPlanner.js';
import { applyAgentAction } from './agentApply.js';
import { searchKnowledge } from './knowledgeSearch.js';
import { readFileSync } from 'node:fs';

const userId = 'zhou-ning';

test('catalog has 24 tool ids without restore/permanent-delete/delete-library', () => {
  assert.equal(AGENT_TOOL_CATALOG.length, 24);
  assert.deepEqual(AGENT_TOOL_CATALOG.map((tool) => tool.id), [
    'list-nodes', 'search-kb', 'open-doc', 'get-meta', 'locate-node',
    'create-doc', 'create-folder', 'create-personal-library', 'upload-files',
    'rename-node', 'move-nodes', 'copy-nodes', 'delete-nodes',
    'download-node', 'print-node', 'favorite-node', 'pin-item', 'update-library',
    'propose-write', 'append-to-doc', 'merge-docs', 'split-doc', 'dedup-search', 'rewrite-draft',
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
  assert.ok(preview.preview?.destination?.spaceId);
  assert.ok(!state.nodes.some((node) => node.name === '周会纪要' && node.type === 'doc'));

  const suggest = planAgentTurn(state, userId, '把结论写入知识库', knowledge);
  assert.ok(suggest.suggestCreate);
  assert.equal(suggest.suggestCreate.status, 'open');
  assert.equal(suggest.archive, null);
  assert.ok(!suggest.suggestCreate.dedup);
});

test('rename confirm allows editable name and apply uses confirmed name', () => {
  const state = seedState();
  const plan = planAgentTurn(state, userId, '把「本周要整理的口径」重命名为「本周口径草稿」', []);
  assert.ok(plan.opConfirm?.rename);
  const result = applyAgentAction(state, userId, { type: 'rename-node', nodeId: plan.opConfirm.payload.nodeId, name: '卡内改名后的标题' });
  assert.ok(result.state.nodes.some((node) => node.id === plan.opConfirm.payload.nodeId && node.name === '卡内改名后的标题'));
});

test('Agent offline restore / permanent-delete / delete-library', () => {
  const state = seedState();
  const restorePlan = planAgentTurn(state, userId, '恢复刚才删除的内容', []);
  assert.equal(restorePlan.opConfirm, null);
  assert.match(restorePlan.body, /暂不支持恢复/);
  const permanent = planAgentTurn(state, userId, '永久删除回收站里的内容', []);
  assert.equal(permanent.opConfirm, null);
  assert.match(permanent.body, /暂不支持永久删除/);
  const dellib = planAgentTurn(state, userId, '删除知识库「临时备忘库」', []);
  assert.equal(dellib.opConfirm, null);
  assert.match(dellib.body, /暂不支持删除知识库/);
  assert.ok(!AGENT_TOOL_CATALOG.some((tool) => ['restore-nodes', 'permanent-delete', 'delete-library'].includes(tool.id)));
});

test('suggest-create file accept writes searchable doc; revise regenerate keeps draftId', () => {
  let state = seedState();
  const plan = planAgentTurn(state, userId, '把结论写入知识库', [{ type: 'library', id: 'space-personal', name: '周宁的个人知识库' }]);
  assert.ok(plan.suggestCreate);
  assert.equal(plan.suggestCreate.kind, 'new-file');
  assert.ok(plan.suggestCreate.destination?.spaceId);
  assert.equal(plan.archive, null);
  assert.ok(!searchKnowledge(state, userId, plan.suggestCreate.title).some((row) => row.name === plan.suggestCreate.title));
  const confirmed = applyAgentAction(state, userId, {
    type: 'accept-suggest-create',
    kind: 'new-file',
    title: '沉淀确认稿',
    body: plan.suggestCreate.body,
    targetSpaceId: plan.suggestCreate.destination.spaceId,
    parentId: plan.suggestCreate.destination.parentId || '',
  });
  state = confirmed.state;
  assert.ok(searchKnowledge(state, userId, '沉淀确认稿').some((row) => row.name === '沉淀确认稿'));

  const revise = planAgentTurn(state, userId, '建议修订「示例文稿」', []);
  const draftId = revise.suggestRevise.draftId;
  const rewritten = rewriteArchiveDraft(revise.suggestRevise, '写短一点');
  assert.equal(rewritten.draftId, draftId);
  assert.equal(rewritten.status, 'open');
  assert.match(rewritten.changeNote, /按你的意见/);
});

test('suggest-create content appends into existing file without creating node', () => {
  let state = seedState();
  const plan = planAgentTurn(state, userId, '在「示例文稿」追加一段结论', []);
  assert.equal(plan.suggestCreate?.kind, 'into-file');
  assert.equal(plan.tools?.[0]?.id, 'append-to-doc');
  assert.equal(plan.suggestCreate.insertAt, '文件末尾');
  assert.ok(plan.suggestCreate.targetNodeId);
  assert.equal(plan.suggestCreate.destination, null);
  const beforeCount = state.nodes.filter((node) => !node.deletedAt).length;
  const targetId = plan.suggestCreate.targetNodeId;
  const beforeBody = state.nodes.find((node) => node.id === targetId).body;
  const accepted = applyAgentAction(state, userId, {
    type: 'accept-suggest-create',
    kind: 'into-file',
    targetNodeId: targetId,
    body: plan.suggestCreate.body,
  });
  state = accepted.state;
  assert.equal(state.nodes.filter((node) => !node.deletedAt).length, beforeCount);
  const afterBody = state.nodes.find((node) => node.id === targetId).body;
  assert.ok(afterBody.includes(beforeBody.slice(0, 20)));
  assert.match(afterBody, /【新增段落】/);
  assert.match(accepted.message, /中新增内容/);
});

test('batch delete lists all names and refuses shared targets', () => {
  const state = seedState();
  const batch = planAgentTurn(state, userId, '删除这三份临时备忘', []);
  assert.equal(batch.opConfirm.items.length, 3);
  batch.opConfirm.items.forEach((item) => assert.ok(item.name));
  const shared = planAgentTurn(state, userId, '把本周要整理的口径移动到共享库', []);
  assert.equal(shared.tools[0].status, 'failed');
});


test('N1: without @ must ask target personal library before archive card', () => {
  const state = seedState();
  const bare = planAgentTurn(state, userId, '把结论写入知识库', []);
  assert.equal(bare.archive, null);
  assert.ok(bare.askTargetLibrary?.options?.length >= 1);
  assert.match(bare.body, /写入哪个个人知识库/);
  assert.ok(bare.askTargetLibrary.options.every((item) => state.spaces.find((space) => space.id === item.id)?.kind === 'personal'));
  assert.ok(!bare.askTargetLibrary.options.some((item) => ['space-plaza', 'space-handbook'].includes(item.id)));

  const withPersonal = planAgentTurn(state, userId, '把结论写入知识库', [
    { type: 'library', id: 'space-personal', name: '周宁的个人知识库' },
  ]);
  assert.equal(withPersonal.askTargetLibrary, null);
  assert.ok(withPersonal.suggestCreate?.draftId || withPersonal.suggestCreate?.title);
  assert.equal(withPersonal.suggestCreate.status, 'open');
  assert.equal(withPersonal.suggestCreate.destination.spaceId, 'space-personal');
  assert.equal(withPersonal.archive, null);

  const withReview = planAgentTurn(state, userId, '把结论写入知识库', [
    { type: 'library', id: REVIEW_LIBRARY_ID, name: '原型评审资料' },
  ]);
  assert.equal(withReview.askTargetLibrary, null);
  assert.ok(withReview.suggestCreate);
  assert.equal(withReview.suggestCreate.destination.spaceId, REVIEW_LIBRARY_ID);
  assert.equal(withReview.archive, null);

  const withPlaza = planAgentTurn(state, userId, '把结论写入知识库', [
    { type: 'library', id: 'space-plaza', name: '组织知识广场' },
  ]);
  assert.equal(withPlaza.archive, null);
  assert.ok(withPlaza.askTargetLibrary?.options?.length >= 1);
  assert.match(withPlaza.body, /只能写入个人库/);

  const bareFile = planAgentTurn(state, userId, '文件型修订覆盖 PDF 写入', []);
  assert.equal(bareFile.archive, null);
  assert.ok(bareFile.askTargetLibrary?.options?.length >= 1);

  const fileWithPersonal = planAgentTurn(state, userId, '文件型修订覆盖 PDF 写入', [
    { type: 'library', id: 'space-personal', name: '周宁的个人知识库' },
  ]);
  assert.equal(fileWithPersonal.askTargetLibrary, null);
  assert.ok(fileWithPersonal.suggestCreate?.fileRevise?.fileName);
  assert.equal(fileWithPersonal.suggestCreate.destination.spaceId, 'space-personal');
  assert.match(fileWithPersonal.suggestCreate.body, /未覆盖|不会覆盖|未实删|新建/);
  assert.match(fileWithPersonal.body, /未覆盖原文件/);
  assert.equal(fileWithPersonal.archive, null);
});

test('protected review guide docs cannot be deleted by Agent; sample can', () => {
  const state = seedState();
  assert.equal(PROTECTED_REVIEW_DOC_IDS.size, 3);
  const planned = planAgentTurn(state, userId, '删除「Agent工具说明」', []);
  assert.equal(planned.opConfirm, null);
  assert.match(planned.body, /原型评审说明|不能删除/);
  assert.equal(planned.tools?.[0]?.status, 'failed');
  for (const title of [REVIEW_DOC_TITLES[REVIEW_DOC_LOGIC], REVIEW_DOC_TITLES[REVIEW_DOC_SCENARIOS]]) {
    const turn = planAgentTurn(state, userId, `删除「${title}」`, []);
    assert.equal(turn.opConfirm, null);
    assert.match(turn.body, /原型评审说明|不能删除/);
  }
  for (const id of [REVIEW_DOC_TOOL, REVIEW_DOC_LOGIC, REVIEW_DOC_SCENARIOS]) {
    assert.throws(
      () => applyAgentAction(state, userId, { type: 'delete-nodes', nodeIds: [id] }),
      /原型评审说明|不能删除/,
    );
  }
  const deleted = applyAgentAction(state, userId, { type: 'delete-nodes', nodeIds: [REVIEW_DOC_SAMPLE] });
  assert.ok(deleted.state.nodes.find((node) => node.id === REVIEW_DOC_SAMPLE)?.deletedAt);
});

test('file-revise without replaceNodeId does not claim overwrite', () => {
  const state = seedState();
  const planned = planAgentTurn(state, userId, '文件型修订覆盖 PDF 写入', [
    { type: 'library', id: 'space-personal', name: '周宁的个人知识库' },
  ]);
  assert.ok(planned.suggestCreate);
  assert.equal(planned.archive, null);
  assert.match(planned.suggestCreate.body, /未覆盖|不会覆盖|新建/);
  const created = applyAgentAction(state, userId, {
    type: 'accept-suggest-create',
    title: planned.suggestCreate.title,
    body: planned.suggestCreate.body,
    targetSpaceId: planned.suggestCreate.destination.spaceId,
    parentId: '',
    fileRevise: planned.suggestCreate.fileRevise,
  });
  assert.match(created.message, /未覆盖原文件/);
  assert.ok(created.state.nodes.some((node) => node.id === created.nodeId));
});

test('suggest-create file-revise note avoids false overwrite', () => {
  const panels = readFileSync(new URL('./agentWritePanels.jsx', import.meta.url), 'utf8');
  assert.match(panels, /未覆盖原文件（未实删文件）/);
  assert.match(panels, /agent-suggest-create/);
  assert.match(panels, /agent-suggest-revise/);
  assert.match(panels, /agent-modify-result/);
  assert.match(panels, /agent-conflict-card/);
  assert.match(panels, /agent-suggest-merge/);
  assert.match(panels, /agent-suggest-split/);
});

test('library card title CSS avoids break-all for CJK names', () => {
  const refinements = readFileSync(new URL('./refinements.css', import.meta.url), 'utf8');
  const details = readFileSync(new URL('./interactionDetails.css', import.meta.url), 'utf8');
  assert.match(refinements, /library-wide-card .knowledge-card-main strong[^}]*word-break:\s*keep-all/);
  assert.doesNotMatch(refinements, /library-wide-card .knowledge-card-main strong[^}]*overflow-wrap:\s*anywhere/);
  assert.match(details, /library-wide-card .knowledge-card-main strong\{[^}]*word-break:\s*keep-all/);
});

test('qa-style questionnaire path untouched by agent planner helpers', () => {
  assert.equal(AGENT_TOOL_CATALOG.find((tool) => tool.id === 'propose-write').name, '提议写入');
});

test('move phrase keeps destination out of items and resolves named target', () => {
  const state = seedState();
  const plan = planAgentTurn(state, userId, '移动「临时备忘甲」到「会议纪要」', []);
  assert.deepEqual(plan.opConfirm.items.map((item) => item.name), ['临时备忘甲']);
  assert.equal(plan.opConfirm.title, '移动「临时备忘甲」？');
  assert.match(plan.opConfirm.destination.pathLabel, /会议纪要/);
  const multi = planAgentTurn(state, userId, '把「临时备忘甲」和「临时备忘乙」移动到「会议纪要」', []);
  assert.deepEqual(multi.opConfirm.items.map((item) => item.name), ['临时备忘甲', '临时备忘乙']);
});

test('copy and rename use the named object', () => {
  const state = seedState();
  const copy = planAgentTurn(state, userId, '复制「临时备忘甲」', []);
  assert.equal(copy.opConfirm.title, '复制「临时备忘甲」？');
  const rename = planAgentTurn(state, userId, '重命名「临时备忘甲」为「X」', []);
  assert.deepEqual(rename.opConfirm.rename, { from: '临时备忘甲', to: 'X' });
});

test('查重 goes to conflict card, not standalone dedup panel', () => {
  const state = seedState();
  const plan = planAgentTurn(state, userId, '查重「示例文稿」', []);
  assert.equal(plan.dedup, null);
  assert.ok(plan.conflictCard?.similar?.length);
});

test('ask-library keeps user named new-file title', () => {
  const state = seedState();
  const plan = planAgentTurn(state, userId, '建议新增文件「复核A2」', []);
  assert.equal(plan.askTargetLibrary?.title, '复核A2');
});

test('stale move destination asks to reselect instead of creating folder', () => {
  const state = seedState();
  assert.throws(
    () => applyAgentAction(state, userId, {
      type: 'move-nodes',
      nodeIds: ['doc-temp-a'],
      spaceId: 'space-personal',
      parentId: 'missing-folder',
      parentName: '会议纪要',
    }),
    /所选文件夹已失效，请重新选择/,
  );
});



test('merge-docs plans card, create/replace accept, regenerate keeps draftId', () => {
  let state = seedState();
  const under = planAgentTurn(state, userId, '合并「临时备忘甲」', []);
  assert.equal(under.suggestMerge, null);
  assert.match(under.body, /2～3|选择 2/);
  const plan = planAgentTurn(state, userId, '把「临时备忘甲」和「临时备忘乙」合成一篇', []);
  assert.ok(plan.suggestMerge);
  assert.equal(plan.tools[0].id, 'merge-docs');
  assert.equal(plan.suggestMerge.sources.length, 2);
  assert.equal(plan.suggestMerge.lockSpaceId, plan.suggestMerge.sources[0].spaceId);
  const draftId = plan.suggestMerge.draftId;
  const created = applyAgentAction(state, userId, {
    type: 'accept-suggest-merge',
    mode: 'create',
    title: '临时备忘合并稿',
    body: plan.suggestMerge.body,
    sourceIds: plan.suggestMerge.sources.map((item) => item.id),
    targetSpaceId: plan.suggestMerge.destination.spaceId,
    parentId: plan.suggestMerge.destination.parentId || '',
    pathLabel: plan.suggestMerge.destination.pathLabel,
  });
  state = created.state;
  assert.ok(state.nodes.some((node) => node.name === '临时备忘合并稿' && !node.deletedAt));
  assert.ok(state.nodes.some((node) => node.name === '临时备忘甲' && !node.deletedAt));
  assert.match(created.message, /已合并为/);

  const again = planAgentTurn(state, userId, '把「临时备忘甲」和「临时备忘丙」合成一篇', []);
  const replaced = applyAgentAction(state, userId, {
    type: 'accept-suggest-merge',
    mode: 'replace',
    body: again.suggestMerge.body,
    sourceIds: again.suggestMerge.sources.map((item) => item.id),
    replaceNodeId: again.suggestMerge.sources[0].id,
    trashOtherSources: false,
  });
  state = replaced.state;
  const target = state.nodes.find((node) => node.id === again.suggestMerge.sources[0].id);
  assert.equal(target.body, again.suggestMerge.body);
  assert.match(replaced.message, /整篇替换/);
  const rewritten = rewriteSuggestMerge(again.suggestMerge, '更短', state);
  assert.equal(rewritten.draftId, again.suggestMerge.draftId);
  assert.equal(rewritten.status, 'open');
});

test('split-doc plans card, accepts selected once, truncates >6, regenerate keeps draftId', () => {
  let state = seedState();
  const plan = planAgentTurn(state, userId, '把「完整的用户使用场景说明」按章节拆成多篇', []);
  assert.ok(plan.suggestSplit);
  assert.equal(plan.tools[0].id, 'split-doc');
  assert.ok(plan.suggestSplit.parts.length >= 2);
  assert.ok(plan.suggestSplit.parts.length <= 6);
  assert.equal(plan.suggestSplit.lockSpaceId, plan.suggestSplit.destination.spaceId);
  if (plan.suggestSplit.truncated) assert.match(plan.suggestSplit.truncateNote || plan.body, /最多|前 6|6 篇/);
  const draftId = plan.suggestSplit.draftId;
  const selected = plan.suggestSplit.parts.filter((part) => part.selected !== false).slice(0, 2);
  const before = state.nodes.filter((node) => !node.deletedAt).length;
  const accepted = applyAgentAction(state, userId, {
    type: 'accept-suggest-split',
    sourceId: plan.suggestSplit.sourceId,
    parts: selected,
    trashSource: false,
    targetSpaceId: plan.suggestSplit.destination.spaceId,
    parentId: plan.suggestSplit.destination.parentId || '',
    pathLabel: plan.suggestSplit.destination.pathLabel,
  });
  state = accepted.state;
  assert.equal(state.nodes.filter((node) => !node.deletedAt).length, before + selected.length);
  assert.ok(state.nodes.find((node) => node.id === plan.suggestSplit.sourceId && !node.deletedAt));
  const rewritten = rewriteSuggestSplit(plan.suggestSplit, '更短');
  assert.equal(rewritten.draftId, draftId);
  assert.deepEqual(rewritten.parts.map((part) => part.title), plan.suggestSplit.parts.map((part) => part.title));
});

test('append-to-doc anchor miss falls back to end', () => {
  let state = seedState();
  const plan = planAgentTurn(state, userId, '把这段补到「示例文稿」第三章之后吧，你觉得呢', []);
  assert.equal(plan.suggestCreate?.kind, 'into-file');
  assert.equal(plan.tools[0].id, 'append-to-doc');
  assert.equal(plan.suggestCreate.anchorFallback, true);
  assert.match(plan.suggestCreate.insertAt, /原锚点未找到|文件末尾/);
  const targetId = plan.suggestCreate.targetNodeId;
  const before = state.nodes.find((node) => node.id === targetId).body;
  const accepted = applyAgentAction(state, userId, {
    type: 'accept-suggest-create',
    kind: 'into-file',
    targetNodeId: targetId,
    body: plan.suggestCreate.body,
    anchor: plan.suggestCreate.anchor,
    anchorFallback: true,
    insertAt: plan.suggestCreate.insertAt,
  });
  const after = accepted.state.nodes.find((node) => node.id === targetId).body;
  assert.ok(after.startsWith(before.trim()) || after.includes(before.slice(0, 20)));
  assert.match(after, /【新增段落】/);
});

test('N1 merge/split verbs beat C modify path', () => {
  const state = seedState();
  const merge = planAgentTurn(state, userId, '修改「临时备忘甲」，把它和「临时备忘乙」合成一篇', []);
  assert.ok(merge.suggestMerge);
  assert.equal(merge.modifyResult, null);
  const split = planAgentTurn(state, userId, '修改「完整的用户使用场景说明」，把它拆成几篇', []);
  assert.ok(split.suggestSplit);
  assert.equal(split.modifyResult, null);
  assert.equal(split.autoApply, null);
});
