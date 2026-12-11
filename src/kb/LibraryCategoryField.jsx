import { useState } from 'react';
import { libraryTagFieldHint, pendingLibraryTagId, isPendingLibraryTagId, pendingLibraryTagName } from './libraryCategories.js';

export default function LibraryCategoryField({ options = [], value = [], onChange, disabled = false, scope = 'shared' }) {
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const selected = new Set(value || []);
  const optionMap = new Map(options.map(item => [item.id, item]));
  for (const id of value || []) {
    if (isPendingLibraryTagId(id) && !optionMap.has(id)) {
      optionMap.set(id, { id, name: pendingLibraryTagName(id) });
    }
  }
  const visible = [...optionMap.values()];
  const toggle = id => {
    const next = selected.has(id) ? value.filter(item => item !== id) : [...value, id];
    onChange(next);
    setError('');
  };
  const create = () => {
    const name = draft.trim().replace(/\s+/g, ' ');
    if (!name) { setError('请输入标签名称'); return; }
    if (name.length > 20) { setError('标签名称不能超过 20 个字符'); return; }
    const existing = visible.find(item => item.name.toLocaleLowerCase() === name.toLocaleLowerCase());
    if (existing) {
      if (!selected.has(existing.id)) onChange([...value, existing.id]);
      setDraft('');
      setError('');
      return;
    }
    const pendingId = pendingLibraryTagId(name);
    if (!selected.has(pendingId)) onChange([...value, pendingId]);
    setDraft('');
    setError('');
  };
  return <fieldset className="library-category-field" disabled={disabled}>
    <legend>标签</legend>
    <p>{libraryTagFieldHint(scope)}</p>
    <div className="library-category-options" role="group" aria-label="已选标签">
      {visible.map(item => <label key={item.id}><input type="checkbox" name="library-category-choice" value={item.id} checked={selected.has(item.id)} onChange={() => toggle(item.id)} /><span>{item.name}</span></label>)}
      {!visible.length && <span className="library-category-empty">暂无标签，可在下方新建</span>}
    </div>
    <div className="library-category-create">
      <input type="text" aria-label="新建标签" placeholder="输入新标签名称" value={draft} disabled={disabled} maxLength={20} onChange={e => { setDraft(e.target.value); setError(''); }} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); create(); } }} />
      <button type="button" disabled={disabled || !draft.trim()} onClick={create}>新建标签</button>
    </div>
    {error && <p className="library-category-create-error" role="alert">{error}</p>}
  </fieldset>;
}
