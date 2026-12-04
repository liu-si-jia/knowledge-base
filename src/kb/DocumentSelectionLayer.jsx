import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUp, ChatTeardropText, X } from '@phosphor-icons/react';
import DocumentSelectionToolbar from './DocumentSelectionToolbar.jsx';
import { ASK_POPUP_PLACEHOLDER, UNAUTHORIZED_EDIT, placeSelectionChrome, prefersReducedMotion, writingCardAnswer, writingCardPhase } from './documentAskAi.js';

function visibleBodyBounds(sheet, drawerOpen) {
  const area = sheet?.closest?.('.document-scroll-area');
  const areaBox = (area || sheet)?.getBoundingClientRect?.() || { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
  const status = sheet?.ownerDocument?.querySelector?.('.knowledge-doc-shell .document-status-bar')?.getBoundingClientRect();
  const drawer = drawerOpen ? sheet?.ownerDocument?.querySelector?.('.knowledge-doc-shell .document-ai-panel')?.getBoundingClientRect() : null;
  return {
    left: areaBox.left,
    top: areaBox.top,
    right: drawer ? Math.min(areaBox.right, drawer.left) : areaBox.right,
    bottom: status ? Math.min(areaBox.bottom, status.top) : Math.min(areaBox.bottom, window.innerHeight),
  };
}

function readBox(value) {
  try {
    if (value && typeof value.getBoundingClientRect === 'function') return value.getBoundingClientRect();
  } catch { /* jsdom Range may not implement getBoundingClientRect */ }
  return null;
}

function currentSelectionBox(selection) {
  if (selection?.field?.isConnected && typeof selection.field.selectionStart === 'number') return readBox(selection.field) || selection.box || null;
  if (selection?.range?.startContainer?.isConnected) return readBox(selection.range) || selection.box || null;
  return selection?.box || null;
}

export default function DocumentSelectionLayer({
  selection,
  writingCard,
  canCopy,
  drawerOpen,
  sheet,
  now,
  onCopy,
  onRewrite,
  onDismissSelection,
  onInsertToDialog,
  onStartWriting,
  onStopWriting,
  onCloseWriting,
  onReplace,
  onInsertIntoDoc,
}) {
  const popupRef = useRef(null);
  const cardRef = useRef(null);
  const [draft, setDraft] = useState('');
  const [coords, setCoords] = useState(() => ({
    toolbar: selection?.toolbar || { left: 0, top: 0 },
    popup: selection?.popup || { left: 0, top: 0 },
    card: writingCard?.position || { left: 0, top: 0 },
  }));

  useEffect(() => { setDraft(''); }, [selection?.text, selection?.id]);

  const relayout = () => {
    const box = writingCard?.box || currentSelectionBox(selection);
    if (!box) return;
    const bounds = visibleBodyBounds(sheet, drawerOpen);
    const toolbarSize = { width: 220, height: 42 };
    const popupEl = writingCard ? cardRef.current : popupRef.current;
    const popupSize = popupEl
      ? { width: popupEl.offsetWidth, height: popupEl.offsetHeight }
      : { width: writingCard ? 360 : 320, height: writingCard ? 72 : 160 };
    const placed = placeSelectionChrome(box, toolbarSize, popupSize, bounds);
    setCoords({ toolbar: placed.toolbar, popup: placed.popup, card: placed.popup });
  };

  useLayoutEffect(() => { relayout(); }, [selection, writingCard, drawerOpen, now]);

  useEffect(() => {
    const area = sheet?.closest?.('.document-scroll-area');
    const onScroll = () => relayout();
    area?.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      area?.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [sheet, selection, writingCard, drawerOpen]);

  useEffect(() => {
    if (!writingCard) return;
    const outside = (event) => {
      if (!event.target.closest('.doc-writing-result-card, .doc-selection-toolbar, .doc-selection-ask-popup')) onCloseWriting();
    };
    const close = (event) => { if (event.key === 'Escape') onCloseWriting(); };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', close);
    };
  }, [writingCard, onCloseWriting]);

  const reduced = prefersReducedMotion();
  const cardStatus = writingCard
    ? (writingCard.status === 'stopped' ? 'stopped' : writingCardPhase(writingCard.startedAt, now, reduced) === 'done' ? 'done' : 'generating')
    : null;
  const cardText = writingCard && cardStatus === 'done'
    ? (writingCard.result?.text || writingCardAnswer(writingCard.question, writingCard.quote, writingCard.node).text)
    : '';

  const sendPopup = () => {
    const text = draft.trim();
    if (!text || !selection) return;
    onStartWriting({ question: text, quote: selection.text, range: selection.range, field: selection.field, start: selection.start, end: selection.end, box: currentSelectionBox(selection) || selection.box });
    setDraft('');
  };

  const overlays = (
    <>
      {selection && !writingCard ? (
        <>
          <DocumentSelectionToolbar
            position={coords.toolbar}
            canCopy={canCopy}
            onCopy={onCopy}
            onRewrite={onRewrite}
            onClose={onDismissSelection}
          />
          <div
            ref={popupRef}
            className="doc-selection-ask-popup"
            role="dialog"
            aria-label="针对该段向 AI 提问"
            style={{ left: coords.popup.left, top: coords.popup.top }}
            onMouseDown={(event) => event.preventDefault()}
          >
            <textarea
              className="doc-selection-ask-input"
              value={draft}
              placeholder={ASK_POPUP_PLACEHOLDER}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  sendPopup();
                }
              }}
            />
            <div className="doc-selection-ask-mid">
              <button type="button" className="doc-selection-ask-label" disabled={!draft.trim()} onClick={sendPopup}>针对该段向 AI 提问</button>
              <button type="button" className="doc-selection-ask-send" aria-label="发送" disabled={!draft.trim()} onClick={sendPopup}><ArrowUp size={14} weight="bold" /></button>
            </div>
            <div className="doc-selection-ask-rule" />
            <button
              type="button"
              className="doc-selection-ask-insert"
              aria-label="插入该段到对话框"
              data-tooltip="插入该段到对话框"
              onClick={onInsertToDialog}
            >
              <ChatTeardropText size={16} />
            </button>
          </div>
        </>
      ) : null}
      {writingCard ? (
        <div
          ref={cardRef}
          className="doc-writing-result-card"
          role="dialog"
          aria-label={cardStatus === 'generating' ? '正在生成…' : cardStatus === 'stopped' ? '已停止生成' : '写作结果'}
          style={{ left: coords.card.left, top: coords.card.top }}
          onMouseDown={(event) => event.preventDefault()}
        >
          {cardStatus === 'generating' ? (
            <div className="doc-writing-generating">
              <span className="doc-writing-spinner" aria-hidden="true" />
              <span>正在生成…</span>
              <button type="button" className="doc-writing-stop" onClick={onStopWriting}>停止</button>
            </div>
          ) : null}
          {cardStatus === 'stopped' ? (
            <div className="doc-writing-stopped">
              <span>已停止生成</span>
              <button type="button" className="doc-writing-close-icon" aria-label="关闭" onClick={onCloseWriting}><X size={16} /></button>
            </div>
          ) : null}
          {cardStatus === 'done' ? (
            <>
              <div className="doc-writing-body">{cardText}</div>
              <div className="doc-writing-actions">
                <button type="button" className="doc-writing-insert" onClick={() => onInsertIntoDoc(cardText)}>插入</button>
                <button type="button" className="doc-writing-replace" onClick={() => onReplace(cardText)}>替换</button>
              </div>
              {writingCard.error ? <p className="doc-writing-error">{writingCard.error || UNAUTHORIZED_EDIT}</p> : null}
            </>
          ) : null}
        </div>
      ) : null}
    </>
  );
  return createPortal(overlays, document.body);
}
