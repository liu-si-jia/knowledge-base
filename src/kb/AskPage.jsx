import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowClockwise, ArrowUp, Brain, CaretDoubleLeft, CaretDoubleRight, CaretDown, CaretUp,
  ChartBar, Check, Clock, Copy, FileText, Folder, Globe, Image as ImageIcon, ListChecks, Microphone,
  Paperclip, PencilSimple, Plus, Robot, Square, Users, X,
} from '@phosphor-icons/react';
import { can, nodeRole, visibleSpaces } from './store.js';
import { ASK_DISCLAIMER } from './askAiAnswers.js';
import { createSeedHistory, loadAskSessions, renameHistory, saveAskSessions, upsertHistory } from './askHistory.js';
import {
  AGENT_MODE, AGENT_MODE_HINT, ASK_MODELS, ASK_PROMPT_BATCHES, ASK_TOOL_LABELS, DEFAULT_ASK_MODEL_ID,
  QA_MODE, QA_MODE_HINT, RECORDING_TRANSCRIPT,
  attachmentsAfterModeChange, availableKnowledgeSelection, formatConversationTime, formatRecordTime,
  isImageAttachment, knowledgeLabel, knowledgePoolFromSelection, modelById, nextPromptBatch,
  selectionKey, toggleKnowledgeSelection, waveformBarCount, waveformBarStyle,
} from './askComposer.js';
import {
  AGENT_MODE_PLACEHOLDER, ASK_COPIED_MS, CONFIRM_HEAD, CONFIRM_QUESTIONS, CONFIRM_TITLE,
  PRESET_FILE, PRESET_IMAGE, QA_MODE_PLACEHOLDER, askGenerateDelay, attachmentPreview,
  beginRegenerateMessage, buildGeneratedTurn, canSubmitConfirm, changeConfirmName,
  copyAnswerText, finalizeGeneratedMessage, optionAllowsName, optionsForQuestion, selectConfirmOption,
  snapshotAttachments, submitConfirm, toggleConfirmExpanded,
  userMessageHasBlocks,
} from './askAiFollowups.js';
import {
  agentDelay, applyAgentAction, finalizeAgentMessage, markToolFinished, markToolsRunning,
  planAndBuildTurn, rewriteSuggestRevise, rewriteArchiveDraft, rewriteSuggestMerge, rewriteSuggestSplit,
} from './agentTurnRuntime.js';
import {
  AgentClarify, AgentConflictCard, AgentDedupPanel, AgentDocSegments, AgentListResult,
  AgentModifyResult, AgentOpConfirm, AgentPreviewBlock, AgentSearchResult,
  AgentSuggestCreate, AgentSuggestRevise, AgentSuggestMerge, AgentSuggestSplit, AgentToolRail,
} from './AgentTurnPanels.jsx';
import AskHistoryPanel from './AskHistoryPanel.jsx';
import AskKnowledgePicker from './AskKnowledgePicker.jsx';
import ContentIcon from './ContentIcon.jsx';
import { LibraryIcon } from './libraryIcons.jsx';
import { publicAsset } from '../publicAsset.js';
import './askAi.css';
import './agentTools.css';

const PROMPT_ICONS = {
  file: FileText,
  write: PencilSimple,
  chart: ChartBar,
  notes: ListChecks,
  folder: Folder,
  preview: FileText,
  todos: ListChecks,
  grant: Users,
};

