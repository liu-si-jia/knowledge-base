import { RECORDING_TRANSCRIPT } from './askComposer.js';

export const ASK_DISCLAIMER = '内容由模拟回答生成，请核实来源。';
export const EMPTY_QUESTION_TEXT = '请先写下问题。';
export const HIT_ALL_NOTE = '已检索全部可见知识';
export const MISS_NOTE = '未找到直接对应的资料';
export const MISS_TEXT = '当前范围内没有找到和这个问题直接对应的资料。你可以换个问法，或用 @ 指定一个知识库再问。';
export const EMPTY_SCOPE_NOTE = '当前范围没有可引用的文档';
export const EMPTY_SCOPE_TEXT = '当前范围里没有可查看的文档，所以无法引用具体来源。你可以扩大范围，或换成有权查看的知识库。';
export const REWRITE_PREFIX = '改写建议：';

export const RECORDING_ANSWER = [
  '根据刚才的语音，先给出三条可执行建议：',
  '1. 先确认这件事的目标和截止时间，避免范围漂移。',
  '2. 把需要的材料和负责人列出来，缺的项先补齐。',
  '3. 约定一次短对齐，确认后再往下执行。',
  '',
  '你也可以指定一个知识库，我再按库里的口径细化。',
].join('\n');

export const RECOMMENDED_ANSWERS = {
  '报销需要哪些材料': '差旅报销需要发票、行程单和部门负责人确认。市内交通只保留电子发票。',
  '帮我根据库里的材料起草一份说明': '已根据当前可见材料起草一份说明草稿：先写用途和适用范围，再列依据和注意事项。你指出要面向谁，我再改一版。',
  '竞品分析需要关注哪些维度': '可从产品能力、定价、客户口碑和近期动态几个维度对比，再归纳差异和建议。',
  '把交付复盘的结论整理成纪要': '建议先写结论和影响，再补原因、待办和负责人，方便后续跟进。',
  '个人知识库里有哪些文件': '个人知识库里可见的资料会按当前身份列出，可继续指定要查看的文件。',
  '先看这份材料并给出要点': '已先阅读这份材料。里面的竞品对比可作为后续分析的起点。',
  '本周待办事项有哪些': '可先按截止时间和负责人汇总待办，再标出需要协调的事项。',
  '知识库怎么授权给同事': '共享知识库可授权公司、部门和人员；授权范围不会改变知识库类型。',
};

export const DOC_SHORTCUT_QUESTIONS = {
  '请总结这篇文档': 'summary',
  '请根据这篇文档整理一份演示提纲': 'outline',
  '请按层级梳理这篇文档的主要内容': 'structure',
  '请把这篇文档的关键信息用要点说明清楚': 'points',
};

const FAQ_SHORTCUT_ANSWERS = {
  summary: '《报销需要哪些材料》主要说明报销要准备哪些材料：差旅需要发票、行程单和部门负责人确认；市内交通保留电子发票即可。',
  outline: [
    '《报销需要哪些材料》演示提纲：',
    '1. 这篇说明解决什么问题',
    '2. 差旅报销要准备的材料：发票、行程单、部门负责人确认',
    '3. 市内交通：保留电子发票',
    '4. 提交前需要再核对的事项',
  ].join('\n'),
  structure: [
    '《报销需要哪些材料》可以分成两层：',
    '- 差旅报销：发票、行程单、部门负责人确认',
    '- 市内交通：电子发票',
    '',
    '两类场景不要混用同一套材料要求。',
  ].join('\n'),
  points: [
    '《报销需要哪些材料》的关键要点：',
    '- 差旅：发票、行程单、部门负责人确认',
    '- 市内交通：电子发票',
    '- 材料要求按出行类型区分',
  ].join('\n'),
};

export function normalizeAskQuestion(text) {
  return String(text || '').trim().replace(/[？?。]+$/g, '').trim();
}

export function stripSimulatedPrefix(text) {
  return String(text || '').replace(/^模拟回答：\s*/, '');
}

