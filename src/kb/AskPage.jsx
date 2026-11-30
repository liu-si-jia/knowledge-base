import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowClockwise, ArrowUp, Books, Brain, CaretDoubleLeft, CaretDoubleRight, CaretDown, CaretUp,
  ChartBar, Check, Clock, Copy, FileText, Globe, Image as ImageIcon, ListChecks, Microphone,
  Paperclip, Plus, Robot, Sparkle, Square, Translate, TreeStructure, X,
} from '@phosphor-icons/react';
import { can, nodeRole, visibleSpaces } from './store.js';
import { AI_SKILLS } from './aiCatalog.js';
import { createSeedHistory, renameHistory, upsertHistory } from './askHistory.js';
import {
  AGENT_MODE, AGENT_MODE_HINT, ASK_MODELS, ASK_SKILL_BATCHES, ASK_TOOL_LABELS, DEFAULT_ASK_MODEL_ID,
  OPTIMIZE_PROMPT_DELAY_MS, OPTIMIZE_PROMPT_HINT, QA_MODE, QA_MODE_HINT, RECORDING_TRANSCRIPT,
  attachmentsAfterModeChange, availableKnowledgeSelection, formatConversationTime, formatRecordTime,
  isImageAttachment, knowledgeLabel, knowledgePoolFromSelection, modelById, nextSkillBatch, optimizePrompt,
  selectionKey, toggleKnowledgeSelection,
} from './askComposer.js';
import {
  AGENT_MODE_PLACEHOLDER, ASK_COPIED_MS, CONFIRM_HEAD, CONFIRM_QUESTIONS, CONFIRM_TITLE,
  PRESET_FILE, PRESET_IMAGE, QA_MODE_PLACEHOLDER, askGenerateDelay, attachmentPreview,
  beginRegenerateMessage, buildGeneratedTurn, canSubmitConfirm, cancelAddOption, changeAddDraft,
  commitAddOption, copyAnswerText, finalizeGeneratedMessage, optionsForQuestion, selectConfirmOption,
  shouldShowConfirmCard, snapshotAttachments, startAddOption, submitConfirm, toggleConfirmExpanded,
  userMessageHasBlocks,
} from './askAiFollowups.js';
import AskHistoryPanel from './AskHistoryPanel.jsx';
import AskKnowledgePicker from './AskKnowledgePicker.jsx';
import AskSkillPicker from './AskSkillPicker.jsx';
import ContentIcon from './ContentIcon.jsx';
import { LibraryIcon } from './libraryIcons.jsx';
import { publicAsset } from '../publicAsset.js';
import './askAi.css';

const CARD_ICONS = {
  qa: FileText,
  write: Sparkle,
  data: ChartBar,
  meeting: FileText,
  translate: Translate,
  create: Books,
  diagram: TreeStructure,
  ppt: ChartBar,
};

