import { useState } from 'react';
import { CaretDown, CaretRight, FileText, Warning } from '@phosphor-icons/react';
import AgentDestTree from './AgentDestTree.jsx';

function locationLabel(state, node) {
  if (!node || !state) return '个人知识库';
  const space = (state.spaces || []).find((item) => item.id === node.spaceId);
  const parts = [space?.name || '个人知识库'];
  let parentId = node.parentId || '';
  const chain = [];
  while (parentId) {
    const folder = (state.nodes || []).find((item) => item.id === parentId);
    if (!folder) break;
    chain.unshift(folder.name);
    parentId = folder.parentId || '';
  }
  parts.push(...(chain.length ? chain : ['全部']));
  return parts.join(' / ');
}

export function AgentSuggestCreate({
  card,
  state,
  userId,
  busy,
  onChange,
  onAccept,
  onReject,
  onOpen,
}) {
  if (!card) return null;
  const intoFile = card.kind === 'into-file' || card.kind === 'content';
  const done = card.status === 'accepted' || card.status === 'rejected';
  const rejected = card.status === 'rejected';
  const accepted = card.status === 'accepted';
  const open = card.status === 'open';
  const dest = card.destination || { spaceId: 'space-personal', parentId: '', pathLabel: '周宁的个人知识库 / 全部' };
  const targetNode = intoFile
    ? (state?.nodes || []).find((node) => node.id === card.targetNodeId && !node.deletedAt)
    : null;
  const intoDisabledReason = intoFile
    ? (!card.targetNodeId || !targetNode
      ? '目标文件已不存在，无法新增内容。'
      : (!String(card.body || '').trim() ? '新增内容为空。' : ''))
    : '';
  const canAccept = open && !busy && (
    intoFile
      ? !!(card.targetNodeId && targetNode && String(card.body || '').trim())
      : !!(String(card.title || '').trim() && dest.spaceId)
  );
  const heading = intoFile ? '建议在文件内新增' : '建议新增文件';
  const capsule = intoFile ? '文件内' : '整个文件';
  const insertAt = card.insertAt || card.insertNote || '文件末尾';
  const pathLabel = card.targetPath || locationLabel(state, targetNode);
  return (
    <section
      className={`agent-suggest-create ${intoFile ? 'is-into-file' : 'is-new-file'}${accepted ? ' is-accepted' : ''}${rejected ? ' is-rejected' : ''}`}
      aria-label={heading}
      data-kind={intoFile ? 'into-file' : 'new-file'}
    >
      <div className="agent-write-head">
        <strong>{heading}</strong>
        {accepted ? (
          <span className="agent-status-badge is-active">已生效</span>
        ) : rejected ? (
          <span className="agent-status-badge is-rejected">已拒绝</span>
        ) : (
          <em className={`agent-type-tag ${intoFile ? 'is-into-file' : 'is-new-file'}`}>{capsule}</em>
        )}
      </div>
      {intoFile ? (
        <div className="agent-into-fields">
          <div className="agent-field-row">
            <span>目标文件</span>
            <button
              type="button"
              className="agent-target-link"
              disabled={!card.targetNodeId}
              onClick={() => onOpen?.(card.targetNodeId)}
            >
              {card.targetName || targetNode?.name || '目标文件'}
            </button>
          </div>
          <div className="agent-field-row">
            <span>所在位置</span>
            <strong title={pathLabel}>{pathLabel}</strong>
          </div>
          <div className="agent-field-row">
            <span>插入位置</span>
            <strong>{insertAt}</strong>
          </div>
          {card.notice ? <p className="agent-anchor-note">{card.notice}</p> : null}
          {intoDisabledReason && open ? <p className="agent-archive-error">{intoDisabledReason}</p> : null}
          <div className="agent-into-body-wrap">
            <span className="agent-into-body-label">新增内容</span>
            <pre className="agent-into-body">{card.body || ''}</pre>
          </div>
        </div>
      ) : (
        <>
          <div className="agent-field-row">
            <span>名称</span>
            <input
              className="agent-rename-input"
              aria-label="建议新增文件名称"
              value={card.title || ''}
              disabled={!open || busy}
              onChange={(event) => onChange({ title: event.target.value })}
            />
          </div>
          {!String(card.title || '').trim() && open ? <p className="agent-archive-error">请填写名称</p> : null}
          <div className="agent-field-row">
            <span>类型</span>
            <strong>{card.typeLabel || '文档'}</strong>
          </div>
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
              aria-label="建议新增文件正文"
              value={card.body || ''}
              readOnly={!open}
              onChange={(event) => onChange({ body: event.target.value })}
            />
          ) : null}
        </>
      )}
      <div className="agent-card-foot">
        {accepted ? (
          <button type="button" className="agent-btn is-done" disabled>已接受</button>
        ) : rejected ? (
          <button type="button" className="agent-btn is-done" disabled>已拒绝</button>
        ) : (
          <>
            <button type="button" className="agent-btn" disabled={!open || busy} onClick={onReject}>拒绝</button>
            <button type="button" className={`agent-btn agent-btn-primary${busy ? ' is-loading' : ''}`} disabled={!canAccept} onClick={onAccept}>
              {busy ? '写入中…' : '接受'}
            </button>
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
  const handled = new Set(card.handledIds || []);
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
            <div className={`agent-conflict-item${handled.has(item.id) ? ' is-handled' : ''}`} key={`s-${item.id}`}>
              <div>
                <strong>{item.name}{handled.has(item.id) ? <em className="agent-handled-tag">已处理</em> : null}</strong>
                <p>{item.reason}{item.similarity ? ` · ${item.similarity}` : ''}</p>
              </div>
              <div className="agent-conflict-actions">
                <button type="button" className="agent-btn" disabled={handled.has(item.id)} onClick={() => onRevise?.(item)}>修改</button>
                <button type="button" className="agent-btn agent-btn-danger" disabled={handled.has(item.id)} onClick={() => onDelete?.(item)}>删除</button>
              </div>
            </div>
          ))}
        </div>
      ) : null}
      {contradictions.length ? (
        <div className="agent-conflict-group">
          <h4>逻辑矛盾</h4>
          {contradictions.map((item) => (
            <div className={`agent-conflict-item${handled.has(item.id) ? ' is-handled' : ''}`} key={`c-${item.id}`}>
              <div>
                <strong><Warning size={14} /> {item.name}{handled.has(item.id) ? <em className="agent-handled-tag">已处理</em> : null}</strong>
                <ul>
                  {(item.lines || []).slice(0, 3).map((line) => <li key={line}>{line}</li>)}
                </ul>
              </div>
              <div className="agent-conflict-actions">
                <button type="button" className="agent-btn" disabled={handled.has(item.id)} onClick={() => onRevise?.(item)}>修改</button>
                <button type="button" className="agent-btn agent-btn-danger" disabled={handled.has(item.id)} onClick={() => onDelete?.(item)}>删除</button>
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}


export function AgentSuggestMerge({
  card,
  state,
  userId,
  busy,
  onChange,
  onAccept,
  onReject,
  onRegenerate,
  onOpen,
}) {
  if (!card) return null;
  const open = card.status === 'open';
  const accepted = card.status === 'accepted';
  const rejected = card.status === 'rejected';
  const sources = card.sources || [];
  const mode = card.mode || 'create';
  const dest = card.destination || { spaceId: card.lockSpaceId || '', parentId: '', pathLabel: '' };
  const replaceId = card.replaceNodeId || sources[0]?.id;
  const replaceName = sources.find((item) => item.id === replaceId)?.name || '目标文件';
  const otherProtected = sources.some((item) => item.id !== replaceId && item.protected);
  const titleOk = mode === 'replace' || !!String(card.title || '').trim();
  const bodyOk = !!String(card.body || '').trim();
  const destOk = mode === 'replace' || !!dest.spaceId;
  const replaceOk = mode !== 'replace' || sources.some((item) => item.id === replaceId);
  const canAccept = open && !busy && titleOk && bodyOk && destOk && replaceOk;
  const moveSource = (index, delta) => {
    const next = [...sources];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    const tmp = next[index];
    next[index] = next[target];
    next[target] = tmp;
    onChange?.({ sources: next });
  };
  return (
    <section
      className={`agent-suggest-merge${accepted ? ' is-accepted' : ''}${rejected ? ' is-rejected' : ''}${mode === 'replace' ? ' is-replace' : ''}`}
      aria-label="建议合并"
    >
      <div className="agent-write-head">
        <strong>建议合并</strong>
        {accepted ? (
          <span className="agent-status-badge is-active">已生效</span>
        ) : rejected ? (
          <span className="agent-status-badge is-rejected">已拒绝</span>
        ) : (
          <span className="agent-merge-tags">
            <em className="agent-type-tag is-merge">合并</em>
            {mode === 'replace' ? <em className="agent-type-tag is-replace-tag">整篇替换</em> : null}
          </span>
        )}
      </div>
      <div className="agent-merge-body">
        <div className="agent-ms-label-row">
          <span>源文件（合并顺序）</span>
        </div>
        <div className="agent-merge-sources" role="list">
          {sources.map((item, index) => (
            <div className="agent-merge-source-row" role="listitem" key={item.id}>
              <em>{index + 1}</em>
              <button type="button" className="agent-target-link" onClick={() => onOpen?.(item.id)}>{item.name}</button>
              {item.protected ? <span className="agent-protect-tag">保护</span> : null}
              <span className="agent-merge-order">
                <button type="button" className="agent-btn-text" disabled={!open || busy || index === 0} aria-label={`将「${item.name}」上移`} onClick={() => moveSource(index, -1)}>上</button>
                <button type="button" className="agent-btn-text" disabled={!open || busy || index === sources.length - 1} aria-label={`将「${item.name}」下移`} onClick={() => moveSource(index, 1)}>下</button>
              </span>
            </div>
          ))}
        </div>
        {mode === 'create' ? (
          <div className="agent-field-row">
            <span>合并后标题</span>
            <input
              className="agent-rename-input"
              aria-label="合并后标题"
              value={card.title || ''}
              disabled={!open || busy}
              onChange={(event) => onChange?.({ title: event.target.value, titleDirty: true })}
            />
          </div>
        ) : null}
        {!titleOk && open && mode === 'create' ? <p className="agent-archive-error">请填写合并后标题</p> : null}
        <button type="button" className="agent-archive-toggle" onClick={() => onChange?.({ expanded: !card.expanded })}>
          {card.expanded ? <CaretDown size={14} /> : <CaretRight size={14} />}
          {card.expanded ? '收起全文' : '展开全文'}
        </button>
        {card.expanded ? <pre className="agent-merge-preview">{card.body || ''}</pre> : null}
        <div className="agent-ms-label-row"><span>落库方式</span></div>
        <div className="agent-radio-group" role="radiogroup" aria-label="落库方式">
          <label className="agent-radio-row">
            <input type="radio" name={`merge-mode-${card.draftId}`} checked={mode === 'create'} disabled={!open || busy} onChange={() => onChange?.({ mode: 'create' })} />
            <span>新建文件（默认）</span>
          </label>
          <label className="agent-radio-row">
            <input type="radio" name={`merge-mode-${card.draftId}`} checked={mode === 'replace'} disabled={!open || busy} onChange={() => onChange?.({ mode: 'replace', replaceNodeId: replaceId })} />
            <span>覆盖其中一篇</span>
          </label>
        </div>
        {mode === 'create' ? (
          <AgentDestTree
            state={state}
            userId={userId}
            value={dest}
            disabled={!open || busy}
            lockSpaceId={card.lockSpaceId || dest.spaceId}
            onChange={(destination) => onChange?.({ destination })}
          />
        ) : (
          <div className="agent-merge-replace">
            <p className="agent-replace-banner">整篇替换：接受后目标文件全文被合并结果替换，不是建议修订里的局部改写。</p>
            <div className="agent-field-row">
              <span>覆盖目标</span>
              <select
                className="agent-select"
                aria-label="覆盖目标"
                disabled={!open || busy}
                value={replaceId}
                onChange={(event) => onChange?.({ replaceNodeId: event.target.value })}
              >
                {sources.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </div>
            <p className="agent-replace-hint">将整篇替换「{replaceName}」的正文（文件名不变）。</p>
            <label className={`agent-check-row${otherProtected ? ' is-disabled' : ''}`}>
              <input
                type="checkbox"
                disabled={!open || busy || otherProtected}
                checked={!!card.trashOtherSources && !otherProtected}
                onChange={(event) => onChange?.({ trashOtherSources: event.target.checked })}
              />
              <span>接受后将其他源移入回收站</span>
            </label>
            {otherProtected ? <p className="agent-protect-note">含受保护说明文档，不能移入回收站。</p> : null}
          </div>
        )}
        {card.notice ? <p className="agent-regen-note">{card.notice}</p> : null}
        {card.error ? <p className="agent-archive-error">{card.error}</p> : null}
      </div>
      {card.feedbackOpen ? (
        <div className="agent-feedback">
          <textarea
            aria-label="重新生成意见"
            placeholder="告诉 Agent 你希望怎么改合并稿…"
            value={card.feedback || ''}
            onChange={(event) => onChange?.({ feedback: event.target.value })}
          />
          <div className="agent-card-foot" style={{ borderTop: 0, padding: '8px 0 0', background: 'transparent' }}>
            <button type="button" className="agent-btn" onClick={() => onChange?.({ feedbackOpen: false, feedback: '' })}>取消</button>
            <button type="button" className="agent-btn agent-btn-primary" onClick={() => onRegenerate?.(card.feedback)}>重新生成</button>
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
              <button type="button" className="agent-btn agent-btn-ghost-warn" disabled={!open || busy} onClick={() => onChange?.({ feedbackOpen: true })}>重新生成</button>
              <button type="button" className={`agent-btn agent-btn-primary${busy ? ' is-loading' : ''}`} disabled={!canAccept} onClick={onAccept}>
                {busy ? '合并中…' : '接受'}
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
}

export function AgentSuggestSplit({
  card,
  state,
  userId,
  busy,
  onChange,
  onAccept,
  onReject,
  onRegenerate,
  onOpen,
}) {
  if (!card) return null;
  const open = card.status === 'open';
  const accepted = card.status === 'accepted';
  const rejected = card.status === 'rejected';
  const parts = card.parts || [];
  const selectedCount = parts.filter((part) => part.selected !== false && String(part.title || '').trim()).length;
  const dest = card.destination || { spaceId: card.lockSpaceId || '', parentId: '', pathLabel: '' };
  const canAccept = open && !busy && selectedCount > 0 && !!dest.spaceId;
  const patchPart = (id, partial) => {
    onChange?.({
      parts: parts.map((part) => (part.id === id ? { ...part, ...partial } : part)),
    });
  };
  return (
    <section className={`agent-suggest-split${accepted ? ' is-accepted' : ''}${rejected ? ' is-rejected' : ''}`} aria-label="建议拆分">
      <div className="agent-write-head">
        <strong>建议拆分</strong>
        {accepted ? (
          <span className="agent-status-badge is-active">已生效</span>
        ) : rejected ? (
          <span className="agent-status-badge is-rejected">已拒绝</span>
        ) : (
          <em className="agent-type-tag is-split">拆分</em>
        )}
      </div>
      <div className="agent-split-body">
        <div className="agent-field-row">
          <span>源文件</span>
          <button type="button" className="agent-target-link" onClick={() => onOpen?.(card.sourceId)}>{card.sourceName}</button>
          {card.sourceProtected ? <span className="agent-protect-tag">保护</span> : null}
        </div>
        <AgentDestTree
          state={state}
          userId={userId}
          value={dest}
          disabled={!open || busy}
          lockSpaceId={card.lockSpaceId || dest.spaceId}
          onChange={(destination) => onChange?.({ destination })}
        />
        <div className="agent-ms-label-row">
          <span>拆分结果（最多 6 篇）</span>
          <em>已选 {selectedCount} / {parts.length}</em>
        </div>
        {card.truncateNote ? <p className="agent-truncate-note">{card.truncateNote}</p> : null}
        <div className="agent-split-parts">
          {parts.map((part) => {
            const titleEmpty = !String(part.title || '').trim();
            return (
              <div className={`agent-split-part${part.expanded ? ' is-open' : ''}`} key={part.id}>
                <div className="agent-split-part-head">
                  <label className={`agent-check-row${titleEmpty ? ' is-disabled' : ''}`}>
                    <input
                      type="checkbox"
                      disabled={!open || busy || titleEmpty}
                      checked={part.selected !== false && !titleEmpty}
                      onChange={(event) => patchPart(part.id, { selected: event.target.checked })}
                    />
                  </label>
                  <input
                    className="agent-rename-input"
                    aria-label="拆分篇目标题"
                    value={part.title || ''}
                    disabled={!open || busy}
                    onChange={(event) => patchPart(part.id, { title: event.target.value })}
                  />
                  <button type="button" className="agent-btn-text" onClick={() => patchPart(part.id, { expanded: !part.expanded })}>
                    {part.expanded ? '收起预览' : '展开预览'}
                  </button>
                </div>
                {titleEmpty && open ? <p className="agent-archive-error">请补全标题后再勾选</p> : null}
                <p className={`agent-split-excerpt${part.expanded ? ' is-hidden' : ''}`}>{String(part.body || '').replace(/\s+/g, ' ').slice(0, 96)}</p>
                {part.expanded ? <pre className="agent-merge-preview">{part.body || ''}</pre> : null}
              </div>
            );
          })}
        </div>
        <div className="agent-ms-label-row"><span>源文件处理</span></div>
        <div className="agent-radio-group" role="radiogroup" aria-label="源文件处理">
          <label className="agent-radio-row">
            <input type="radio" name={`split-trash-${card.draftId}`} checked={!card.trashSource} disabled={!open || busy} onChange={() => onChange?.({ trashSource: false })} />
            <span>保留源文件（默认）</span>
          </label>
          <label className={`agent-radio-row${card.sourceProtected ? ' is-disabled' : ''}`}>
            <input
              type="radio"
              name={`split-trash-${card.draftId}`}
              checked={!!card.trashSource && !card.sourceProtected}
              disabled={!open || busy || card.sourceProtected}
              onChange={() => onChange?.({ trashSource: true })}
            />
            <span>接受后将源文件移入回收站</span>
          </label>
        </div>
        {card.sourceProtected ? <p className="agent-protect-note">源文件为受保护说明文档，不能移入回收站。</p> : null}
        {!selectedCount && open ? <p className="agent-archive-error">请至少勾选 1 篇</p> : null}
        {card.notice ? <p className="agent-regen-note">{card.notice}</p> : null}
        {card.error ? <p className="agent-archive-error">{card.error}</p> : null}
      </div>
      {card.feedbackOpen ? (
        <div className="agent-feedback">
          <textarea
            aria-label="重新生成意见"
            placeholder="告诉 Agent 你希望怎么改拆分结果…"
            value={card.feedback || ''}
            onChange={(event) => onChange?.({ feedback: event.target.value })}
          />
          <div className="agent-card-foot" style={{ borderTop: 0, padding: '8px 0 0', background: 'transparent' }}>
            <button type="button" className="agent-btn" onClick={() => onChange?.({ feedbackOpen: false, feedback: '' })}>取消</button>
            <button type="button" className="agent-btn agent-btn-primary" onClick={() => onRegenerate?.(card.feedback)}>重新生成</button>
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
              <button type="button" className="agent-btn agent-btn-ghost-warn" disabled={!open || busy} onClick={() => onChange?.({ feedbackOpen: true })}>重新生成</button>
              <button type="button" className={`agent-btn agent-btn-primary${busy ? ' is-loading' : ''}`} disabled={!canAccept} onClick={onAccept}>
                {busy ? '落库中…' : '接受所选'}
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
