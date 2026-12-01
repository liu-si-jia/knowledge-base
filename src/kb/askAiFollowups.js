export const QA_MODE_PLACEHOLDER = '输入问题；“@”指定知识库';
export const AGENT_MODE_PLACEHOLDER = '输入问题；“@”指定知识库';
export const ASK_GENERATE_MS = 1000;
export const ASK_COPIED_MS = 1500;
export const COMPETE_SKILL = '竞品分析';
export const CONFIRM_DEMO_QUESTION = '帮我用竞品分析的方式分析一下';
export const CONFIRM_HISTORY_TITLE = '帮我做竞品分析';
export const CONFIRM_INTRO = '为明确分析目标，还需要先确认两点：要分析的对象是什么，以及这次分析主要用来做什么。';
export const CONFIRM_HINT = '';
export const CONFIRM_TITLE = '确认竞品分析目标';
export const CONFIRM_HEAD = '请确认分析目标';
export const CONFIRM_FOLLOWUP_PREFIX = '已收到你的确认：';

export const PERSONAL_LIBRARY = { type: 'library', id: 'space-personal', name: '周宁的个人知识库' };
export const HANDBOOK_LIBRARY = { type: 'library', id: 'space-handbook', name: '产品手册库' };

export const PRESET_IMAGE_SRC = 'ask-presets/invoice-sample.png';
export const PRESET_SHOT_SRC = 'ask-presets/handbook-shot.png';

export const PRESET_IMAGE = {
  id: 'preset-invoice',
  name: '发票示例.png',
  kind: 'image',
  src: PRESET_IMAGE_SRC,
  sizeLabel: '',
};

export const PRESET_SHOT = {
  id: 'preset-handbook-shot',
  name: '授权说明截图.png',
  kind: 'image',
  src: PRESET_SHOT_SRC,
  sizeLabel: '',
};

export const PRESET_FILE = {
  id: 'preset-q3-pdf',
  name: 'Q3竞品调研.pdf',
  kind: 'file',
  src: '',
  sizeLabel: '1.2 MB',
  size: 1258291,
};

export const REQUIRED_SEED_TITLES = [
  '报销需要哪些材料？',
  '个人知识库里有哪些文件？',
  '帮我用竞品分析的方式分析一下',
  '看看这张图里的发票能不能报',
  '先看这份材料',
  '结合知识库和这张图，帮我看看授权说明',
  '按这个库里的材料做分析',
];

export const CONFIRM_QUESTIONS = [
  {
    id: 'q1',
    title: '这次想分析的对象是什么？',
    options: [
      { id: 'q1-a', label: 'A. 我自己的产品/方案' },
      { id: 'q1-b', label: 'B. 某个外部产品/公司' },
      { id: 'q1-c', label: 'C. 某个地区/市场的竞争格局' },
      { id: 'q1-d', label: 'D. 我还没想清楚，想先看看怎么用' },
    ],
  },
  {
    id: 'q2',
    title: '这次分析主要想用来做什么？',
    options: [
      { id: 'q2-a', label: 'A. 做决策 — 选型/定价/决定做不做' },
      { id: 'q2-b', label: 'B. 学习借鉴 — 看别人怎么做的' },
      { id: 'q2-c', label: 'C. 了解动态 — 盯竞品最近动作' },
      { id: 'q2-d', label: 'D. 规划功能 — 参考竞品排迭代' },
      { id: 'q2-e', label: 'E. 先全面看看' },
    ],
  },
];

export function askGenerateDelay() {
  const override = globalThis.__ASK_GENERATE_MS;
  return Number.isFinite(override) ? override : ASK_GENERATE_MS;
}

export function shouldShowConfirmCard({ question = '' } = {}) {
  const text = String(question || '').trim();
  return text === CONFIRM_DEMO_QUESTION || text === CONFIRM_HISTORY_TITLE;
}

