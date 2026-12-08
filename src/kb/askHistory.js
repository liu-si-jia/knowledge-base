import {
  CONFIRM_INTRO,
  HANDBOOK_LIBRARY,
  PERSONAL_LIBRARY,
  PRESET_FILE,
  PRESET_IMAGE,
  PRESET_SHOT,
  createConfirmState,
} from './askAiFollowups.js';
import { createAgentDemoConversation, ensureAgentDemoSession } from './agentDemoHistory.js';

const DAY = 24 * 60 * 60 * 1000;
export const HISTORY_RECENT_MS = 7 * DAY;

function conversation(id, title, updatedAt, answer, extra = {}) {
  const question = extra.question || title;
  return {
    id,
    title,
    updatedAt,
    messages: [
      {
        id: `${id}-m1`,
        question,
        answer: {
          text: answer || `已围绕「${title}」整理当前可见知识中的要点，可继续追问。`,
          citations: extra.citations || [],
        },
        skills: extra.skills || [],
        knowledge: extra.knowledge || [],
        attachments: extra.attachments || [],
        webSearch: false,
        status: 'ready',
        confirm: extra.confirm || null,
        confirmHint: extra.confirmHint || '',
        task: extra.task || null,
      },
    ],
  };
}

export function createSeedHistory(now = Date.now()) {
  return [
    createAgentDemoConversation(now),
    conversation('ask-hist-reimburse', '报销需要哪些材料？', now - 1 * DAY, '差旅报销需要发票、行程单和部门负责人确认。市内交通只保留电子发票。'),
    conversation('ask-hist-personal', '个人知识库里有哪些文件？', now - 2 * DAY, '个人知识库里可见的资料会按当前身份列出，可继续指定要查看的文件。', {
      knowledge: [PERSONAL_LIBRARY],
    }),
    conversation('ask-hist-compete-confirm', '帮我用竞品分析的方式分析一下', now - 2.4 * DAY, CONFIRM_INTRO, {
      confirm: createConfirmState(),
    }),
    conversation('ask-hist-invoice', '看看这张图里的发票能不能报', now - 3 * DAY, '从图上看，这张发票金额和项目完整，可以作为报销材料，请再核对抬头和税率。', {
      attachments: [{ ...PRESET_IMAGE }],
    }),
    conversation('ask-hist-material', '先看这份材料', now - 3.5 * DAY, '已先阅读这份材料。里面的竞品对比可作为后续分析的起点。', {
      attachments: [{ ...PRESET_FILE }],
    }),
    conversation('ask-hist-combo-shot', '结合知识库和这张图，帮我看看授权说明', now - 4 * DAY, '结合产品手册库和这张截图，授权说明与当前库类型是分开的，授权范围不会改变知识库类型。', {
      knowledge: [HANDBOOK_LIBRARY],
      attachments: [{ ...PRESET_SHOT }],
    }),
    conversation('ask-hist-combo-skill', '按这个库里的材料做分析', now - 4.5 * DAY, '已按产品手册库里的材料，从能力、定价和近期动态给出一份可继续细化的分析提纲。', {
      knowledge: [HANDBOOK_LIBRARY],
    }),
    conversation('ask-hist-grant', '知识库怎么授权给同事', now - 5 * DAY, '共享知识库可授权公司、部门和人员；授权范围不会改变知识库类型。'),
    conversation('ask-hist-compete', '竞品分析需要关注哪些维度？', now - 20 * DAY, '可从产品能力、定价、客户口碑和近期动态几个维度对比，再归纳差异和建议。'),
    conversation('ask-hist-retro', '交付复盘的结论怎么整理', now - 40 * DAY, '建议先写结论和影响，再补原因、待办和负责人，方便后续跟进。'),
    conversation('ask-hist-todos', '本周待办事项有哪些？', now - 60 * DAY, '可先按截止时间和负责人汇总待办，再标出需要协调的事项。'),
  ];
}

export function isRecentHistory(item, now = Date.now()) {
  return now - item.updatedAt <= HISTORY_RECENT_MS;
}

export function groupHistory(items, now = Date.now()) {
  const recent = [];
  const earlier = [];
  for (const item of items) {
    (isRecentHistory(item, now) ? recent : earlier).push(item);
  }
  return { recent, earlier };
}

export function historyMatches(item, query) {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  if ((item.title || '').toLowerCase().includes(needle)) return true;
  return (item.messages || []).some((message) => {
    if ((message.question || '').toLowerCase().includes(needle)) return true;
    return (message.attachments || []).some((file) => (file.name || '').toLowerCase().includes(needle));
  });
}

export function filterHistory(items, query) {
  return items.filter((item) => historyMatches(item, query));
}

export function renameHistory(items, id, title) {
  const next = title.trim();
  if (!next) return items;
  return items.map((item) => (item.id === id ? { ...item, title: next } : item));
}

export function deleteHistory(items, id) {
  return items.filter((item) => item.id !== id);
}

export function upsertHistory(items, conversationItem, now = Date.now()) {
  const nextItem = { ...conversationItem, updatedAt: now };
  return [nextItem, ...items.filter((item) => item.id !== conversationItem.id)];
}

export const HISTORY_DELETE_COPY = '这条对话将从历史中移除。';

export function historyDeleteDialogTitle(title) {
  return `要删除对话「${title}」吗？`;
}

export const ASK_SESSIONS_KEY = 'kb-ask-ai-sessions-v1';

export function loadAskSessions(storage) {
  const store = storage || (typeof sessionStorage !== 'undefined' ? sessionStorage : null);
  if (!store) return null;
  try {
    const raw = store.getItem(ASK_SESSIONS_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || !Array.isArray(data.history)) return null;
    const history = ensureAgentDemoSession(data.history);
    const activeId = typeof data.activeId === 'string' && history.some((item) => item.id === data.activeId)
      ? data.activeId
      : '';
    const promptBatch = Number.isInteger(data.promptBatch) ? data.promptBatch : 0;
    return { history, activeId, promptBatch };
  } catch {
    return null;
  }
}

export function saveAskSessions({ history, activeId = '', promptBatch = 0 }, storage) {
  const store = storage || (typeof sessionStorage !== 'undefined' ? sessionStorage : null);
  if (!store) return;
  try {
    store.setItem(ASK_SESSIONS_KEY, JSON.stringify({ history, activeId, promptBatch }));
  } catch {
    // Prototype: ignore quota or private-mode failures.
  }
}
