import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedHistory } from './askHistory.js';
import {
  AGENT_MODE_PLACEHOLDER,
  COMPETE_SKILL,
  CONFIRM_DEMO_QUESTION,
  CONFIRM_INTRO,
  HANDBOOK_LIBRARY,
  PERSONAL_LIBRARY,
  PRESET_FILE,
  PRESET_IMAGE,
  QA_MODE_PLACEHOLDER,
  REQUIRED_SEED_TITLES,
  beginRegenerateMessage,
  buildGeneratedTurn,
  canSubmitConfirm,
  changeConfirmName,
  confirmFollowupText,
  copyAnswerText,
  createConfirmState,
  finalizeGeneratedMessage,
  selectConfirmOption,
  shouldShowConfirmCard,
  submitConfirm,
} from './askAiFollowups.js';

const now = Date.UTC(2026, 10, 27, 2, 0, 0);

test('Agent 占位文案与问答模式对齐，不再提及调用技能', () => {
  assert.equal(AGENT_MODE_PLACEHOLDER, '输入问题；“@”指定知识库');
  assert.equal(QA_MODE_PLACEHOLDER, '输入问题；“@”指定知识库');
  assert.equal(AGENT_MODE_PLACEHOLDER, QA_MODE_PLACEHOLDER);
  assert.equal(AGENT_MODE_PLACEHOLDER.endsWith('知识库'), true);
});

test('演示文案或历史标题即可出确认卡片，不再依赖技能', () => {
  assert.equal(shouldShowConfirmCard({ question: CONFIRM_DEMO_QUESTION }), true);
  assert.equal(shouldShowConfirmCard({ question: '帮我做竞品分析' }), true);
  assert.equal(shouldShowConfirmCard({ question: '按这个库里的材料做分析' }), false);
  assert.equal(shouldShowConfirmCard({ knowledge: [HANDBOOK_LIBRARY], question: '按这个库里的材料做分析' }), false);
  assert.equal(shouldShowConfirmCard({ question: '报销需要哪些材料' }), false);
  assert.equal(shouldShowConfirmCard({ question: '竞品分析需要关注哪些维度？' }), false);
});

test('确认卡片走通未选禁用、选填名称与完整框架', () => {
  let confirm = createConfirmState();
  assert.equal(canSubmitConfirm(confirm), false);
  confirm = selectConfirmOption(confirm, 'q1', 'q1-a');
  assert.equal(canSubmitConfirm(confirm), false);
  confirm = changeConfirmName(confirm, 'q1', '知引');
  confirm = selectConfirmOption(confirm, 'q2', 'q2-a');
  assert.equal(canSubmitConfirm(confirm), true);
  confirm = submitConfirm(confirm);
  assert.equal(confirm.submitted, true);
  assert.match(confirm.followup, /已收到你的确认：分析对象是我自己的产品\/方案，名称是「知引」，用途是做决策。/);
  assert.match(confirm.followup, /下面是一份可以继续细化的分析框架：/);
  assert.match(confirm.followup, /1\. 分析范围：/);
  assert.match(confirm.followup, /2\. 对比维度：/);
  assert.match(confirm.followup, /3\. 资料收集：/);
  assert.match(confirm.followup, /4\. 结论与建议：/);
  assert.match(confirm.followup, /你可以直接指出要先补哪一块/);
  assert.equal(confirm.followup.includes('下面先给出一个可继续细化的分析框架。'), false);
  assert.equal(confirmFollowupText(confirm), confirm.followup);
  assert.equal(canSubmitConfirm(confirm), false);
  let unnamed = selectConfirmOption(createConfirmState(), 'q1', 'q1-c');
  unnamed = selectConfirmOption(unnamed, 'q2', 'q2-e');
  unnamed = submitConfirm(unnamed);
  assert.match(unnamed.followup, /分析对象是某个地区\/市场的竞争格局，用途是先全面看看。/);
  assert.equal(unnamed.followup.includes('名称是'), false);
});

