import { seedState } from './store.js';
import { planAgentTurn, rewriteArchiveDraft } from './agentPlanner.js';
import { AGENT_MODE } from './askComposer.js';

export const AGENT_DEMO_HISTORY_ID = 'ask-hist-agent-demo';
export const AGENT_DEMO_HISTORY_TITLE = 'Agent 工具与确认演示';

const DAY = 24 * 60 * 60 * 1000;
const USER_ID = 'zhou-ning';
const PERSONAL = { type: 'library', id: 'space-personal', name: '周宁的个人知识库' };

function settleTools(tools = []) {
  return tools.filter(Boolean).map((tool) => ({
    ...tool,
    status: tool.finalStatus || tool.status || 'success',
    elapsed: tool.elapsed || '0.5s',
  }));
}

function stableArchive(archive, draftId) {
  if (!archive) return archive;
  return { ...archive, draftId };
}

function demoMessage({ id, question, knowledge = [], plan, draftId }) {
  const agent = {
    ...plan,
    archive: stableArchive(plan.archive, draftId || plan.archive?.draftId),
    tools: settleTools(plan.tools),
    animated: true,
  };
  return {
    id,
    question,
    knowledge,
    attachments: [],
    status: 'ready',
    mode: AGENT_MODE,
    answer: {
      text: agent.body || '',
      citations: [],
      note: agent.brandNote || '',
      outcome: 'agent',
    },
    agent,
  };
}

function plan(state, question, knowledge = []) {
  return planAgentTurn(state, USER_ID, question, knowledge);
}

export function createAgentDemoConversation(now = Date.now()) {
  const state = seedState();
  const askLibrary = plan(state, '把结论写入知识库', []);
  const archivePlan = plan(state, '把结论写入知识库', [PERSONAL]);
  const filePlan = plan(state, '文件型修订覆盖 PDF 写入', [PERSONAL]);
  const deletePlan = plan(state, '删除「临时备忘甲」', []);
  const batchPlan = plan(state, '删除三份临时备忘', []);
  if (batchPlan.opConfirm?.items?.[2]) {
    batchPlan.opConfirm.items[2] = {
      ...batchPlan.opConfirm.items[2],
      name: '临时备忘丙：季度经营复盘会议纪要与跨部门协同待办清单（演示长名称）',
    };
  }
  const clarifyPlan = plan(state, '删掉那个文件', []);
  const splitPlan = plan(state, '一次删除四份临时备忘', []);
  const protectPlan = plan(state, '删除「Agent工具说明」', []);

  const rewriteSource = stableArchive(archivePlan.archive, 'draft-agent-demo-archive');
  const rewritten = rewriteArchiveDraft(rewriteSource, '请写得更短一些');
  const rewritePlan = {
    ...archivePlan,
    brandNote: '等待你确认',
    body: '已按你的意见重写，请再次确认。',
    archive: rewritten,
    tools: [
      ...(archivePlan.tools || []),
      { id: 'rewrite-draft', name: '退回重写', summary: '已覆盖同一待审稿', status: 'success', elapsed: '1.0s' },
    ],
  };

  const renamePlan = plan(state, '重命名「本周要整理的口径」为「本周口径草稿」', []);

  const restoreState = {
    ...state,
    nodes: state.nodes.map((node) => (
      node.id === 'doc-temp-a' ? { ...node, deletedAt: '2026-12-01T00:00:00.000Z' } : node
    )),
  };
  const restorePlan = plan(restoreState, '恢复「临时备忘甲」', []);

  const previewPlan = plan(state, '新建文档「周会纪要」', []);

  const activeMessage = `已将「对话沉淀说明」写入「周宁的个人知识库」，现在可以搜索到。`;
  const activePlan = {
    ...archivePlan,
    brandNote: '已写入个人知识库',
    body: activeMessage,
    archive: {
      ...stableArchive(archivePlan.archive, 'draft-agent-demo-active'),
      status: 'active',
      title: '对话沉淀说明',
    },
    tools: settleTools(archivePlan.tools).map((tool) => (
      tool.id === 'propose-write' ? { ...tool, status: 'success', summary: '已生效' } : tool
    )),
    success: { text: activeMessage },
  };

  const messages = [
    demoMessage({
      id: `${AGENT_DEMO_HISTORY_ID}-m1`,
      question: '把结论写入知识库',
      plan: askLibrary,
    }),
    demoMessage({
      id: `${AGENT_DEMO_HISTORY_ID}-m2`,
      question: '把结论写入知识库',
      knowledge: [PERSONAL],
      plan: archivePlan,
      draftId: 'draft-agent-demo-archive',
    }),
    demoMessage({
      id: `${AGENT_DEMO_HISTORY_ID}-m3`,
      question: '文件型修订覆盖 PDF 写入',
      knowledge: [PERSONAL],
      plan: filePlan,
      draftId: 'draft-agent-demo-file',
    }),
    demoMessage({
      id: `${AGENT_DEMO_HISTORY_ID}-m4`,
      question: '删除「临时备忘甲」',
      plan: deletePlan,
    }),
    demoMessage({
      id: `${AGENT_DEMO_HISTORY_ID}-m5`,
      question: '删除三份临时备忘',
      plan: batchPlan,
    }),
    demoMessage({
      id: `${AGENT_DEMO_HISTORY_ID}-m6`,
      question: '删掉那个文件',
      plan: clarifyPlan,
    }),
    demoMessage({
      id: `${AGENT_DEMO_HISTORY_ID}-m7`,
      question: '一次删除四份临时备忘',
      plan: splitPlan,
    }),
    demoMessage({
      id: `${AGENT_DEMO_HISTORY_ID}-m8`,
      question: '删除「Agent工具说明」',
      plan: protectPlan,
    }),
    demoMessage({
      id: `${AGENT_DEMO_HISTORY_ID}-m9`,
      question: '打回：请把待审稿写得更短一些',
      knowledge: [PERSONAL],
      plan: rewritePlan,
      draftId: 'draft-agent-demo-archive',
    }),
    demoMessage({
      id: `${AGENT_DEMO_HISTORY_ID}-m10`,
      question: '重命名「本周要整理的口径」为「本周口径草稿」',
      plan: renamePlan,
    }),
    demoMessage({
      id: `${AGENT_DEMO_HISTORY_ID}-m11`,
      question: '恢复「临时备忘甲」',
      plan: restorePlan,
    }),
    demoMessage({
      id: `${AGENT_DEMO_HISTORY_ID}-m12`,
      question: '新建文档「周会纪要」',
      plan: previewPlan,
    }),
    demoMessage({
      id: `${AGENT_DEMO_HISTORY_ID}-m13`,
      question: '确认写入对话沉淀说明',
      knowledge: [PERSONAL],
      plan: activePlan,
      draftId: 'draft-agent-demo-active',
    }),
  ];

  return {
    id: AGENT_DEMO_HISTORY_ID,
    title: AGENT_DEMO_HISTORY_TITLE,
    updatedAt: now - 0.2 * DAY,
    messages,
  };
}

export function ensureAgentDemoSession(history, now = Date.now()) {
  const list = Array.isArray(history) ? history : [];
  if (list.some((item) => item && item.id === AGENT_DEMO_HISTORY_ID)) return list;
  return [createAgentDemoConversation(now), ...list];
}
