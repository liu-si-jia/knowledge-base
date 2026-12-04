import { documentShortcutAnswer, normalizeAskQuestion } from './askAiAnswers.js';

export const DOC_DRAWER_MISS_TEXT = '这篇文档里没有找到和这个问题直接对应的资料。你可以换个与正文有关的问法再试。';
export const WRITING_CARD_MISS_TEXT = '所选这段里没有与你的问题直接对应的信息。你可以换个问法，或改选一段后再问。';
export const DOC_PLACEHOLDER = '围绕这篇文档提问，或划词后问 AI';
export const ASK_POPUP_PLACEHOLDER = '问问这段在讲什么';
export const GUESS_TITLE = '猜您想问';
export const STEP_LABELS = ['理解问题', '检索当前文档', '整理回答'];
export const STEP_ACTIVE = ['正在理解问题…', '正在检索当前文档…', '正在整理回答…'];
export const STEP_ACTIVE_BRAND = ['正在理解问题', '正在检索当前文档', '正在整理回答'];
export const STEP2_HIT = '已从当前文档找到相关说明';
export const STEP2_MISS = '未找到直接对应的资料';
export const UNAUTHORIZED_EDIT = '当前无权修改正文。';

export const CAPSULE_SKELETON_MS = 900;
export const CAPSULE_READY_MS = 1100;
export const REPLY_STEP1_DONE_MS = 400;
export const REPLY_STEP2_DONE_MS = 1200;
export const REPLY_STEP3_DONE_MS = 1800;
export const REPLY_ANSWER_MS = 1800;
export const REPLY_CHIPS_MS = 2000;
export const WRITING_CARD_READY_MS = 900;

export const FAQ_CAPSULES = [
  '差旅报销需要准备哪些材料？',
  '市内交通报销要留什么发票？',
  '报销需要谁来确认？',
  '电子发票可以用于哪些场景？',
  '这篇文档的标准问答写了什么？',
];

export const NOTE_CAPSULES = [
  '个人资料协作前要先做什么？',
  '为什么要把资料移到共享知识库或知识广场？',
  '进入组织库后原件还能移回个人库吗？',
  '什么情况下可以保留个人副本？',
  '这份口径主要提醒哪几件事？',
];

export const FAQ_CAPSULE_ANSWERS = {
  '差旅报销需要准备哪些材料': '差旅报销需要准备发票、行程单，并取得部门负责人确认。\n\n若行程里包含市内交通，只保留电子发票即可。',
  '市内交通报销要留什么发票': '市内交通报销只需要保留电子发票。不必再按差旅那样准备行程单，也不必另行准备其他材料。',
  '报销需要谁来确认': '差旅报销需要取得部门负责人确认。市内交通按电子发票留存即可。',
  '电子发票可以用于哪些场景': '按这份说明，市内交通报销保留电子发票即可。差旅仍需要发票、行程单和部门负责人确认。',
  '这篇文档的标准问答写了什么': '标准问答写明：差旅报销需要发票、行程单和部门负责人确认；市内交通只保留电子发票。',
};

export const NOTE_CAPSULE_ANSWERS = {
  '个人资料协作前要先做什么': '个人资料在协作前，要先整理口径并确认是否需要进入组织库。不要直接把未整理的个人资料当作协作原件。',
  '为什么要把资料移到共享知识库或知识广场': '需要协作或对外使用时，应把资料移到共享知识库或知识广场，这样才能按组织权限管理，而不是留在个人库里单独流转。',
  '进入组织库后原件还能移回个人库吗': '不能。进入组织库后，原件不能移回个人库。如果仍需要自己留一份，须在具备查看并下载权限时保留个人副本。',
  '什么情况下可以保留个人副本': '如果进入组织库后仍需要自己留档，须在具备查看并下载权限时保留个人副本。原件不能再移回个人库。',
  '这份口径主要提醒哪几件事': '这份口径主要提醒：协作前先整理个人资料；需要共享时移到组织库或知识广场；进入组织库后原件不能移回；若要留档须在有查看并下载权限时保留个人副本。',
};

export const FAQ_ELECTRONIC_INVOICE_CARD = '「电子发票」是市内交通报销需要保留的凭证。按这篇文档的口径，市内交通只保留电子发票即可，不必按差旅那样再备行程单和负责人确认以外的材料。';
export const NOTE_WITHDRAW_CARD = '按这份口径，资料进入组织库后，原件不能再移回个人库。如果还需要自己留档，应在有查看并下载权限时保留个人副本。';

export function prefersReducedMotion() {
  try {
    return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  } catch {
    return false;
  }
}

