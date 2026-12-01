import { contentRights, contentTree, librariesForView } from './access.js';
import { teamRole, visibleNodes } from './store.js';

export const QA_MODE = 'qa';
export const AGENT_MODE = 'agent';
export const QA_MODE_HINT = '基于知识库搜索，优先保证回答速度';
export const AGENT_MODE_HINT = 'Agent 可自主规划与执行复杂任务';
export const OPTIMIZE_PROMPT_HINT = '优化提问';
export const ASK_TOOL_LABELS = {
  knowledge: '选择知识库',
  webSearch: '联网搜索',
  deepThink: '深度思考',
  attachment: '上传附件',
  image: '上传图片',
};

export function composerToolsForMode(mode) {
  return mode === AGENT_MODE
    ? ['knowledge', 'attachment', 'image', 'deepThink']
    : ['knowledge', 'webSearch', 'deepThink'];
}

export const RECORDING_TRANSCRIPT = '请根据刚才的语音整理三条可执行建议。';
export const OPTIMIZE_PROMPT_DELAY_MS = 800;

const DEPT_TO_TEAM = {
  product: 'team-product',
  delivery: 'team-delivery',
};

export function selectionKey(item) {
  return `${item.type}:${item.id}`;
}

export function toggleKnowledgeSelection(selected, item) {
  const key = selectionKey(item);
  const exists = selected.some((entry) => selectionKey(entry) === key);
  if (exists) return selected.filter((entry) => selectionKey(entry) !== key);
  return [...selected, { type: item.type, id: item.id, name: item.name || '', spaceId: item.spaceId || '' }];
}

export function knowledgeLabel(state, item) {
  if (item?.name) return item.name;
  if (item?.type === 'library') return state.spaces.find((space) => space.id === item.id)?.name || '不可访问知识';
  return state.nodes.find((node) => node.id === item.id)?.name || '不可访问知识';
}

export function knowledgeTeamGroups(state, userId) {
  const libraries = librariesForView(state, userId);
  const groups = [];
  const assigned = new Set();
  const personal = libraries.filter((space) => space.kind === 'personal');
  if (personal.length) {
    personal.forEach((space) => assigned.add(space.id));
    groups.push({ id: 'personal', name: '个人', libraries: personal });
  }
  for (const team of (state.teams || []).filter((item) => teamRole(state, item, userId) !== 'none')) {
    const teamLibraries = libraries.filter((space) => {
      if (assigned.has(space.id) || space.kind === 'personal') return false;
      return (space.access?.subjects || []).some((subject) => subject.type === 'department' && DEPT_TO_TEAM[subject.id] === team.id);
    });
    if (teamLibraries.length) {
      teamLibraries.forEach((space) => assigned.add(space.id));
      groups.push({ id: team.id, name: team.name, libraries: teamLibraries });
    }
  }
  const rest = libraries.filter((space) => !assigned.has(space.id));
  if (rest.length) groups.push({ id: 'org', name: state.org?.name || '组织', libraries: rest });
  return groups;
}

export function flattenKnowledgeLibraries(groups) {
  return groups.flatMap((group) => group.libraries);
}

export function filterKnowledgeLibraries(libraries, query, nodesBySpace = new Map()) {
  const needle = query.trim().toLowerCase();
  if (!needle) return libraries;
  return libraries.filter((library) => {
    if (library.name.toLowerCase().includes(needle)) return true;
    return (nodesBySpace.get(library.id) || []).some((node) => (node.name || '').toLowerCase().includes(needle));
  });
}

export function filterKnowledgeGroups(groups, query, nodesBySpace = new Map()) {
  return groups.map((group) => {
    const libraries = filterKnowledgeLibraries(group.libraries, query, nodesBySpace);
    if (!libraries.length) return null;
    return { ...group, libraries };
  }).filter(Boolean);
}

export function recentKnowledgeItems(state, userId) {
  const items = [];
  for (const id of state.recents || []) {
    const node = state.nodes.find((entry) => entry.id === id && !entry.deletedAt);
    if (node && contentRights(state, node, userId).view) {
      items.push({
        type: 'node',
        id: node.id,
        name: node.name,
        spaceId: node.spaceId,
        nodeType: node.type,
      });
    }
  }
  return items;
}

export function availableKnowledgeSelection(state, userId, items) {
  const libraries = new Set(librariesForView(state, userId).map((library) => library.id));
  return items.filter((item) => {
    if (item.type === 'library') return libraries.has(item.id);
    const node = state.nodes.find((entry) => entry.id === item.id);
    return !!(node && contentRights(state, node, userId).view);
  });
}

export function knowledgePoolFromSelection(state, userId, selected) {
  const readable = visibleNodes(state, userId).filter((node) => node.type === 'doc');
  if (!selected.length) return readable;
  const libraries = new Set(selected.filter((item) => item.type === 'library').map((item) => item.id));
  const ids = new Set();
  for (const item of selected.filter((entry) => entry.type === 'node')) {
    const source = state.nodes.find((node) => node.id === item.id);
    if (source) for (const id of contentTree(state, source)) ids.add(id);
  }
  return readable.filter((node) => libraries.has(node.spaceId) || ids.has(node.id));
}