export function createConfirmState() {
  return {
    expanded: true,
    submitted: false,
    addingQuestionId: '',
    draft: '',
    answers: Object.fromEntries(CONFIRM_QUESTIONS.map((question) => [question.id, ''])),
    extras: Object.fromEntries(CONFIRM_QUESTIONS.map((question) => [question.id, []])),
    names: { q1: '' },
    followup: '',
  };
}

export function optionAllowsName(optionId) {
  return optionId === 'q1-a' || optionId === 'q1-b';
}

export function changeConfirmName(confirm, questionId, value) {
  if (!confirm || confirm.submitted) return confirm;
  return { ...confirm, names: { ...(confirm.names || {}), [questionId]: value } };
}

export function optionsForQuestion(question, confirm) {
  return [...question.options, ...((confirm?.extras && confirm.extras[question.id]) || [])];
}

export function optionShortText(label) {
  const body = String(label || '').replace(/^[A-Z]\.\s*/, '');
  const dash = body.indexOf(' — ');
  return dash >= 0 ? body.slice(0, dash) : body;
}

export function selectedOption(confirm, questionId) {
  const question = CONFIRM_QUESTIONS.find((item) => item.id === questionId);
  if (!question || !confirm) return null;
  const id = confirm.answers?.[questionId];
  return optionsForQuestion(question, confirm).find((item) => item.id === id) || null;
}

export function canSubmitConfirm(confirm) {
  return !!confirm && !confirm.submitted && CONFIRM_QUESTIONS.every((question) => confirm.answers?.[question.id]);
}

export function confirmFollowupText(confirm) {
  const q1 = optionShortText(selectedOption(confirm, 'q1')?.label || '');
  const q2 = optionShortText(selectedOption(confirm, 'q2')?.label || '');
  const name = optionAllowsName(confirm.answers?.q1) ? String(confirm.names?.q1 || '').trim() : '';
  const namePart = name ? `，名称是「${name}」` : '';
  return [
    `已收到你的确认：分析对象是${q1}${namePart}，用途是${q2}。`,
    '',
    '下面是一份可以继续细化的分析框架：',
    '',
    '1. 分析范围：明确对象、对比样本和时间范围。',
    '2. 对比维度：产品能力、定价、客户口碑、近期动态。',
    '3. 资料收集：先从当前可见知识里整理已有口径和材料，缺口再另补。',
    '4. 结论与建议：归纳差异和风险，给出可执行的下一步。',
    '',
    '你可以直接指出要先补哪一块，或提供更具体的产品名称，我再往下细化。',
  ].join('\n');
}

export function selectConfirmOption(confirm, questionId, optionId) {
  if (!confirm || confirm.submitted) return confirm;
  return {
    ...confirm,
    answers: { ...confirm.answers, [questionId]: optionId },
    addingQuestionId: confirm.addingQuestionId === questionId ? '' : confirm.addingQuestionId,
    draft: confirm.addingQuestionId === questionId ? '' : confirm.draft,
  };
}

export function startAddOption(confirm, questionId) {
  if (!confirm || confirm.submitted) return confirm;
  return { ...confirm, addingQuestionId: questionId, draft: '' };
}

export function cancelAddOption(confirm) {
  if (!confirm || confirm.submitted) return confirm;
  return { ...confirm, addingQuestionId: '', draft: '' };
}

export function changeAddDraft(confirm, draft) {
  if (!confirm || confirm.submitted) return confirm;
  return { ...confirm, draft };
}

export function nextOptionLetter(question, confirm) {
  const count = optionsForQuestion(question, confirm).length;
  return String.fromCharCode(65 + count);
}

export function commitAddOption(confirm, questionId, rawText) {
  if (!confirm || confirm.submitted) return confirm;
  const text = String(rawText ?? confirm.draft ?? '').trim();
  if (!text) return confirm;
  const question = CONFIRM_QUESTIONS.find((item) => item.id === questionId);
  if (!question) return confirm;
  const letter = nextOptionLetter(question, confirm);
  const option = { id: `${questionId}-custom-${Date.now()}`, label: `${letter}. ${text}` };
  return {
    ...confirm,
    extras: { ...confirm.extras, [questionId]: [...(confirm.extras[questionId] || []), option] },
    answers: { ...confirm.answers, [questionId]: option.id },
    addingQuestionId: '',
    draft: '',
  };
}

