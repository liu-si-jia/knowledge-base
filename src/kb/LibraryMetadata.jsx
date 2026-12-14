import useDiscardGuard from './useDiscardGuard.jsx';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Shuffle, PencilSimple, X } from '@phosphor-icons/react';
import LibraryIconField, { persistLibraryIcon, readLibraryImage } from './libraryIcons.jsx';
import { COVER_CATEGORIES, LIBRARY_COVERS, coverPreset, DEFAULT_LIBRARY_COVER, normalizeLibraryCover, libraryAiVectorized } from './libraryCovers.js';
import { useLocationDialog } from './LocationPicker.jsx';
import './libraryMetadata.css';

export { DEFAULT_LIBRARY_COVER, normalizeLibraryCover, libraryAiVectorized } from './libraryCovers.js';

export const AI_VECTORIZE_HINT = '开启后，知识库内容会通过 AI 进行向量化存储，之后可以通过 AI 进行查询。';
export const AI_VECTORIZE_OFF_NOTE = '已关闭 AI 向量化，该知识库将不能再用 AI 查询。';

export async function persistLibraryCover(draft) {
  try {
    const safe = normalizeLibraryCover(draft?.kind === 'image' ? DEFAULT_LIBRARY_COVER : draft);
    const result = await persistLibraryIcon(safe);
    return { cover: result.icon, rollback: result.rollback };
  } catch {
    throw Error('封面保存失败，请重试');
  }
}

export function LibraryCoverSurface({ cover, className = '', style = {} }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    let live = true, href = '';
    setUrl('');
    if (cover?.kind !== 'image') return;
    (cover.file ? Promise.resolve(cover.file) : readLibraryImage(cover.blobId)).then(blob => {
      if (!live || !blob) return;
      href = URL.createObjectURL(blob);
      setUrl(href);
    }).catch(() => {});
    return () => {
      live = false;
      if (href) URL.revokeObjectURL(href);
    };
  }, [cover?.kind, cover?.file, cover?.blobId]);
  const preset = coverPreset(cover);
  const uploaded = cover?.kind === 'image' ? 'is-uploaded-cover' : '';
  const bg = url ? ('url("' + url + '")') : preset.backgroundImage;
  return <span aria-hidden="true" className={'library-cover-surface ' + uploaded + ' ' + className} style={{ backgroundColor: preset.color, backgroundImage: bg, ...style }} />;
}

function CoverPicker({ value, onChange, name, description, disabled = false, legacyTone = '' }) {
  const [category, setCategory] = useState('全部');
  const display = normalizeLibraryCover(value);
  const choices = LIBRARY_COVERS.filter(c => category === '全部' || c.category === category);
  const toneClass = display?.key === 'original' ? legacyTone : '';
  return <section className="library-cover-field" aria-label="设置封面">
    <h3>设置封面</h3>
    <div className="library-cover-picker">
      <div className={'library-cover-preview ' + toneClass} aria-label="知识库封面预览">
        {display?.key !== 'original' && <LibraryCoverSurface cover={display} />}
        <div><strong title={name.trim() || '知识库名称'}>{name.trim() || '知识库名称'}</strong><p>{description.trim() || '添加简介，让大家了解知识库的用途。'}</p></div>
      </div>
      <div className="library-cover-options">
        <div className="library-cover-toolbar">
          <div className="library-cover-tabs" role="tablist" aria-label="封面分类">{COVER_CATEGORIES.map(label => <button type="button" role="tab" aria-selected={category === label} key={label} disabled={disabled} onClick={() => setCategory(label)}>{label}</button>)}</div>
          <div className="library-cover-actions">
            <button type="button" disabled={disabled} onClick={() => {
              const pool = choices.filter(c => c.key !== display?.key);
              if (pool.length) onChange({ kind: 'preset', key: pool[Math.floor(Math.random() * pool.length)].key });
            }}><Shuffle size={13} /><span>随机封面</span></button>
          </div>
        </div>
        <div className="library-cover-grid" data-category={category} role="group" aria-label="可选封面">{choices.map(preset => {
          const selected = display?.key === preset.key;
          return <button type="button" className={'library-cover-option ' + (selected ? 'selected' : '')} key={preset.key} disabled={disabled} aria-label={'使用封面 ' + preset.label} aria-pressed={selected} title={preset.label} onClick={() => onChange({ kind: 'preset', key: preset.key })}><LibraryCoverSurface cover={{ kind: 'preset', key: preset.key }} />{selected && <Check size={12} weight="bold" />}</button>;
        })}</div>
      </div>
    </div>
  </section>;
}