export const ASK_PROMPT_BATCHES = [
  [
    { text: '报销需要哪些材料？', tone: 'blue', icon: 'file' },
    { text: '帮我根据库里的材料起草一份说明', tone: 'orange', icon: 'write' },
    { text: '竞品分析需要关注哪些维度？', tone: 'green', icon: 'chart' },
    { text: '把交付复盘的结论整理成纪要', tone: 'purple', icon: 'notes' },
  ],
  [
    { text: '个人知识库里有哪些文件？', tone: 'blue', icon: 'folder' },
    { text: '先看这份材料并给出要点', tone: 'orange', icon: 'preview' },
    { text: '本周待办事项有哪些？', tone: 'green', icon: 'todos' },
    { text: '知识库怎么授权给同事', tone: 'purple', icon: 'grant' },
  ],
];

export function nextPromptBatch(index) {
  const total = ASK_PROMPT_BATCHES.length;
  return ((index % total) + 1) % total;
}

export const ASK_MODELS = [
  { id: 'deepseek-v4.1-flash', name: 'DeepSeek-V4.1-Flash' },
  { id: 'deepseek-v4-pro', name: 'DeepSeek-V4-Pro' },
  { id: 'deepseek-v4-flash', name: 'DeepSeek-V4-Flash' },
  { id: 'hy4-flash', name: 'Hy4-Flash' },
  { id: 'hy4', name: 'Hy4' },
  { id: 'hy4-preview', name: 'Hy4-preview' },
  { id: 'hy3', name: 'Hy3' },
];

export const DEFAULT_ASK_MODEL_ID = ASK_MODELS[0].id;

export function modelById(id) {
  return ASK_MODELS.find((item) => item.id === id) || ASK_MODELS[0];
}

const OLD_OPTIMIZE_PREFIX = '请基于当前可见知识，围绕以下问题给出结构化回答';

export function optimizePrompt(text) {
  let source = String(text || '').trim();
  if (!source) return '';
  if (source.startsWith(OLD_OPTIMIZE_PREFIX)) {
    const lines = source.split(/\n/).map((item) => item.trim()).filter(Boolean);
    const last = lines[lines.length - 1] || '';
    if (last && !last.startsWith(OLD_OPTIMIZE_PREFIX)) source = last;
    else {
      const index = source.lastIndexOf('：');
      source = index >= 0 ? source.slice(index + 1).trim() : source.replace(OLD_OPTIMIZE_PREFIX, '').trim();
    }
  }
  const cleaned = source.replace(/\s+/g, ' ').replace(/[，,。.\s]+$/g, (tail) => (/[？?]/.test(tail) ? '？' : '')).trim();
  if (!cleaned) return '';
  if (/[？?]$/.test(cleaned)) return cleaned.replace(/[?]$/, '？');
  if (cleaned.length >= 16 && /请按|请说明|并列出|依据/.test(cleaned)) return cleaned;
  const base = cleaned.replace(/[？?。.\s]+$/g, '');
  if (/哪些|怎么|怎样|如何|能不能|能否|是否|吗|什么|为何|为什么|哪/.test(base)) {
    return `${base}？请按当前可见知识说明，并列出依据。`;
  }
  return `${base}。请按当前可见知识说明，并列出依据。`;
}

export function formatRecordTime(seconds) {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

export const WAVEFORM_BAR_WIDTH_PX = 4;
export const WAVEFORM_BAR_GAP_PX = 3;
export const WAVEFORM_MIN_HEIGHT_PX = 8;
export const WAVEFORM_MAX_HEIGHT_PX = 22;
export const WAVEFORM_DURATIONS_S = [0.7, 0.9, 1.1];
export const WAVEFORM_DELAYS_S = [0, 0.15, 0.28, 0.07, 0.22, 0.35];
export const WAVEFORM_REDUCED_SCALES = [8 / 22, 0.55, 0.72, 1, 0.45, 0.86, 0.63, 0.94];

export function waveformBarCount(trackWidth) {
  const width = Math.max(0, Number(trackWidth) || 0);
  return Math.max(0, Math.floor((width + WAVEFORM_BAR_GAP_PX) / (WAVEFORM_BAR_WIDTH_PX + WAVEFORM_BAR_GAP_PX)));
}

export function waveformBarStyle(index) {
  const safeIndex = Math.max(0, Math.floor(Number(index) || 0));
  return {
    '--ai-wave-duration': `${WAVEFORM_DURATIONS_S[safeIndex % WAVEFORM_DURATIONS_S.length]}s`,
    '--ai-wave-delay': `${WAVEFORM_DELAYS_S[safeIndex % WAVEFORM_DELAYS_S.length]}s`,
    '--ai-wave-scale': String(WAVEFORM_REDUCED_SCALES[safeIndex % WAVEFORM_REDUCED_SCALES.length]),
  };
}

export function attachmentsAfterModeChange(mode, attachments) {
  return mode === QA_MODE ? [] : attachments;
}

function shanghaiParts(date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type) => parts.find((part) => part.type === type)?.value || '';
  let hour = String(get('hour')).padStart(2, '0');
  if (hour === '24') hour = '00';
  return {
    year: Number(get('year')),
    month: Number(get('month')),
    day: Number(get('day')),
    hour,
    minute: String(get('minute')).padStart(2, '0'),
  };
}

export function formatConversationTime(value, now = Date.now()) {
  const date = new Date(value || now);
  const current = new Date(now);
  const a = shanghaiParts(date);
  const b = shanghaiParts(current);
  const hm = `${a.hour}:${a.minute}`;
  if (a.year === b.year && a.month === b.month && a.day === b.day) return `今天 ${hm}`;
  if (a.year === b.year) return `${a.month}月${a.day}日 ${hm}`;
  return `${a.year}年${a.month}月${a.day}日 ${hm}`;
}

export function isImageAttachment(file) {
  return /^image\//.test(file?.type || '') || /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(file?.name || '');
}
