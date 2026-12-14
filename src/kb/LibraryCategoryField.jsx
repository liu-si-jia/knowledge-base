import { useEffect, useRef, useState } from 'react';
import { pendingLibraryTagId, isPendingLibraryTagId, pendingLibraryTagName } from './libraryCategories.js';

export default function LibraryCategoryField({ options = [], value = [], onChange, disabled = false }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [sessionTags, setSessionTags] = useState([]);
  const inputRef = useRef(null);
  const selected = new Set(value || []);
  const optionMap = new Map(options.map(item => [item.id, item]));
  for (const tag of sessionTags) {
    if (!optionMap.has(tag.id)) optionMap.set(tag.id, tag);
  }
  for (const id of value || []) {
    if (isPendingLibraryTagId(id) && !optionMap.has(id)) {
      optionMap.set(id, { id, name: pendingLibraryTagName(id) });
    }
  }
  const visible = [...optionMap.values()];
  useEffect(() => { if (open) inputRef.current?.focus(); }, [open]);
  const toggle = id => {
    const next = selected.has(id) ? value.filter(item => item !== id) : [...value, id];
    onChange(next);
    setError('');
  };
  const close = () => { setOpen(false); setDraft(''); setError(''); };
  const create = () => {
    const name = draft.trim().replace(/\s+/g, ' ');
    if (!name) { setError('请输入标签名称'); return; }
    if (name.length > 20) { setError('标签名称不能超过 20 个字符'); return; }
    const existing = visible.find(item => item.name.toLocaleLowerCase() === name.toLocaleLowerCase());
    if (existing) {
      if (!selected.has(existing.id)) onChange([...value, existing.id]);
      close();
      return;
    }
    const pendingId = pendingLibraryTagId(name);
    setSessionTags(tags => tags.some(tag => tag.id === pendingId) ? tags : [...tags, { id: pendingId, name }]);
    if (!selected.has(pendingId)) onChange([...value, pendingId]);
    close();
  };
  return <fieldset className="library-category-field" disabled={disabled}>
    <legend>标签</legend>
    <div className="library-category-options" role="group" aria-label="已选标签">
      {visible.map(item => <label key={item.id}><input type="checkbox" name="library-category-choice" value={item.id} checked={selected.has(item.id)} onChange={() => toggle(item.id)} /><span>{item.name}</span></label>)}
      <button type="button" className="library-tag-add" aria-label="新建标签" title="新建标签" aria-expanded={open} disabled={disabled} onClick={() => { if (open) close(); else { setOpen(true); setError(''); } }}>+</button>
      {open && <div className="library-tag-inline-create">
        <input ref={inputRef} type="text" aria-label="新标签名称" placeholder="输入新标签名称" value={draft} disabled={disabled} maxLength={20} onChange={e => { setDraft(e.target.value); setError(''); }} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); create(); } if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } }} />
        <button type="button" className="library-tag-inline-confirm" aria-label="确认新增标签" disabled={disabled} onClick={create}>确定</button>
      </div>}
    </div>
    {error && <p className="library-category-create-error" role="alert">{error}</p>}
  </fieldset>;
}