export function capsulesForDocument(node) {
  if (!node) return [];
  if (node.id === 'doc-faq' || node.name === '报销需要哪些材料') return [...FAQ_CAPSULES];
  if (node.id === 'doc-note' || node.name === '本周要整理的口径') return [...NOTE_CAPSULES];
  const title = String(node.name || '当前文档').trim() || '当前文档';
  const body = String(node.body || '').trim();
  const sentences = body.split(/[。！？!?\n]/).map((item) => item.trim()).filter((item) => item.length >= 4);
  const questions = [];
  const push = (text) => {
    const value = String(text || '').trim();
    if (!value || questions.includes(value) || questions.length >= 5) return;
    questions.push(value);
  };
  for (const sentence of sentences) {
    if (/[吗呢]$/.test(sentence) || /是否|能否|可以/.test(sentence)) push(`${sentence.replace(/[，,；;]+$/, '')}？`);
    else push(`${sentence.replace(/[，,；;]+$/, '')}是在说什么？`);
  }
  const fallbacks = [
    `《${title}》里主要写了什么？`,
    `这篇《${title}》提醒了哪些事项？`,
    `如何理解《${title}》的口径？`,
    `《${title}》适用于什么场景？`,
    `总结《${title}》的要点。`,
  ];
  fallbacks.forEach(push);
  return questions.slice(0, 5);
}

export function isInductiveQuestion(question) {
  const text = normalizeAskQuestion(question);
  return /总结|提纲|结构|要点|归纳/.test(text);
}

function inductiveKind(question) {
  const text = normalizeAskQuestion(question);
  if (/提纲|大纲/.test(text)) return 'outline';
  if (/结构|层级|层次/.test(text)) return 'structure';
  if (/要点|关键信息/.test(text)) return 'points';
  if (/总结|归纳/.test(text)) return 'summary';
  return '';
}

function keywordHit(question, node) {
  const text = normalizeAskQuestion(question);
  const haystack = `${node?.name || ''}${node?.body || ''}`;
  if (text && haystack.includes(text)) return true;
  const tokens = text.split(/[\s，,。、“”‘’：:？?！!、；;（）()《》]+/).filter((item) => item.length >= 2);
  const meaningful = tokens.filter((item) => !/^这篇|这份|这个|什么|哪些|怎么|如何|可否|是不是|一下|相关|问题|内容|文档|材料$/.test(item));
  return meaningful.some((token) => haystack.includes(token));
}

function documentCitations(node) {
  return node?.id ? [{ id: node.id, name: node.name }] : [];
}

function hitDrawer(text, node) {
  const citations = documentCitations(node);
  return {
    text,
    citations,
    outcome: 'hit',
    note: `已引用 ${node?.name || ''}`.trim(),
    step2Note: STEP2_HIT,
  };
}

function missDrawer() {
  return {
    text: DOC_DRAWER_MISS_TEXT,
    citations: [],
    outcome: 'miss',
    note: STEP2_MISS,
    step2Note: STEP2_MISS,
  };
}

export function documentDrawerAnswer(question, node) {
  const raw = String(question || '').trim();
  if (!raw || !node) return missDrawer();
  const normalized = normalizeAskQuestion(raw);
  if (node.id === 'doc-faq' || node.name === '报销需要哪些材料') {
    if (FAQ_CAPSULE_ANSWERS[normalized]) return hitDrawer(FAQ_CAPSULE_ANSWERS[normalized], node);
  }
  if (node.id === 'doc-note' || node.name === '本周要整理的口径') {
    if (NOTE_CAPSULE_ANSWERS[normalized]) return hitDrawer(NOTE_CAPSULE_ANSWERS[normalized], node);
  }
  if (capsulesForDocument(node).some((item) => normalizeAskQuestion(item) === normalized)) {
    return hitDrawer(bodyLedAnswer(node, raw), node);
  }
  const kind = inductiveKind(raw);
  if (kind) return hitDrawer(documentShortcutAnswer(kind, node), node);
  if (keywordHit(raw, node)) return hitDrawer(bodyLedAnswer(node, raw), node);
  return missDrawer();
}

function bodyLedAnswer(node, question) {
  const body = String(node?.body || '').trim();
  const title = node?.name || '当前文档';
  if ((node?.id === 'doc-faq' || title === '报销需要哪些材料') && /差旅|发票|行程|确认|市内|电子/.test(question)) {
    return FAQ_CAPSULE_ANSWERS['差旅报销需要准备哪些材料'];
  }
  if ((node?.id === 'doc-note' || title === '本周要整理的口径') && /组织库|个人库|移回|副本/.test(question)) {
    return NOTE_CAPSULE_ANSWERS['进入组织库后原件还能移回个人库吗'];
  }
  if (!body) return `《${title}》目前没有更多可引用的正文，但这个问题仍针对当前文档。`;
  return `根据《${title}》：${body}`;
}

