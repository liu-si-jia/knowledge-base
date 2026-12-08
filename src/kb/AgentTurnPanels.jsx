import { useState } from 'react';
import { CaretDown, CaretRight, FileText, Folder } from '@phosphor-icons/react';
import AgentDestTree from './AgentDestTree.jsx';
import { destinationBlockedReason } from './agentDest.js';

function StatusDotRow({ tool }) {
  const status = tool.status || 'queued';
  const cls = {
    queued: '',
    running: 'is-running',
    success: 'is-success',
    failed: 'is-failed',
    'needs-confirm': 'is-needs-confirm',
  }[status] || '';
  return (
    <div className={`agent-tool-row ${cls}`} data-tool-id={tool.id} aria-label={`${tool.name} ${tool.summary || ''}`}>
      <i className="agent-tool-dot" aria-hidden="true" />
      <span className="agent-tool-name">{tool.name}</span>
      <span className="agent-tool-summary" title={tool.summary}>{tool.summary}</span>
      {tool.elapsed ? <span className="agent-tool-elapsed">{tool.elapsed}</span> : null}
    </div>
  );
}

export function AgentToolRail({ tools = [] }) {
  if (!tools.length) return null;
  return (
    <div className="agent-tool-rail" aria-label="工具调用">
      {tools.map((tool, index) => (
        <div key={`${tool.id}-${index}`}>
          <StatusDotRow tool={tool} />
          {tool.status === 'failed' && tool.detail ? <p className="agent-tool-fail-note">{tool.detail}</p> : null}
        </div>
      ))}
    </div>
  );
}

export function AgentDedupPanel({ items = [], onOpen }) {
  if (!items) return null;
  if (!items.length) return <p className="agent-dedup-empty">未发现高度相似的已生效内容。</p>;
  return (
    <div className="agent-dedup-panel" aria-label="相似内容 Top 3">
      <strong>相似内容 Top 3</strong>
      {items.map((item) => (
        <button
          type="button"
          className="agent-dedup-row"
          key={item.id}
          title={item.name}
          onClick={() => onOpen?.(item.id)}
        >
          <span className="agent-dedup-badge">{item.similarityLabel || `${item.similarity}%`}</span>
          <span className="agent-dedup-copy">
            <b>{item.name}</b>
            <small>{item.summary}</small>
          </span>
          <span className="agent-dedup-source">{item.sourceType || '文档'}</span>
        </button>
      ))}
    </div>
  );
}

export function AgentClarify({ clarify, onPick }) {
  if (!clarify?.candidates?.length) return null;
  return (
    <div className="agent-clarify" aria-label="澄清对象">
      <p>{clarify.prompt || '你指的是哪一项？'}</p>
      <div className="agent-clarify-list" role="list">
        {clarify.candidates.map((item) => (
          <button type="button" className="agent-clarify-item" key={item.id} onClick={() => onPick(item)}>
            {item.type === 'folder' ? <Folder size={16} /> : <FileText size={16} />}
            <span>{item.name}</span>
            <small title={item.path}>{item.path}</small>
          </button>
        ))}
      </div>
    </div>
  );
}

export function AgentPreviewBlock({ preview, busy, onCancel, onConfirm, state, userId, onDestinationChange }) {
  if (!preview) return null;
  const cancelled = preview.status === 'cancelled';
  const done = preview.status === 'done';
  const destMissing = preview.destination && !preview.destination.spaceId;
  return (
    <section className="agent-preview-block" aria-label="预览">
      <div className="agent-preview-head">
        <span>{preview.title || '预览'}</span>
        {preview.typeLabel ? <em className="agent-type-tag">{preview.typeLabel}</em> : null}
        {cancelled ? <em style={{ fontSize: 12, color: '#9096a0', fontStyle: 'normal' }}>已取消</em> : null}
      </div>
      <div className="agent-preview-body">
        {(preview.fields || []).filter((field) => field.label !== '目标位置').map((field) => (
          <div className="agent-field-row" key={field.label}>
            <span>{field.label}</span>
            <strong title={field.value}>{field.value}</strong>
          </div>
        ))}
        {preview.destination && state ? (
          <AgentDestTree
            state={state}
            userId={userId}
            value={preview.destination}
            disabled={cancelled || done || busy}
            onChange={onDestinationChange}
          />
        ) : null}
      </div>
      <div className="agent-card-foot">
        <button type="button" className="agent-btn" disabled={cancelled || done || busy} onClick={onCancel}>取消</button>
        <button
          type="button"
          className={`agent-btn agent-btn-primary${busy ? ' is-loading' : ''}${done ? ' is-done' : ''}`}
          disabled={cancelled || done || busy || destMissing}
          onClick={onConfirm}
        >
          {done ? '已创建' : busy ? `${preview.primaryLabel || '创建'}中…` : (preview.primaryLabel || '创建')}
        </button>
      </div>
    </section>
  );
}