function CoverDialog({ value, onConfirm, onClose, name, description, legacyTone }) {
  const [draft, setDraft] = useState(() => normalizeLibraryCover(value));
  const root = useRef(null);
  const initialCover = useRef(JSON.stringify(normalizeLibraryCover(value)));
  const { requestClose, prompt } = useDiscardGuard(JSON.stringify(draft) !== initialCover.current, onClose, false);
  useLocationDialog(root, requestClose);
  return createPortal(<>{prompt}<div className="subject-picker-backdrop library-cover-dialog-backdrop" onMouseDown={e => { e.stopPropagation(); if (e.target === e.currentTarget) requestClose(); }}><section ref={root} className="knowledge-product-dialog access-dialog library-cover-dialog" role="dialog" aria-modal="true" aria-label="设置知识库封面" onKeyDownCapture={e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); requestClose(); } }}>
    <header><h2>设置封面</h2><button type="button" className="access-close" aria-label="关闭封面设置" onClick={requestClose}><X size={18} /></button></header>
    <div className="library-details-fields"><CoverPicker value={draft} onChange={setDraft} name={name} description={description} legacyTone={legacyTone} /></div>
    <footer><button type="button" onClick={requestClose}>取消</button><button type="button" className="library-cover-confirm" onClick={() => { onConfirm(normalizeLibraryCover(draft)); onClose(); }}>使用封面</button></footer>
  </section></div></>, document.body);
}

export default function LibraryMetadata({ name, setName, description, setDescription, icon, setIcon, cover, setCover, aiVectorized = true, setAiVectorized, disabled = false, onLoadingChange, onEdit, legacyTone = '' }) {
  const nameId = useId(), descriptionId = useId(), hintId = useId(), noteId = useId();
  const [coverOpen, setCoverOpen] = useState(false);
  const closeCover = () => { setCoverOpen(false); onLoadingChange?.(false); };
  const enabled = libraryAiVectorized(aiVectorized);
  const displayCover = normalizeLibraryCover(cover);
  const coverTone = displayCover?.key === 'original' ? legacyTone : '';
  const countDescribed = nameId + '-count';
  const switchDescribed = enabled ? hintId : (hintId + ' ' + noteId);
  return <div className="library-details-fields library-metadata-overview">
    <div className="library-cover-summary"><span className="library-field-label">封面</span><button type="button" className={'library-cover-summary-button ' + coverTone} disabled={disabled} aria-label="设置知识库封面" title="点击更换封面" onClick={() => setCoverOpen(true)}>{displayCover?.key !== 'original' && <LibraryCoverSurface cover={displayCover} />}<span className="library-cover-summary-text"><strong title={name.trim() || '知识库名称'}>{name.trim() || '知识库名称'}</strong><span title={description.trim() || ''}>{description.trim() || '添加简介，让大家了解知识库的用途。'}</span></span><span className="library-cover-edit"><PencilSimple size={13} />更换封面</span></button></div>
    <div className="library-metadata-text-fields">
      <div className="library-name-field">
        <label htmlFor={nameId}>名称</label>
        <div className="library-name-control">
          <LibraryIconField compact value={icon} onChange={setIcon} disabled={disabled} />
          <span className="library-name-divider" />
          <input id={nameId} data-name-field aria-label="知识库名称" aria-describedby={countDescribed} maxLength={40} disabled={disabled} value={name} placeholder="请输入知识库名称" onChange={e => { setName(e.target.value); onEdit?.(); }} />
          <small className="library-field-count" id={countDescribed}>{name.length} / 40</small>
          {setAiVectorized && <label className="library-ai-vectorize" title={AI_VECTORIZE_HINT}>
            <input type="checkbox" role="switch" aria-checked={enabled} aria-label="AI向量化" aria-describedby={switchDescribed} disabled={disabled} checked={enabled} onChange={e => { setAiVectorized(e.target.checked); onEdit?.(); }} />
            <span>AI向量化</span>
          </label>}
        </div>
        <span id={hintId} className="library-ai-vectorize-hint" hidden>{AI_VECTORIZE_HINT}</span>
        {setAiVectorized && !enabled && <p id={noteId} className="library-ai-vectorize-note" role="status">{AI_VECTORIZE_OFF_NOTE}</p>}
      </div>
      <div className="library-description-field"><label htmlFor={descriptionId}>简介</label><div className="library-description-control"><textarea id={descriptionId} aria-label="知识库简介" aria-describedby={descriptionId + '-count'} maxLength={300} disabled={disabled} value={description} placeholder="介绍这个知识库的用途" onChange={e => { setDescription(e.target.value); onEdit?.(); }} /><small className="library-field-count" id={descriptionId + '-count'}>{description.length} / 300</small></div></div>
    </div>
    {coverOpen && <CoverDialog value={cover} onConfirm={setCover} onClose={closeCover} name={name} description={description} legacyTone={legacyTone} />}
  </div>;
}