export function citedNote(names) {
  const list = (names || []).filter(Boolean);
  return list.length ? `已引用 ${list.join('、')}` : HIT_ALL_NOTE;
}

function documentBody(doc) {
  return String(doc?.body || '').trim();
}

function bodySentences(body) {
  return String(body || '').split(/[。！？!?]/).map((item) => item.trim()).filter(Boolean);
}

export function documentShortcutAnswer(kind, doc) {
  const title = doc?.name || '当前文档';
  if (doc?.id === 'doc-faq' || title === '报销需要哪些材料') {
    return FAQ_SHORTCUT_ANSWERS[kind] || FAQ_SHORTCUT_ANSWERS.summary;
  }
  const body = documentBody(doc);
  const parts = bodySentences(body);
  if (kind === 'summary') {
    return `《${title}》主要说明：${body}`;
  }
  if (kind === 'outline') {
    const lines = [`《${title}》演示提纲：`, '1. 这篇说明解决什么问题'];
    parts.forEach((part, index) => {
      lines.push(`${index + 2}. ${part}`);
    });
    lines.push(`${parts.length + 2}. 提交前需要再核对的事项`);
    return lines.join('\n');
  }
  if (kind === 'structure') {
    const bullets = parts.length ? parts.map((part) => `- ${part}`).join('\n') : `- ${body || '文档正文'}`;
    return `《${title}》可以分成以下几层：\n${bullets}\n\n可按文档原有层次继续展开。`;
  }
  const bullets = parts.length ? parts.map((part) => `- ${part}`).join('\n') : `- ${body || '文档正文'}`;
  return `《${title}》的关键要点：\n${bullets}`;
}

function hitAnswer(text, citations = []) {
  return { text, citations, note: HIT_ALL_NOTE, outcome: 'hit' };
}

export function mockAnswer(state, userId, pool, question, current) {
  const raw = String(question || '').trim();
  if (!raw) return { text: EMPTY_QUESTION_TEXT, citations: [], note: '', outcome: 'empty-question' };

  const visible = Array.isArray(pool) ? pool : [];
  const normalized = normalizeAskQuestion(raw);

  if (normalized === normalizeAskQuestion(RECORDING_TRANSCRIPT)) {
    return hitAnswer(RECORDING_ANSWER);
  }

  const recommended = RECOMMENDED_ANSWERS[normalized];
  if (recommended) return hitAnswer(recommended);

  const shortcut = DOC_SHORTCUT_QUESTIONS[normalized] || DOC_SHORTCUT_QUESTIONS[raw];
  if (shortcut && current) {
    const citations = current.id ? [{ id: current.id, name: current.name }] : [];
    return { text: documentShortcutAnswer(shortcut, current), citations, note: citedNote(citations.map((item) => item.name)), outcome: 'hit' };
  }

  const faq = visible.find((node) => node.faq && (normalizeAskQuestion(node.name) === normalized || raw.includes(node.name)));
  if (faq) {
    return hitAnswer(`《${faq.name}》里的口径是：${faq.body}`, [{ id: faq.id, name: faq.name }]);
  }

  const needle = normalized.slice(0, 8);
  const hits = visible.filter((node) => needle && `${node.name}${node.body}`.includes(needle)).slice(0, 3);
  if (hits.length) {
    return hitAnswer(
      `根据 ${hits.map((node) => `《${node.name}》`).join('、')}，${hits[0].body}`,
      hits.map((node) => ({ id: node.id, name: node.name })),
    );
  }

  if (!visible.length) {
    return { text: EMPTY_SCOPE_TEXT, citations: [], note: EMPTY_SCOPE_NOTE, outcome: 'empty-scope' };
  }
  return { text: MISS_TEXT, citations: [], note: MISS_NOTE, outcome: 'miss' };
}

export function rewriteSuggestion(quote) {
  const body = String(quote || '').trim().replace(/。(?=\S)/g, '。\n');
  return {
    text: `${REWRITE_PREFIX}\n${body}\n\n可继续补充目标语气、篇幅和使用场景。`,
    citations: [],
    note: HIT_ALL_NOTE,
    outcome: 'hit',
  };
}
