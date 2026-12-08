import { useState } from 'react';
import { CaretDown, CaretRight, FileText, Warning } from '@phosphor-icons/react';
import AgentDestTree from './AgentDestTree.jsx';

export function AgentSuggestCreate({
  card,
  state,
  userId,
  busy,
  onChange,
  onAccept,
  onReject,
}) {
  if (!card) return null;
  const done = card.status === 'accepted' || card.status === 'rejected';
  const rejected = card.status === 'rejected';
  const accepted = card.status === 'accepted';
  const open = card.status === 'open';
  const dest = card.destination || { spaceId: 'space-personal', parentId: '', pathLabel: '周宁的个人知识库 / 全部' };
  const canAccept = open && String(card.title || '').trim() && dest.spaceId && !busy;
  return (
    <section className={`agent-suggest-create${accepted ? ' is-accepted' : ''}${rejected ? ' is-rejected' : ''}`} aria-label="建议新增">
      <div className="agent-write-head">
        <strong>建议新增</strong>
        <em className="agent-type-tag">{card.typeLabel || '文档'}</em>
        {accepted ? <span className="agent-status-badge is-active">已生效</span> : null}
        {rejected ? <span className="agent-status-badge is-rejected">已拒绝</span> : null}
      </div>
      <div className="agent-field-row">
        <span>名称</span>
        <input
          className="agent-rename-input"
          aria-label="建议新增名称"
          value={card.title || ''}
          disabled={!open || busy}
          onChange={(event) => onChange({ title: event.target.value })}
        />
      </div>
      {!String(card.title || '').trim() && open ? <p className="agent-archive-error">请填写名称</p> : null}
      <AgentDestTree
        state={state}
        userId={userId}
        value={dest}
        disabled={!open || busy}
        onChange={(destination) => onChange({ destination, targetSpaceId: destination.spaceId, parentId: destination.parentId })}
      />
      {card.fileRevise?.fileName ? (
        <p className="agent-file-revise-note">
          {`演示说明：本轮无原文件「${card.fileRevise.fileName}」样例，接受后新建结构化文稿，未覆盖原文件（未实删文件）。`}
        </p>
      ) : null}
      <button type="button" className="agent-archive-toggle" onClick={() => onChange({ expanded: !card.expanded })}>
        {card.expanded ? <CaretDown size={14} /> : <CaretRight size={14} />}
        {card.expanded ? '收起正文' : '展开正文'}
      </button>
      {card.expanded ? (
        <textarea
          className="agent-archive-body"
          aria-label="建议新增正文"
          value={card.body || ''}
          readOnly={!open}
          onChange={(event) => onChange({ body: event.target.value })}
        />
      ) : null}
      <div className="agent-card-foot">
        {accepted ? (
          <button type="button" className="agent-btn is-done" disabled>已接受</button>
        ) : rejected ? (
          <button type="button" className="agent-btn is-done" disabled>已拒绝</button>
        ) : (
          <>
            <button type="button" className="agent-btn" disabled={!open || busy} onClick={onReject}>拒绝</button>
            <button type="button" className={`agent-btn agent-btn-primary${busy ? ' is-loading' : ''}`} disabled={!canAccept} onClick={onAccept}>接受</button>
          </>
        )}
      </div>
    </section>
  );
}

