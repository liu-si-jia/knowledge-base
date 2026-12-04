import { Check, Robot } from '@phosphor-icons/react';
import { STEP_ACTIVE, STEP_ACTIVE_BRAND, STEP_LABELS, drawerReplyPhase, prefersReducedMotion } from './documentAskAi.js';

function StepIcon({ status }) {
  if (status === 'active') return <span className="document-ai-step-icon doc-step-spinner" aria-hidden="true" />;
  if (status === 'done') return <span className="document-ai-step-icon doc-step-done" aria-hidden="true"><Check size={10} weight="bold" /></span>;
  return <span className="document-ai-step-icon doc-step-pending" aria-hidden="true" />;
}

function formatReplyBody(text) {
  const blocks = String(text || '').split(/\n{2,}/).map((item) => item.trim()).filter(Boolean);
  if (!blocks.length) return null;
  return blocks.map((block, index) => {
    const lines = block.split('\n');
    if (lines.every((line) => /^[-•]/.test(line.trim()) || /^\d+\./.test(line.trim()) || !line.trim())) {
      return <ul key={index}>{lines.filter(Boolean).map((line, lineIndex) => <li key={lineIndex}>{line.replace(/^[-•]\s*/, '').replace(/^\d+\.\s*/, '')}</li>)}</ul>;
    }
    return <p key={index}>{block}</p>;
  });
}

export default function DocumentAskReply({ message, now, onOpen, answerAllowed, state, userId }) {
  const reduced = prefersReducedMotion();
  const phase = drawerReplyPhase(message.startedAt, now, reduced);
  const answer = message.answer || {};
  const brandNote = !phase.showAnswer && phase.activeIndex >= 0
    ? STEP_ACTIVE_BRAND[phase.activeIndex]
    : (answer.note || '');
  const visibleCitations = phase.showChips && answer.outcome === 'hit' && Array.isArray(answer.citations)
    ? answer.citations.filter((cite) => answerAllowed(state, userId, { citations: [cite] }))
    : [];

  return (
    <div className="answer-block">
      <div className="answer-brand">
        <span><Robot size={18} /></span>
        <div>
          <strong>知识库助手</strong>
          <small>{brandNote}</small>
        </div>
      </div>
      <ol className="document-ai-steps">
        {STEP_LABELS.map((label, index) => {
          const status = phase.steps[index];
          const copy = status === 'active' ? STEP_ACTIVE[index] : label;
          return (
            <li key={label} className={`document-ai-step is-${status}`}>
              <StepIcon status={status} />
              <div className="document-ai-step-copy">
                {copy}
                {index === 1 && status === 'done' && answer.step2Note ? <span className="document-ai-step-note">{answer.step2Note}</span> : null}
              </div>
            </li>
          );
        })}
      </ol>
      {phase.showAnswer ? (
        <div className={`document-ai-reply-body${reduced ? '' : ' is-entering'}`}>
          {answerAllowed(state, userId, answer)
            ? formatReplyBody(answer.text)
            : <p>来源权限已变化，此回答暂不可查看。</p>}
        </div>
      ) : null}
      {visibleCitations.length ? (
        <div className="kb-citations">
          {visibleCitations.map((cite) => (
            <button key={cite.id} type="button" onClick={() => onOpen(cite.id)}>{cite.name}</button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