export default function AskPage({ state, userId, onOpen, mockAnswer, answerAllowed }) {
  const spaces = visibleSpaces(state, userId);
  const [message, setMessage] = useState('');
  const [messages, setMessages] = useState([]);
  const [skills, setSkills] = useState([]);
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
  const [skillBatch, setSkillBatch] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [focusHistory, setFocusHistory] = useState(0);
  const [optimizing, setOptimizing] = useState(false);
  const [history, setHistory] = useState(() => createSeedHistory());
  const [activeId, setActiveId] = useState('');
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
    const target = thread.querySelector('.ai-confirm-followup, .ai-confirm-submit, .ai-answer-card:last-of-type');
    if (target?.scrollIntoView) target.scrollIntoView({ block: 'end', inline: 'nearest', behavior: 'auto' });
    else thread.scrollTop = thread.scrollHeight;
    return undefined;
  }, [threadScrollKey]);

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

  const startNew = () => {
    setMessages([]);
    setMessage('');
    setActiveId('');
    setPicker('');
    setSkills([]);
    setAttachments((current) => {
      current.forEach((item) => { if (item.preview && item.preview.startsWith('blob:')) URL.revokeObjectURL(item.preview); });
      return [];
    });
    setRecording('idle');
    setRecordSeconds(0);
    setOptimizing(false);
  };

  const submit = (given) => {
    const question = (given ?? message).replace(/[/@]$/, '').trim();
    if (!question) return;
    const usedSkills = mode === AGENT_MODE ? [...skills] : [];
    const usedKnowledge = [...knowledge];
    const usedAttachments = snapshotAttachments(attachments);
    const showConfirm = shouldShowConfirmCard({ skills: usedSkills, question });
    const answer = mockAnswer(state, userId, pool, question);
    const task = usedSkills.length && !showConfirm
      ? {
        title: usedSkills[0],
        status: '已完成',
        output: usedSkills[0] === '会议纪要'
          ? '已生成会议结论、待办和负责人。'
          : `已基于 ${usedKnowledge.length ? usedKnowledge.map((item) => knowledgeLabel(state, item)).join('、') : '全部可见知识'} 生成可继续编辑的结果。`,
      }
      : null;
    const turn = {
      id: `ask-turn-${Date.now()}`,
      ...buildGeneratedTurn({
        question,
        skills: usedSkills,
        knowledge: usedKnowledge,
        attachments: usedAttachments,
        answer,
        extras: {
          webSearch: mode === QA_MODE && webSearch,
          deepThink,
          modelId,
          mode,
          task,
        },
      }),
    };
    const nextMessages = [...messages, turn];
    const conversationId = activeId || `ask-live-${turn.id}`;
    const title = messages.length ? (history.find((item) => item.id === conversationId)?.title || question) : question;
    persistThread(nextMessages, { id: conversationId, title });
    setActiveId(conversationId);
    setMessage('');
    setPicker('');
    setSkills([]);
    setKnowledge([]);
    setAttachments([]);
    setRecording('idle');
    setRecordSeconds(0);
    scheduleFinalize(turn.id, conversationId, title);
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
    setMessage('');
    setPicker('');
    setSkills([]);
    setAttachments((current) => {
      current.forEach((entry) => { if (entry.preview && entry.preview.startsWith('blob:')) URL.revokeObjectURL(entry.preview); });
      return [];
    });
    setRecording('idle');
    setDrawerOpen(true);
  };

  const chooseSkill = (name) => {
    setSkills((current) => (current.includes(name) ? current : [...current, name]));
    setPicker('');
    setMessage((current) => current.replace(/\/[^\s]*$/, ''));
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
    const trigger = value.match(/([/@])[^\s]*$/)?.[1];
    if (trigger === '@') setPicker('knowledge');
    else if (trigger === '/' && mode === AGENT_MODE) setPicker('slash');
    else if (picker === 'knowledge' || picker === 'slash' || picker === 'capability') setPicker('');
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
  const runTemplate = (name) => {
    if (mode === AGENT_MODE) setSkills((current) => (current.includes(name) ? current : [...current, name]));
    setMessage(['数据分析', '制作调研 PPT'].includes(name) ? '请分析当前知识中的关键数据、风险和建议。' : `请使用${name}处理当前知识。`);
  };
  const changeMode = (nextMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    setAttachments((current) => {
      const next = attachmentsAfterModeChange(nextMode, current);
      if (next !== current) current.filter((item) => !next.includes(item)).forEach((item) => { if (item.preview && item.preview.startsWith('blob:')) URL.revokeObjectURL(item.preview); });
      return next;
    });
    if (nextMode === QA_MODE && (picker === 'slash' || picker === 'capability' || picker === 'preset-image' || picker === 'preset-file')) {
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
  const runOptimize = () => {
    if (!message.trim() || optimizing) return;
    setOptimizing(true);
    window.setTimeout(() => {
      setMessage((current) => optimizePrompt(current));
      setOptimizing(false);
    }, OPTIMIZE_PROMPT_DELAY_MS);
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
              <h1>{activeConversation?.title || messages[0]?.question || '会话'}</h1>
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
            <div className="ai-template-grid ai-skill-cards">
              {ASK_SKILL_BATCHES[skillBatch].map((card) => {
                const Icon = CARD_ICONS[card.tone] || Sparkle;
                return (
                  <button key={card.name} type="button" className={`ai-skill-card tone-${card.tone}`} onClick={() => runTemplate(card.name)}>
                    <span className="ai-skill-card-icon" aria-hidden="true"><Icon size={22} weight="fill" /></span>
                    <strong>{card.name}</strong>
                    <span>{card.description}</span>
                    <i className="ai-skill-card-art" aria-hidden="true"><Icon size={72} weight="duotone" /></i>
                  </button>
                );
              })}
            </div>
            <button type="button" className="ai-skill-refresh" onClick={() => setSkillBatch((current) => nextSkillBatch(current))}>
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
          skills={skills}
          setSkills={setSkills}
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
          chooseSkill={chooseSkill}
          chooseKnowledge={chooseKnowledge}
          mode={mode}
          changeMode={changeMode}
          modelId={modelId}
          setModelId={setModelId}
          optimizing={optimizing}
          runOptimize={runOptimize}
        />
        <p className="knowledge-ai-disclaimer">回答基于当前身份可见的知识生成；重要内容请核实来源。</p>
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
  const skills = item.skills || [];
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
      {!!(skills.length || knowledge.length) && (
        <div className="ai-user-chips">
          {skills.map((skill) => (
            <span className="ai-user-chip is-skill" key={`skill-${skill}`}>
              <Sparkle size={14} weight="fill" />
              <span>{skill}</span>
            </span>
          ))}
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

function ThreadTurn({ item, state, userId, onOpen, answerAllowed, copied, onCopy, onRegenerate, onConfirm }) {
  const generating = item.status === 'generating' || item.status === 'regenerating';
  const allowed = !generating && answerAllowed(state, userId, item.answer);
  const visibleText = generating ? '' : (allowed ? item.answer?.text : '来源权限已变化，此回答暂不可查看。');
  return (
    <article className="ai-turn">
      <UserBubble item={item} state={state} />
      <div className="ai-answer-card">
        <div className="answer-brand">
          <span><Robot size={18} /></span>
          <div>
            <strong>知识库助手</strong>
            <small>
              {item.knowledge?.length ? `已引用 ${item.knowledge.map((entry) => knowledgeLabel(state, entry)).join('、')}` : '已检索全部可见知识'}
              {item.webSearch ? ' · 已开启联网搜索' : ''}
              {item.deepThink ? ' · 已开启深度思考' : ''}
            </small>
          </div>
        </div>
        {generating ? (
          <div className="ai-answer-pending">
            <span className="ai-answer-spinner" aria-hidden="true" />
            <span>{item.status === 'regenerating' ? '正在重新生成…' : '正在生成…'}</span>
          </div>
        ) : (
          <>
            {visibleText ? <p>{visibleText}</p> : null}
            {item.task && !item.confirm && (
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
                  {!readonly && confirm.addingQuestionId !== question.id && (
                    <button type="button" className="ai-confirm-add" onClick={() => onChange(startAddOption(confirm, question.id))}>
                      <Plus size={14} />添加选项
                    </button>
                  )}
                </div>
                {!readonly && confirm.addingQuestionId === question.id && (
                  <div className="ai-confirm-input">
                    <i className="ai-confirm-dot" aria-hidden="true" />
                    <input
                      value={confirm.draft}
                      placeholder="请输入"
                      aria-label="请输入"
                      autoFocus
                      onChange={(event) => onChange(changeAddDraft(confirm, event.target.value))}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          onChange(commitAddOption(confirm, question.id, confirm.draft));
                        }
                        if (event.key === 'Escape') {
                          event.preventDefault();
                          onChange(cancelAddOption(confirm));
                        }
                      }}
                    />
                    <button type="button" aria-label="取消" onClick={() => onChange(cancelAddOption(confirm))}><X size={16} /></button>
                    <button type="button" aria-label="确认" disabled={!confirm.draft.trim()} onClick={() => onChange(commitAddOption(confirm, question.id, confirm.draft))}><Check size={16} /></button>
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
  state, userId, message, onMessageChange, submit, skills, setSkills, knowledge, setKnowledge,
  webSearch, setWebSearch, deepThink, setDeepThink, recording, recordSeconds, startRecording, cancelRecording,
  stopRecording, sendRecording, attachments, addFiles, addPreset, removeAttachment, picker, setPicker, spaces, chooseSkill,
  chooseKnowledge, mode, changeMode, modelId, setModelId, optimizing, runOptimize,
}) {
  const fileInput = useRef(null);
  const imageInput = useRef(null);
  const modelTriggerRef = useRef(null);
  const showSkills = mode === AGENT_MODE && (picker === 'slash' || picker === 'capability');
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
  const hasChips = knowledge.length > 0 || (mode === AGENT_MODE && (skills.length > 0 || attachments.length > 0));
  const visibleSkills = mode === AGENT_MODE ? skills : [];
  const visibleAttachments = mode === AGENT_MODE ? attachments : [];
  useEffect(() => {
    if (showModels) setModelActiveId(modelId);
  }, [showModels, modelId]);
  const openUpload = (kind) => {
    setPicker(kind === 'image' ? 'preset-image' : 'preset-file');
  };

  if (recording !== 'idle') {
    return (
      <div className={`knowledge-ai-composer ai-composer ai-recording-bar${recording === 'stopped' ? ' is-stopped' : ''}`}>
        <div className={`ai-waveform${recording === 'stopped' ? ' is-paused' : ''}`} aria-hidden="true">
          {Array.from({ length: 24 }, (_, index) => <i key={index} style={{ animationDelay: `${index * 0.08}s` }} />)}
        </div>
        <span className="ai-record-time" aria-label="录音时长">{formatRecordTime(recordSeconds)}</span>
        <button type="button" className="ai-record-cancel" aria-label="取消录音" onClick={cancelRecording}><X size={16} /></button>
        <button type="button" className="ai-record-stop" aria-label="停止录音" disabled={recording === 'stopped'} onClick={stopRecording}><Square size={14} weight="fill" /></button>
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
          {visibleSkills.map((item) => (
            <span className="composer-skill-chip" key={item}>
              <Sparkle size={13} weight="fill" />{item}
              <button type="button" aria-label={`移除技能${item}`} onClick={() => setSkills((current) => current.filter((value) => value !== item))}><X size={11} /></button>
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
      {showSkills && <AskSkillPicker onSelect={chooseSkill} onClose={() => setPicker('')} />}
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
        value={message}
        onChange={(event) => onMessageChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setPicker('');
          if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            if (showSkills) chooseSkill(AI_SKILLS[0][0]);
            else if (showMention && spaces[0]) chooseKnowledge({ type: 'library', id: spaces[0].id, name: spaces[0].name });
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
                <HoverTip label={ASK_TOOL_LABELS.skill} placement="above">
                  <button
                    type="button"
                    className={visibleSkills.length || showSkills ? 'selected' : ''}
                    aria-label={ASK_TOOL_LABELS.skill}
                    title={ASK_TOOL_LABELS.skill}
                    onClick={() => setPicker(showSkills ? '' : 'capability')}
                  >
                    <Sparkle size={16} weight="fill" />
                  </button>
                </HoverTip>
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
          {!!message.trim() && (
            <button
              type="button"
              className={`ai-optimize${optimizing ? ' is-loading' : ''}`}
              aria-label={OPTIMIZE_PROMPT_HINT}
              title={OPTIMIZE_PROMPT_HINT}
              onClick={runOptimize}
            >
              {optimizing ? <span className="ai-optimize-spinner" aria-hidden="true" /> : <Sparkle size={16} weight="fill" />}
            </button>
          )}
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
          <button className="send" aria-label="发送" onClick={() => submit()}><ArrowUp size={21} weight="bold" /></button>
        </div>
      </div>
      <input ref={fileInput} className="ai-file-input" data-testid="ask-attachment-input" type="file" hidden aria-label="选择附件" onChange={(event) => { addFiles(event.target.files, 'file'); event.target.value = ''; }} />
      <input ref={imageInput} className="ai-file-input" data-testid="ask-image-input" type="file" accept="image/*" hidden aria-label="选择图片" onChange={(event) => { addFiles(event.target.files, 'image'); event.target.value = ''; }} />
    </div>
  );
}