export function AgentOpConfirm({ card, busy, onCancel, onConfirm, state, userId, onDestinationChange }) {
  if (!card) return null;
  const done = card.status === 'done';
  const cancelled = card.status === 'cancelled';
  const [renameValue, setRenameValue] = useState(card.rename?.to || '');
  const isRename = card.toolId === 'rename-node';
  const destMissing = card.destination && !card.destination.spaceId;
  const destReason = card.destination && state
    ? destinationBlockedReason(state, { spaceId: card.destination.spaceId, parentId: card.destination.parentId || '' }, card.blockedIds || [])
    : '';
  const primaryDisabled = cancelled || done || busy || destMissing || !!destReason || (isRename && !String(renameValue || '').trim());
  const items = card.items || [];
  return (
    <section className={`agent-op-confirm${card.danger ? ' is-danger' : ''}`} aria-label="操作确认">
      {card.danger && card.dangerText ? <div className="agent-danger-bar">{card.dangerText}</div> : null}
      <div className="agent-op-title">{card.title}</div>
      <div className="agent-op-body">
        {isRename ? (
          <div className="agent-field-row">
            <span>变更后</span>
            <input
              className="agent-rename-input"
              aria-label="新名称"
              value={renameValue}
              disabled={cancelled || done}
              onChange={(event) => setRenameValue(event.target.value)}
            />
          </div>
        ) : null}
        {items.length ? (
          <div className="agent-name-scroll" aria-label="对象列表">
            {items.map((item) => (
              <div className="agent-name-row" key={item.id || item.name}>
                <FileText size={16} />
                <span title={item.name}>{item.name}</span>
              </div>
            ))}
          </div>
        ) : null}
        {(card.changes || []).map((row) => (
          <div className="agent-field-row" key={row.label}>
            <span>{row.label}</span>
            <strong>{row.value}</strong>
          </div>
        ))}
        {card.destination && state ? (
          <AgentDestTree
            state={state}
            userId={userId}
            value={card.destination}
            disabled={cancelled || done || busy}
            blockedIds={card.blockedIds || []}
            onChange={onDestinationChange}
          />
        ) : null}
        {card.restoreTo ? (
          <div className="agent-restore-to">
            <span>恢复到</span>
            {`恢复到：${card.restoreTo}`}
          </div>
        ) : null}
        {card.impact && !card.destination ? <p className="agent-op-impact">{card.impact}</p> : null}
      </div>
      <div className="agent-card-foot">
        <button type="button" className="agent-btn" disabled={cancelled || done || busy} onClick={onCancel}>取消</button>
        <button
          type="button"
          className={`agent-btn ${card.danger ? 'agent-btn-danger' : 'agent-btn-primary'}${busy ? ' is-loading' : ''}${done ? ' is-done' : ''}`}
          disabled={primaryDisabled}
          onClick={() => onConfirm(isRename ? { ...card.payload, name: String(renameValue).trim() } : card.payload)}
        >
          {done ? (card.danger ? '已删除' : '已确认') : busy ? '处理中…' : (card.primaryLabel || '确认')}
        </button>
      </div>
    </section>
  );
}

