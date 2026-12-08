import { useMemo, useState } from 'react';
import { CaretDown, CaretRight, FolderSimple, Books } from '@phosphor-icons/react';
import {
  destinationBlockedReason,
  destinationPathLabel,
  folderChildren,
  personalSpacesForUser,
} from './agentDest.js';

function FolderBranch({ state, spaceId, parentId, depth, value, expanded, toggle, onSelect, disabled, blockedIds }) {
  const folders = folderChildren(state, spaceId, parentId);
  return folders.map((folder) => {
    const open = expanded.has(folder.id);
    const selected = value?.spaceId === spaceId && value?.parentId === folder.id;
    const blocked = !!destinationBlockedReason(state, { spaceId, parentId: folder.id }, blockedIds);
    return (
      <div key={folder.id}>
        <div
          role="treeitem"
          aria-selected={selected}
          aria-expanded={open}
          aria-disabled={disabled || blocked}
          className={`agent-dest-row${selected ? ' is-selected' : ''}${blocked ? ' is-disabled' : ''}`}
          style={{ paddingLeft: 10 + depth * 16 }}
        >
          <button
            type="button"
            className="agent-dest-caret"
            aria-label={`${open ? '收起' : '展开'} ${folder.name}`}
            disabled={disabled}
            onClick={(event) => { event.stopPropagation(); toggle(folder.id); }}
          >
            {open ? <CaretDown size={14} /> : <CaretRight size={14} />}
          </button>
          <button
            type="button"
            className="agent-dest-pick"
            disabled={disabled || blocked}
            title={folder.name}
            onClick={() => onSelect({ spaceId, parentId: folder.id })}
          >
            <FolderSimple size={16} />
            <span>{folder.name}</span>
          </button>
        </div>
        {open ? (
          <FolderBranch
            state={state}
            spaceId={spaceId}
            parentId={folder.id}
            depth={depth + 1}
            value={value}
            expanded={expanded}
            toggle={toggle}
            onSelect={onSelect}
            disabled={disabled}
            blockedIds={blockedIds}
          />
        ) : null}
      </div>
    );
  });
}

export default function AgentDestTree({
  state,
  userId,
  value,
  onChange,
  disabled = false,
  blockedIds = [],
  open: forceOpen,
  lockSpaceId = '',
}) {
  const spaces = useMemo(() => personalSpacesForUser(state, userId, lockSpaceId), [state, userId, lockSpaceId]);
  const [panelOpen, setPanelOpen] = useState(false);
  const [expanded, setExpanded] = useState(() => new Set(value?.spaceId ? [value.spaceId] : []));
  const [query, setQuery] = useState('');
  const shown = forceOpen || panelOpen;
  const nodeCount = spaces.reduce((sum, space) => sum + folderChildren(state, space.id, '').length, spaces.length);
  const showFilter = nodeCount > 8;
  const path = value?.pathLabel || (value ? destinationPathLabel(state, value.spaceId, value.parentId || '') : '请选择目标位置');
  const currentReason = value?.spaceId
    ? destinationBlockedReason(state, { spaceId: value.spaceId, parentId: value.parentId || '' }, blockedIds)
    : (blockedIds?.length ? '' : '');

  const toggle = (id) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const select = (next) => {
    const pathLabel = destinationPathLabel(state, next.spaceId, next.parentId || '');
    onChange?.({ ...next, parentId: next.parentId || '', pathLabel });
    setPanelOpen(false);
  };

  const filteredSpaces = spaces.filter((space) => {
    if (!query.trim()) return true;
    const needle = query.trim().toLowerCase();
    if (space.name.toLowerCase().includes(needle)) return true;
    return folderChildren(state, space.id, '').some((folder) => folder.name.toLowerCase().includes(needle));
  });

  return (
    <div className={`agent-dest-tree${disabled ? ' is-disabled' : ''}`}>
      <label className="agent-dest-label">目标位置</label>
      <button
        type="button"
        className="agent-dest-summary"
        aria-expanded={shown}
        disabled={disabled}
        onClick={() => setPanelOpen((open) => !open)}
      >
        <span>{path}</span>
        {shown ? <CaretDown size={14} /> : <CaretRight size={14} />}
      </button>
      {shown ? (
        <div className="agent-dest-panel" role="tree" aria-label="选择个人知识库或文件夹">
          {showFilter ? (
            <input
              className="agent-dest-filter"
              value={query}
              placeholder="筛选个人库或文件夹"
              onChange={(event) => setQuery(event.target.value)}
            />
          ) : null}
          {!spaces.length ? (
            <p className="agent-dest-empty">{lockSpaceId ? '源所在个人知识库不可用。' : '当前没有可写入的个人知识库。'}</p>
          ) : !filteredSpaces.length ? (
            <p className="agent-dest-empty">没有匹配的库或文件夹。</p>
          ) : filteredSpaces.map((space) => {
            const open = expanded.has(space.id) || !!query.trim();
            const selected = value?.spaceId === space.id && !(value?.parentId);
            const folders = folderChildren(state, space.id, '');
            return (
              <div key={space.id}>
                <div
                  role="treeitem"
                  aria-selected={selected}
                  aria-expanded={open}
                  className={`agent-dest-row${selected ? ' is-selected' : ''}`}
                  style={{ paddingLeft: 10 }}
                >
                  <button
                    type="button"
                    className="agent-dest-caret"
                    aria-label={`${open ? '收起' : '展开'} ${space.name}`}
                    disabled={disabled}
                    onClick={(event) => { event.stopPropagation(); toggle(space.id); }}
                  >
                    {open ? <CaretDown size={14} /> : <CaretRight size={14} />}
                  </button>
                  <button
                    type="button"
                    className="agent-dest-pick"
                    disabled={disabled}
                    title={space.name}
                    onClick={() => select({ spaceId: space.id, parentId: '' })}
                  >
                    <Books size={16} />
                    <span>{space.name}</span>
                    <em>全部</em>
                  </button>
                </div>
                {open ? (
                  <>
                    {!folders.length ? <p className="agent-dest-hint" style={{ paddingLeft: 42 }}>该库还没有文件夹，可以选择库根「全部」。</p> : null}
                    <FolderBranch
                      state={state}
                      spaceId={space.id}
                      parentId=""
                      depth={1}
                      value={value}
                      expanded={expanded}
                      toggle={toggle}
                      onSelect={select}
                      disabled={disabled}
                      blockedIds={blockedIds}
                    />
                  </>
                ) : null}
              </div>
            );
          })}
          <p className="agent-dest-current" aria-live="polite">{`当前：${path}`}</p>
          {currentReason ? <p className="agent-dest-blocked" role="alert">{currentReason}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