test('重新回答会清掉确认选择和续写，复制文本包含已选选项', () => {
  let confirm = selectConfirmOption(createConfirmState(), 'q1', 'q1-c');
  confirm = selectConfirmOption(confirm, 'q2', 'q2-a');
  confirm = submitConfirm(confirm);
  const message = {
    question: CONFIRM_DEMO_QUESTION,
    skills: [COMPETE_SKILL],
    answer: { text: CONFIRM_INTRO, citations: [] },
    confirm,
    status: 'ready',
  };
  const copied = copyAnswerText(message, CONFIRM_INTRO);
  assert.match(copied, /为明确分析目标/);
  assert.equal(copied.includes('先加载竞品分析技能'), false);
  assert.match(copied, /这次想分析的对象是什么？/);
  assert.match(copied, /C\. 某个地区\/市场的竞争格局/);
  assert.match(copied, /A\. 做决策/);
  assert.match(copied, /已收到你的确认/);
  const pending = beginRegenerateMessage(message);
  assert.equal(pending.status, 'regenerating');
  assert.equal(pending.confirm.submitted, false);
  assert.equal(pending.confirm.followup, '');
  assert.equal(pending.confirm.answers.q1, '');
  assert.equal(pending.answer.text, '');
  const done = finalizeGeneratedMessage(pending);
  assert.equal(done.status, 'ready');
  assert.equal(done.answer.text, CONFIRM_INTRO);
  assert.equal(done.confirm.submitted, false);
});

test('普通回复重新生成会在原答案上加上（重新生成）标记', () => {
  const message = { question: '报销需要哪些材料', skills: [], answer: { text: '模拟回答：差旅报销需要发票。', citations: [] }, confirm: null, status: 'ready' };
  const pending = beginRegenerateMessage(message);
  const done = finalizeGeneratedMessage(pending);
  assert.match(done.answer.text, /（重新生成）/);
  assert.equal(done.answer.text.startsWith('模拟回答：'), false);
  assert.match(done.answer.text, /^差旅报销需要发票。/);
  assert.equal(done.confirm, null);
});

test('5.5 预置会话覆盖五类及两种组合，且只有竞品分析演示带确认卡片', () => {
  const items = createSeedHistory(now);
  const byTitle = Object.fromEntries(items.map((item) => [item.title, item]));
  assert.equal(REQUIRED_SEED_TITLES.every((title) => byTitle[title]), true);
  const reimburse = byTitle['报销需要哪些材料？'].messages[0];
  assert.equal(reimburse.skills.length, 0);
  assert.equal(reimburse.knowledge.length, 0);
  assert.equal((reimburse.attachments || []).length, 0);
  assert.equal(reimburse.confirm, null);
  const personal = byTitle['个人知识库里有哪些文件？'].messages[0];
  assert.deepEqual(personal.knowledge.map((item) => item.name), [PERSONAL_LIBRARY.name]);
  const compete = byTitle['帮我用竞品分析的方式分析一下'].messages[0];
  assert.deepEqual(compete.skills || [], []);
  assert.equal(compete.question, CONFIRM_DEMO_QUESTION);
  assert.equal(compete.confirm.submitted, false);
  assert.equal(shouldShowConfirmCard(compete), true);
  const invoice = byTitle['看看这张图里的发票能不能报'].messages[0];
  assert.equal(invoice.attachments[0].name, PRESET_IMAGE.name);
  assert.equal(invoice.attachments[0].kind, 'image');
  const file = byTitle['先看这份材料'].messages[0];
  assert.equal(file.attachments[0].name, PRESET_FILE.name);
  assert.equal(file.attachments[0].sizeLabel, '1.2 MB');
  const comboShot = byTitle['结合知识库和这张图，帮我看看授权说明'].messages[0];
  assert.equal(comboShot.knowledge[0].name, '产品手册库');
  assert.equal(comboShot.attachments[0].kind, 'image');
  const comboSkill = byTitle['按这个库里的材料做分析'].messages[0];
  assert.deepEqual(comboSkill.skills || [], []);
  assert.equal(comboSkill.knowledge[0].name, '产品手册库');
  assert.equal(comboSkill.confirm, null);
  assert.equal(shouldShowConfirmCard(comboSkill), false);
});

test('现场发送构建的回合先进入生成中，确认卡片内容不提前露出', () => {
  const turn = buildGeneratedTurn({
    question: CONFIRM_DEMO_QUESTION,
    answer: { text: 'should not flash', citations: [] },
  });
  assert.equal(turn.status, 'generating');
  assert.equal(turn.answer.text, '');
  assert.equal(turn.pendingAnswer.text, CONFIRM_INTRO);
  const ready = finalizeGeneratedMessage(turn);
  assert.equal(ready.status, 'ready');
  assert.equal(ready.answer.text, CONFIRM_INTRO);
  assert.equal(ready.confirm.submitted, false);
  assert.equal(ready.pendingAnswer, undefined);
});