export function AgentArchiveConfirm({
  archive,
  busy,
  onChange,
  onExpand,
  onReject,
  onRejectConfirm,
  onReworkOpen,
  onReworkCancel,
  onReworkSubmit,
  onConfirm,
  onOpen,
}) {
  if (!archive) return null;
  const readonly = archive.status === 'active' || archive.status === 'rejected';
  const pending = archive.status === 'pending';
  const badgeClass = archive.status === 'active' ? 'is-active' : archive.status === 'rejected' ? 'is-rejected' : 'is-pending';
  const badgeText = archive.status === 'active' ? '已生效' : archive.status === 'rejected' ? '已拒绝' : '待审';
  return (
    <section className="agent-archive-confirm" aria-label="写入确认">
      <div className="agent-archive-prefix">{archive.status === 'active' ? '已写入' : '写入确认'}</div>
      <div className="agent-archive-head">
        <input
          className="agent-archive-title"
          aria-label="标题"
          value={archive.title}
          readOnly={readonly}
          onChange={(event) => onChange({ title: event.target.value })}
        />
        <span className={`agent-status-badge ${badgeClass}`}>{badgeText}</span>
      </div>
      {!String(archive.title || '').trim() && pending ? <p className="agent-archive-error">请填写标题</p> : null}
      <textarea
        className="agent-archive-summary"
        aria-label="摘要"
        rows={3}
        value={archive.summary}
        readOnly={readonly}
        onChange={(event) => onChange({ summary: event.target.value })}
      />
      <button type="button" className="agent-archive-toggle" aria-expanded={!!archive.expanded} onClick={onExpand}>
        {archive.expanded ? <CaretDown size={14} /> : <CaretRight size={14} />}
        展开正文与来源
      </button>
      {archive.expanded ? (
        <div className="agent-archive-expand">
          {archive.fileRevise?.fileName ? (
            <p className="agent-file-revise-note">
              {archive.replaceNodeId
                ? `确认后，这篇结构化文稿将覆盖原文件「${archive.fileRevise.fileName}」，原 PDF/PPT 不再保留。`
                : `演示说明：本轮无原文件「${archive.fileRevise.fileName}」样例，确认后新建结构化文稿，未覆盖原文件（未实删文件）。`}
            </p>
          ) : null}
          <textarea
            className="agent-archive-body"
            aria-label="正文"
            value={archive.body}
            readOnly={readonly}
            onChange={(event) => onChange({ body: event.target.value })}
          />
          <div className="agent-archive-source">
            <span>来源</span>
            <blockquote>{archive.source?.excerpt || archive.source?.label || '当前对话'}</blockquote>
          </div>
          <AgentDedupPanel items={archive.dedup || []} onOpen={onOpen} />
          <div className="agent-field-row">
            <span>目标位置</span>
            <strong>{archive.targetPath}</strong>
          </div>
        </div>
      ) : null}
      {archive.feedbackOpen ? (
        <div className="agent-feedback">
          <textarea
            aria-label="打回意见"
            placeholder="告诉 Agent 你希望怎么改…"
            value={archive.feedback || ''}
            onChange={(event) => onChange({ feedback: event.target.value })}
            onKeyDown={(event) => { if (event.key === 'Escape') onReworkCancel(); }}
          />
          <div className="agent-card-foot" style={{ borderTop: 0, padding: '8px 0 0', background: 'transparent' }}>
            <button type="button" className="agent-btn" onClick={onReworkCancel}>取消</button>
            <button
              type="button"
              className={`agent-btn agent-btn-primary${busy ? ' is-loading' : ''}`}
              disabled={!String(archive.feedback || '').trim() || busy}
              onClick={onReworkSubmit}
            >
              提交打回意见
            </button>
          </div>
        </div>
      ) : null}
      {archive.rejectConfirm ? (
        <div className="agent-feedback">
          <p style={{ margin: '0 0 8px', fontSize: 13 }}>确定拒绝这篇待审内容？拒绝后不可检索。</p>
          <div className="agent-card-foot" style={{ borderTop: 0, padding: 0, background: 'transparent' }}>
            <button type="button" className="agent-btn" onClick={() => onChange({ rejectConfirm: false })}>取消</button>
            <button type="button" className="agent-btn agent-btn-danger" onClick={onRejectConfirm}>确定拒绝</button>
          </div>
        </div>
      ) : null}
      <div className="agent-card-foot">
        {archive.status === 'active' ? (
          <>
            <button type="button" className="agent-btn is-done" disabled>已写入</button>
            {archive.nodeId ? <button type="button" className="agent-btn agent-btn-primary" onClick={() => onOpen?.(archive.nodeId)}>打开文档</button> : null}
          </>
        ) : (
          <>
            <button type="button" className="agent-btn" disabled={!pending || busy} onClick={onReject}>拒绝</button>
            <button type="button" className="agent-btn agent-btn-ghost-warn" disabled={!pending || busy} onClick={onReworkOpen}>打回</button>
            <button
              type="button"
              className={`agent-btn agent-btn-primary${busy ? ' is-loading' : ''}`}
              disabled={!pending || busy || !String(archive.title || '').trim()}
              onClick={onConfirm}
            >
              确认写入
            </button>
          </>
        )}
      </div>
    </section>
  );
}

export function AgentListResult({ items = [] }) {
  if (!items?.length) return null;
  return (
    <div className="agent-list-result" aria-label="列出内容结果">
      {items.map((item) => (
        <div className="agent-list-row" key={item.id || item.name}>
          <strong style={{ fontSize: 13, fontWeight: 500 }}>{item.name}</strong>
          <span className="agent-type-tag">{item.type}</span>
        </div>
      ))}
    </div>
  );
}

export function AgentSearchResult({ items = [], onOpen }) {
  if (!items) return null;
  return (
    <div className="agent-search-result" aria-label="搜索结果">
      {items.map((item) => (
        <div className="agent-search-row" key={item.id}>
          <button type="button" onClick={() => onOpen?.(item.id)}>{item.name}</button>
          <span className="agent-type-tag">{item.snippet || ''}</span>
        </div>
      ))}
    </div>
  );
}

export function AgentDocSegments({ segments, onMore }) {
  if (!segments) return null;
  const visible = (segments.parts || []).slice(0, (segments.index || 0) + 1);
  const hasMore = (segments.index || 0) < (segments.parts || []).length - 1;
  return (
    <div>
      {visible.map((part, index) => (
        <p key={index} style={{ whiteSpace: 'pre-wrap' }}>{part}</p>
      ))}
      {hasMore ? (
        <div className="agent-doc-more">
          <button type="button" onClick={onMore}>继续读取下段</button>
        </div>
      ) : null}
    </div>
  );
}

export {
  AgentSuggestCreate,
  AgentSuggestRevise,
  AgentModifyResult,
  AgentConflictCard,
  AgentSuggestMerge,
  AgentSuggestSplit,
} from './agentWritePanels.jsx';