export default function AskPage({ state, userId, onOpen, mockAnswer, answerAllowed, update }) {
  const spaces = visibleSpaces(state, userId);
  const initialSession = useRef(null);
  if (initialSession.current === null) {
    initialSession.current = loadAskSessions() || { history: createSeedHistory(), activeId: '', promptBatch: 0 };
  }
  const [message, setMessage] = useState('');
  const [messages, setMessages] = useState(() => {
    const saved = initialSession.current;
    const current = saved.history.find((item) => item.id === saved.activeId);
    return current?.messages ? current.messages.map((item) => ({ ...item })) : [];
  });
  const [knowledge, setKnowledge] = useState([]);
  const availableKnowledge = spaces.map((space) => space.id).join('|');
  useEffect(() => {
    setKnowledge((items) => availableKnowledgeSelection(state, userId, items));
  }, [availableKnowledge, userId]);
  const [webSearch, setWebSearch] = useState(false);
  const [deepThink, setDeepThink] = useState(false);
  const [recording, setRecording] = useState('idle');
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [attachments, setAttachments] = useState([]);
  const [picker, setPicker] = useState('');
  const [mode, setMode] = useState(QA_MODE);
  const [modelId, setModelId] = useState(DEFAULT_ASK_MODEL_ID);
  const [promptBatch, setPromptBatch] = useState(() => initialSession.current.promptBatch || 0);
  const composerInputRef = useRef(null);
  const pendingComposerFocus = useRef(false);
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [focusHistory, setFocusHistory] = useState(0);
  const [history, setHistory] = useState(() => initialSession.current.history);
  const [activeId, setActiveId] = useState(() => initialSession.current.activeId || '');
  const [notice, setNotice] = useState('');
  const [copiedId, setCopiedId] = useState('');
  const pool = knowledgePoolFromSelection(state, userId, knowledge);
  const generateTimers = useRef([]);
  const copiedTimer = useRef(0);
  const activeIdRef = useRef(activeId);
  activeIdRef.current = activeId;
  const historyRef = useRef(history);
  historyRef.current = history;
  const threadRef = useRef(null);
  const last = messages[messages.length - 1];
  const threadScrollKey = `${activeId}:${messages.length}:${last?.status || ''}:${last?.confirm ? '1' : '0'}:${last?.confirm?.submitted ? '1' : '0'}:${last?.confirm?.followup ? '1' : '0'}`;
  useLayoutEffect(() => {
    const thread = threadRef.current;
    if (!thread || !messages.length) return undefined;
    const lastTurn = messages[messages.length - 1];
    if (lastTurn?.confirm && !lastTurn.confirm.submitted) {
      thread.scrollTop = 0;
      return undefined;
    }
    const target = thread.querySelector('.ai-confirm-followup') || thread.querySelector('.ai-turn:last-of-type');
    if (target?.scrollIntoView) target.scrollIntoView({ block: 'start', inline: 'nearest', behavior: 'auto' });
    else thread.scrollTop = thread.scrollHeight;
    return undefined;
  }, [threadScrollKey]);

  useEffect(() => {
    saveAskSessions({ history, activeId, promptBatch });
  }, [history, activeId, promptBatch]);

  useEffect(() => {
    if (recording !== 'recording') return undefined;
    const timer = window.setInterval(() => setRecordSeconds((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [recording]);

  const attachmentsRef = useRef(attachments);
  attachmentsRef.current = attachments;
  useEffect(() => () => {
    attachmentsRef.current.forEach((item) => { if (item.preview && item.preview.startsWith('blob:')) URL.revokeObjectURL(item.preview); });
    generateTimers.current.forEach((timer) => window.clearTimeout(timer));
    if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
  }, []);

  const persistThread = (nextMessages, conversation = {}) => {
    const conversationId = conversation.id || activeIdRef.current;
    setMessages(nextMessages);
    if (!conversationId) return conversationId;
    const title = conversation.title || historyRef.current.find((item) => item.id === conversationId)?.title || nextMessages[0]?.question;
    setHistory((current) => upsertHistory(current, { id: conversationId, title, messages: nextMessages }));
    return conversationId;
  };

  const scheduleFinalize = (turnId, conversationId, title) => {
    const timer = window.setTimeout(() => {
      setMessages((current) => {
        const next = current.map((item) => (item.id === turnId ? finalizeGeneratedMessage(item) : item));
        persistThread(next, { id: conversationId, title });
        return next;
      });
    }, askGenerateDelay());
    generateTimers.current.push(timer);
  };

  const resetComposerDraft = () => {
    setMessage('');
    setPicker('');
    setKnowledge([]);
    setAttachments((current) => {
      current.forEach((item) => { if (item.preview && item.preview.startsWith('blob:')) URL.revokeObjectURL(item.preview); });
      return [];
    });
    setRecording('idle');
    setRecordSeconds(0);
  };

  const startNew = () => {
    setMessages([]);
    setActiveId('');
    resetComposerDraft();
  };

  const scheduleAgentAnimation = (turnId, conversationId, title, planTools) => {
    const tools = (planTools || []).filter(Boolean).map((tool) => ({ ...tool }));
    const finish = (item) => {
      const settled = tools.map((tool) => {
        const status = tool.finalStatus || tool.status || 'success';
        return { ...tool, status, elapsed: tool.elapsed || '0.5s' };
      });
      const failed = settled.some((tool) => tool.status === 'failed');
      const pending = settled.some((tool) => tool.status === 'needs-confirm');
      const brandNote = failed ? '未能完成操作' : (pending ? '等待你确认' : '已完成检索与读取');
      return finalizeAgentMessage({
        ...item,
        agent: {
          ...item.agent,
          tools: settled,
          brandNote,
          animated: true,
          body: item.agent?.body,
        },
      });
    };
    if (!tools.length) {
      const timer = window.setTimeout(() => {
        setMessages((current) => {
          const next = current.map((item) => (item.id === turnId ? finalizeAgentMessage(item) : item));
          persistThread(next, { id: conversationId, title });
          return next;
        });
      }, agentDelay(200, 400));
      generateTimers.current.push(timer);
      return;
    }
    // Show running state, then settle all tools — avoids index races under Strict Mode.
    setMessages((current) => {
      const next = current.map((item) => {
        if (item.id !== turnId) return item;
        return {
          ...item,
          status: 'generating',
          agent: {
            ...item.agent,
            brandNote: '正在执行库内操作',
            tools: tools.map((tool) => ({ ...tool, status: 'running', summary: `正在${tool.name}…` })),
          },
        };
      });
      persistThread(next, { id: conversationId, title });
      return next;
    });
    const timer = window.setTimeout(() => {
      setMessages((current) => {
        const next = current.map((item) => {
          if (item.id !== turnId) return item;
          return finish(item);
        });
        persistThread(next, { id: conversationId, title });
        return next;
      });
    }, agentDelay(400, 900));
    generateTimers.current.push(timer);
  };

  const submit = (given) => {
    const question = (given ?? message).replace(/@$/, '').trim();
    if (!question) return;
    const usedKnowledge = [...knowledge];
    const usedAttachments = snapshotAttachments(attachments);
    const extras = {
      webSearch: mode === QA_MODE && webSearch,
      deepThink,
      modelId,
      mode,
    };
    let turn;
    if (mode === AGENT_MODE) {
      turn = planAndBuildTurn(state, userId, question, usedKnowledge, usedAttachments, extras);
    } else {
      const answer = mockAnswer(state, userId, pool, question);
      turn = {
        id: `ask-turn-${Date.now()}`,
        ...buildGeneratedTurn({
          question,
          knowledge: usedKnowledge,
          attachments: usedAttachments,
          answer,
          extras,
        }),
      };
    }
    const nextMessages = [...messages, turn];
    const conversationId = activeId || `ask-live-${turn.id}`;
    const title = messages.length ? (history.find((item) => item.id === conversationId)?.title || question) : question;
    persistThread(nextMessages, { id: conversationId, title });
    setActiveId(conversationId);
    setMessage('');
    setPicker('');
    setKnowledge([]);
    setAttachments([]);
    setRecording('idle');
    setRecordSeconds(0);
    if (mode === AGENT_MODE) {
      const auto = turn.agent?.autoApply;
      if (auto && typeof update === 'function') {
        try { update((current) => applyAgentAction(current, userId, auto).state); } catch { /* prototype */ }
      }
      scheduleAgentAnimation(turn.id, conversationId, title, turn.agent?.tools || []);
    } else {
      scheduleFinalize(turn.id, conversationId, title);
    }
  };

  const runAgentPayload = (turnId, payload, patchAgent) => {
    if (typeof update !== 'function') {
      setNotice('当前无法写回知识库状态');
      return;
    }
    patchMessage(turnId, (item) => ({ ...item, agent: { ...item.agent, busy: true } }));
    window.setTimeout(() => {
      let result;
      try {
        update((current) => {
          result = applyAgentAction(current, userId, payload);
          return result.state;
        });
        patchMessage(turnId, (item) => {
          const agent = patchAgent ? patchAgent(item.agent || {}, result) : {
            ...(item.agent || {}),
            busy: false,
            preview: item.agent?.preview ? { ...item.agent.preview, status: 'done' } : item.agent?.preview,
            opConfirm: item.agent?.opConfirm ? { ...item.agent.opConfirm, status: 'done' } : item.agent?.opConfirm,
            success: { text: result.message, nodeId: result.nodeId || result.node?.id },
            brandNote: result.message?.includes('删除') || result.message?.includes('拒绝') ? item.agent?.brandNote : '已写入个人知识库',
          };
          return {
            ...item,
            agent: { ...agent, busy: false },
            answer: { ...(item.answer || {}), note: agent.brandNote || item.answer?.note, text: result.message || item.answer?.text },
          };
        });
        setNotice(result.message);
      } catch (error) {
        const message = error.message || '操作失败';
        patchMessage(turnId, (item) => {
          const agent = { ...(item.agent || {}), busy: false };
          if (agent.suggestMerge?.status === 'open') agent.suggestMerge = { ...agent.suggestMerge, error: message };
          if (agent.suggestSplit?.status === 'open') agent.suggestSplit = { ...agent.suggestSplit, error: message };
          return { ...item, agent };
        });
        setNotice(message);
      }
    }, agentDelay(400, 800));
  };

  const regenerate = (turnId) => {
    setCopiedId('');
    const conversationId = activeIdRef.current;
    const title = historyRef.current.find((item) => item.id === conversationId)?.title;
    setMessages((current) => {
      const next = current.map((item) => (item.id === turnId ? beginRegenerateMessage(item) : item));
      persistThread(next, { id: conversationId, title });
      scheduleFinalize(turnId, conversationId, title);
      return next;
    });
  };

  const patchMessage = (turnId, mapper) => {
    const conversationId = activeIdRef.current;
    const title = historyRef.current.find((item) => item.id === conversationId)?.title;
    setMessages((current) => {
      const next = current.map((item) => (item.id === turnId ? mapper(item) : item));
      persistThread(next, { id: conversationId, title });
      return next;
    });
  };

  const copyMessage = async (item, visibleText) => {
    const text = copyAnswerText(item, visibleText);
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
    } catch {
      // Prototype: still show success feedback even if the clipboard API is unavailable.
    }
    setCopiedId(item.id);
    if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
    copiedTimer.current = window.setTimeout(() => {
      setCopiedId((current) => (current === item.id ? '' : current));
    }, ASK_COPIED_MS);
  };

  const openHistory = (item) => {
    setActiveId(item.id);
    setMessages(item.messages || []);
    resetComposerDraft();
    setDrawerOpen(true);
  };

  const chooseKnowledge = (item) => {
    if (!item || item.type === 'more') return;
    setKnowledge((current) => {
      const exists = current.some((entry) => selectionKey(entry) === selectionKey(item));
      return exists ? current : toggleKnowledgeSelection(current, item);
    });
    setPicker('');
    setMessage((current) => current.replace(/@[^\s]*$/, ''));
  };
  const onMessageChange = (value) => {
    setMessage(value);
    const trigger = value.match(/(@)[^\s]*$/)?.[1];
    if (trigger === '@') setPicker('knowledge');
    else if (picker === 'knowledge') setPicker('');
  };
  const startRecording = () => {
    setPicker('');
    setRecording('recording');
    setRecordSeconds(0);
  };
  const cancelRecording = () => {
    setRecording('idle');
    setRecordSeconds(0);
  };
  const stopRecording = () => setRecording('stopped');
  const sendRecording = () => submit(RECORDING_TRANSCRIPT);
  const applyPrompt = (text) => {
    setPicker('');
    setMessage(text);
    pendingComposerFocus.current = true;
  };
  useLayoutEffect(() => {
    if (!pendingComposerFocus.current) return;
    pendingComposerFocus.current = false;
    const field = composerInputRef.current;
    if (!field) return;
    field.focus();
    const end = field.value.length;
    field.setSelectionRange(end, end);
  }, [message]);
  const changeMode = (nextMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    setAttachments((current) => {
      const next = attachmentsAfterModeChange(nextMode, current);
      if (next !== current) current.filter((item) => !next.includes(item)).forEach((item) => { if (item.preview && item.preview.startsWith('blob:')) URL.revokeObjectURL(item.preview); });
      return next;
    });
    if (nextMode === QA_MODE && (picker === 'preset-image' || picker === 'preset-file')) {
      setPicker('');
    }
  };
  const addFiles = (files, kind) => {
    const incoming = [...files].map((file) => ({
      id: `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2, 7)}`,
      name: file.name,
      file,
      kind: kind || (isImageAttachment(file) ? 'image' : 'file'),
      preview: isImageAttachment(file) ? URL.createObjectURL(file) : '',
      size: file.size,
    }));
    if (incoming.length) setAttachments((current) => [...current, ...incoming]);
  };
  const addPreset = (preset) => {
    setAttachments((current) => [
      ...current,
      {
        ...preset,
        id: `${preset.id}-${Date.now()}`,
        preview: preset.src ? publicAsset(preset.src) : '',
      },
    ]);
    setPicker('');
  };
  const removeAttachment = (id) => {
    setAttachments((current) => {
      const target = current.find((item) => item.id === id);
      if (target?.preview && target.preview.startsWith('blob:')) URL.revokeObjectURL(target.preview);
      return current.filter((item) => item.id !== id);
    });
  };
  const openHistoryDrawer = () => {
    setDrawerOpen(true);
    setFocusHistory((value) => value + 1);
  };
  const activeConversation = history.find((item) => item.id === activeId);

  return (
    <section className={`knowledge-ai-workspace ai-workbench${messages.length ? ' has-thread' : ''}${drawerOpen ? ' has-drawer' : ''}`}>
      {drawerOpen && (
        <aside className="ai-session-drawer" aria-label="会话抽屉">
          <header className="ai-session-drawer-head">
            <strong>问 AI</strong>
            <HoverTip label="收起历史记录" placement="below">
              <button type="button" aria-label="收起历史记录" title="收起历史记录" onClick={() => setDrawerOpen(false)}><CaretDoubleLeft size={18} /></button>
            </HoverTip>
          </header>
          <button type="button" className="ai-session-new" onClick={startNew}>
            <Plus size={16} />新会话
          </button>
          <AskHistoryPanel
            variant="drawer"
            items={history}
            activeId={activeId}
            autoFocusSearch={focusHistory > 0}
            onOpen={openHistory}
            onRename={(id, title) => setHistory((current) => renameHistory(current, id, title))}
            onDelete={(id) => {
              setHistory((current) => current.filter((item) => item.id !== id));
              if (activeId === id) startNew();
            }}
          />
        </aside>
      )}
      <div className="ai-workbench-main">
        <header className="ai-workbench-header">
          {!drawerOpen && (
            <div className="ai-workbench-tools">
              <HoverTip label="展开历史记录" placement="below">
                <button type="button" aria-label="展开历史记录" title="展开历史记录" onClick={() => setDrawerOpen(true)}><CaretDoubleRight size={18} /></button>
              </HoverTip>
              <HoverTip label="展开历史记录" placement="below">
                <button type="button" aria-label="展开历史记录" title="展开历史记录" onClick={openHistoryDrawer}><Clock size={18} /></button>
              </HoverTip>
              <HoverTip label="新建会话" placement="below">
                <button type="button" aria-label="新建会话" title="新建会话" onClick={startNew}><Plus size={18} /></button>
              </HoverTip>
            </div>
          )}
          {!!messages.length && (
            <div className="ai-thread-heading">
              <h1 title={activeConversation?.title || messages[0]?.question || '会话'}>{activeConversation?.title || messages[0]?.question || '会话'}</h1>
              <time>{formatConversationTime(activeConversation?.updatedAt || Date.now())}</time>
            </div>
          )}
        </header>
        {!messages.length && (
          <div className="ai-welcome">
            <div className="greeting">
              <p>企业知识助手</p>
              <h2>今天想从哪里开始？</h2>
            </div>
            <div className="ai-prompt-cards">
              {ASK_PROMPT_BATCHES[promptBatch].map((card) => {
                const Icon = PROMPT_ICONS[card.icon] || FileText;
                return (
                  <button key={card.text} type="button" className={`ai-prompt-card tone-${card.tone}`} aria-label={card.text} onClick={() => applyPrompt(card.text)}>
                    <span className="ai-prompt-card-icon" aria-hidden="true"><Icon size={20} /></span>
                    <span className="ai-prompt-card-text">{card.text}</span>
                  </button>
                );
              })}
            </div>
            <button type="button" className="ai-prompt-refresh" aria-label="换一批推荐提问" onClick={() => setPromptBatch((current) => nextPromptBatch(current))}>
              <ArrowClockwise size={15} />换一换
            </button>
          </div>
        )}
        {!!messages.length && (
          <main ref={threadRef} className="ai-thread" aria-live="polite">
            {messages.map((item) => (
              <ThreadTurn
                key={item.id}
                item={item}
                state={state}
                userId={userId}
                onOpen={onOpen}
                answerAllowed={answerAllowed}
                copied={copiedId === item.id}
                onCopy={copyMessage}
                onRegenerate={regenerate}
                onConfirm={(mapper) => patchMessage(item.id, mapper)}
                onAgentPatch={(mapper) => patchMessage(item.id, mapper)}
                onAgentApply={(payload, patchAgent) => runAgentPayload(item.id, payload, patchAgent)}
                onAgentRewrite={(feedback) => {
                  patchMessage(item.id, (current) => {
                    const tools = [...(current.agent?.tools || [])];
                    tools.push({ id: 'rewrite-draft', name: '退回重写', summary: '正在重新生成…', status: 'running', elapsed: '' });
                    return { ...current, agent: { ...current.agent, busy: true, tools, brandNote: '正在执行库内操作' } };
                  });
                  window.setTimeout(() => {
                    patchMessage(item.id, (current) => {
                      const rewritten = rewriteSuggestRevise(current.agent?.suggestRevise || current.agent?.archive, feedback);
                      const tools = (current.agent?.tools || []).map((tool) => (
                        tool.id === 'rewrite-draft' && tool.status === 'running'
                          ? { ...tool, status: 'success', summary: '已覆盖同一草稿', elapsed: '1.0s' }
                          : tool
                      ));
                      return {
                        ...current,
                        agent: {
                          ...current.agent,
                          busy: false,
                          suggestRevise: rewritten,
                          archive: null,
                          tools,
                          brandNote: '等待你确认',
                          body: '已按你的意见重新生成，请再次确认。',
                        },
                        answer: { ...(current.answer || {}), text: '已按你的意见重新生成，请再次确认。', note: '等待你确认' },
                      };
                    });
                  }, agentDelay(800, 1400));
                }}
              />
            ))}
          </main>
        )}
        <AIComposer
          state={state}
          userId={userId}
          message={message}
          onMessageChange={onMessageChange}
          submit={submit}
          knowledge={knowledge}
          setKnowledge={setKnowledge}
          webSearch={webSearch}
          setWebSearch={setWebSearch}
          deepThink={deepThink}
          setDeepThink={setDeepThink}
          recording={recording}
          recordSeconds={recordSeconds}
          startRecording={startRecording}
          cancelRecording={cancelRecording}
          stopRecording={stopRecording}
          sendRecording={sendRecording}
          attachments={attachments}
          addFiles={addFiles}
          addPreset={addPreset}
          removeAttachment={removeAttachment}
          picker={picker}
          setPicker={setPicker}
          spaces={spaces}
          chooseKnowledge={chooseKnowledge}
          inputRef={composerInputRef}
          mode={mode}
          changeMode={changeMode}
          modelId={modelId}
          setModelId={setModelId}
        />
        <p className="knowledge-ai-disclaimer">{ASK_DISCLAIMER}</p>
        {notice && <div className="knowledge-product-toast" role="status">{notice}<button type="button" onClick={() => setNotice('')}>知道了</button></div>}
      </div>
    </section>
  );
}

function HoverTip({ label, placement = 'below', children }) {
  const [open, setOpen] = useState(false);
  return (
    <span
      className="ai-hover-anchor"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocusCapture={() => setOpen(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      {children}
      {open && label ? <span className={`ai-hover-tip is-${placement}`} role="tooltip">{label}</span> : null}
    </span>
  );
}

function UserBubble({ item, state }) {
  const images = (item.attachments || []).filter((entry) => entry.kind === 'image');
  const files = (item.attachments || []).filter((entry) => entry.kind !== 'image');
  const knowledge = item.knowledge || [];
  const rich = userMessageHasBlocks(item);
  const shownImages = images.length > 4 ? images.slice(0, 4) : images;
  const extra = images.length > 4 ? images.length - 4 : 0;
  return (
    <div className={`knowledge-ai-user${rich ? ' has-blocks' : ''}`}>
      {!!images.length && (
        <div className={`ai-user-images${images.length === 1 ? ' is-single' : ' is-grid'}`}>
          {shownImages.map((image, index) => {
            const src = attachmentPreview(image, publicAsset);
            const isLastOverflow = extra && index === shownImages.length - 1;
            return src ? (
              isLastOverflow ? (
                <span className="ai-user-more" key={image.id}>+{extra}</span>
              ) : (
                <img key={image.id} className={images.length === 1 ? undefined : 'ai-user-thumb'} src={src} alt={image.name || ''} />
              )
            ) : (
              <span className={images.length === 1 ? 'ai-user-thumb' : 'ai-user-thumb'} key={image.id} aria-label={image.name}><ImageIcon size={20} /></span>
            );
          })}
        </div>
      )}
      {!!files.length && (
        <div className="ai-user-files">
          {files.map((file) => (
            <div className="ai-user-file" key={file.id}>
              <span className="ai-user-file-icon" aria-hidden="true"><FileText size={16} /></span>
              <span>
                <strong>{file.name}</strong>
                {file.sizeLabel ? <small>{file.sizeLabel}</small> : null}
              </span>
            </div>
          ))}
        </div>
      )}
      {!!knowledge.length && (
        <div className="ai-user-chips">
          {knowledge.map((entry) => (
            <span className="ai-user-chip is-knowledge" key={selectionKey(entry)}>
              {entry.type === 'library'
                ? <LibraryIcon library={state.spaces.find((space) => space.id === entry.id)} size={14} />
                : <ContentIcon node={state.nodes.find((node) => node.id === entry.id) || { type: 'doc', name: entry.name }} size={14} />}
              <span>{knowledgeLabel(state, entry)}</span>
            </span>
          ))}
        </div>
      )}
      {item.question ? <p className="ai-user-text">{item.question}</p> : null}
    </div>
  );
}

function ThreadTurn({ item, state, userId, onOpen, answerAllowed, copied, onCopy, onRegenerate, onConfirm, onAgentPatch, onAgentApply, onAgentRewrite }) {
  const generating = item.status === 'generating' || item.status === 'regenerating';
  const allowed = !generating && answerAllowed(state, userId, item.answer);
  const agent = item.agent;
  const isAgent = item.mode === 'agent' || !!agent;
  const visibleText = generating && !agent?.animated && !agent?.tools?.some((tool) => tool && (tool.status === 'running' || tool.status === 'success' || tool.status === 'needs-confirm' || tool.status === 'failed'))
    ? ''
    : (allowed || isAgent ? (agent?.body || item.answer?.text) : '来源权限已变化，此回答暂不可查看。');
  const brandNote = isAgent
    ? (agent?.brandNote || item.answer?.note || '正在执行库内操作')
    : (item.knowledge?.length
      ? `已引用 ${item.knowledge.map((entry) => knowledgeLabel(state, entry)).join('、')}`
      : (item.answer?.note || '已检索全部可见知识'));

  const patchAgent = (partial) => onAgentPatch((current) => ({
    ...current,
    agent: { ...current.agent, ...partial },
  }));

  return (
    <article className="ai-turn">
      <UserBubble item={item} state={state} />
      <div className="ai-answer-card">
        <div className="answer-brand">
          <span><Robot size={18} /></span>
          <div>
            <strong>知识库助手</strong>
            <small className={isAgent ? 'agent-brand-note' : undefined}>
              {brandNote}
              {item.webSearch ? ' · 已开启联网搜索' : ''}
              {item.deepThink ? ' · 已开启深度思考' : ''}
            </small>
          </div>
        </div>
        {generating && !isAgent ? (
          <div className="ai-answer-pending">
            <span className="ai-answer-spinner" aria-hidden="true" />
            <span>{item.status === 'regenerating' ? '正在重新生成…' : '正在生成…'}</span>
          </div>
        ) : (
          <>
            {isAgent ? <AgentToolRail tools={agent?.tools || []} /> : null}
            {visibleText && !(agent?.docSegments) ? <p style={{ whiteSpace: 'pre-wrap' }}>{visibleText}</p> : null}
            {agent?.docSegments ? (
              <AgentDocSegments
                segments={agent.docSegments}
                onMore={() => patchAgent({ docSegments: { ...agent.docSegments, index: (agent.docSegments.index || 0) + 1 }, body: '已追加下一段。' })}
              />
            ) : null}
            {agent?.listResult ? <AgentListResult items={agent.listResult} /> : null}
            {agent?.searchResult ? <AgentSearchResult items={agent.searchResult} onOpen={onOpen} /> : null}
            {agent?.splitHint ? <div className="agent-split-hint">{agent.splitHint.message}</div> : null}
            {agent?.askTargetLibrary ? (
              <div className="agent-ask-library">
                <p>写入哪个个人知识库？</p>
                {(agent.askTargetLibrary.options || []).map((option) => (
                  <button
                    type="button"
                    key={option.id}
                    onClick={() => {
                      const nextCreate = {
                        status: 'open',
                        kind: 'new-file',
                        draftId: `draft-create-${Date.now()}`,
                        title: agent.askTargetLibrary.title || '对话沉淀说明',
                        typeLabel: '文档',
                        body: '根据对话整理的要点。\n\n一、背景\n二、结论',
                        expanded: false,
                        destination: { spaceId: option.id, parentId: '', pathLabel: `${option.name} / 全部` },
                        fileRevise: agent.askTargetLibrary.fileRevise || null,
                      };
                      patchAgent({
                        askTargetLibrary: null,
                        suggestCreate: nextCreate,
                        archive: null,
                        brandNote: '等待你确认',
                        body: '已选择目标个人库，请确认是否接受建议新增文件。',
                        tools: (agent.tools || []).map((tool) => (tool.id === 'propose-write' ? { ...tool, status: 'needs-confirm', summary: '建议新增文件待确认' } : tool)),
                      });
                    }}
                  >
                    {option.name}
                  </button>
                ))}
              </div>
            ) : null}
            {agent?.clarify ? (
              <AgentClarify
                clarify={agent.clarify}
                onPick={(candidate) => {
                  patchAgent({
                    clarify: null,
                    body: `已选择「${candidate.name}」，请确认是否删除。`,
                    brandNote: '等待你确认',
                    opConfirm: {
                      toolId: 'delete-nodes',
                      danger: true,
                      dangerText: '删除后将移入回收站，可在回收站恢复。',
                      title: `删除「${candidate.name}」？`,
                      items: [{ id: candidate.id, name: candidate.name }],
                      primaryLabel: '删除',
                      payload: { type: 'delete-nodes', nodeIds: [candidate.id] },
                    },
                    tools: [{ id: 'delete-nodes', name: '删除', summary: '待你确认', status: 'needs-confirm', elapsed: '0.5s' }],
                  });
                }}
              />
            ) : null}
            {agent?.conflictCard ? (
              <AgentConflictCard
                card={agent.conflictCard}
                onDelete={(item) => patchAgent({
                  conflictCard: {
                    ...agent.conflictCard,
                    handledIds: [...new Set([...(agent.conflictCard.handledIds || []), item.id])],
                  },
                  body: `请确认是否删除「${item.name}」。`,
                  brandNote: '等待你确认',
                  opConfirm: {
                    toolId: 'delete-nodes',
                    danger: true,
                    dangerText: '删除后将移入回收站，可在回收站恢复。',
                    title: `删除「${item.name}」？`,
                    items: [{ id: item.id, name: item.name }],
                    primaryLabel: '删除',
                    payload: { type: 'delete-nodes', nodeIds: [item.id] },
                  },
                  tools: [{ id: 'delete-nodes', name: '删除', summary: '待你确认', status: 'needs-confirm', elapsed: '0.5s' }],
                })}
                onRevise={(item) => patchAgent({
                  conflictCard: {
                    ...agent.conflictCard,
                    handledIds: [...new Set([...(agent.conflictCard.handledIds || []), item.id])],
                  },
                  brandNote: '等待你确认',
                  body: `已针对「${item.name}」生成修订建议。`,
                  suggestRevise: {
                    status: 'open',
                    draftId: `draft-revise-${item.id}`,
                    nodeId: item.id,
                    name: item.name,
                    changeNote: '根据冲突检测建议修订口径，消除矛盾或重复。',
                    body: '修订后的正文示例：结论前置，口径与组织库规则对齐。',
                    expanded: false,
                    feedbackOpen: false,
                    feedback: '',
                  },
                  tools: [{ id: 'propose-write', name: '提议写入', summary: '建议修订待确认', status: 'needs-confirm', elapsed: '0.5s' }],
                })}
              />
            ) : null}
            {agent?.preview ? (
              <AgentPreviewBlock
                preview={agent.preview}
                busy={!!agent.busy}
                state={state}
                userId={userId}
                onDestinationChange={(destination) => patchAgent({
                  preview: {
                    ...agent.preview,
                    destination,
                    payload: { ...(agent.preview.payload || {}), spaceId: destination.spaceId, parentId: destination.parentId || '' },
                  },
                })}
                onCancel={() => patchAgent({
                  preview: { ...agent.preview, status: 'cancelled' },
                  body: '已取消创建。',
                  brandNote: '未写入',
                })}
                onConfirm={() => onAgentApply({
                  ...(agent.preview.payload || {}),
                  spaceId: agent.preview.destination?.spaceId || agent.preview.payload?.spaceId,
                  parentId: agent.preview.destination?.parentId || agent.preview.payload?.parentId || '',
                }, (current) => ({
                  ...current,
                  preview: { ...current.preview, status: 'done' },
                  brandNote: '已写入个人知识库',
                }))}
              />
            ) : null}
            {agent?.opConfirm ? (
              <AgentOpConfirm
                card={agent.opConfirm}
                busy={!!agent.busy}
                state={state}
                userId={userId}
                onDestinationChange={(destination) => patchAgent({
                  opConfirm: {
                    ...agent.opConfirm,
                    destination,
                    payload: { ...(agent.opConfirm.payload || {}), spaceId: destination.spaceId, parentId: destination.parentId || '' },
                  },
                })}
                onCancel={() => patchAgent({
                  opConfirm: { ...agent.opConfirm, status: 'cancelled' },
                  body: '已取消操作。',
                  brandNote: '未写入',
                })}
                onConfirm={(payload) => onAgentApply(payload, (current, result) => ({
                  ...current,
                  opConfirm: { ...current.opConfirm, status: 'done' },
                  success: { text: result.message, nodeId: result.nodeId || result.node?.id },
                  brandNote: payload.type?.includes('delete') ? '已完成操作' : '已写入个人知识库',
                  body: result.message,
                }))}
              />
            ) : null}
            {agent?.suggestCreate ? (
              <AgentSuggestCreate
                card={agent.suggestCreate}
                state={state}
                userId={userId}
                busy={!!agent.busy}
                onOpen={onOpen}
                onChange={(partial) => patchAgent({ suggestCreate: { ...agent.suggestCreate, ...partial } })}
                onReject={() => patchAgent({
                  suggestCreate: { ...agent.suggestCreate, status: 'rejected' },
                  brandNote: '未写入',
                  body: (agent.suggestCreate.kind === 'into-file' || agent.suggestCreate.kind === 'content')
                    ? `你已拒绝在「${agent.suggestCreate.targetName || '目标文件'}」中新增内容。`
                    : `你已拒绝新增「${agent.suggestCreate.title || '未命名'}」。`,
                })}
                onAccept={() => onAgentApply({
                  type: 'accept-suggest-create',
                  kind: agent.suggestCreate.kind || 'new-file',
                  title: agent.suggestCreate.title,
                  body: agent.suggestCreate.body,
                  targetNodeId: agent.suggestCreate.targetNodeId,
                  targetSpaceId: agent.suggestCreate.destination?.spaceId,
                  parentId: agent.suggestCreate.destination?.parentId || '',
                  fileRevise: agent.suggestCreate.fileRevise,
                  anchor: agent.suggestCreate.anchor,
                  anchorFallback: agent.suggestCreate.anchorFallback,
                  insertAt: agent.suggestCreate.insertAt,
                }, (current, result) => ({
                  ...current,
                  suggestCreate: { ...current.suggestCreate, status: 'accepted', nodeId: result.nodeId },
                  brandNote: '已写入个人知识库',
                  body: result.message,
                  success: { text: result.message, nodeId: result.nodeId },
                }))}
              />
            ) : null}
                        {agent?.suggestMerge ? (
              <AgentSuggestMerge
                card={agent.suggestMerge}
                state={state}
                userId={userId}
                busy={!!agent.busy}
                onOpen={onOpen}
                onChange={(partial) => patchAgent({ suggestMerge: { ...agent.suggestMerge, ...partial, error: '' } })}
                onReject={() => patchAgent({
                  suggestMerge: { ...agent.suggestMerge, status: 'rejected', feedbackOpen: false },
                  brandNote: '未写入',
                  body: '你已拒绝本次合并。',
                })}
                onRegenerate={(feedback) => {
                  const rewritten = rewriteSuggestMerge(agent.suggestMerge, feedback, state);
                  patchAgent({
                    suggestMerge: rewritten,
                    brandNote: '等待你确认',
                    body: '已按你的意见重新生成合并稿，请再次确认。',
                    tools: [
                      ...(agent.tools || []).filter((tool) => tool.id !== 'rewrite-draft'),
                      { id: 'rewrite-draft', name: '退回重写', summary: '已覆盖同一稿', status: 'success', elapsed: '1.0s' },
                    ],
                  });
                }}
                onAccept={() => onAgentApply({
                  type: 'accept-suggest-merge',
                  mode: agent.suggestMerge.mode || 'create',
                  title: agent.suggestMerge.title,
                  body: agent.suggestMerge.body,
                  sourceIds: (agent.suggestMerge.sources || []).map((row) => row.id),
                  replaceNodeId: agent.suggestMerge.replaceNodeId,
                  trashOtherSources: !!agent.suggestMerge.trashOtherSources,
                  targetSpaceId: agent.suggestMerge.destination?.spaceId || agent.suggestMerge.lockSpaceId,
                  parentId: agent.suggestMerge.destination?.parentId || '',
                  pathLabel: agent.suggestMerge.destination?.pathLabel || '',
                }, (current, result) => ({
                  ...current,
                  suggestMerge: { ...current.suggestMerge, status: 'accepted', nodeId: result.nodeId, error: '' },
                  brandNote: '已写入个人知识库',
                  body: result.message,
                  success: { text: result.message, nodeId: result.nodeId },
                }))}
              />
            ) : null}
            {agent?.suggestSplit ? (
              <AgentSuggestSplit
                card={agent.suggestSplit}
                state={state}
                userId={userId}
                busy={!!agent.busy}
                onOpen={onOpen}
                onChange={(partial) => patchAgent({ suggestSplit: { ...agent.suggestSplit, ...partial, error: '' } })}
                onReject={() => patchAgent({
                  suggestSplit: { ...agent.suggestSplit, status: 'rejected', feedbackOpen: false },
                  brandNote: '未写入',
                  body: '你已拒绝本次拆分。',
                })}
                onRegenerate={(feedback) => {
                  const rewritten = rewriteSuggestSplit(agent.suggestSplit, feedback);
                  patchAgent({
                    suggestSplit: rewritten,
                    brandNote: '等待你确认',
                    body: '已按你的意见重新生成拆分结果，请再次确认。',
                    tools: [
                      ...(agent.tools || []).filter((tool) => tool.id !== 'rewrite-draft'),
                      { id: 'rewrite-draft', name: '退回重写', summary: '已覆盖同一稿', status: 'success', elapsed: '1.0s' },
                    ],
                  });
                }}
                onAccept={() => onAgentApply({
                  type: 'accept-suggest-split',
                  sourceId: agent.suggestSplit.sourceId,
                  parts: (agent.suggestSplit.parts || []).filter((part) => part.selected !== false),
                  trashSource: !!agent.suggestSplit.trashSource,
                  targetSpaceId: agent.suggestSplit.destination?.spaceId || agent.suggestSplit.lockSpaceId,
                  parentId: agent.suggestSplit.destination?.parentId || '',
                  pathLabel: agent.suggestSplit.destination?.pathLabel || '',
                }, (current, result) => ({
                  ...current,
                  suggestSplit: { ...current.suggestSplit, status: 'accepted', nodeIds: result.nodeIds || [], error: '' },
                  brandNote: '已写入个人知识库',
                  body: result.message,
                  success: { text: result.message, nodeIds: result.nodeIds },
                }))}
              />
            ) : null}
            {agent?.suggestRevise ? (
              <AgentSuggestRevise
                card={agent.suggestRevise}
                busy={!!agent.busy}
                onChange={(partial) => patchAgent({ suggestRevise: { ...agent.suggestRevise, ...partial } })}
                onReject={() => patchAgent({
                  suggestRevise: { ...agent.suggestRevise, status: 'rejected', feedbackOpen: false },
                  brandNote: '未写入',
                  body: '你已拒绝建议修订，原文不变。',
                })}
                onRegenerate={(feedback) => onAgentRewrite(feedback)}
                onAccept={() => onAgentApply({
                  type: 'accept-suggest-revise',
                  nodeId: agent.suggestRevise.nodeId,
                  body: agent.suggestRevise.body,
                  name: agent.suggestRevise.name,
                }, (current, result) => ({
                  ...current,
                  suggestRevise: { ...current.suggestRevise, status: 'accepted' },
                  brandNote: '已写入个人知识库',
                  body: result.message,
                  success: { text: result.message, nodeId: result.nodeId },
                }))}
              />
            ) : null}
            {agent?.modifyResult ? (
              <AgentModifyResult card={agent.modifyResult} onOpen={onOpen} />
            ) : null}
            {agent?.success?.text ? (
              <p className="agent-success-line">
                {agent.success.text}
                {agent.success.nodeId ? <button type="button" onClick={() => onOpen(agent.success.nodeId)}>打开</button> : null}
              </p>
            ) : null}
            {item.task && !item.confirm && !isAgent && (
              <div className="ai-task-result">
                <span>任务结果</span>
                <strong>{item.task.title}</strong>
                <em>{item.task.status}</em>
                <p>{item.task.output}</p>
              </div>
            )}
            {item.confirm && (
              <ConfirmCard
                confirm={item.confirm}
                hint={item.confirm.followup ? '' : item.confirmHint}
                onChange={(next) => onConfirm((current) => ({ ...current, confirm: next }))}
              />
            )}
            {item.confirm?.followup ? <p className="ai-confirm-followup">{item.confirm.followup}</p> : null}
            <div className="kb-citations">
              {(item.answer?.citations || []).filter((cite) => can(nodeRole(state, state.nodes.find((node) => node.id === cite.id), userId), 'view')).map((cite) => (
                <button key={cite.id} type="button" onClick={() => onOpen(cite.id)}><FileText size={14} />{cite.name}</button>
              ))}
            </div>
            <div className="ai-answer-actions">
              <HoverTip label={copied ? '已复制' : '复制'} placement="above">
                <button type="button" aria-label="复制" title="复制" onClick={() => onCopy(item, visibleText)}><Copy size={16} /></button>
              </HoverTip>
              <HoverTip label="重新回答" placement="above">
                <button type="button" aria-label="重新回答" title="重新回答" onClick={() => onRegenerate(item.id)}><ArrowClockwise size={16} /></button>
              </HoverTip>
            </div>
          </>
        )}
      </div>
    </article>
  );
}

function ConfirmCard({ confirm, hint, onChange }) {
  const readonly = confirm.submitted;
  return (
    <div className="ai-confirm-wrap">
      <button
        type="button"
        className="ai-confirm-toggle"
        aria-expanded={confirm.expanded}
        onClick={() => onChange(toggleConfirmExpanded(confirm))}
      >
        <ListChecks size={16} />
        <span>{CONFIRM_HEAD}</span>
        {!confirm.expanded && (
          <em className={`ai-confirm-state${readonly ? ' is-done' : ''}`}>{readonly ? '已提交' : '未提交'}</em>
        )}
        <span className="ai-confirm-caret">{confirm.expanded ? <CaretUp size={16} /> : <CaretDown size={16} />}</span>
      </button>
      {confirm.expanded && (
        <section className={`ai-confirm-card${readonly ? ' is-readonly' : ''}`} aria-label={CONFIRM_TITLE}>
          <div className="ai-confirm-title">{CONFIRM_TITLE}</div>
          <div className="ai-confirm-body">
            {CONFIRM_QUESTIONS.map((question) => (
              <div className="ai-confirm-question" key={question.id}>
                <p>{question.title}</p>
                <div className="ai-confirm-options" role="radiogroup" aria-label={question.title}>
                  {optionsForQuestion(question, confirm).map((option) => {
                    const selected = confirm.answers[question.id] === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        className={`ai-confirm-option${selected ? ' is-selected' : ''}`}
                        disabled={readonly}
                        onClick={() => onChange(selectConfirmOption(confirm, question.id, option.id))}
                        onKeyDown={(event) => {
                          if (event.key === ' ' || event.key === 'Enter') {
                            event.preventDefault();
                            onChange(selectConfirmOption(confirm, question.id, option.id));
                          }
                        }}
                      >
                        <i className="ai-confirm-dot" aria-hidden="true" />
                        {option.label}
                      </button>
                    );
                  })}
                </div>
                {!readonly && optionAllowsName(confirm.answers[question.id]) && (
                  <div className="ai-confirm-name">
                    <input
                      value={confirm.names?.[question.id] || ''}
                      placeholder="请输入名称（选填）"
                      aria-label="请输入名称（选填）"
                      onChange={(event) => onChange(changeConfirmName(confirm, question.id, event.target.value))}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
          <div className="ai-confirm-foot">
            <button
              type="button"
              className={`ai-confirm-submit${readonly ? ' is-done' : ''}`}
              disabled={readonly || !canSubmitConfirm(confirm)}
              onClick={() => onChange(submitConfirm(confirm))}
            >
              {readonly ? '已提交' : '提交'}
            </button>
          </div>
        </section>
      )}
      {hint ? <p className="ai-confirm-followup">{hint}</p> : null}
    </div>
  );
}

function useDismiss(open, onClose, root, except) {
  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event) => {
      const target = event.target;
      if (root.current?.contains(target)) return;
      if (except?.current?.contains(target)) return;
      onClose();
    };
    const onKey = (event) => { if (event.key === 'Escape') { event.preventDefault(); onClose(); } };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open, onClose, root, except]);
}

function PresetMenu({ label, children, onClose }) {
  const root = useRef(null);
  useDismiss(true, onClose, root);
  return (
    <div ref={root} className="ai-preset-menu" role="menu" aria-label={label}>
      {children}
    </div>
  );
}

function ModeMenu({ mode, changeMode, onClose }) {
  const root = useRef(null);
  useDismiss(true, onClose, root);
  const options = [
    { id: QA_MODE, name: '问答模式', hint: QA_MODE_HINT },
    { id: AGENT_MODE, name: 'Agent 模式', hint: AGENT_MODE_HINT },
  ];
  return (
    <section ref={root} className="ai-mode-menu" role="listbox" aria-label="选择模式">
      {options.map((item) => (
        <button
          key={item.id}
          type="button"
          role="option"
          aria-selected={item.id === mode}
          className={item.id === mode ? 'is-selected' : ''}
          onClick={() => { changeMode(item.id); onClose(); }}
        >
          <strong>{item.name}</strong>
          <small>{item.hint}</small>
        </button>
      ))}
    </section>
  );
}

function ModelMenu({ modelId, setModelId, onClose, activeId, setActiveId, listId, triggerRef }) {
  const root = useRef(null);
  useDismiss(true, onClose, root, triggerRef);
  return (
    <section ref={root} id={listId} className="ai-model-menu" role="listbox" aria-label="选择模型">
      {ASK_MODELS.map((item, index) => {
        const selected = item.id === modelId;
        const active = item.id === activeId;
        return (
          <button
            key={item.id}
            id={`ai-model-option-${index}`}
            type="button"
            role="option"
            tabIndex={-1}
            aria-selected={selected}
            className={`${selected ? 'is-selected' : ''}${active ? ' is-active' : ''}`.trim()}
            onMouseEnter={() => setActiveId(item.id)}
            onClick={() => { setModelId(item.id); onClose(); triggerRef.current?.focus(); }}
          >
            <span className="ai-model-name">{item.name}</span>
            <span className="ai-model-check" aria-hidden="true">{selected ? <Check size={16} weight="bold" /> : null}</span>
          </button>
        );
      })}
    </section>
  );
}

function AIComposer({
  state, userId, message, onMessageChange, submit, knowledge, setKnowledge,
  webSearch, setWebSearch, deepThink, setDeepThink, recording, recordSeconds, startRecording, cancelRecording,
  stopRecording, sendRecording, attachments, addFiles, addPreset, removeAttachment, picker, setPicker, spaces,
  chooseKnowledge, inputRef, mode, changeMode, modelId, setModelId,
}) {
  const fileInput = useRef(null);
  const imageInput = useRef(null);
  const modelTriggerRef = useRef(null);
  const showMention = picker === 'knowledge';
  const showModeMenu = picker === 'mode';
  const showModels = picker === 'models';
  const modelListId = 'ai-model-listbox';
  const [modelActiveId, setModelActiveId] = useState(modelId);
  const closeModelMenu = (options = {}) => {
    setPicker((current) => (current === 'models' ? '' : current));
    if (options.focusTrigger) modelTriggerRef.current?.focus();
  };
  const moveModelActive = (direction) => {
    setModelActiveId((current) => {
      const index = ASK_MODELS.findIndex((item) => item.id === current);
      const start = index < 0 ? 0 : index;
      const next = (start + direction + ASK_MODELS.length) % ASK_MODELS.length;
      return ASK_MODELS[next].id;
    });
  };
  const selectActiveModel = () => {
    const item = ASK_MODELS.find((entry) => entry.id === modelActiveId) || modelById(modelId);
    setModelId(item.id);
    closeModelMenu({ focusTrigger: true });
  };
  const onModelTriggerKeyDown = (event) => {
    if (!showModels) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      event.stopPropagation();
      moveModelActive(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      event.stopPropagation();
      moveModelActive(-1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      event.stopPropagation();
      setModelActiveId(ASK_MODELS[0].id);
    } else if (event.key === 'End') {
      event.preventDefault();
      event.stopPropagation();
      setModelActiveId(ASK_MODELS[ASK_MODELS.length - 1].id);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      selectActiveModel();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeModelMenu({ focusTrigger: true });
    } else if (event.key === 'Tab') {
      closeModelMenu();
    }
  };
  const hasChips = knowledge.length > 0 || (mode === AGENT_MODE && attachments.length > 0);
  const visibleAttachments = mode === AGENT_MODE ? attachments : [];
  useEffect(() => {
    if (showModels) setModelActiveId(modelId);
  }, [showModels, modelId]);
  const openUpload = (kind) => {
    setPicker(kind === 'image' ? 'preset-image' : 'preset-file');
  };
  const waveformRef = useRef(null);
  const [waveCount, setWaveCount] = useState(0);
  useLayoutEffect(() => {
    if (recording === 'idle') return undefined;
    const track = waveformRef.current;
    if (!track) return undefined;
    const applyWidth = (width) => {
      const next = waveformBarCount(width);
      setWaveCount((current) => (current === next ? current : next));
    };
    applyWidth(track.clientWidth);
    if (typeof ResizeObserver !== 'function') return undefined;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect?.width ?? track.clientWidth;
      applyWidth(width);
    });
    observer.observe(track);
    return () => observer.disconnect();
  }, [recording]);

  if (recording !== 'idle') {
    return (
      <div className={`knowledge-ai-composer ai-composer ai-recording-bar${recording === 'stopped' ? ' is-stopped' : ''}`}>
        <div ref={waveformRef} className={`ai-waveform${recording === 'stopped' ? ' is-paused' : ''}`} aria-hidden="true">
          {Array.from({ length: waveCount }, (_, index) => <i key={index} style={waveformBarStyle(index)} />)}
        </div>
        <span className="ai-record-time" aria-label="录音时长">{formatRecordTime(recordSeconds)}</span>
        <button type="button" className="ai-record-cancel" aria-label="取消录音" onClick={cancelRecording}><X size={16} /></button>
        <button type="button" className="ai-record-stop" aria-label="停止录音" disabled={recording === 'stopped'} onClick={stopRecording}><Square size={12} weight="fill" /></button>
        <button type="button" className="ai-record-send" aria-label="发送录音" onClick={sendRecording}><ArrowUp size={18} weight="bold" /></button>
      </div>
    );
  }

  return (
    <div className={`knowledge-ai-composer ai-composer${hasChips ? ' has-chips' : ''}`}>
      {hasChips && (
        <div className="ai-composer-chips">
          {knowledge.map((item) => (
            <span className="composer-skill-chip knowledge-chip" key={selectionKey(item)}>
              {item.type === 'library'
                ? <LibraryIcon library={state.spaces.find((space) => space.id === item.id)} size={16} />
                : <ContentIcon node={state.nodes.find((node) => node.id === item.id) || { type: 'doc', name: item.name }} size={14} />}
              {knowledgeLabel(state, item)}
              <button type="button" aria-label={`移除知识${knowledgeLabel(state, item)}`} onClick={() => setKnowledge((current) => current.filter((entry) => selectionKey(entry) !== selectionKey(item)))}><X size={11} /></button>
            </span>
          ))}
          {visibleAttachments.map((item) => (
            <span className={`composer-skill-chip attachment-chip${item.kind === 'image' ? ' is-image' : ''}`} key={item.id}>
              {item.preview ? <img src={item.preview} alt="" /> : item.kind === 'image' ? <ImageIcon size={13} /> : <FileText size={13} />}
              {item.name}
              <button type="button" aria-label={`移除附件${item.name}`} onClick={() => removeAttachment(item.id)}><X size={11} /></button>
            </span>
          ))}
        </div>
      )}
      <AskKnowledgePicker
        open={showMention}
        mode={picker === 'knowledge-more' ? 'more' : 'list'}
        state={state}
        userId={userId}
        spaces={spaces}
        selected={knowledge}
        onSelect={chooseKnowledge}
        onMore={() => setPicker('knowledge-more')}
        onConfirmMore={(items) => { setKnowledge(items); setPicker(''); onMessageChange(message.replace(/@[^\s]*$/, '')); }}
        onClose={() => setPicker('')}
      />
      <textarea
        ref={inputRef}
        value={message}
        onChange={(event) => onMessageChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setPicker('');
          if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            if (showMention && spaces[0]) chooseKnowledge({ type: 'library', id: spaces[0].id, name: spaces[0].name });
            else submit();
          }
        }}
        placeholder={mode === AGENT_MODE ? AGENT_MODE_PLACEHOLDER : QA_MODE_PLACEHOLDER}
      />
      <div className="ai-composer-bottom">
        <div className="ai-composer-controls">
          <button
            type="button"
            className={`ai-mode-trigger${showModeMenu ? ' selected' : ''}`}
            aria-haspopup="listbox"
            aria-expanded={showModeMenu}
            aria-label="切换模式"
            title={mode === AGENT_MODE ? 'Agent 模式' : '问答模式'}
            onClick={() => setPicker(showModeMenu ? '' : 'mode')}
          >
            {mode === AGENT_MODE ? 'Agent 模式' : '问答模式'}
            <CaretDown size={12} weight="bold" />
          </button>
          {showModeMenu && (
            <ModeMenu mode={mode} changeMode={changeMode} onClose={() => setPicker('')} />
          )}
          <div className="ai-composer-tools" role="toolbar" aria-label="输入工具">
            <HoverTip label={ASK_TOOL_LABELS.knowledge} placement="above">
              <button
                type="button"
                className={knowledge.length ? 'selected' : ''}
                aria-label={ASK_TOOL_LABELS.knowledge}
                title={ASK_TOOL_LABELS.knowledge}
                onClick={() => setPicker(showMention ? '' : 'knowledge')}
              >
                <span className="ai-tool-at" aria-hidden="true">@</span>
              </button>
            </HoverTip>
            {mode === QA_MODE && (
              <HoverTip label={ASK_TOOL_LABELS.webSearch} placement="above">
                <button
                  type="button"
                  className={webSearch ? 'is-on' : ''}
                  aria-pressed={webSearch}
                  aria-label={ASK_TOOL_LABELS.webSearch}
                  title={ASK_TOOL_LABELS.webSearch}
                  onClick={() => setWebSearch((value) => !value)}
                >
                  <Globe size={16} weight={webSearch ? 'fill' : 'regular'} />
                </button>
              </HoverTip>
            )}
            {mode === AGENT_MODE && (
              <>
                <span className="ai-hover-anchor">
                  <HoverTip label={ASK_TOOL_LABELS.attachment} placement="above">
                    <button
                      type="button"
                      aria-label={ASK_TOOL_LABELS.attachment}
                      title={ASK_TOOL_LABELS.attachment}
                      onClick={() => openUpload('file')}
                    >
                      <Paperclip size={16} />
                    </button>
                  </HoverTip>
                  {picker === 'preset-file' && (
                    <PresetMenu label="选择附件" onClose={() => setPicker('')}>
                      <button type="button" role="menuitem" onClick={() => addPreset(PRESET_FILE)}>
                        {PRESET_FILE.name}<small>{PRESET_FILE.sizeLabel}</small>
                      </button>
                      <button type="button" role="menuitem" onClick={() => { setPicker(''); fileInput.current?.click(); }}>选择本地文件</button>
                    </PresetMenu>
                  )}
                </span>
                <span className="ai-hover-anchor">
                  <HoverTip label={ASK_TOOL_LABELS.image} placement="above">
                    <button
                      type="button"
                      aria-label={ASK_TOOL_LABELS.image}
                      title={ASK_TOOL_LABELS.image}
                      onClick={() => openUpload('image')}
                    >
                      <ImageIcon size={16} />
                    </button>
                  </HoverTip>
                  {picker === 'preset-image' && (
                    <PresetMenu label="选择图片" onClose={() => setPicker('')}>
                      <button type="button" role="menuitem" onClick={() => addPreset(PRESET_IMAGE)}>
                        {PRESET_IMAGE.name}
                      </button>
                      <button type="button" role="menuitem" onClick={() => { setPicker(''); imageInput.current?.click(); }}>选择本地图片</button>
                    </PresetMenu>
                  )}
                </span>
              </>
            )}
            <HoverTip label={ASK_TOOL_LABELS.deepThink} placement="above">
              <button
                type="button"
                className={deepThink ? 'is-on' : ''}
                aria-pressed={deepThink}
                aria-label={ASK_TOOL_LABELS.deepThink}
                title={ASK_TOOL_LABELS.deepThink}
                onClick={() => setDeepThink((value) => !value)}
              >
                <Brain size={16} weight={deepThink ? 'fill' : 'regular'} />
              </button>
            </HoverTip>
          </div>
        </div>
        <div className="send-tools">
          <div className="ai-model-picker">
            <button
              ref={modelTriggerRef}
              type="button"
              className="ai-model-trigger"
              aria-haspopup="listbox"
              aria-expanded={showModels}
              aria-label="选择模型"
              aria-controls={showModels ? modelListId : undefined}
              aria-activedescendant={showModels ? `ai-model-option-${Math.max(0, ASK_MODELS.findIndex((item) => item.id === modelActiveId))}` : undefined}
              onClick={() => setPicker(showModels ? '' : 'models')}
              onKeyDown={onModelTriggerKeyDown}
            >
              {modelById(modelId).name}
            </button>
            {showModels && (
              <ModelMenu
                modelId={modelId}
                setModelId={setModelId}
                onClose={() => closeModelMenu()}
                activeId={modelActiveId}
                setActiveId={setModelActiveId}
                listId={modelListId}
                triggerRef={modelTriggerRef}
              />
            )}
          </div>
          <i />
          <button className="voice-input" type="button" aria-label="开始语音输入" onClick={startRecording}>
            <Microphone size={20} />
          </button>
          <button className="send" aria-label="发送" disabled={!message.trim()} onClick={() => submit()}><ArrowUp size={21} weight="bold" /></button>
        </div>
      </div>
      <input ref={fileInput} className="ai-file-input" data-testid="ask-attachment-input" type="file" hidden aria-label="选择附件" onChange={(event) => { addFiles(event.target.files, 'file'); event.target.value = ''; }} />
      <input ref={imageInput} className="ai-file-input" data-testid="ask-image-input" type="file" accept="image/*" hidden aria-label="选择图片" onChange={(event) => { addFiles(event.target.files, 'image'); event.target.value = ''; }} />
    </div>
  );
}
