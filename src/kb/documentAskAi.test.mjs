import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DOC_DRAWER_MISS_TEXT,
  FAQ_CAPSULES,
  FAQ_CAPSULE_ANSWERS,
  FAQ_ELECTRONIC_INVOICE_CARD,
  NOTE_CAPSULES,
  NOTE_CAPSULE_ANSWERS,
  NOTE_WITHDRAW_CARD,
  WRITING_CARD_MISS_TEXT,
  capsulesForDocument,
  documentDrawerAnswer,
  drawerReplyPhase,
  insertAfterSelectedText,
  replaceSelectedText,
  writingCardAnswer,
  writingCardPhase,
} from './documentAskAi.js';

const faq = { id: 'doc-faq', name: '报销需要哪些材料', body: '差旅报销需要发票、行程单和部门负责人确认。市内交通只保留电子发票。' };
const note = { id: 'doc-note', name: '本周要整理的口径', body: '进入组织库后原件不能移回个人库。协作前先整理个人资料。' };
const other = { id: 'doc-other', name: '会议室预约说明', body: '预约会议室需要提前一天提交。当天取消请通知管理员。' };

test('五条胶囊按文档写死，其他文档不复用报销那五条', () => {
  assert.deepEqual(capsulesForDocument(faq), FAQ_CAPSULES);
  assert.deepEqual(capsulesForDocument(note), NOTE_CAPSULES);
  const generated = capsulesForDocument(other);
  assert.equal(generated.length, 5);
  assert.equal(generated.some((item) => FAQ_CAPSULES.includes(item)), false);
  assert.equal(generated.some((item) => item.includes('会议室') || item.includes('预约') || item.includes('会议室预约说明')), true);
});

test('文档抽屉有结果无结果样例与禁止换范围文案', () => {
  const hit = documentDrawerAnswer('差旅报销需要准备哪些材料？', faq);
  assert.equal(hit.outcome, 'hit');
  assert.equal(hit.text, FAQ_CAPSULE_ANSWERS['差旅报销需要准备哪些材料']);
  assert.equal(hit.note, '已引用 报销需要哪些材料');
  assert.equal(hit.step2Note, '已从当前文档找到相关说明');
  assert.deepEqual(hit.citations, [{ id: 'doc-faq', name: '报销需要哪些材料' }]);

  const summary = documentDrawerAnswer('请总结这篇文档', faq);
  assert.match(summary.text, /主要说明报销要准备哪些材料/);

  const noteHit = documentDrawerAnswer('进入组织库后原件还能移回个人库吗？', note);
  assert.equal(noteHit.text, NOTE_CAPSULE_ANSWERS['进入组织库后原件还能移回个人库吗']);

  const miss = documentDrawerAnswer('今天午餐吃什么', faq);
  assert.equal(miss.outcome, 'miss');
  assert.equal(miss.text, DOC_DRAWER_MISS_TEXT);
  assert.equal(miss.citations.length, 0);
  assert.equal(miss.text.includes('@'), false);
  assert.equal(miss.text.includes('指定一个知识库'), false);
  assert.equal(miss.text.includes('扩大范围'), false);
});

test('写作卡片样例与替换插入按选区改正文', () => {
  const hit = writingCardAnswer('这段是什么意思？', '电子发票', faq);
  assert.equal(hit.text, FAQ_ELECTRONIC_INVOICE_CARD);
  const miss = writingCardAnswer('这段和差旅住宿补贴怎么算？', '电子发票', faq);
  assert.equal(miss.text, WRITING_CARD_MISS_TEXT);
  const withdraw = writingCardAnswer('改了之后还能撤回吗？', '进入组织库后原件不能移回个人库', note);
  assert.equal(withdraw.text, NOTE_WITHDRAW_CARD);

  const replaced = replaceSelectedText('市内交通只保留电子发票即可。', '电子发票', '电子凭证');
  assert.equal(replaced.ok, true);
  assert.equal(replaced.body, '市内交通只保留电子凭证即可。');
  const inserted = insertAfterSelectedText('市内交通只保留电子发票即可。', '电子发票', '（说明）');
  assert.equal(inserted.body, '市内交通只保留电子发票（说明）即可。');
});

test('结构化回复与卡片节奏在减少动效时直接到完成态', () => {
  const start = 1_000;
  const early = drawerReplyPhase(start, start + 100, false);
  assert.deepEqual(early.steps, ['active', 'pending', 'pending']);
  assert.equal(early.showAnswer, false);
  const mid = drawerReplyPhase(start, start + 1200, false);
  assert.deepEqual(mid.steps, ['done', 'done', 'active']);
  const done = drawerReplyPhase(start, start + 2000, false);
  assert.equal(done.showAnswer, true);
  assert.equal(done.showChips, true);
  const reduced = drawerReplyPhase(start, start, true);
  assert.deepEqual(reduced.steps, ['done', 'done', 'done']);
  assert.equal(reduced.showAnswer, true);
  assert.equal(writingCardPhase(start, start + 100, false), 'generating');
  assert.equal(writingCardPhase(start, start, true), 'done');
});