export function submitConfirm(confirm) {
  if (!canSubmitConfirm(confirm)) return confirm;
  return { ...confirm, submitted: true, addingQuestionId: '', draft: '', followup: confirmFollowupText(confirm) };
}

export function toggleConfirmExpanded(confirm) {
  if (!confirm) return confirm;
  return { ...confirm, expanded: !confirm.expanded };
}

export function formatFileSize(bytes) {
  const size = Number(bytes) || 0;
  if (!size) return '';
  if (size >= 1024 * 1024) {
    const value = size / (1024 * 1024);
    return `${value >= 10 ? Math.round(value) : value.toFixed(1)} MB`;
  }
  if (size >= 1024) return `${Math.max(1, Math.round(size / 1024))} KB`;
  return `${size} B`;
}

export function copyAnswerText(message, visibleText) {
  const parts = [];
  const body = visibleText || message?.answer?.text || '';
  if (body) parts.push(body);
  if (message?.confirm) {
    for (const question of CONFIRM_QUESTIONS) {
      parts.push(question.title);
      const selected = selectedOption(message.confirm, question.id);
      if (selected) parts.push(selected.label);
    }
    if (message.confirm.followup) parts.push(message.confirm.followup);
  }
  return parts.join('\n');
}

export function regeneratedAnswerText(text) {
  const base = String(text || '已根据当前问题重新整理要点。').replace(/^模拟回答：\s*/, '').trim();
  if (base.includes('（重新生成）')) return base;
  return `${base}\n（重新生成）`;
}

export function buildGeneratedTurn({ question, skills = [], knowledge = [], attachments = [], answer, extras = {} }) {
  const showConfirm = shouldShowConfirmCard({ skills, question });
  const finalAnswer = showConfirm
    ? { text: CONFIRM_INTRO, citations: answer?.citations || [] }
    : { text: answer?.text || `已围绕「${question}」整理当前可见知识中的要点。`, citations: answer?.citations || [], note: answer?.note || '' };
  return {
    question,
    skills: [...skills],
    knowledge: [...knowledge],
    attachments: attachments.map((item) => ({ ...item })),
    status: 'generating',
    confirm: showConfirm ? createConfirmState() : null,
    confirmHint: '',
    pendingAnswer: finalAnswer,
    answer: { text: '', citations: [] },
    ...extras,
  };
}

export function finalizeGeneratedMessage(message) {
  const answer = message.pendingAnswer || message.answer || { text: '', citations: [] };
  const next = { ...message, status: 'ready', answer };
  delete next.pendingAnswer;
  return next;
}

export function beginRegenerateMessage(message) {
  const pendingAnswer = shouldShowConfirmCard(message)
    ? { text: CONFIRM_INTRO, citations: message.answer?.citations || [] }
    : { text: regeneratedAnswerText(message.answer?.text), citations: message.answer?.citations || [] };
  return {
    ...message,
    status: 'regenerating',
    confirm: shouldShowConfirmCard(message) ? createConfirmState() : null,
    confirmHint: '',
    followup: '',
    pendingAnswer,
    answer: { text: '', citations: [] },
    task: shouldShowConfirmCard(message) ? null : message.task,
  };
}

export function userMessageHasBlocks(message) {
  return !!(
    (message.knowledge || []).length
    || (message.attachments || []).length
  );
}

export function snapshotAttachments(attachments) {
  return (attachments || []).map((item) => ({
    id: item.id,
    name: item.name,
    kind: item.kind === 'image' ? 'image' : 'file',
    preview: item.preview || '',
    src: item.src || '',
    sizeLabel: item.sizeLabel || formatFileSize(item.size || item.file?.size),
    size: item.size || item.file?.size || 0,
  }));
}

export function attachmentPreview(item, resolvePublic) {
  if (item?.preview) return item.preview;
  if (item?.src && resolvePublic) return resolvePublic(item.src);
  return '';
}