export function writingCardAnswer(question, quote, node) {
  const q = String(question || '').trim();
  const selected = String(quote || '').trim();
  if (selected.includes('电子发票') && /这段是什么意思|是什么意思/.test(normalizeAskQuestion(q))) {
    return { text: FAQ_ELECTRONIC_INVOICE_CARD, outcome: 'hit' };
  }
  if (/差旅住宿补贴怎么算|住宿补贴/.test(q)) {
    return { text: WRITING_CARD_MISS_TEXT, outcome: 'miss' };
  }
  if (selected.includes('进入组织库后原件不能移回个人库') && /撤回|还能撤回/.test(q)) {
    return { text: NOTE_WITHDRAW_CARD, outcome: 'hit' };
  }
  const haystack = `${selected}${node?.name || ''}${node?.body || ''}`;
  const normalized = normalizeAskQuestion(q);
  const tokens = normalized.split(/[\s，,。、“”‘’：:？?！!、；;（）()《》]+/).filter((item) => item.length >= 2);
  const related = tokens.some((token) => haystack.includes(token)) || (selected && haystack.includes(selected.slice(0, Math.min(12, selected.length))));
  if (related && !/午餐|咖啡|天气|股票/.test(normalized)) {
    const basis = selected || `《${node?.name || '当前文档'}》`;
    return {
      text: `按当前文档的口径，所选「${selected.slice(0, 24)}${selected.length > 24 ? '…' : ''}」可以这样理解：${basis}${/。$/.test(basis) ? '' : '。'}如需写进正文，可以用替换或插入。`,
      outcome: 'hit',
    };
  }
  return { text: WRITING_CARD_MISS_TEXT, outcome: 'miss' };
}

export function drawerReplyPhase(startedAt, now, reducedMotion = false) {
  if (reducedMotion || startedAt == null) {
    return { step: 3, steps: ['done', 'done', 'done'], showAnswer: true, showChips: true, activeIndex: -1 };
  }
  const elapsed = Math.max(0, now - startedAt);
  if (elapsed < REPLY_STEP1_DONE_MS) return { step: 1, steps: ['active', 'pending', 'pending'], showAnswer: false, showChips: false, activeIndex: 0 };
  if (elapsed < REPLY_STEP2_DONE_MS) return { step: 2, steps: ['done', 'active', 'pending'], showAnswer: false, showChips: false, activeIndex: 1 };
  if (elapsed < REPLY_ANSWER_MS) return { step: 3, steps: ['done', 'done', 'active'], showAnswer: false, showChips: false, activeIndex: 2 };
  if (elapsed < REPLY_CHIPS_MS) return { step: 3, steps: ['done', 'done', 'done'], showAnswer: true, showChips: false, activeIndex: -1 };
  return { step: 3, steps: ['done', 'done', 'done'], showAnswer: true, showChips: true, activeIndex: -1 };
}

export function writingCardPhase(startedAt, now, reducedMotion = false) {
  if (reducedMotion || startedAt == null) return 'done';
  return now - startedAt >= WRITING_CARD_READY_MS ? 'done' : 'generating';
}

export function replaceSelectedText(body, selectedText, replacement, hintIndex = -1) {
  return spliceBody(body, selectedText, replacement, hintIndex, 'replace');
}

export function insertAfterSelectedText(body, selectedText, insertion, hintIndex = -1) {
  return spliceBody(body, selectedText, insertion, hintIndex, 'insert');
}

function spliceBody(body, selectedText, next, hintIndex, mode) {
  const source = String(body ?? '');
  const selected = String(selectedText ?? '');
  if (!selected) return { ok: false, body: source };
  let index = hintIndex;
  if (index < 0 || source.slice(index, index + selected.length) !== selected) {
    index = source.indexOf(selected);
  }
  if (index < 0) return { ok: false, body: source };
  const bodyNext = mode === 'replace'
    ? `${source.slice(0, index)}${next}${source.slice(index + selected.length)}`
    : `${source.slice(0, index + selected.length)}${next}${source.slice(index + selected.length)}`;
  return { ok: true, body: bodyNext };
}

export function placeSelectionChrome(box, toolbarSize, popupSize, bounds, gap = 8) {
  const toolbar = { width: toolbarSize.width || 220, height: toolbarSize.height || 42 };
  const popup = { width: popupSize.width || 320, height: popupSize.height || 160 };
  const groupHeight = toolbar.height + gap + popup.height;
  const inset = 8;
  const maxLeft = bounds.right - Math.max(toolbar.width, popup.width) - inset;
  const left = Math.min(Math.max((box.left ?? 0), bounds.left + inset), Math.max(bounds.left + inset, maxLeft));
  const spaceBelow = bounds.bottom - box.bottom;
  const spaceAbove = box.top - bounds.top;
  let toolbarTop;
  let popupTop;
  if (spaceBelow >= groupHeight + gap) {
    toolbarTop = box.bottom + gap;
    popupTop = toolbarTop + toolbar.height + gap;
  } else if (spaceAbove >= groupHeight + gap) {
    toolbarTop = box.top - gap - toolbar.height;
    popupTop = toolbarTop - gap - popup.height;
  } else if (spaceBelow >= popup.height + gap) {
    toolbarTop = box.bottom + gap;
    popupTop = Math.min(toolbarTop + toolbar.height + gap, bounds.bottom - popup.height - inset);
  } else {
    popupTop = Math.max(bounds.top + inset, box.top - gap - popup.height);
    toolbarTop = Math.max(bounds.top + inset, popupTop - gap - toolbar.height);
    if (toolbarTop + toolbar.height + gap > popupTop) {
      toolbarTop = Math.max(bounds.top + inset, popupTop - gap - toolbar.height);
    }
  }
  return {
    left,
    toolbar: { left, top: toolbarTop },
    popup: { left, top: popupTop },
  };
}
