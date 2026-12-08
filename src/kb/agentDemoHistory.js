import { seedState } from './store.js';
import { ensureDemoFolderSeed } from './agentDest.js';
import { planAgentTurn, rewriteSuggestRevise, rewriteSuggestMerge, rewriteSuggestSplit } from './agentPlanner.js';
import { AGENT_MODE } from './askComposer.js';

export const AGENT_DEMO_HISTORY_ID = 'ask-hist-agent-demo';
export const AGENT_DEMO_HISTORY_TITLE = 'Agent 工具与确认演示';
export const AGENT_DEMO_REVISION = 5;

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

function demoMessage({ id, question, knowledge = [], plan }) {
  const agent = {
    ...plan,
    tools: settleTools(plan.tools),
    animated: true,
    archive: null,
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
  let state = ensureDemoFolderSeed(seedState());
  const askLibrary = plan(state, '把结论写入知识库', []);
  const suggestCreate = plan(state, '把结论写入知识库', [PERSONAL]);
  if (suggestCreate.suggestCreate) {
    suggestCreate.suggestCreate.draftId = 'draft-agent-demo-create';
    suggestCreate.suggestCreate.kind = 'new-file';
  }
  const fileCreate = plan(state, '文件型修订覆盖 PDF 写入', [PERSONAL]);
  if (fileCreate.suggestCreate) {
    fileCreate.suggestCreate.draftId = 'draft-agent-demo-file';
    fileCreate.suggestCreate.kind = 'new-file';
  }
  const contentCreate = plan(state, '在「示例文稿」追加一段结论', []);
  if (contentCreate.suggestCreate) {
    contentCreate.suggestCreate.draftId = 'draft-agent-demo-append';
    contentCreate.suggestCreate.kind = 'into-file';
    contentCreate.suggestCreate.insertAt = '文件末尾';
  }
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
  const offlineRestore = plan(state, '恢复临时备忘', []);
  const revisePlan = plan(state, '建议修订「示例文稿」', []);
  if (revisePlan.suggestRevise) {
    revisePlan.suggestRevise.draftId = 'draft-agent-demo-revise';
  }
  const rewritten = rewriteSuggestRevise(revisePlan.suggestRevise, '请写得更短一些');
  const rewritePlan = {
    ...revisePlan,
    brandNote: '等待你确认',
    body: '已按你的意见重新生成，请再次确认。',
    suggestRevise: rewritten,
    tools: [
      ...(revisePlan.tools || []),
      { id: 'rewrite-draft', name: '退回重写', summary: '已覆盖同一草稿', status: 'success', elapsed: '1.0s' },
    ],
  };
  const renamePlan = plan(state, '重命名「本周要整理的口径」为「本周口径草稿」', []);
  const movePlan = plan(state, '移动「临时备忘甲」到「会议纪要」', []);
  const previewPlan = plan(state, '新建文档「周会纪要」', [PERSONAL]);
  const conflictPlan = plan(state, '知识冲突检测', []);
  const modifyPlan = plan(state, '把「本周要整理的口径」改成更短的版本', []);
  // Avoid autoApply side effects in seed
  if (modifyPlan.autoApply) modifyPlan.autoApply = null;
  const mergePlan = plan(state, '把「临时备忘甲」和「临时备忘乙」合成一篇', []);
  if (mergePlan.suggestMerge) mergePlan.suggestMerge.draftId = 'draft-agent-demo-merge';
  const splitPlanDoc = plan(state, '把「完整的用户使用场景说明」按章节拆成多篇', []);
  if (splitPlanDoc.suggestSplit) splitPlanDoc.suggestSplit.draftId = 'draft-agent-demo-split';

  const acceptedCreate = {
    ...suggestCreate,
    brandNote: '已写入个人知识库',
    body: '已将「对话沉淀说明」写入「周宁的个人知识库」，现在可以搜索到。',
    suggestCreate: {
      ...suggestCreate.suggestCreate,
      status: 'accepted',
      draftId: 'draft-agent-demo-create',
    },
    tools: settleTools(suggestCreate.tools).map((tool) => (
      tool.id === 'propose-write' ? { ...tool, status: 'success', summary: '已接受并生效' } : tool
    )),
    success: { text: '已将「对话沉淀说明」写入「周宁的个人知识库」，现在可以搜索到。' },
  };

  const messages = [
    demoMessage({ id: `${AGENT_DEMO_HISTORY_ID}-m1`, question: '把结论写入知识库', plan: askLibrary }),
    demoMessage({ id: `${AGENT_DEMO_HISTORY_ID}-m2`, question: '把结论写入知识库', knowledge: [PERSONAL], plan: suggestCreate }),
    demoMessage({ id: `${AGENT_DEMO_HISTORY_ID}-m2b`, question: '在「示例文稿」追加一段结论', plan: contentCreate }),
    demoMessage({ id: `${AGENT_DEMO_HISTORY_ID}-m3`, question: '文件型修订覆盖 PDF 写入', knowledge: [PERSONAL], plan: fileCreate }),
    demoMessage({ id: `${AGENT_DEMO_HISTORY_ID}-m4`, question: '删除「临时备忘甲」', plan: deletePlan }),
    demoMessage({ id: `${AGENT_DEMO_HISTORY_ID}-m5`, question: '删除三份临时备忘', plan: batchPlan }),
    demoMessage({ id: `${AGENT_DEMO_HISTORY_ID}-m6`, question: '删掉那个文件', plan: clarifyPlan }),
    demoMessage({ id: `${AGENT_DEMO_HISTORY_ID}-m7`, question: '一次删除四份临时备忘', plan: splitPlan }),
    demoMessage({ id: `${AGENT_DEMO_HISTORY_ID}-m8`, question: '删除「Agent工具说明」', plan: protectPlan }),
    demoMessage({ id: `${AGENT_DEMO_HISTORY_ID}-m9`, question: '恢复临时备忘', plan: offlineRestore }),
    demoMessage({ id: `${AGENT_DEMO_HISTORY_ID}-m10`, question: '建议修订「示例文稿」', plan: revisePlan }),
    demoMessage({ id: `${AGENT_DEMO_HISTORY_ID}-m11`, question: '重新生成：请把修订稿写得更短一些', plan: rewritePlan }),
    demoMessage({ id: `${AGENT_DEMO_HISTORY_ID}-m12`, question: '重命名「本周要整理的口径」为「本周口径草稿」', plan: renamePlan }),
    demoMessage({ id: `${AGENT_DEMO_HISTORY_ID}-m13`, question: '移动「临时备忘甲」到「会议纪要」', plan: movePlan }),
    demoMessage({ id: `${AGENT_DEMO_HISTORY_ID}-m14`, question: '新建文档「周会纪要」', knowledge: [PERSONAL], plan: previewPlan }),
    demoMessage({ id: `${AGENT_DEMO_HISTORY_ID}-m15`, question: '知识冲突检测', plan: conflictPlan }),
    demoMessage({ id: `${AGENT_DEMO_HISTORY_ID}-m16`, question: '把「本周要整理的口径」改成更短的版本', plan: modifyPlan }),
    demoMessage({ id: `${AGENT_DEMO_HISTORY_ID}-m17`, question: '确认接受对话沉淀说明', knowledge: [PERSONAL], plan: acceptedCreate }),
    demoMessage({ id: `${AGENT_DEMO_HISTORY_ID}-m18`, question: '把「临时备忘甲」和「临时备忘乙」合成一篇', plan: mergePlan }),
    demoMessage({ id: `${AGENT_DEMO_HISTORY_ID}-m19`, question: '把「完整的用户使用场景说明」按章节拆成多篇', plan: splitPlanDoc }),
  ];

  return {
    id: AGENT_DEMO_HISTORY_ID,
    title: AGENT_DEMO_HISTORY_TITLE,
    updatedAt: now - 0.2 * DAY,
    demoRevision: AGENT_DEMO_REVISION,
    messages,
  };
}

export function migrateAgentMessage(message) {
  if (!message?.agent) return message;
  const agent = { ...message.agent };
  if (agent.archive && !agent.suggestCreate && !agent.suggestRevise && !agent.modifyResult) {
    const archive = agent.archive;
    if (archive.status === 'pending' || archive.status === 'open') {
      agent.suggestCreate = {
        status: 'open',
        kind: 'new-file',
        draftId: archive.draftId || `draft-migrated-${message.id}`,
        title: archive.title || '对话沉淀说明',
        typeLabel: '文档',
        body: archive.body || '',
        expanded: false,
        destination: {
          spaceId: archive.targetSpaceId || 'space-personal',
          parentId: '',
          pathLabel: archive.targetPath || '周宁的个人知识库 / 全部',
        },
        fileRevise: archive.fileRevise || null,
      };
    } else if (archive.status === 'active') {
      agent.suggestCreate = {
        status: 'accepted',
        kind: 'new-file',
        draftId: archive.draftId,
        title: archive.title,
        typeLabel: '文档',
        body: archive.body || '',
        expanded: false,
        destination: {
          spaceId: archive.targetSpaceId || 'space-personal',
          parentId: '',
          pathLabel: archive.targetPath || '周宁的个人知识库 / 全部',
        },
        nodeId: archive.nodeId,
      };
    } else if (archive.status === 'rejected') {
      agent.suggestCreate = {
        status: 'rejected',
        kind: 'new-file',
        draftId: archive.draftId,
        title: archive.title,
        typeLabel: '文档',
        body: archive.body || '',
        expanded: false,
        destination: {
          spaceId: archive.targetSpaceId || 'space-personal',
          parentId: '',
          pathLabel: archive.targetPath || '周宁的个人知识库 / 全部',
        },
      };
    }
    agent.archive = null;
    if (agent.dedup) agent.dedup = null;
  }
  return { ...message, agent };
}

export function ensureAgentDemoSession(history, now = Date.now()) {
  const list = Array.isArray(history) ? history.map((item) => {
    if (!item || item.id === AGENT_DEMO_HISTORY_ID) return item;
    return {
      ...item,
      messages: (item.messages || []).map(migrateAgentMessage),
    };
  }) : [];
  const existing = list.find((item) => item && item.id === AGENT_DEMO_HISTORY_ID);
  if (existing && Number(existing.demoRevision || 0) >= AGENT_DEMO_REVISION) {
    return list.map((item) => (
      item?.id === AGENT_DEMO_HISTORY_ID
        ? { ...item, messages: (item.messages || []).map(migrateAgentMessage) }
        : item
    ));
  }
  const demo = createAgentDemoConversation(now);
  const without = list.filter((item) => item && item.id !== AGENT_DEMO_HISTORY_ID);
  return [demo, ...without];
}