export function AgentSuggestRevise({
  card,
  busy,
  onChange,
  onAccept,
  onReject,
  onRegenerate,
}) {
  if (!card) return null;
  const open = card.status === 'open';
  const accepted = card.status === 'accepted';
  const rejected = card.status === 'rejected';
  return (
    <section className={`agent-suggest-revise${accepted ? ' is-accepted' : ''}${rejected ? ' is-rejected' : ''}`} aria-label="建议修订">
      <div className="agent-write-head">
        <strong>建议修订</strong>
        <em className="agent-type-tag is-suggest">建议</em>
        {accepted ? <span className="agent-status-badge is-active">已生效</span> : null}
        {rejected ? <span className="agent-status-badge is-rejected">已拒绝</span> : null}
      </div>
      <p className="agent-revise-target"><FileText size={16} /> <span>{card.name}</span></p>
      <div className="agent-revise-note">
        <span>修改说明</span>
        <p>{card.changeNote}</p>
      </div>
      <button type="button" className="agent-archive-toggle" onClick={() => onChange({ expanded: !card.expanded })}>
        {card.expanded ? <CaretDown size={14} /> : <CaretRight size={14} />}
        {card.expanded ? '收起修改后全文' : '查看修改后全文'}
      </button>
      {card.expanded ? (
        <textarea className="agent-archive-body" aria-label="修改后全文" value={card.body || ''} readOnly />
      ) : null}
      {card.feedbackOpen ? (
        <div className="agent-feedback">
          <textarea
            aria-label="重新生成意见"
            placeholder="告诉 Agent 你希望怎么改…"
            value={card.feedback || ''}
            onChange={(event) => onChange({ feedback: event.target.value })}
          />
          <div className="agent-card-foot" style={{ borderTop: 0, padding: '8px 0 0', background: 'transparent' }}>
            <button type="button" className="agent-btn" onClick={() => onChange({ feedbackOpen: false, feedback: '' })}>取消</button>
            <button type="button" className="agent-btn agent-btn-primary" onClick={() => onRegenerate(card.feedback)}>重新生成</button>
          </div>
        </div>
      ) : (
        <div className="agent-card-foot">
          {accepted ? (
            <button type="button" className="agent-btn is-done" disabled>已接受</button>
          ) : rejected ? (
            <button type="button" className="agent-btn is-done" disabled>已拒绝</button>
          ) : (
            <>
              <button type="button" className="agent-btn" disabled={!open || busy} onClick={onReject}>拒绝</button>
              <button type="button" className="agent-btn agent-btn-ghost-warn" disabled={!open || busy} onClick={() => onChange({ feedbackOpen: true })}>重新生成</button>
              <button type="button" className={`agent-btn agent-btn-primary${busy ? ' is-loading' : ''}`} disabled={!open || busy} onClick={onAccept}>接受</button>
            </>
          )}
        </div>
      )}
    </section>
  );
}

export function AgentModifyResult({ card, onOpen }) {
  if (!card) return null;
  const [expanded, setExpanded] = useState(!!card.expanded);
  return (
    <section className="agent-modify-result" aria-label="指定修改结果">
      <div className="agent-write-head">
        <strong>指定修改</strong>
        <span className="agent-status-badge is-active">已生效</span>
      </div>
      <p className="agent-revise-target"><FileText size={16} /> <span>{card.name}</span></p>
      <div className="agent-revise-note">
        <span>改动要点</span>
        <p>{card.changeNote}</p>
      </div>
      <button type="button" className="agent-archive-toggle" onClick={() => setExpanded((value) => !value)}>
        {expanded ? <CaretDown size={14} /> : <CaretRight size={14} />}
        {expanded ? '收起改后内容' : '查看改后内容'}
      </button>
      {expanded ? <pre className="agent-modify-body">{card.body}</pre> : null}
      {card.nodeId ? (
        <div className="agent-card-foot">
          <button type="button" className="agent-btn agent-btn-primary" onClick={() => onOpen?.(card.nodeId)}>打开文档</button>
        </div>
      ) : null}
    </section>
  );
}

export function AgentConflictCard({ card, onDelete, onRevise }) {
  if (!card) return null;
  const similar = card.similar || [];
  const contradictions = card.contradictions || [];
  if (!similar.length && !contradictions.length) return null;
  return (
    <section className="agent-conflict-card" aria-label="知识冲突">
      <div className="agent-write-head">
        <strong>知识冲突</strong>
        <em className="agent-type-tag is-warn">需处理</em>
      </div>
      {similar.length ? (
        <div className="agent-conflict-group">
          <h4>高度相似 / 疑似重复</h4>
          {similar.map((item) => (
            <div className="agent-conflict-item" key={`s-${item.id}`}>
              <div>
                <strong>{item.name}</strong>
                <p>{item.reason}{item.similarity ? ` · ${item.similarity}` : ''}</p>
              </div>
              <div className="agent-conflict-actions">
                <button type="button" className="agent-btn" onClick={() => onRevise?.(item)}>修改</button>
                <button type="button" className="agent-btn agent-btn-danger" onClick={() => onDelete?.(item)}>删除</button>
              </div>
            </div>
          ))}
        </div>
      ) : null}
      {contradictions.length ? (
        <div className="agent-conflict-group">
          <h4>逻辑矛盾</h4>
          {contradictions.map((item) => (
            <div className="agent-conflict-item" key={`c-${item.id}`}>
              <div>
                <strong><Warning size={14} /> {item.name}</strong>
                <ul>
                  {(item.lines || []).slice(0, 3).map((line) => <li key={line}>{line}</li>)}
                </ul>
              </div>
              <div className="agent-conflict-actions">
                <button type="button" className="agent-btn" onClick={() => onRevise?.(item)}>修改</button>
                <button type="button" className="agent-btn agent-btn-danger" onClick={() => onDelete?.(item)}>删除</button>
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}
