import { planAgentTurn, rewriteArchiveDraft, rewriteSuggestRevise, rewriteSuggestMerge, rewriteSuggestSplit } from './agentPlanner.js';
import { applyAgentAction } from './agentApply.js';

export function agentDelay(min = 400, max = 900) {
  const override = globalThis.__AGENT_TOOL_MS;
  if (Number.isFinite(override)) return override;
  return min + Math.floor(Math.random() * (max - min + 1));
}

export function buildAgentMessage({ question, knowledge, attachments, plan, extras = {} }) {
  return {
    id: `ask-turn-${Date.now()}`,
    question,
    knowledge: knowledge || [],
    attachments: attachments || [],
    status: 'generating',
    answer: {
      text: plan.body || '',
      citations: [],
      note: plan.brandNote || '',
      outcome: 'agent',
    },
    agent: {
      ...plan,
      tools: (plan.tools || []).map((tool) => ({
        ...tool,
        finalStatus: tool.status || 'success',
        status: 'queued',
        elapsed: '',
      })),
      animated: false,
    },
    ...extras,
  };
}

export function markToolsRunning(agent, index) {
  const tools = (agent.tools || []).map((tool, i) => {
    if (i < index) return { ...tool, status: tool.status === 'failed' ? 'failed' : (tool.status === 'needs-confirm' ? 'needs-confirm' : 'success'), elapsed: tool.elapsed || '0.6s' };
    if (i === index) return { ...tool, status: 'running', summary: tool.summary?.startsWith('正在') ? tool.summary : `正在${tool.name}…` };
    return { ...tool, status: 'queued' };
  });
  return { ...agent, tools, brandNote: '正在执行库内操作' };
}

export function markToolFinished(agent, index, finalTool) {
  const tools = (agent.tools || []).map((tool, i) => {
    if (i === index) return { ...finalTool, elapsed: finalTool.elapsed || '0.7s' };
    return tool;
  });
  const pending = tools.some((tool) => tool.status === 'needs-confirm');
  const failed = tools.some((tool) => tool.status === 'failed');
  let brandNote = agent.brandNote;
  if (failed && index === tools.length - 1) brandNote = '未能完成操作';
  else if (pending && index === tools.length - 1) brandNote = '等待你确认';
  else if (index === tools.length - 1) brandNote = agent.brandNote || '已完成检索与读取';
  return { ...agent, tools, brandNote };
}

export function finalizeAgentMessage(message) {
  const agent = message.agent || {};
  return {
    ...message,
    status: 'ready',
    answer: {
      ...(message.answer || {}),
      text: agent.body || message.answer?.text || '',
      note: agent.brandNote || message.answer?.note || '',
    },
    agent: { ...agent, animated: true },
  };
}

export function planAndBuildTurn(state, userId, question, knowledge, attachments, extras) {
  const plan = planAgentTurn(state, userId, question, knowledge);
  return buildAgentMessage({ question, knowledge, attachments, plan, extras });
}

export { planAgentTurn, rewriteArchiveDraft, rewriteSuggestRevise, rewriteSuggestMerge, rewriteSuggestSplit, applyAgentAction };
